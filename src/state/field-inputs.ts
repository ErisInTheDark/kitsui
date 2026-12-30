import { attachLink, CleanupLink, isOwner, linkCleanup, State, StateLink, type Owner } from "./State";
import { reportUncaught } from "../utility/reportUncaught";
import WeakIndex from "../utility/WeakIndex";
import { hostRecord, recordOf, selection } from "./field-host";
import { type FieldPulls, pullState, type PullLink } from "./field-pulls";

/** What a model field's owner is: a host with `$x` states and dirty words. */
export type FieldHost = Record<string, unknown>;
export type AnyState = State.Readonly<unknown>;
/** What an input selects for a host: one state, a tuple of them, or a record of them by name. */
export type Selected = AnyState | readonly AnyState[] | Readonly<Record<string, AnyState>>;
export type InputSelector = (host: unknown) => Selected;
/**
 * A watched input: a record that dirties its host when the state changes, or the key of a field of the host itself, whose own writes
 * already reach the entry through its class.
 */
export type Bound = InputRecord | string;
/** The bounds of a record input, in the order of the names it selected them by. */
class NamedBinding {
	constructor (readonly names: readonly string[], readonly bounds: readonly Bound[]) { }
}
export type Binding = Bound | readonly Bound[] | NamedBinding;
/** The dirty word slots and masks a change ORs into a host's words: the derived and its own-class consumers. Refilled by rebuild. */
export type DirtyTarget = (string | number)[];

const NO_BOUNDS: readonly Bound[] = [];

/** The selected states in order, or null for a selection that isn't a state, tuple or record. */
function statesOf (selected: Selected): readonly AnyState[] | null {
	if (Array.isArray(selected)) {
		return selected as readonly AnyState[];
	}
	if (typeof selected !== "object" || selected === null) {
		return null;
	}
	return isOwner(selected) ? [selected as AnyState] : Object.values(selected);
}

function isInputState (state: unknown): state is AnyState {
	return isOwner(state) && "value" in state;
}

function boundsOf (binding: Binding): readonly Bound[] {
	return binding instanceof NamedBinding ? binding.bounds : Array.isArray(binding) ? binding as readonly Bound[] : [binding as Bound];
}

/** A bound's value as a `$x` would give it: an own field's `undefined` is `null`. */
function boundValue (host: FieldHost, bound: Bound): unknown {
	if (typeof bound !== "string") {
		return bound.hub.state.value;
	}
	const value = host[bound];
	return value === undefined ? null : value;
}

function fieldOf (state: AnyState): { readonly host: object; readonly key: string } | null | undefined {
	return (state as State<unknown>)._field;
}

function matches (host: FieldHost, bound: Bound, state: AnyState): boolean {
	if (typeof bound !== "string") {
		return bound.hub.state === state;
	}
	const field = fieldOf(state);
	return field?.host === host && field.key === bound;
}

function sameStates (host: FieldHost, binding: Binding, selected: Selected): boolean {
	if (binding instanceof NamedBinding) {
		if (Array.isArray(selected) || isOwner(selected)) {
			return false;
		}
		const { names, bounds } = binding;
		let index = 0;
		for (const name in selected) {
			if (index >= names.length || names[index] !== name || !matches(host, bounds[index], (selected as Readonly<Record<string, AnyState>>)[name])) {
				return false;
			}
			index++;
		}
		return index === names.length;
	}
	if (!Array.isArray(binding)) {
		return !Array.isArray(selected) && isOwner(selected) && matches(host, binding as Bound, selected as AnyState);
	}
	const bounds = binding as readonly Bound[];
	if (!Array.isArray(selected) || bounds.length !== selected.length) {
		return false;
	}
	for (let index = 0; index < bounds.length; index++) {
		if (!matches(host, bounds[index], (selected as readonly AnyState[])[index])) {
			return false;
		}
	}
	return true;
}

/** A host's binding of each input entry that watches a state, kept in its {@link HostRecord}. Bindings of own fields alone aren't kept. */
export type InputBindings = Map<InputEntry, Binding>;

function bindingsOf (host: FieldHost): InputBindings | null {
	return recordOf(host)?.inputs ?? null;
}

/**
 * A model contributor's watch over the input states of each host: selects them again on every use, binds the ones that are new, and
 * dirties the host through `dirtied` when one changes. Compose and forward contributors share it.
 *
 * A `$x` of the host itself costs the host nothing: the entry learns its key once for the class, and the subclass makes the field's
 * writes reach it there, so the host keeps no state, record or binding for it.
 */
export abstract class InputEntry {
	/**
	 * The one hub on each input state some host reads. A hub leaves once its last record does or its state is disposed. Weak: an
	 * index, so a class's contributor never keeps the hosts it watched alive.
	 */
	private readonly hubs = new WeakMap<AnyState, InputHub>();
	/** The hubs in `hubs`, for disposal. */
	private readonly live = new WeakIndex<InputHub>();
	/** Keys of the host itself that inputs have selected as `$x`, learned on bind. */
	readonly ownReads = new Set<string>();
	/**
	 * The last binding of only the host's own fields, and the class it was made for. It names keys, not states, so every host of that
	 * class selecting the same fields shares it instead of binding again on each compute.
	 */
	private ownBinding: Binding | null = null;
	private ownBindingClass: Function | null = null;

	constructor (readonly key: string, readonly input: InputSelector | null, protected readonly label: string) { }

	/** Dirties the host's consumers of `key` and tells its `$x`, as a write to the field would. */
	abstract dirtied (host: FieldHost, target: DirtyTarget): void;

	/** Where hosts keep the inputs they pull while an input can change unpushed. */
	abstract get pulls (): FieldPulls;

	/** The dirty target a watched change to this entry's key dirties on `host`. */
	protected abstract targetOf (host: FieldHost & Owner): DirtyTarget;

	/** The input's current value for host: one state's value, a tuple of values, or a record of them by name. Null when the input misbehaves. */
	value (host: FieldHost): unknown {
		const binding = this.bindingOf(host);
		if (binding === null) {
			return null;
		}
		if (binding instanceof NamedBinding) {
			const { names, bounds } = binding;
			const values: Record<string, unknown> = {};
			for (let index = 0; index < names.length; index++) {
				values[names[index]] = boundValue(host, bounds[index]);
			}
			return values;
		}
		if (!Array.isArray(binding)) {
			return boundValue(host, binding as Bound);
		}
		const bounds = binding as readonly Bound[];
		const values: unknown[] = new Array(bounds.length);
		for (let index = 0; index < bounds.length; index++) {
			values[index] = boundValue(host, bounds[index]);
		}
		return values;
	}

	/** Selects again on every use, so an input reached through a replaced object follows it; unchanged states keep their links. */
	private bindingOf (host: FieldHost): Binding | null {
		const outer = selection.host;
		selection.host = host;
		let selected: Selected;
		try {
			selected = this.input!(host);
		} finally {
			selection.host = outer;
		}
		const previous = bindingsOf(host)?.get(this);
		if (previous !== undefined) {
			return sameStates(host, previous, selected) ? previous : this.bind(host, selected, previous);
		}
		const own = this.ownBinding;
		return own !== null && this.ownBindingClass === host.constructor && sameStates(host, own, selected) ? own : this.bind(host, selected, previous);
	}

	/**
	 * Binds the selected states, keeping the records of ones still selected and detaching the rest. Kept by the host only while it
	 * watches a state; a binding of own fields alone is kept once by the entry instead.
	 */
	private bind (host: FieldHost, selected: Selected, previous: Binding | undefined): Binding | null {
		if (!isOwner(host)) {
			return this.misbound(host, previous, `${this.label}: a host with inputs must be an Owner.`);
		}

		const states = statesOf(selected);
		if (states === null || !states.every(isInputState)) {
			return this.misbound(host, previous, `${this.label}: an input must select states.`);
		}
		const learned = this.ownReads.size;
		const old = previous === undefined ? NO_BOUNDS : boundsOf(previous);
		const kept: boolean[] = old.length === 0 ? [] : new Array(old.length).fill(false);
		const bounds: Bound[] = new Array(states.length);
		let target: DirtyTarget | null = null;
		let watching = false;
		for (let index = 0; index < states.length; index++) {
			const state = states[index];
			let at = 0;
			while (at < old.length && (kept[at] || !(old[at] instanceof InputRecord) || (old[at] as InputRecord).hub.state !== state)) {
				at++;
			}
			if (at < old.length) {
				kept[at] = true;
				bounds[index] = old[at];
				watching = true;
				continue;
			}
			const own = this.own(host, state);
			if (own !== null) {
				bounds[index] = own;
				continue;
			}
			bounds[index] = this.record(host, this.watchable(host, state), target ??= this.targetOf(host));
			watching = true;
		}
		for (let index = 0; index < old.length; index++) {
			const bound = old[index];
			if (!kept[index] && bound instanceof InputRecord) {
				bound.detach();
			}
		}

		const binding: Binding = Array.isArray(selected) ? bounds : isOwner(selected) ? bounds[0] : new NamedBinding(Object.keys(selected), bounds);
		if (watching) {
			(hostRecord(host).inputs ??= new Map()).set(this, binding);
		} else {
			if (previous !== undefined) {
				this.unbind(host);
			}
			this.ownBinding = binding;
			this.ownBindingClass = host.constructor;
		}
		if (this.ownReads.size !== learned) {
			this.learned();
		}
		return binding;
	}

	/** Reports a misbehaving input and drops what host had bound for it, so it reads null until it selects states again. */
	private misbound (host: FieldHost, previous: Binding | undefined, message: string): null {
		reportUncaught(new TypeError(message));
		if (previous !== undefined) {
			for (const bound of boundsOf(previous)) {
				if (bound instanceof InputRecord) {
					bound.detach();
				}
			}
			this.unbind(host);
		}
		return null;
	}

	/** The key of a `$x` of the host whose writes reach this entry through its class, learning it on first sight, or null. */
	private own (host: FieldHost, state: AnyState): string | null {
		const field = fieldOf(state);
		if (field?.host !== host || !this.ownable(host, field.key)) {
			return null;
		}
		this.ownReads.add(field.key);
		return field.key;
	}

	/** A `$x` of the host made transient while selecting must be the kept one to be watched: the host's writes reach only that. */
	private watchable (host: FieldHost, state: AnyState): AnyState {
		const field = fieldOf(state);
		return field?.host === host ? host[`$${field.key}`] as AnyState : state;
	}

	/** Forgets `host`'s binding, so its next read selects and binds again. */
	unbind (host: FieldHost): void {
		bindingsOf(host)?.delete(this);
	}

	/** Whether the host's own field `key` reaches this entry through its class when written, so selecting its `$x` needs no record. */
	protected ownable (_host: FieldHost, _key: string): boolean {
		return true;
	}

	/** `ownReads` grew: make writes to the new keys reach this entry for every host of the class. */
	protected abstract learned (): void;

	private record (host: FieldHost & Owner, state: AnyState, target: DirtyTarget): InputRecord {
		let hub = this.hubs.get(state);
		if (hub === undefined) {
			hub = new InputHub(this, state);
			if (hub.source !== null) {
				this.hubs.set(state, hub);
				this.live.add(hub.ref);
			}
		}
		return new InputRecord(this, hub, host, target);
	}

	/** A hub left its state. */
	forget (hub: InputHub): void {
		if (this.hubs.get(hub.state) === hub) {
			this.hubs.delete(hub.state);
			this.live.delete(hub.ref);
		}
	}

	dispose (): void {
		for (const hub of [...this.live]) {
			hub.unsubscribe();
		}
	}
}

/** The one link an entry keeps on each input state, however many hosts read it. It leaves once its last record does. */
class InputHub extends StateLink<unknown> {
	head: InputRecord | null = null;
	readonly ref = new WeakRef(this);
	private running = false;

	constructor (private readonly entry: InputEntry, readonly state: AnyState) {
		super();
		if (!state.disposed) {
			attachLink(state as State<unknown>, this);
		}
	}

	add (record: InputRecord): void {
		const next = this.head;
		record.next = next;
		if (next !== null) {
			next.previous = record;
		}
		this.head = record;
	}

	unsubscribe (): void {
		super.unsubscribe();
		this.entry.forget(this);
	}

	notify (): void {
		// A host whose consumers read back into this input would otherwise loop.
		if (this.running) {
			return;
		}

		this.running = true;
		try {
			let record = this.head;
			while (record !== null) {
				const next = record.next;
				record.entry.dirtied(record.host, record.target);
				// The input may now be, or stop being, something that changes unpushed.
				record.entry.pulls.reclassify(record.host, record);
				record = next;
			}
		} finally {
			this.running = false;
		}
	}

	invalidate (): void {
		this.notify();
	}

	/** Bindings stay, so each host's next read selects again, keeps its live inputs and drops this one. */
	sourceDisposed (): void {
		this.entry.forget(this);
		let record = this.head;
		while (record !== null) {
			const next = record.next;
			if (!record.host.disposed) {
				record.entry.dirtied(record.host, record.target);
				record.entry.pulls.reclassify(record.host, record);
			}
			record = next;
		}
	}

	get lazy (): boolean {
		return true;
	}
}

/**
 * One host's watch on a hub's input, owned by the host: its release or disposal ends the watch. While the input can change unpushed,
 * the host pulls it through this.
 */
class InputRecord extends CleanupLink implements PullLink {
	previous: InputRecord | null = null;
	next: InputRecord | null = null;
	attached = true;
	pulling = false;
	sortedAt = -1;

	constructor (readonly entry: InputEntry, readonly hub: InputHub, readonly host: FieldHost & Owner, readonly target: DirtyTarget) {
		super();
		hub.add(this);
		entry.pulls.add(host, this);
		linkCleanup(host, this);
	}

	get key (): string {
		return this.entry.key;
	}

	get pushless (): boolean {
		return this.attached && this.hub.source?._pushless === true;
	}

	pull (): void {
		pullState(this.attached ? this.hub.source : null);
	}

	/** The host dropped this input: leaves the host and the hub. */
	detach (): void {
		this.releaseCleanup();
		this.leave();
	}

	/** The host was released or disposed. A released host can be reused: it must rebind and recompute, not keep a value nothing watches anymore. */
	runCleanup (): void {
		// Leaves even when the source went first: the host's pulls would otherwise keep this.
		if (!this.attached) {
			return;
		}

		this.leave();
		this.entry.unbind(this.host);
		this.entry.dirtied(this.host, this.target);
	}

	/** Leaves the hub and the host's pulls, and the hub leaves its state once nobody is left. */
	private leave (): void {
		if (!this.attached) {
			return;
		}

		this.attached = false;
		const hub = this.hub;
		if (this.previous !== null) {
			this.previous.next = this.next;
		} else {
			hub.head = this.next;
		}
		if (this.next !== null) {
			this.next.previous = this.previous;
		}
		this.previous = this.next = null;
		this.entry.pulls.remove(this.host, this);
		if (hub.head === null) {
			hub.unsubscribe();
		}
	}
}

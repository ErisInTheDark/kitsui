import { attachLink, CleanupLink, isOwner, linkCleanup, State, StateLink, type Owner } from "./State";
import { hostRecord, recordOf } from "./field-host";
import { type FieldPulls, pullState, type PullLink } from "./field-pulls";

/** What a model field's owner is: a host with `$x` states and dirty words. */
export type FieldHost = Record<string, unknown>;
export type AnyState = State.Readonly<unknown>;
/** Selects a host's input states: one state, or a tuple of them. */
export type InputSelector = (host: unknown) => AnyState | readonly AnyState[];
/** A watched input: a record that dirties its host when the state changes, or a `$x` of the host itself that its own setters already dirty through a mask edge. */
export type Bound = InputRecord | AnyState;
export type Binding = Bound | readonly Bound[];
/** The dirty word slots and masks a change ORs into a host's words: the derived and its own-class consumers. Refilled by rebuild. */
export type DirtyTarget = (string | number)[];

function stateOf (bound: Bound): AnyState {
	return bound instanceof InputRecord ? bound.hub.state : bound;
}

function boundValue (bound: Bound): unknown {
	return stateOf(bound).value;
}

/** The values a binding watches, in order: a single input is a list of one. */
function watchedValues (binding: Binding): unknown[] {
	if (!Array.isArray(binding)) {
		return [boundValue(binding as Bound)];
	}
	const bounds = binding as readonly Bound[];
	const values: unknown[] = new Array(bounds.length);
	for (let index = 0; index < bounds.length; index++) {
		values[index] = boundValue(bounds[index]);
	}
	return values;
}

function sameStates (binding: Binding, selected: AnyState | readonly AnyState[]): boolean {
	if (!Array.isArray(selected)) {
		return !Array.isArray(binding) && stateOf(binding as Bound) === selected;
	}
	if (!Array.isArray(binding) || binding.length !== selected.length) {
		return false;
	}
	for (let index = 0; index < selected.length; index++) {
		if (stateOf(binding[index]) !== selected[index]) {
			return false;
		}
	}
	return true;
}

/** A host's binding of each input entry, kept in its {@link HostRecord}. */
export type InputBindings = Map<InputEntry, Binding>;

function bindingsOf (host: FieldHost): InputBindings | null {
	return recordOf(host)?.inputs ?? null;
}

/**
 * A model contributor's watch over the input states of each host: selects them again on every use, binds the ones that are new, and
 * dirties the host through `dirtied` when one changes. Compose and forward contributors share it.
 */
export abstract class InputEntry {
	/** The one hub on each input state some host reads. A hub leaves once its last record does or its state is disposed. */
	private readonly hubs = new Map<AnyState, InputHub>();

	constructor (readonly key: string, readonly input: InputSelector | null, protected readonly label: string) { }

	/** Dirties the host's consumers of `key` and tells its `$x`, as a write to the field would. */
	abstract dirtied (host: FieldHost, target: DirtyTarget): void;

	/** Where hosts keep the inputs they pull while an input can change unpushed. */
	abstract get pulls (): FieldPulls;

	/** The dirty target a watched change to this entry's key dirties on `host`. */
	protected abstract targetOf (host: FieldHost & Owner): DirtyTarget;

	/** The input's current value for host: one state's value, or a tuple of values. */
	value (host: FieldHost): unknown {
		const binding = this.bindingOf(host);
		return Array.isArray(binding) ? watchedValues(binding) : boundValue(binding as Bound);
	}

	/** Selects again on every use, so an input reached through a replaced object follows it; unchanged states keep their links. */
	private bindingOf (host: FieldHost): Binding {
		const selected = this.input!(host);
		const previous = bindingsOf(host)?.get(this);
		return previous !== undefined && sameStates(previous, selected) ? previous : this.bind(host, selected, previous);
	}

	protected bind (host: FieldHost, selected: AnyState | readonly AnyState[], previous: Binding | undefined): Binding {
		if (!isOwner(host)) {
			throw new TypeError(`${this.label}: a host with inputs must be an Owner.`);
		}

		const target = this.targetOf(host);
		let binding: Binding;
		if (previous === undefined) {
			if (Array.isArray(selected)) {
				const states = selected as readonly AnyState[];
				const bounds: Bound[] = new Array(states.length);
				for (let index = 0; index < states.length; index++) {
					bounds[index] = this.bindOne(host, states[index], target);
				}
				binding = bounds;
			} else {
				binding = this.bindOne(host, selected as AnyState, target);
			}
		} else {
			binding = this.rebind(host, selected, previous, target);
		}

		(hostRecord(host).inputs ??= new Map()).set(this, binding);
		return binding;
	}

	/** Binds again, keeping the records of states still selected and detaching the rest. */
	private rebind (host: FieldHost & Owner, selected: AnyState | readonly AnyState[], previous: Binding, target: DirtyTarget): Binding {
		const old: readonly Bound[] = Array.isArray(previous) ? previous : [previous as Bound];
		const kept: boolean[] = new Array(old.length).fill(false);
		const states: readonly AnyState[] = Array.isArray(selected) ? selected as readonly AnyState[] : [selected as AnyState];
		const bounds: Bound[] = new Array(states.length);
		for (let index = 0; index < states.length; index++) {
			const state = states[index];
			let at = 0;
			while (at < old.length && stateOf(old[at]) !== state) {
				at++;
			}
			const reused = at < old.length ? old[at] : undefined;
			if (reused instanceof InputRecord) {
				kept[at] = true;
				bounds[index] = reused;
			} else {
				bounds[index] = reused === undefined ? this.bindOne(host, state, target) : this.own(host, state) ? state : this.record(host, state, target);
			}
		}
		for (let index = 0; index < old.length; index++) {
			const bound = old[index];
			if (!kept[index] && bound instanceof InputRecord) {
				bound.detach();
			}
		}
		return Array.isArray(selected) ? bounds : bounds[0];
	}

	/** Watches one newly selected state, unless it needs no watching. */
	private bindOne (host: FieldHost & Owner, state: AnyState, target: DirtyTarget): Bound {
		if (!isOwner(state) || !("value" in state)) {
			throw new TypeError(`${this.label}: an input must select states.`);
		}
		return this.own(host, state) ? state : this.record(host, state, target);
	}

	/** Forgets `host`'s binding, so its next read selects and binds again. */
	unbind (host: FieldHost): void {
		bindingsOf(host)?.delete(this);
	}

	/** Whether `state` is a `$x` of the host that its own setters already dirty this entry through, so it needs no record. */
	protected own (_host: FieldHost, _state: AnyState): boolean {
		return false;
	}

	private record (host: FieldHost & Owner, state: AnyState, target: DirtyTarget): InputRecord {
		let hub = this.hubs.get(state);
		if (hub === undefined) {
			hub = new InputHub(this, state);
			if (hub.source !== null) {
				this.hubs.set(state, hub);
			}
		}
		return new InputRecord(this, hub, host, target);
	}

	/** A hub left its state. */
	forget (hub: InputHub): void {
		if (this.hubs.get(hub.state) === hub) {
			this.hubs.delete(hub.state);
		}
	}

	dispose (): void {
		const hubs = [...this.hubs.values()];
		this.hubs.clear();
		for (const hub of hubs) {
			hub.unsubscribe();
		}
	}
}

/** The one link an entry keeps on each input state, however many hosts read it. It leaves once its last record does. */
class InputHub extends StateLink<unknown> {
	head: InputRecord | null = null;
	private running = false;

	constructor (private readonly entry: InputEntry, readonly state: AnyState) {
		super(true);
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
		if (!this.attached || this.hub.source === null) {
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

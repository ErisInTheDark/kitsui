import { attachLink, CleanupLink, isOwner, linkCleanup, State, StateLink, type Owner } from "./State";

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
	return Array.isArray(binding)
		? (binding as readonly Bound[]).map(boundValue)
		: [boundValue(binding as Bound)];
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

/**
 * A model contributor's watch over the input states of each host: selects them again on every use, binds the ones that are new, and
 * dirties the host through `dirtied` when one changes. Compose and forward contributors share it.
 */
export abstract class InputEntry {
	readonly bindings = new WeakMap<object, Binding>();
	// Weak both ways: an input state owned by a host, like its own inventory, must not be pinned by the mod that read it.
	private readonly hubs = new WeakMap<AnyState, InputHub>();
	private hubRefs: WeakRef<InputHub>[] = [];
	private compactAt = 64;

	constructor (readonly key: string, readonly input: InputSelector | null, protected readonly label: string) { }

	/** Dirties the host's consumers of `key` and tells its `$x`, as a write to the field would. */
	abstract dirtied (host: FieldHost, target: DirtyTarget): void;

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
		const previous = this.bindings.get(host);
		return previous !== undefined && sameStates(previous, selected) ? previous : this.bind(host, selected, previous);
	}

	protected bind (host: FieldHost, selected: AnyState | readonly AnyState[], previous: Binding | undefined): Binding {
		if (!isOwner(host)) {
			throw new TypeError(`${this.label}: a host with inputs must be an Owner.`);
		}

		const target = this.targetOf(host);
		const old: readonly Bound[] = previous === undefined ? [] : Array.isArray(previous) ? previous : [previous as Bound];
		const kept = new Set<Bound>();
		const pick = (state: AnyState): Bound => {
			const reused = old.find(bound => stateOf(bound) === state);
			if (reused !== undefined) {
				kept.add(reused);
				return reused;
			}
			if (!isOwner(state) || !("value" in state)) {
				throw new TypeError(`${this.label}: an input must select states.`);
			}
			return this.bound(host, state, target);
		};
		const binding: Binding = Array.isArray(selected) ? (selected as readonly AnyState[]).map(pick) : pick(selected as AnyState);
		for (const bound of old) {
			if (!kept.has(bound) && bound instanceof InputRecord) {
				bound.detach();
			}
		}
		this.bindings.set(host, binding);
		return binding;
	}

	/** How one new input state is watched on `host`. Subclasses may short-cut a state the host's own setters already dirty. */
	protected bound (host: FieldHost & Owner, state: AnyState, target: DirtyTarget): Bound {
		return this.record(host, state, target);
	}

	private record (host: FieldHost & Owner, state: AnyState, target: DirtyTarget): InputRecord {
		let hub = this.hubs.get(state);
		if (!hub || hub.source === null) {
			this.hubs.set(state, hub = new InputHub(state));
			this.hubRefs.push(new WeakRef(hub));
			if (this.hubRefs.length >= this.compactAt) {
				this.hubRefs = this.hubRefs.filter(ref => (ref.deref()?.source ?? null) !== null);
				this.compactAt = Math.max(64, this.hubRefs.length * 2);
			}
		}

		const record = new InputRecord(this, hub, host, target);
		linkCleanup(host, new HostRelease(record));
		return record;
	}

	dispose (): void {
		for (const ref of this.hubRefs) {
			ref.deref()?.unsubscribe();
		}
		this.hubRefs = [];
	}
}

/**
 * The one link an entry keeps on each input state, however many hosts read it. Hosts are held weakly, so ones nobody releases,
 * like previews, aren't pinned by long-lived inputs; their records leave on the next change or are swept as new ones arrive.
 */
class InputHub extends StateLink<unknown> {
	head: InputRecord | null = null;
	sweep: InputRecord | null = null;
	private running = false;

	constructor (readonly state: AnyState) {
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

		// Two checks per add keeps dead records below the live count without a finalizer.
		for (let index = 0; index < 2; index++) {
			const candidate: InputRecord | null = this.sweep ?? this.head;
			if (candidate === null) {
				break;
			}
			this.sweep = candidate.next;
			if (candidate.host.deref() === undefined) {
				candidate.remove();
			}
		}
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
				const host = record.host.deref();
				if (host === undefined) {
					record.remove();
				} else {
					record.entry.dirtied(host, record.target);
				}
				record = next;
			}
		} finally {
			this.running = false;
		}
	}

	invalidate (): void {
		this.notify();
	}

	get lazy (): boolean {
		return true;
	}
}

class InputRecord {
	previous: InputRecord | null = null;
	next: InputRecord | null = null;
	attached = true;
	readonly host: WeakRef<FieldHost>;

	constructor (readonly entry: InputEntry, readonly hub: InputHub, host: FieldHost, readonly target: DirtyTarget) {
		this.host = new WeakRef(host);
		hub.add(this);
	}

	/** Leaves the hub, and the hub leaves its state once nobody is left. Its HostRelease stays on the host as a no-op until release. */
	detach (): void {
		this.remove();
		if (this.hub.head === null) {
			this.hub.unsubscribe();
		}
	}

	remove (): void {
		if (!this.attached) {
			return;
		}

		this.attached = false;
		const hub = this.hub;
		if (hub.sweep === this) {
			hub.sweep = this.next;
		}
		if (this.previous !== null) {
			this.previous.next = this.next;
		} else {
			hub.head = this.next;
		}
		if (this.next !== null) {
			this.next.previous = this.previous;
		}
		this.previous = this.next = null;
	}
}

/** Registered on the host, which holds it. Nothing points from the record back here, so the record's hold on the host stays weak. */
class HostRelease extends CleanupLink {
	constructor (private readonly record: InputRecord) {
		super();
	}

	runCleanup (): void {
		const record = this.record;
		if (!record.attached || record.hub.source === null) {
			return;
		}

		record.detach();
		const host = record.host.deref();
		// A released host can be reused: it must rebind and recompute, not keep a value nothing watches anymore.
		if (host !== undefined) {
			record.entry.bindings.delete(host);
			record.entry.dirtied(host, record.target);
		}
	}
}

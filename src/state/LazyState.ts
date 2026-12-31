import { fieldReader } from "./field-accessors";
import { Fields, runtime } from "./Fields";
import { hostRecord, recordOf, selection } from "./field-host";
import { attachLink, createStateGraph, detachLink, flushGraph, isOwner, scheduleGraphFlush, State, type CleanupFunction, type Owner, type StateLink, type StateOptions } from "./State";
import { reportUncaught } from "../utility/reportUncaught";
import WeakIndex from "../utility/WeakIndex";

type Host = Owner & Record<string, unknown>;

/**
 * Every model field's `$x` shares this graph. A model's write doesn't commit to its `$x`; the graph's flush pulls the changed ones
 * first, so their listeners, and states derived from them, hear in the same flush as any other state's.
 */
const graph = createStateGraph();
/**
 * Lazy states with eager listeners. Weak, like `polled`: a host whose fields only its own subscriptions watch is collectable once
 * nothing else reaches it, disposed or not.
 */
const observed = new WeakIndex<LazyStateClass>();
/** Observed states over a derived that can change with no write reaching it: every flush polls them. */
const polled = new WeakIndex<LazyStateClass>();
/** Observed states whose value may have changed since the last flush. Strong: only filled with a flush scheduled, which empties it. */
let pending = new Set<LazyStateClass>();
/** The classes and keys of the states the last flush's polls found changed, for the livelock report. Classes, so no host outlives its flush. */
const changedClasses: Function[] = [];
const changedKeys: string[] = [];

function nameOf (cls: Function, key: string): string {
	return `${cls.name}.${key}`;
}

graph.describeLoop = () => {
	const fields = changedClasses.map((cls, index) => nameOf(cls, changedKeys[index]));
	const found = runtime.discoveredClass === null ? "" : ` The last change a read found: ${nameOf(runtime.discoveredClass, runtime.discoveredKey)}.`;
	return `Still changing each flush: ${fields.join(", ") || "nothing polled"}.${found} A volatile derived returning a new unequal value on every compute never settles while watched: give it reads and checks, or register Fields.equality for its value class.`;
};

graph.prepare = () => {
	const states = pending;
	pending = new Set();
	for (const state of polled) {
		states.add(state);
	}

	changedClasses.length = 0;
	changedKeys.length = 0;
	for (const state of states) {
		try {
			const before = state._changes;
			state.poll();
			if (state._changes !== before) {
				changedClasses.push(state.host.constructor);
				changedKeys.push(state.key);
			}
		} catch (error) {
			reportUncaught(error);
		}
	}

	// This flush is no longer pending, so the next write must ask for another.
	refreshWake();
};

runtime.touch = state => {
	const lazy = state as LazyStateClass;
	if (!lazy.isObserved) {
		return;
	}
	// Polled every flush: a change a flush's own read discovered needs no flush of its own.
	if (graph.flushing && runtime.discovering.length !== 0 && lazy.isPolled) {
		return;
	}

	// Immediate listeners hear during the write, as they do for any state; everything else waits for the flush.
	if (lazy.hasImmediateListener()) {
		lazy.poll();
		return;
	}

	pending.add(lazy);
	scheduleGraphFlush(graph);
};

runtime.touchAll = () => {
	if (observed.size === 0) {
		return;
	}
	// A compose can make a derived rerun, or stop it rerunning.
	for (const state of observed) {
		pending.add(state);
		state.classify();
	}
	scheduleGraphFlush(graph);
};

runtime.classifyObserved = () => {
	for (const state of observed) {
		state.classify();
	}
};

runtime.reclassify = host => {
	const states = recordOf(host)?.lazy ?? null;
	if (states === null) {
		return;
	}
	for (const state of states.values()) {
		state.classify();
	}
};

runtime.of = (host, key, writable) => of(host, key, writable);

runtime.onWrite = (host, key) => {
	runtime.propagate(host, key);
	if (runtime.wake !== 0) {
		scheduleGraphFlush(graph);
		runtime.wake = 0;
	}
};

/** Polled states hear only through flushes: until one is pending, every model write must schedule it. */
function refreshWake (): void {
	runtime.wake = polled.size !== 0 && !graph.scheduled ? 1 : 0;
}

function toStateValue (value: unknown): unknown {
	return value === undefined ? null : value;
}

// Typed loosely so an accessor can replace `value`, which State declares as a property.
const StateBase = State.extend() as unknown as new (owner: Owner | null, value: unknown, options: StateOptions<unknown>, requiresOwner: boolean) => any;

/** A host's `$x` states by key, kept in its {@link HostRecord}. */
export type LazyFields = Map<string, LazyStateClass>;

/** A real state over one field of a model. The field stays the source of truth, so `value` is exact mid-tick. */
class LazyStateClass extends StateBase {
	isObserved = false;
	isPolled = false;
	/** Whether this has links, as counted in its host record's `live`. */
	private linked = false;
	/** This state's entry in `observed` and `polled`, made when first observed. */
	private ref: WeakRef<LazyStateClass> | null = null;
	private readonly read: (host: object) => unknown;

	/** A transient one has no owner and isn't kept in the host record. */
	constructor (readonly host: Host, readonly key: string, protected readonly writable: boolean, transient = false) {
		super(transient ? null : host, toStateValue(host[key]), { equals: Fields.equals, graph } as StateOptions<unknown>, !transient);
		this.read = fieldReader(key);
	}

	get value (): unknown {
		return toStateValue(this.read(this.host));
	}

	get _field (): { readonly host: object; readonly key: string } {
		return this;
	}

	get _pushless (): boolean {
		return runtime.pushless(this.host, this.key);
	}

	isMutable (): boolean {
		return this.writable;
	}

	set (next: unknown): unknown {
		if (!this.writable) {
			reportUncaught(new Error(`"${this.key}" is derived and can't be set.`));
			return this.value;
		}

		if (this.rejectDisposed()) {
			return this.value;
		}

		this.host[this.key] = next === null ? undefined : next;
		return this.value;
	}

	update (updater: (value: unknown) => unknown): unknown {
		const next = updater(this.value);
		return this.set(next === undefined ? this.value : next);
	}

	_link (owner: Owner, link: StateLink<unknown>): void {
		if (!link.lazy) {
			this.observe();
		}
		super._link(owner, link);
	}

	subscribeUnbound (listener: unknown): CleanupFunction {
		this.observe();
		return super.subscribeUnbound(listener);
	}

	subscribeImmediateUnbound (listener: unknown): CleanupFunction {
		this.observe();
		return super.subscribeImmediateUnbound(listener);
	}

	protected linksChanged (): void {
		if (this.disposed) {
			return;
		}

		this.setLinked(this.immediateLinks !== null || this.queuedLinks !== null);
		// Unobserved now, not at the next poll: no flush may ever come, and the observed sets would keep the host alive.
		if (this.isObserved && this.queuedLinks === null && this.eagerLinks === 0) {
			this.unobserve();
		}
	}

	/** Takes a link a transient state over the same field was given. */
	_adopt (link: StateLink<unknown>): void {
		if (this.disposed) {
			link.source = null;
			link.sourceDisposed();
			return;
		}
		if (!link.lazy) {
			this.observe();
		}
		attachLink(this as unknown as State<unknown>, link);
	}

	private setLinked (linked: boolean): void {
		if (linked === this.linked) {
			return;
		}

		this.linked = linked;
		hostRecord(this.host).live += linked ? 1 : -1;
	}

	hasImmediateListener (): boolean {
		return this.immediateLinks?.some((link: StateLink<unknown> | null) => link?.isListener === true) ?? false;
	}

	protected observe (): void {
		if (this.isObserved || this.disposed) {
			return;
		}

		this.isObserved = true;
		// What changed while nobody listened isn't a change to deliver.
		this.clear(this.value);
		observed.add(this.ref ??= new WeakRef(this));
		this.classify();
	}

	classify (): void {
		const polls = this.isObserved && runtime.pushless(this.host, this.key);
		if (polls !== this.isPolled) {
			this.isPolled = polls;
			if (polls) {
				polled.add(this.ref!);
			} else {
				polled.delete(this.ref!);
			}
		}
		runtime.observing = polled.size;
		refreshWake();
	}

	/** Commits the field's current value, so listeners hear if it changed. */
	poll (): void {
		// Lazy readers are already told at write time; only eager links keep this observed.
		if (this.queuedLinks === null && this.eagerLinks === 0) {
			this.unobserve();
			return;
		}

		super.set(this.value);
	}

	private unobserve (): void {
		this.isObserved = false;
		if (this.ref !== null) {
			observed.delete(this.ref);
		}
		this.classify();
	}

	protected beforeDispose (): void {
		super.beforeDispose();
		this.unobserve();
		pending.delete(this);
		// Undefined when the host was disposed before this was asked for: State disposes inside its constructor.
		if (this.host !== undefined) {
			// Disposal drops the links without telling linksChanged.
			this.setLinked(false);
			const states = recordOf(this.host)?.lazy;
			if (states?.get(this.key) === this) {
				states.delete(this.key);
			}
		}
	}
}

/** The transient state handing its links over, whose detaching reenters it. */
let handing: TransientLazyState | null = null;

/**
 * A `$x` an input selector asked for while selecting its own host: it only names the field. Anything that links it links the kept one
 * instead, which hears the field's writes.
 */
class TransientLazyState extends LazyStateClass {
	constructor (host: Host, key: string, writable: boolean) {
		super(host, key, writable, true);
	}

	protected observe (): void {
		// Never observed: its links move to the kept state, which observes for them.
	}

	protected linksChanged (): void {
		if (handing === this) {
			return;
		}

		const links: StateLink<unknown>[] = [];
		for (const slots of [this.immediateLinks, this.queuedLinks] as (readonly (StateLink<unknown> | null)[] | null)[]) {
			for (const link of slots ?? []) {
				if (link !== null) {
					links.push(link);
				}
			}
		}
		if (links.length === 0) {
			return;
		}

		const kept = keptOf(this.host, this.key, this.writable);
		const outer = handing;
		handing = this;
		try {
			for (const link of links) {
				detachLink(this as unknown as State<unknown>, link);
				kept._adopt(link);
			}
		} finally {
			handing = outer;
		}
	}
}

function of<T> (host: object, key: string, writable: boolean): State<T> {
	const known = recordOf(host)?.lazy?.get(key);
	if (known) {
		return known as unknown as State<T>;
	}

	if (!isOwner(host)) {
		reportUncaught(new TypeError(`$${key}: the host must be an Owner.`));
		return State.Readonly(toStateValue((host as Record<string, unknown>)[key]) as {} | null) as unknown as State<T>;
	}
	if (selection.host === host) {
		return new TransientLazyState(host as Host, key, writable) as unknown as State<T>;
	}
	return keptOf(host as Host, key, writable) as unknown as State<T>;
}

/** The host's kept `$x` for key, made and kept on first ask. */
function keptOf (host: Host, key: string, writable: boolean): LazyStateClass {
	const states = hostRecord(host).lazy ??= new Map();
	let state = states.get(key);
	if (state === undefined) {
		state = new LazyStateClass(host, key, writable);
		states.set(key, state);
	}
	return state;
}

/** The states over model fields. Internal: models expose them as `$x`. */
export const LazyState = {
	of,
	/** Delivers everything pending now, for tests and anything that can't wait for the scheduled flush. */
	flush (): void {
		flushGraph(graph);
	},
};

import { Fields, runtime } from "./Fields";
import { hostRecord, recordOf, selection } from "./field-host";
import { createStateGraph, flushGraph, isOwner, scheduleGraphFlush, State, type CleanupFunction, type Owner, type StateLink, type StateOptions } from "./State";
import { reportUncaught } from "../utility/reportUncaught";

type Host = Owner & Record<string, unknown>;

/**
 * Every model field's `$x` shares this graph. A model's write doesn't commit to its `$x`; the graph's flush pulls the changed ones
 * first, so their listeners, and states derived from them, hear in the same flush as any other state's.
 */
const graph = createStateGraph();
/** Lazy states with eager listeners. */
const observed = new Set<LazyStateClass>();
/** Observed states over a derived that can change with no write reaching it: every flush polls them. */
const polled = new Set<LazyStateClass>();
/** Observed states whose value may have changed since the last flush. */
let pending = new Set<LazyStateClass>();

graph.prepare = () => {
	const states = pending;
	pending = new Set();
	for (const state of polled) {
		states.add(state);
	}

	for (const state of states) {
		try {
			state.poll();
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
	/** Whether this has links, as counted in its host record's `live`. */
	private linked = false;

	/** A transient one has no owner and isn't kept in the host record: it only names the field to an input selecting it. */
	constructor (readonly host: Host, readonly key: string, private readonly writable: boolean, transient: boolean) {
		super(transient ? null : host, toStateValue(host[key]), { equals: Fields.equals, graph } as StateOptions<unknown>, !transient);
	}

	get value (): unknown {
		return toStateValue(this.host[this.key]);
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
			throw new Error(`"${this.key}" is derived and can't be set.`);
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
		if (!this.disposed) {
			this.setLinked(this.immediateLinks !== null || this.queuedLinks !== null);
		}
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

	private observe (): void {
		if (this.isObserved || this.disposed) {
			return;
		}

		this.isObserved = true;
		// What changed while nobody listened isn't a change to deliver.
		this.clear(this.value);
		observed.add(this);
		this.classify();
	}

	classify (): void {
		if (this.isObserved && runtime.pushless(this.host, this.key)) {
			polled.add(this);
		} else {
			polled.delete(this);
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
		observed.delete(this);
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

function of<T> (host: object, key: string, writable: boolean): State<T> {
	const target = host as Host;
	const known = recordOf(host)?.lazy?.get(key);
	if (known) {
		return known as unknown as State<T>;
	}

	if (!isOwner(host)) {
		throw new TypeError(`$${key}: the host must be an Owner.`);
	}
	if (selection.host === host) {
		return new LazyStateClass(target, key, writable, true) as unknown as State<T>;
	}

	const states = hostRecord(host).lazy ??= new Map();
	const state = new LazyStateClass(target, key, writable, false);
	states.set(key, state);
	return state as unknown as State<T>;
}

/** The states over model fields. Internal: models expose them as `$x`. */
export const LazyState = {
	of,
	/** Delivers everything pending now, for tests and anything that can't wait for the scheduled flush. */
	flush (): void {
		flushGraph(graph);
	},
};

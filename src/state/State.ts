import { cancelNextTickCheck } from "../utility/nextTickCheck";
import { OrphanError, scheduleOrphanCheck } from "../utility/orphanCheck";
import { rejectDisposed } from "../utility/rejectDisposed";
import { reportUncaught } from "../utility/reportUncaught";

/**
 * Function invoked during cleanup to release resources.
 */
export type CleanupFunction = () => void;

type IsAny<T> = 0 extends (1 & T) ? true : false;

type RejectUndefined<T> = IsAny<T> extends true ? T : [undefined] extends [T] ? never : T;

type WidenStateValue<T> = [T] extends [string]
	? string
	: [T] extends [number]
		? number
		: [T] extends [boolean]
			? boolean
			: [T] extends [bigint]
				? bigint
				: [T] extends [symbol]
					? symbol
					: T;

/**
 * Checks if two state values are considered equal.
 * @param currentValue The current state value.
 * @param nextValue The next state value.
 * @returns True if the values are equal, false otherwise.
 */
export type StateEqualityFunction<T> = (currentValue: T, nextValue: T) => boolean;

/**
 * Adjusts a candidate state value before it is stored, compared, or emitted.
 * @param value The candidate value produced during construction, `set()`, or resolved by `update()`.
 * @returns A replacement state value, or `undefined` to keep the candidate as-is.
 */
export type StateFixFunction<T> = (value: T) => T | void;

/**
 * Callback invoked when state value changes.
 * @param value The new state value.
 * @param previousValue The previous state value.
 */
export type StateListener<T> = (value: T, previousValue: T) => void;

/**
 * Function that transforms the current state value into a new value.
 * @param currentValue The current state value.
 * @returns The transformed state value, or `undefined` to keep the current value.
 */
export type StateUpdater<T> = (currentValue: T) => T | void;

/**
 * Options for creating a new state instance.
 */
export interface StateOptions<T> {
	/**
	 * Custom equality function for comparing state values.
	 * Defaults to `Object.is` if not provided.
	 */
	equals?: StateEqualityFunction<T>;
	/**
	 * Adjusts candidate state values after construction, `set()`, or `update()` resolves them.
	 * Runs before equality checks, storage, and listener emission.
	 *
	 * Like a state updater, it can return a replacement value or `undefined` to keep the candidate value.
	 */
	fix?: StateFixFunction<T>;
}

/**
 * Protocol interface for extending State with additional methods and properties.
 * Modules can augment this interface to add custom behavior to all State instances.
 * @example
 * declare module "./State" {
 *   interface StateExtensions<T> {
 *     $map<TMapped>(owner: Owner, fn: (val: T) => TMapped): State<TMapped>;
 *   }
 * }
 */
export interface StateExtensions<T> { }

/**
 * A marker interface for module-level State static extensions.
 * Extend this interface to add static methods to the State constructor function.
 */
export interface StateStaticExtensions { }

export namespace State {
	/** Public readonly-looking state surface for derived or internally-owned state values. */
	export interface Readonly<T> extends StateExtensions<T> {
		readonly disposed: boolean;
		readonly value: T;
		/** The state's owners. A state with several stays alive until the last one disposes. */
		readonly owner: OwnerManipulator<this>;
		isMutable (): this is State<T>;
		subscribe (owner: Owner, listener: StateListener<T>): CleanupFunction;
		subscribeImmediate (owner: Owner, listener: StateListener<T>): CleanupFunction;
		subscribeUnbound (listener: StateListener<T>): CleanupFunction;
		subscribeImmediateUnbound (listener: StateListener<T>): CleanupFunction;
	}

	/**
	 * Manages the owners of a state. Owners overlap: the state stays alive while any of them does and disposes with the last.
	 * Subscribing never adds an owner here; a subscriber only becomes the implicit owner of an otherwise ownerless state.
	 * Constant states from {@link State.Readonly} have no owners and ignore these calls.
	 *
	 * @example One state per id, shared by every panel showing it:
	 * ```
	 * const counters = new Map<string, State<number>>();
	 * function counter (id: string, panel: Owner): State<number> {
	 *   let state = counters.get(id);
	 *   if (!state) {
	 *     state = State(0);
	 *     state.onCleanup(() => counters.delete(id));
	 *     counters.set(id, state);
	 *   }
	 *   return state.owner.add(panel);
	 * }
	 * ```
	 * @typeParam HOST The state returned for fluent chaining.
	 */
	export interface OwnerManipulator<HOST> {
		/**
		 * Adds an owner, keeping the state alive at least as long as it. Adding a current owner again does nothing.
		 * An implicit owner is replaced: from then on the state only takes explicit owners, and states that borrowed
		 * the implicit owner from it lose theirs unless it is the owner added.
		 * Owners that own each other in a cycle never dispose each other.
		 * An already disposed owner is reported as uncaught and disposes a state left with no other owner.
		 * Adding the state as its own owner is reported as uncaught and skipped.
		 */
		add (owner: Owner): HOST;
		/**
		 * Removes an owner without disposing the state. A state left with no owner must gain one before the next tick.
		 */
		remove (owner: Owner): HOST;
		/**
		 * Returns one owner, explicit or implicit, or null when there are none. Which one, when several, is not guaranteed.
		 */
		get (): Owner | null;
		/** Returns every current owner. */
		getAll (): Owner[];
	}
}

type MutableStateConstructor = Omit<StateConstructor, "prototype"> & {
	prototype: State<unknown>;
};

/**
 * Constructor type for extending the State class with custom methods.
 * Used with {@link State.extend} to access and modify the State prototype.
 */
export type ExtendableStateClass = MutableStateConstructor & StateStaticExtensions;

/** Queued links of states that share one batching scope, waiting for the next flush. */
/** @internal */
export interface StateGraph {
	/** Queued (`subscribe`) links only. */
	pending: StateLink<unknown>[];
	scheduled: boolean;
	/** Runs first in every flush, before deliveries are snapshotted, for states that commit lazily, like a model's `$x`. This flush delivers what it queues. */
	prepare: (() => void) | null;
	/** Names what kept changing, for the report of flushes that keep scheduling each other. */
	describeLoop: (() => string) | null;
	flushing: boolean;
	/** The running flush scheduled the next one. */
	chainedNext: boolean;
	/** How many flushes in a row were each scheduled by the one before. */
	chain: number;
}

/** Flushes in a row, each scheduled by the last, after which nothing else can have run: a livelock worth reporting. */
const LIVELOCK_FLUSHES = 1000;

/** The graph whose flush is running `prepare`: links queued then are delivered by that flush, so they don't ask for another. */
let preparingGraph: StateGraph | null = null;

/** A state's links in attach order; a detached link leaves `null` in its slot until the array compacts. */
type LinkSlots = Array<StateLink<any> | null>;
const NO_LINKS: Readonly<LinkSlots> = [];

interface StateNotification<T> {
	force: boolean;
	immediateLinks: LinkSlots | null;
	previousValue: T;
	value: T;
}

/** @hidden */
type StateInternalOptions<T> = StateOptions<T> & {
	graph?: StateGraph;
	/** Needs no owner and never takes a subscriber's as its own, for states another object keeps alive, like a collection's aspects. */
	detached?: boolean;
};

const noop: CleanupFunction = () => {
	// Intentionally empty.
};

const ident = <T>(value: T): T => value;

/** Whether `value` can be stored; `undefined` can't, and is reported, leaving the state's value as it was. */
function isDefinedStateValue (value: unknown): boolean {
	if (value !== undefined) {
		return true;
	}

	reportUncaught(new TypeError("State values cannot be undefined."));
	return false;
}

/** @internal */
export function createStateGraph (): StateGraph {
	return {
		chain: 0,
		chainedNext: false,
		describeLoop: null,
		flushing: false,
		pending: [],
		prepare: null,
		scheduled: false,
	};
}

/**
 * Delivers everything queued on the graph now. A throwing listener is reported and the rest are still told.
 * @internal
 */
export function flushGraph (graph: StateGraph): void {
	graph.chain = graph.chainedNext ? graph.chain + 1 : 0;
	graph.chainedNext = false;
	if (graph.chain === LIVELOCK_FLUSHES) {
		reportUncaught(new Error(`kitsui: ${LIVELOCK_FLUSHES} state flushes in a row each scheduled the next, so nothing else can run. ${graph.describeLoop?.() ?? ""}`.trimEnd()));
	}

	graph.flushing = true;
	try {
		deliverGraph(graph);
	} finally {
		graph.flushing = false;
	}
}

function deliverGraph (graph: StateGraph): void {
	graph.scheduled = false;
	const outer = preparingGraph;
	preparingGraph = graph;
	try {
		graph.prepare?.();
	} catch (error) {
		reportUncaught(error);
	} finally {
		preparingGraph = outer;
	}

	const links = graph.pending as QueuedLink<unknown>[];
	if (links.length === 0) {
		return;
	}

	graph.pending = [];

	// Snapshot every delivery before any listener runs; listeners may queue the same links again for the next flush.
	const count = links.length;
	const originals = new Array<unknown>(count);
	const finals = new Array<unknown>(count);
	const deliver = new Array<boolean>(count);
	for (let index = 0; index < count; index++) {
		const link = links[index];
		link.queued = false;
		originals[index] = link.pendingOriginalValue;
		finals[index] = link.pendingFinalValue;
		deliver[index] = link.forcePendingEmit || !link.equals(link.pendingOriginalValue, link.pendingFinalValue);
		link.forcePendingEmit = false;
		link.pendingOriginalValue = undefined;
		link.pendingFinalValue = undefined;
	}

	// One try per flush rather than per link: a throw reports, skips past the failed link and resumes.
	let index = 0;
	while (index < count) {
		try {
			for (; index < count; index++) {
				const link = links[index];
				if (deliver[index] && link.source !== null) {
					link.notify(finals[index], originals[index]);
				}
			}
		} catch (error) {
			reportUncaught(error);
			index++;
		}
	}
}

/** @internal */
export function scheduleGraphFlush (graph: StateGraph): void {
	if (graph.scheduled) {
		return;
	}

	graph.scheduled = true;
	if (graph.flushing) {
		graph.chainedNext = true;
	}
	const flush = () => flushGraph(graph);

	const schedulerRef = globalThis as typeof globalThis & {
		scheduler?: {
			yield?: () => Promise<unknown>;
		};
	};

	if (typeof schedulerRef.scheduler?.yield === "function") {
		void schedulerRef.scheduler.yield().then(flush);
		return;
	}

	queueMicrotask(flush);
}

/**
 * A node in an owner's cleanup list. Subclasses carry their own data instead of closures,
 * so registering cleanup work allocates one object and unregistering is O(1).
 * @internal
 */
export abstract class CleanupLink {
	cleanupOwner: OwnerClass | null = null;
	previousCleanup: CleanupLink | null = null;
	nextCleanup: CleanupLink | null = null;

	/** Runs once when the owner this link is registered on disposes. */
	abstract runCleanup (): void;

	/** Unregisters this link from its owner without running it. */
	releaseCleanup (): void {
		const owner = this.cleanupOwner;
		if (owner) {
			unlinkCleanup(owner, this);
		}
	}
}

class FunctionCleanupLink extends CleanupLink {
	constructor (private readonly cleanupFunction: CleanupFunction) {
		super();
	}

	runCleanup (): void {
		this.cleanupFunction();
	}
}

/** One half of a cleanup registered on two owners: whichever disposes first releases the other half. */
class PairedCleanupLink extends CleanupLink {
	partner: PairedCleanupLink | null = null;

	constructor (private readonly cleanupFunction: CleanupFunction | null) {
		super();
	}

	runCleanup (): void {
		this.partner?.releaseCleanup();
		this.cleanupFunction?.();
	}
}

/**
 * Disposes a target owner when the owner it is registered on disposes.
 * @internal
 */
export class DisposeLink extends CleanupLink {
	constructor (private readonly target: OwnerClass) {
		super();
	}

	runCleanup (): void {
		this.target.dispose();
	}
}

/** One owner of a state, on that owner's cleanup list. A state's owner links chain through `nextOwner`; the state disposes when its last one runs. */
class OwnerLink extends CleanupLink {
	nextOwner: OwnerLink | null = null;

	constructor (private readonly state: StateClass<unknown>) {
		super();
	}

	runCleanup (): void {
		this.state["ownerGone"](this);
	}
}

/**
 * Registers a cleanup link on an owner. If the owner is already disposed, the link runs immediately.
 * @internal
 */
export function linkCleanup (owner: OwnerClass, link: CleanupLink): void {
	const previousOwner = link.cleanupOwner;
	if (previousOwner !== null) {
		unlinkCleanup(previousOwner, link);
	}

	if ((owner["ownerFlags"] & DISPOSED) !== 0) {
		link.runCleanup();
		return;
	}

	link.cleanupOwner = owner;
	const tail = owner["cleanupTail"];
	link.previousCleanup = tail;
	if (tail) {
		tail.nextCleanup = link;
	} else {
		owner["cleanupHead"] = link;
	}
	owner["cleanupTail"] = link;
}

function unlinkCleanup (owner: OwnerClass, link: CleanupLink): void {
	if (link.cleanupOwner !== owner) {
		return;
	}

	// A disposing owner walks its live list from the head, so splicing keeps that walk whole too.
	link.cleanupOwner = null;
	const previous = link.previousCleanup;
	const next = link.nextCleanup;
	if (previous) {
		previous.nextCleanup = next;
	} else {
		owner["cleanupHead"] = next;
	}
	if (next) {
		next.previousCleanup = previous;
	} else {
		owner["cleanupTail"] = previous;
	}
	link.previousCleanup = null;
	link.nextCleanup = null;
}

/** Gives a new owner its fields, for both ways one is constructed: `extends OwnerClass` and `extends Owner`. */
function initOwner (owner: OwnerClass): void {
	owner["abortController"] = null;
	owner["cleanupHead"] = null;
	owner["cleanupTail"] = null;
	owner["ownerFlags"] = 0;
}

/** The booleans of an owner, and of a state on top, packed into one `ownerFlags` word so every owner and state carries one slot for them. */
const DISPOSED = 1;
const DISPOSING = 2;
const IMPLICIT_OWNER = 4;
const IMMUTABLE = 8;
const REQUIRES_EXPLICIT_OWNER = 16;
/** A notification in progress iterates `immediateLinks`; attaching then copies the array instead of growing it. */
const LINKS_SHARED = 32;
const NOTIFYING = 64;

/**
 * Implements the shared disposal lifecycle for owner-aware resources.
 * @group Owner
 */
abstract class OwnerClass {
	declare private abortController: AbortController | null;
	declare private cleanupHead: CleanupLink | null;
	declare private cleanupTail: CleanupLink | null;
	declare private ownerFlags: number;

	/** @hidden */
	constructor () {
		initOwner(this);
	}

	/**
	 * Whether this owner has been disposed.
	 * @readonly
	 */
	get disposed (): boolean {
		return (this.ownerFlags & DISPOSED) !== 0;
	}

	/**
	 * Whether this owner is currently executing its synchronous disposal lifecycle.
	 * This remains true through pre-disposal hooks, cleanup functions, and post-disposal hooks.
	 * @readonly
	 */
	get disposing (): boolean {
		return (this.ownerFlags & DISPOSING) !== 0;
	}

	/**
	 * An abort signal for work scoped to this owner's lifetime.
	 * The signal is created lazily, keeps a stable identity until it aborts, and aborts synchronously when the owner is disposed.
	 * @readonly
	 */
	get signal (): AbortSignal {
		if (this.abortController === null) {
			this.abortController = new AbortController();

			if ((this.ownerFlags & DISPOSED) !== 0) {
				this.abortController.abort();
			}
		}

		return this.abortController.signal;
	}

	/**
	 * Disposes this owner and invokes all registered cleanup functions.
	 * Once disposed, an owner cannot be used again.
	 * Subsequent calls to `dispose()` are no-ops.
	 * A throwing cleanup or disposal hook is reported as uncaught and the rest still run, so disposing never throws.
	 */
	dispose (): void {
		if ((this.ownerFlags & DISPOSED) !== 0) {
			return;
		}

		this.ownerFlags |= DISPOSED | DISPOSING;

		try {
			try {
				this.abortController?.abort();
			} catch (error) {
				reportUncaught(error);
			}

			try {
				this.beforeDispose();
			} catch (error) {
				reportUncaught(error);
			}

			// Taken from the head of the live list each time, so a cleanup moving or releasing a later link can't cut the walk short.
			let link: CleanupLink | null;
			while ((link = this.cleanupHead) !== null) {
				const next = link.nextCleanup;
				this.cleanupHead = next;
				if (next) {
					next.previousCleanup = null;
				} else {
					this.cleanupTail = null;
				}
				link.nextCleanup = null;
				const active = link.cleanupOwner === this;
				link.cleanupOwner = null;
				if (active) {
					try {
						link.runCleanup();
					} catch (error) {
						reportUncaught(error);
					}
				}
			}

			try {
				this.afterDispose();
			} catch (error) {
				reportUncaught(error);
			}
		}
		finally {
			this.ownerFlags &= ~DISPOSING;
		}
	}

	/**
	 * Releases everything bound to this owner, leaving it alive to own more, for objects that are reused after being removed.
	 *
	 * Aborts the current {@link signal}, then runs every cleanup registered so far exactly as disposal would, each once and in order,
	 * reporting each error as uncaught instead of throwing. Disposal hooks don't run and {@link disposed} stays false. A later read of
	 * `signal` gets a fresh one. Cleanups registered while this runs belong to the next release or disposal. Does nothing once disposed.
	 *
	 * Protected because kitsui's own owners, such as components and states, register cleanups on themselves that assume they run once.
	 * A subclass whose lifetime supports reuse can widen it to public.
	 */
	protected release (): void {
		if ((this.ownerFlags & DISPOSED) !== 0) {
			return;
		}

		const controller = this.abortController;
		this.abortController = null;

		const links: CleanupLink[] = [];
		let link = this.cleanupHead;
		this.cleanupHead = null;
		this.cleanupTail = null;
		while (link) {
			links.push(link);
			const next = link.nextCleanup;
			link.previousCleanup = null;
			link.nextCleanup = null;
			link.cleanupOwner = releasingOwner;
			link = next;
		}

		try {
			controller?.abort();
		} catch (error) {
			reportUncaught(error);
		}

		for (const released of links) {
			if (released.cleanupOwner !== releasingOwner) {
				continue;
			}

			released.cleanupOwner = null;
			try {
				released.runCleanup();
			} catch (error) {
				reportUncaught(error);
			}
		}
	}

	/**
	 * Registers a cleanup function to be invoked when this owner is disposed.
	 * If the owner is already disposed, the cleanup function is invoked immediately.
	 * @param cleanupFunction Function to invoke during cleanup.
	 * @returns A function that unregisters the cleanup function. Calling it prevents the cleanup function from being invoked later.
	 */
	onCleanup (cleanupFunction: CleanupFunction): CleanupFunction;
	/**
	 * Registers a cleanup function to be invoked when this owner is disposed, while binding the registration to another owner.
	 * If the registration owner is disposed first, the cleanup function is unregistered without being invoked.
	 * @param owner Owner that manages the cleanup registration lifetime.
	 * @param cleanupFunction Function to invoke during cleanup.
	 * @returns A function that unregisters the cleanup function from both owners.
	 */
	onCleanup (owner: Owner, cleanupFunction: CleanupFunction): CleanupFunction;
	onCleanup (ownerOrCleanupFunction: Owner | CleanupFunction, maybeCleanupFunction?: CleanupFunction): CleanupFunction {
		if (!(ownerOrCleanupFunction instanceof OwnerClass) || ownerOrCleanupFunction === this) {
			const cleanupFunction = ownerOrCleanupFunction instanceof OwnerClass
				? maybeCleanupFunction as CleanupFunction
				: ownerOrCleanupFunction;
			if ((this.ownerFlags & DISPOSED) !== 0) {
				cleanupFunction();
				return noop;
			}

			const link = new FunctionCleanupLink(cleanupFunction);
			linkCleanup(this, link);
			return () => link.releaseCleanup();
		}

		const owner = ownerOrCleanupFunction;
		if (owner.disposed) {
			return noop;
		}

		const cleanupFunction = maybeCleanupFunction as CleanupFunction;
		if ((this.ownerFlags & DISPOSED) !== 0) {
			cleanupFunction();
			return noop;
		}

		const runLink = new PairedCleanupLink(cleanupFunction);
		const releaseLink = new PairedCleanupLink(null);
		runLink.partner = releaseLink;
		releaseLink.partner = runLink;
		linkCleanup(this, runLink);
		linkCleanup(owner, releaseLink);

		return () => {
			runLink.releaseCleanup();
			releaseLink.releaseCleanup();
		};
	}

	/**
	 * Hook invoked before cleanup functions run during disposal.
	 * Subclasses may override to perform custom pre-disposal logic.
	 * @protected
	 */
	protected beforeDispose (): void {
		// Subclasses may override.
	}

	/**
	 * Hook invoked after all cleanup functions have run during disposal.
	 * Subclasses may override to perform custom post-disposal logic.
	 * @protected
	 */
	protected afterDispose (): void {
		// Subclasses may override.
	}
}

/**
 * Stands in as the owner of links a release has detached. Being disposed, unlinking from it only marks the link inactive,
 * so a cleanup releasing another link mid-release can't touch the owner's new list. Re-registering elsewhere also takes a link off the release.
 */
const releasingOwner = new (class extends OwnerClass { })();
releasingOwner["ownerFlags"] = DISPOSED;

/**
 * A disposable lifetime for a living scope and its owner-aware resources.
 * @group Owner
 */
export type Owner = OwnerClass;

/** @group Owner */
type OwnerConstructor = (abstract new () => Owner) & {
	(): Owner;
	prototype: Owner;
};

/**
 * Creates an owner for a living scope that does not have an owning {@link Component}.
 *
 * Pass the owner to {@link State} and other owner-aware APIs so the resources in the
 * scope share one lifetime. Dispose the owner when the scope ends.
 *
 * Integration libraries can accept an owner and use {@link Owner.onCleanup} to bind
 * external teardown to the same scope. Application code usually only passes the
 * owner to the integration.
 *
 * @returns A new owner for the scope.
 *
 * @example
 * ```
 * const session = Owner();
 * const status = State(session, "connecting");
 * const label = status.$map(session, value => `Status: ${value}`);
 *
 * label.subscribe(session, value => {
 *   console.log(value);
 * });
 *
 * session.dispose();
 * ```
 *
 * @group Owner
 */
// A plain function, not a class, so `Owner()` stays callable; `super()` from `class X extends Owner` fills in the object V8 allocated
// for X. Subclasses' static chains hold only plain functions, so `instanceof` against them is cached like any class's.
export const Owner = function Owner (this: OwnerClass | undefined): OwnerClass | void {
	if (new.target === undefined) {
		return new (Owner as unknown as new () => OwnerClass)();
	}
	initOwner(this!);
} as unknown as OwnerConstructor;

Owner.prototype = OwnerClass.prototype;
Object.setPrototypeOf(Owner, OwnerClass);

/**
 * Whether a value is an owner. Prefer this over `instanceof Owner` in hot paths.
 * @internal
 */
export function isOwner (value: unknown): value is Owner {
	return value instanceof OwnerClass;
}

let pushlessEpochValue = 0;

/**
 * Moves whenever a state may have started or stopped being `_pushless` with no notification saying so, like a lazy forward picking
 * or a model host's pull links changing. Readers that remember a state's `_pushless` trust it only within one epoch.
 * @internal
 */
export function pushlessEpoch (): number {
	return pushlessEpochValue;
}

/** @internal */
export function pushlessMoved (): void {
	pushlessEpochValue++;
}

const orphanedStateErrorMessage = "States must have an owner before the next tick. States shared by several owners need each one added with `state.owner.add(owner)`.";

/**
 * A subscription of one listener-like target to a state's changes.
 * Immediate links are notified synchronously on every change; queued links are batched per state graph.
 * A link is also a cleanup link, so the owner that bounds the subscription can release it without a closure.
 * @internal
 */
export abstract class StateLink<T> extends CleanupLink {
	source: StateClass<T> | null = null;
	/** Where this sits in its source's link array, so detaching clears the slot instead of searching. */
	slot = -1;

	/** Whether this hears every change during the write, rather than once per flush with the first and last value. Only `subscribe` queues. */
	get immediate (): boolean {
		return true;
	}

	/** Receives a change from the source state. */
	abstract notify (value: T, previousValue: T): void;

	/**
	 * The source's value already changed, but its listeners hear later: a lazy state was written, so `notify` waits for the flush.
	 * Lazy readers mark themselves stale here to stay exact mid-tick; everything else waits for `notify`.
	 */
	invalidate (): void {
		// Most links wait for notify.
	}

	/** Whether this link only reads lazily, through `invalidate`, rather than listening; lazy links don't make their source observed. */
	get lazy (): boolean {
		return false;
	}

	/** Whether this is a subscriber's own listener, rather than another state following this one. */
	get isListener (): boolean {
		return false;
	}

	/** The source was disposed. The link is already detached from it and from its owner, and never hears from it again. */
	sourceDisposed (): void {
		// Most links have nothing left to do.
	}

	runCleanup (): void {
		this.unsubscribe();
	}

	/** Stops receiving changes and releases the owner registration. Idempotent. */
	unsubscribe (): void {
		const source = this.source;
		this.source = null;
		if (source) {
			detachLink(source, this);
		}
		this.releaseCleanup();
	}
}

class ListenerLink<T> extends StateLink<T> {
	constructor (private readonly listener: StateListener<T>) {
		super();
	}

	notify (value: T, previousValue: T): void {
		this.listener(value, previousValue);
	}

	get isListener (): boolean {
		return true;
	}
}

/** A `subscribe` listener: its source's graph delivers the first and last value of each flush, so only it carries what's pending. */
class QueuedLink<T> extends ListenerLink<T> {
	queued = false;
	forcePendingEmit = false;
	pendingOriginalValue: T | undefined = undefined;
	pendingFinalValue: T | undefined = undefined;
	equals: StateEqualityFunction<T> = Object.is;

	get immediate (): boolean {
		return false;
	}
}

/**
 * Attaches a link with no owner and no implicit-owner effect; the caller owns its lifetime and calls `unsubscribe`.
 * @internal
 */
export function attachLink<T> (state: StateClass<T>, link: StateLink<T>): void {
	link.source = state;
	if (link.immediate) {
		if (!link.lazy) {
			state["eagerLinks"]++;
		}
		const links = state["immediateLinks"];
		if (links === null) {
			link.slot = 0;
			state["immediateLinks"] = [link];
		} else {
			link.slot = links.length;
			if ((state["ownerFlags"] & LINKS_SHARED) !== 0) {
				state["immediateLinks"] = [...links, link];
				state["ownerFlags"] &= ~LINKS_SHARED;
			} else {
				links.push(link);
			}
		}
	} else {
		(link as QueuedLink<T>).equals = state["equalityFunction"];
		const links = state["queuedLinks"];
		if (links === null) {
			link.slot = 0;
			state["queuedLinks"] = [link];
		} else {
			link.slot = links.length;
			links.push(link);
		}
	}
	state["linksChanged"]();
}

/**
 * Clears `link`'s slot, `holes` counting the cleared slots with this one. Keeps the array, so a delivery walking it stays in order, until
 * holes outnumber links: then the rest move to a new array, which a delivery still walking the old one never sees. `null` once empty.
 */
function clearSlot (links: LinkSlots, link: StateLink<any>, holes: number): LinkSlots | null {
	if (holes === links.length) {
		return null;
	}

	if (holes * 2 <= links.length) {
		links[link.slot] = null;
		return links;
	}

	const kept: LinkSlots = [];
	for (let index = 0; index < links.length; index++) {
		const candidate = links[index];
		if (candidate !== null && candidate !== link) {
			candidate.slot = kept.length;
			kept.push(candidate);
		}
	}
	return kept;
}

/**
 * Detaches a link from its state without releasing its owner registration, so it can attach elsewhere.
 * @internal
 */
export function detachLink<T> (state: StateClass<T>, link: StateLink<T>): void {
	if (link.immediate) {
		const links = state["immediateLinks"];
		if (links !== null && links[link.slot] === link) {
			if (!link.lazy) {
				state["eagerLinks"]--;
			}
			const holes = state["immediateHoles"] + 1;
			const kept = clearSlot(links, link, holes);
			state["immediateLinks"] = kept;
			if (kept === links) {
				state["immediateHoles"] = holes;
			} else {
				state["immediateHoles"] = 0;
				state["ownerFlags"] &= ~LINKS_SHARED;
			}
		}
	} else {
		// A queued link may still sit in the graph's pending list; the flush skips it once its source is cleared.
		const links = state["queuedLinks"];
		if (links !== null && links[link.slot] === link) {
			const holes = state["queuedHoles"] + 1;
			const kept = clearSlot(links, link, holes);
			state["queuedLinks"] = kept;
			state["queuedHoles"] = kept === links ? holes : 0;
		}
	}
	state["linksChanged"]();
}

/** @group State */
class StateClass<T> extends OwnerClass {
	private ownerLinks: OwnerLink | null = null;
	private implicitOwnerDependents: Set<StateClass<unknown>> | null = null;
	private currentValue: T;
	// Members that accept T are typed `any` so State<T> stays covariant (a State<string> is usable as a State<string | null>).
	private equalityFunction: StateEqualityFunction<any>;
	private readonly fixFunction: StateFixFunction<any>;
	private graph: StateGraph | null;
	private immediateLinks: LinkSlots | null = null;
	private immediateHoles = 0;
	/** Immediate links that aren't lazy readers, so `linksChanged` can tell eager from lazy linking without a scan. */
	private eagerLinks = 0;
	private queuedLinks: LinkSlots | null = null;
	private queuedHoles = 0;
	private pendingNotifications: StateNotification<any>[] | null = null;
	/** Counts commits, forced ones included, so readers can tell an in-place `update()` from no change. */
	private changes = 0;

	constructor (owner: Owner | null, initialValue: T, options: StateInternalOptions<T> = {}, requiresOwner = true) {
		super();
		if (!isDefinedStateValue(initialValue)) {
			initialValue = null as T;
		}
		this.fixFunction = options.fix ?? ident;
		this.currentValue = fixStateValue(this.fixFunction, initialValue);
		this.equalityFunction = options.equals ?? Object.is;
		this.graph = options.graph ?? null;

		if (owner) {
			this["ownerFlags"] |= REQUIRES_EXPLICIT_OWNER;
			this.linkOwner(owner);
		}
		else if (options.detached) {
			this["ownerFlags"] |= REQUIRES_EXPLICIT_OWNER;
		}
		else if (requiresOwner) {
			this.refreshOrphanCheck();
		}
	}

	/**
	 * Lazily creates and memoizes the manipulator for this state's owners.
	 */
	get owner (): State.OwnerManipulator<this> {
		let manipulator = ownerManipulators.get(this) as State.OwnerManipulator<this> | undefined;
		if (manipulator === undefined) {
			manipulator = new StateOwnerManipulator(this);
			ownerManipulators.set(this, manipulator);
		}

		return manipulator;
	}

	/**
	 * The current state value. Changes to this value trigger listeners.
	 */
	get value (): T {
		return this.currentValue;
	}

	/**
	 * Whether the public state reference can be safely treated as mutable.
	 */
	isMutable (): this is State<T> {
		return (this["ownerFlags"] & IMMUTABLE) === 0;
	}

	/**
	 * Returns the internal state graph used for batching queued listeners.
	 * This is typically used internally by extensions and should not be accessed directly.
	 * @internal
	 */
	getGraph (): StateGraph {
		return this.graph ??= createStateGraph();
	}

	/**
	 * Updates the state to a new value.
	 * If the new value is equal to the current value (by the equality function),
	 * the value is unchanged and no listeners are invoked.
	 * Immediate listeners are invoked synchronously; queued listeners are batched and called asynchronously.
	 * @param nextValue The new value for this state.
	 * A disposed state ignores the write, reporting it as uncaught.
	 * @returns The new state value.
	 */
	set (nextValue: T): T {
		if (this.rejectDisposed()) {
			return this.currentValue;
		}

		if (!isDefinedStateValue(nextValue)) {
			return this.currentValue;
		}

		const fixedValue = fixStateValue(this.fixFunction, nextValue);

		if (this.equalityFunction(this.currentValue, fixedValue)) {
			return this.currentValue;
		}

		return this.commit(fixedValue, false);
	}

	private commit (nextValue: T, force: boolean): T {
		const previousValue = this.currentValue;
		this.currentValue = nextValue;
		this.changes++;
		const immediateLinks = this.immediateLinks;

		if ((this["ownerFlags"] & NOTIFYING) !== 0) {
			if (immediateLinks !== null) {
				this["ownerFlags"] |= LINKS_SHARED;
			}
			(this.pendingNotifications ??= []).push({ force, immediateLinks, previousValue, value: nextValue });
			return this.currentValue;
		}

		if (immediateLinks === null && this.queuedLinks === null) {
			return this.currentValue;
		}

		this["ownerFlags"] |= immediateLinks !== null ? NOTIFYING | LINKS_SHARED : NOTIFYING;

		try {
			this.deliver(immediateLinks, force, previousValue, nextValue);

			let notifications = this.pendingNotifications;
			while (notifications !== null) {
				this.pendingNotifications = null;
				for (const notification of notifications) {
					this.deliver(notification.immediateLinks, notification.force, notification.previousValue, notification.value);
				}
				notifications = this.pendingNotifications;
			}
		} finally {
			this["ownerFlags"] &= ~(NOTIFYING | LINKS_SHARED);
			this.pendingNotifications = null;
		}

		return this.currentValue;
	}

	private deliver (immediateLinks: LinkSlots | null, force: boolean, previousValue: T, value: T): void {
		if (immediateLinks !== null) {
			// A throwing listener is reported and the rest still hear; one try per delivery, resumed past the failed link.
			const count = immediateLinks.length;
			let index = 0;
			while (index < count) {
				try {
					for (; index < count; index++) {
						const link = immediateLinks[index];
						if (link !== null && link.source === this) {
							link.notify(value, previousValue);
						}
					}
				} catch (error) {
					reportUncaught(error);
					index++;
				}
			}
		}

		const queuedLinks = this.queuedLinks;
		if (queuedLinks === null) {
			return;
		}

		const graph = this.getGraph();
		for (const slot of queuedLinks) {
			if (slot === null) {
				continue;
			}
			const link = slot as QueuedLink<T>;
			if (!link.queued) {
				link.queued = true;
				link.forcePendingEmit = force;
				link.pendingOriginalValue = previousValue;
				link.pendingFinalValue = value;
				link.equals = this.equalityFunction;
				graph.pending.push(link as StateLink<unknown>);
				if (graph !== preparingGraph) {
					scheduleGraphFlush(graph);
				}
				continue;
			}

			link.forcePendingEmit ||= force;
			link.pendingFinalValue = value;
		}
	}

	/**
	 * Increases whenever the value may have changed, even in place. Derived states compare it to tell whether to recompute.
	 * @internal
	 */
	get _changes (): number {
		return this.changes;
	}

	/**
	 * Whether the value can change with nothing notifying, like a model derived with checks: readers that cache must read it again.
	 * @internal
	 */
	get _pushless (): boolean {
		return false;
	}

	/**
	 * The model field this state reads and writes, as a `$x` does, or null.
	 * @internal
	 */
	get _field (): { readonly host: object; readonly key: string } | null {
		return null;
	}

	/**
	 * Checks and fixes a value the way `set` would, without storing it.
	 * @internal
	 */
	_prepare (value: T): T {
		return isDefinedStateValue(value) ? fixStateValue(this.fixFunction, value) : this.currentValue;
	}

	/**
	 * Replaces the internal state value without checking disposal or notifying listeners.
	 * This is intended for silent state resets during disposal and cleanup flows.
	 * @param nextValue The new value for this state.
	 * @returns The stored state value.
	 */
	clear (nextValue: T): T {
		if (isDefinedStateValue(nextValue)) {
			this.currentValue = nextValue;
		}
		return this.currentValue;
	}

	/**
	 * Updates the state by applying a function to the current value.
	 * Returning `undefined` keeps the current value, which is still passed through `fix()` and emitted to listeners.
	 * Unlike {@link set}, `update` always notifies listeners, even when the effective value is unchanged.
	 * @param updater Function that transforms the current value to a new value.
	 * A disposed state skips the updater, reporting the update as uncaught.
	 * @returns The stored state value after the update.
	 */
	update (updater: StateUpdater<T>): T {
		if (this.rejectDisposed()) {
			return this.currentValue;
		}

		const nextValue = updater(this.currentValue);
		return this.commit(fixStateValue(this.fixFunction, nextValue === undefined ? this.currentValue : nextValue), true);
	}

	/**
	 * Sets a new equality function for comparing state values.
	 * This affects all subsequent calls to `set()` but does not re-evaluate existing listeners.
	 * @param equals Custom equality function.
	 * @returns This state instance for method chaining.
	 */
	setEquality (equals: StateEqualityFunction<T>): this {
		if (this.rejectDisposed()) {
			return this;
		}

		this.equalityFunction = equals;
		return this;
	}

	/**
	 * Subscribes to synchronous state changes without binding to an owner.
	 * The listener is invoked immediately (synchronously) whenever the state value changes.
	 * Use this for quick derivations and computed values. If the state is disposed, returns a no-op unsubscribe function.
	 * @param listener Function called with (newValue, previousValue) on each change.
	 * @returns Function to unsubscribe the listener.
	 */
	subscribeImmediateUnbound (listener: StateListener<T>): CleanupFunction {
		if (this.disposed) {
			return noop;
		}

		const link = new ListenerLink(listener);
		attachLink(this, link);
		return () => link.unsubscribe();
	}

	/**
	 * Subscribes to asynchronous state changes without binding to an owner.
	 * Listeners are batched and invoked together in microtasks, receiving only the original and final values.
	 * Multiple state changes between listener invocations are coalesced.
	 * Use this for side effects that can tolerate slight delays. If the state is disposed, returns a no-op unsubscribe function.
	 * @param listener Function called with (finalValue, originalValue) after batched changes.
	 * @returns Function to unsubscribe the listener.
	 */
	subscribeUnbound (listener: StateListener<T>): CleanupFunction {
		if (this.disposed) {
			return noop;
		}

		const link = new QueuedLink(listener);
		attachLink(this, link);
		return () => link.unsubscribe();
	}

	/**
	 * Subscribes to synchronous state changes with automatic cleanup via an owner.
	 * The listener is invoked immediately (synchronously) whenever the state value changes.
	 * The subscription is automatically cleaned up when the owner is disposed.
	 * @param owner The owner that will manage the subscription lifecycle.
	 * @param listener Function called with (newValue, previousValue) on each change.
	 * @returns Function to unsubscribe (also triggered automatically when owner is disposed).
	 */
	subscribeImmediate (owner: Owner, listener: StateListener<T>): CleanupFunction {
		const link = new ListenerLink(listener);
		this._link(owner, link);
		return () => link.unsubscribe();
	}

	/**
	 * Subscribes to asynchronous state changes with automatic cleanup via an owner.
	 * Listeners are batched and invoked together in microtasks, receiving only the original and final values.
	 * The subscription is automatically cleaned up when the owner is disposed.
	 * @param owner The owner that will manage the subscription lifecycle.
	 * @param listener Function called with (finalValue, originalValue) after batched changes.
	 * @returns Function to unsubscribe (also triggered automatically when owner is disposed).
	 */
	subscribe (owner: Owner, listener: StateListener<T>): CleanupFunction {
		const link = new QueuedLink(listener);
		this._link(owner, link);
		return () => link.unsubscribe();
	}

	/**
	 * Attaches a subscription link bounded by an owner, with the same ownership effects as `subscribe`.
	 * @internal
	 */
	_link (owner: Owner, link: StateLink<any>): void {
		this.setImplicitOwnerCandidate(owner);
		if (!this.disposed) {
			attachLink(this, link);
		}
		linkCleanup(owner, link);
	}

	/** @internal */
	_registerImplicitOwnerDependent (dependent: State.Readonly<unknown>): CleanupFunction {
		const dependentState = dependent as StateClass<unknown>;

		// An explicitly owned state never takes an implicit owner, so it never has one to pass on.
		if (this.disposed || dependentState.disposed || !this.canTakeImplicitOwner()) {
			return noop;
		}

		(this.implicitOwnerDependents ??= new Set()).add(dependentState);

		const implicitOwner = (this["ownerFlags"] & IMPLICIT_OWNER) !== 0 ? this.ownerOf(this.ownerLinks) : null;
		if (implicitOwner !== null) {
			dependentState.setImplicitOwnerCandidate(implicitOwner);
		}

		return () => {
			this.implicitOwnerDependents?.delete(dependentState);
		};
	}

	/** Runs after a link attaches or detaches, for states whose own links decide what they link to. */
	protected linksChanged (): void {
		// Most states don't care.
	}

	protected beforeDispose (): void {
		cancelNextTickCheck(this);
		let ownerLink = this.ownerLinks;
		this.ownerLinks = null;
		while (ownerLink !== null) {
			const next = ownerLink.nextOwner;
			ownerLink.nextOwner = null;
			ownerLink.releaseCleanup();
			ownerLink = next;
		}

		const immediateLinks = this.immediateLinks;
		const queuedLinks = this.queuedLinks;
		this.immediateLinks = null;
		this.queuedLinks = null;
		this.immediateHoles = 0;
		this.queuedHoles = 0;
		this.eagerLinks = 0;
		this.implicitOwnerDependents = null;

		for (const link of immediateLinks ?? NO_LINKS) {
			if (link !== null) {
				link.source = null;
				link.releaseCleanup();
			}
		}
		for (const link of queuedLinks ?? NO_LINKS) {
			if (link !== null) {
				link.source = null;
				link.releaseCleanup();
			}
		}

		// Told only once every link is detached, so whatever a link does in response sees this state fully gone.
		for (const link of immediateLinks ?? NO_LINKS) {
			link?.sourceDisposed();
		}
		for (const link of queuedLinks ?? NO_LINKS) {
			link?.sourceDisposed();
		}
	}

	private static checkOrphan (state: StateClass<unknown>): void {
		if (state.disposed || state.ownerLinks !== null) {
			return;
		}

		throw new OrphanError(state, orphanedStateErrorMessage);
	}

	private refreshOrphanCheck (): void {
		if (this.disposed || this.ownerLinks !== null) {
			cancelNextTickCheck(this);
			return;
		}

		scheduleOrphanCheck(this as StateClass<unknown>, StateClass.checkOrphan);
	}

	/** The owner a link is registered on, or null while a release has it detached. */
	private ownerOf (link: OwnerLink | null): Owner | null {
		const owner = link?.cleanupOwner ?? null;
		return owner === releasingOwner ? null : owner;
	}

	private findOwnerLink (owner: Owner): OwnerLink | null {
		for (let link = this.ownerLinks; link !== null; link = link.nextOwner) {
			if (link.cleanupOwner === owner) {
				return link;
			}
		}

		return null;
	}

	private linkOwner (owner: Owner): void {
		const link = new OwnerLink(this as StateClass<unknown>);
		link.nextOwner = this.ownerLinks;
		this.ownerLinks = link;
		linkCleanup(owner, link);
	}

	/** Takes a link out of the owner chain, leaving its cleanup registration to the caller. Returns whether it was in the chain. */
	private unlinkOwner (link: OwnerLink): boolean {
		let previous: OwnerLink | null = null;
		for (let current = this.ownerLinks; current !== null; previous = current, current = current.nextOwner) {
			if (current !== link) {
				continue;
			}

			if (previous === null) {
				this.ownerLinks = current.nextOwner;
			} else {
				previous.nextOwner = current.nextOwner;
			}
			current.nextOwner = null;
			return true;
		}

		return false;
	}

	/** Called by an owner link when its owner disposes or releases it. */
	private ownerGone (link: OwnerLink): void {
		if (this.unlinkOwner(link) && this.ownerLinks === null) {
			this.dispose();
		}
	}

	/** Drops the implicit owner, after which only explicit owners can own this state. */
	private dropImplicitOwner (): void {
		const link = this.ownerLinks;
		if (link !== null) {
			this.unlinkOwner(link);
			link.releaseCleanup();
		}
		this["ownerFlags"] = (this["ownerFlags"] & ~IMPLICIT_OWNER) | REQUIRES_EXPLICIT_OWNER;
	}

	private addOwner (owner: Owner): void {
		if (owner === this) {
			reportUncaught(new Error("A state cannot own itself."));
			return;
		}

		if ((this["ownerFlags"] & IMMUTABLE) !== 0 || this.rejectDisposed()) {
			return;
		}

		if (rejectDisposed(owner, "Disposed owners cannot own a state.")) {
			if (this.ownerLinks === null) {
				this.dispose();
			}
			return;
		}

		if ((this["ownerFlags"] & IMPLICIT_OWNER) !== 0) {
			this.dropImplicitOwner();
			this.linkOwner(owner);
			this.notifyImplicitOwnerDependents(owner);
			return;
		}

		if (this.findOwnerLink(owner) !== null) {
			return;
		}

		this["ownerFlags"] |= REQUIRES_EXPLICIT_OWNER;
		this.linkOwner(owner);
		cancelNextTickCheck(this);
	}

	private removeOwner (owner: Owner): void {
		if (this.rejectDisposed()) {
			return;
		}

		const link = this.findOwnerLink(owner);
		if (link === null) {
			return;
		}

		if ((this["ownerFlags"] & IMPLICIT_OWNER) !== 0) {
			this.dropImplicitOwner();
		} else {
			this.unlinkOwner(link);
			link.releaseCleanup();
		}
		this.refreshOrphanCheck();
	}

	/** Whether a subscriber's owner can still become, or replace, this state's owner. Once false, it stays false. */
	private canTakeImplicitOwner (): boolean {
		const flags = this["ownerFlags"];
		return (flags & REQUIRES_EXPLICIT_OWNER) === 0 && (this.ownerLinks === null || (flags & IMPLICIT_OWNER) !== 0);
	}

	private setImplicitOwnerCandidate (candidate: Owner): void {
		if (candidate instanceof StateClass || !this.canTakeImplicitOwner() || this.ownerOf(this.ownerLinks) === candidate) {
			return;
		}

		if ((this["ownerFlags"] & IMPLICIT_OWNER) !== 0) {
			this.dropImplicitOwner();
			this.refreshOrphanCheck();
			this.notifyImplicitOwnerDependents(candidate);
			return;
		}

		this["ownerFlags"] |= IMPLICIT_OWNER;
		this.linkOwner(candidate);
		cancelNextTickCheck(this);
		this.notifyImplicitOwnerDependents(candidate);
	}

	private notifyImplicitOwnerDependents (candidate: Owner): void {
		if (this.implicitOwnerDependents === null) {
			return;
		}

		for (const dependent of this.implicitOwnerDependents) {
			dependent.setImplicitOwnerCandidate(candidate);
		}
	}

	private rejectDisposed (): boolean {
		return rejectDisposed(this, "Disposed states cannot be modified.");
	}
}

function fixStateValue<T> (fix: StateFixFunction<T>, value: T): T {
	return fix(value) ?? value;
}

interface StateClass<T> extends State.Readonly<T>, StateExtensions<T> { }

/** Memoizes `state.owner` outside the state, so the many states never asked for it carry no slot for it. Each value's host is its key. */
const ownerManipulators = new WeakMap<StateClass<unknown>, object>();

class StateOwnerManipulator<HOST extends StateClass<unknown>> implements State.OwnerManipulator<HOST> {
	constructor (private readonly state: HOST) { }

	add (owner: Owner): HOST {
		this.state["addOwner"](owner);
		return this.state;
	}

	remove (owner: Owner): HOST {
		this.state["removeOwner"](owner);
		return this.state;
	}

	get (): Owner | null {
		return this.getAll()[0] ?? null;
	}

	getAll (): Owner[] {
		const owners: Owner[] = [];
		for (let link = this.state["ownerLinks"]; link !== null; link = link.nextOwner) {
			const owner = this.state["ownerOf"](link);
			if (owner !== null) {
				owners.push(owner);
			}
		}

		return owners;
	}
}

/** A state with a fixed value: updates are ignored, and it needs no owner, so it never takes a subscriber's as its own. */
class ReadonlyStateClass<T> extends StateClass<T> {
	constructor (value: T) {
		super(null, value, {}, false);
		this["ownerFlags"] |= IMMUTABLE | REQUIRES_EXPLICIT_OWNER;
	}

	override set (nextValue: T): T {
		return nextValue;
	}

	override update (): T {
		return this.value;
	}

	override clear (): T {
		return this.value;
	}
}

/**
 * Reactive state container that notifies listeners when the value changes.
 * State instances are always owned by an {@link Owner} and are disposed when the owner is disposed.
 * A state can have several owners through {@link State.OwnerManipulator | `state.owner`}, and then disposes with the last of them.
 *
 * @example Creating and subscribing to state:
 * ```
 * const owner = new MyOwner();
 * const count = State(owner, 0);
 *
 * // Immediate listener invoked synchronously
 * count.subscribeImmediate(owner, (value, previous) => {
 *   console.log(`Count changed from ${previous} to ${value}`);
 * });
 *
 * count.set(1); // Logs: "Count changed from 0 to 1"
 * ```
 *
 * @example Using state updates and custom equality:
 * ```
 * const items = State(owner, [], {
 *   equals: (a, b) => JSON.stringify(a) === JSON.stringify(b)
 * });
 *
 * items.update(current => [...current, newItem]);
 * ```
 */
/** @group State */
export type State<T> = StateClass<T>;

/** @group State */
type StateConstructor = {
	<T> (owner: Owner, initialValue: RejectUndefined<T>, options?: StateOptions<WidenStateValue<T>>): State<WidenStateValue<T>>;
	new <T>(owner: Owner, initialValue: RejectUndefined<T>, options?: StateOptions<WidenStateValue<T>>): State<WidenStateValue<T>>;
	<T> (initialValue: RejectUndefined<T>, options?: StateOptions<WidenStateValue<T>>): State<WidenStateValue<T>>;
	new <T>(initialValue: RejectUndefined<T>, options?: StateOptions<WidenStateValue<T>>): State<WidenStateValue<T>>;
	prototype: State.Readonly<unknown>;
	/**
	 * Returns the underlying State class for prototype extension.
	 * This allows modules to add custom methods and properties to all State instances.
	 *
	 * @returns The ExtendableStateClass constructor, whose prototype can be modified.
	 *
	 * @example
	 * ```
	 * const StateClass = State.extend<number>();
	 * StateClass.prototype.double = function() {
	 *   return this.value * 2;
	 * };
	 *
	 * const num = State(owner, 5);
	 * num.double(); // 10
	 * ```
	 */
	extend<T = unknown> (): ExtendableStateClass;
	/**
	 * Creates a new State instance that can never change.
	 * The returned state has a fixed value and ignores all updates.
	 * It is not associated with any owner and does not require disposal.
	 * @param value The fixed value for the readonly state.
	 * @returns A new readonly state instance with the specified value.
	 */
	Readonly<T> (value: RejectUndefined<T>): State.Readonly<WidenStateValue<T>>;
}

/**
 * Creates a reactive state container with an initial value.
 *
 * When called with an owner, the state is automatically disposed when the owner is disposed.
 *
 * When called without an owner, the state must gain an owner before the next tick.
 * If the ownerless state is subscribed to by a non-State owner (e.g., a Component),
 * that owner becomes the implicit owner. If a different non-State owner later subscribes,
 * the implicit owner is cleared and an explicit owner is required.
 * To share a state between owners, add each one with `state.owner.add(owner)`.
 *
 * @param owner The owner responsible for disposing the state.
 * @param initialValue The initial state value.
 * @param options Configuration options.
 * @returns A new state instance.
 *
 * @example
 * ```
 * const counter = State(owner, 0);
 * console.log(counter.value); // 0
 * counter.set(1);
 * console.log(counter.value); // 1
 * ```
 *
 * @example Ownerless state with implicit owner:
 * ```
 * const count = State(0);
 * // count must gain an owner before the next tick.
 * Component("div").use(count, (value, component) => {
 *   // The component is now count's implicit owner.
 * });
 * ```
 * @group State
 */
export const State = function State<T> (ownerOrValue: Owner | T, valueOrOptions?: T | StateOptions<T>, options?: StateOptions<T>): State<T> {
	if (ownerOrValue instanceof OwnerClass && arguments.length >= 2) {
		return new StateClass(ownerOrValue, valueOrOptions as T, (options ?? {}) as StateInternalOptions<T>);
	}

	return new StateClass(null, ownerOrValue as T, ((arguments.length >= 2 ? valueOrOptions : undefined) ?? {}) as StateInternalOptions<T>);
} as unknown as StateConstructor & StateStaticExtensions;

State.prototype = StateClass.prototype;

/**
 * Returns the underlying State class for prototype extension.
 * This allows modules to add custom methods and properties to all State instances.
 *
 * @returns The ExtendableStateClass constructor, whose prototype can be modified.
 *
 * @example
 * ```
 * const StateClass = State.extend<number>();
 * StateClass.prototype.double = function() {
 *   return this.value * 2;
 * };
 *
 * const num = State(owner, 5);
 * num.double(); // 10
 * ```
 */
State.extend = function extend (): ExtendableStateClass {
	return StateClass as unknown as ExtendableStateClass;
};

/**
 * Creates a new State instance that can never change.
 * The returned state has a fixed value and ignores all updates.
 * It is not associated with any owner and does not require disposal.
 * @param value The fixed value for the readonly state.
 * @returns A new readonly state instance with the specified value.
 */
State.Readonly = function Readonly<T> (value: RejectUndefined<T>): State.Readonly<WidenStateValue<T>> {
	return new ReadonlyStateClass(value as WidenStateValue<T>) as State.Readonly<WidenStateValue<T>>;
};

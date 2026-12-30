import { ComputedState } from "../DerivedState";
import { reportUncaught } from "../../utility/reportUncaught";
import { DisposeLink, isOwner, linkCleanup, Owner, State, type StateOptions } from "../State";

type Nullish = null;
type ComparableValue<T> = T | State.Readonly<T>;

/** Maps a source state value, and optionally its previous value, into a derived value. */
export type Mapper<T, TMapped> = (value: T, oldValue?: T) => TMapped;

/** The canonical immutable value used while an asynchronous mapping is pending. */
export const AsyncPending = Object.freeze({
	type: "pending",
} as const);

/** The canonical pending value type. */
export type AsyncPending = typeof AsyncPending;

/** A successfully resolved asynchronous mapping value. */
export interface AsyncResolved<T> {
	readonly type: "resolved";
	readonly value: T;
}

/** A rejected asynchronous mapping value. */
export interface AsyncRejected<E> {
	readonly type: "rejected";
	readonly error: E;
}

/** The pending, resolved, or rejected result of the latest asynchronous mapping. */
export type AsyncResult<T, E> = AsyncPending | AsyncResolved<T> | AsyncRejected<E>;

/** A resolved or rejected asynchronous mapping result. */
export type AsyncSettled<T, E> = AsyncResolved<T> | AsyncRejected<E>;

/** A readonly latest-only asynchronous mapping State. */
export interface AsyncState<T, E> extends State.Readonly<AsyncResult<T, E>> {
	/**
	 * The latest accepted resolved or rejected result, or `null` before the first settlement.
	 * Starting a newer evaluation does not clear this State.
	 */
	readonly $lastSettled: State.Readonly<AsyncSettled<T, E> | null>;
}

/** A mapped state that can be manually recomputed when external mapping inputs change. */
export interface RecomputableState<T> extends State.Readonly<T> {
	/**
	 * Recomputes the current value of the state by reapplying all mapping and transformation functions.
	 * Useful when external conditions affecting the mapped values have changed and a manual update is needed.
	 */
	recompute (): void;
}

type MutableRecomputableState<T> = State<T> & RecomputableState<T>;
type MutableAsyncState<T, E> = State<AsyncResult<T, E>> & AsyncState<T, E>;

declare module "../State" {
	interface StateExtensions<T> {
		/**
		 * Creates a new ownerless state containing the mapped value of this state.
		 * Reads are always exact. While something listens it maps each source change at once; unwatched, it links nothing and maps on read.
		 * The mapped state must gain an owner before the next tick.
		 * @param mapValue Function that transforms each value from the source state.
		 * @param options Optional state configuration for the mapped state.
		 * @returns A new ownerless state with the transformed values.
		 */
		$map<TMapped> (mapValue: Mapper<T, TMapped>, options?: StateOptions<TMapped>): RecomputableState<TMapped>;

		/**
		 * Creates a new state containing the mapped value of this state.
		 * Reads are always exact. While something listens it maps each source change at once; unwatched, it links nothing and maps on read.
		 * @param owner The owner responsible for managing the mapped state's lifecycle.
		 * @param mapValue Function that transforms each value from the source state.
		 * @param options Optional state configuration for the mapped state.
		 * @returns A new state with the transformed values.
		 */
		$map<TMapped> (owner: Owner, mapValue: Mapper<T, TMapped>, options?: StateOptions<TMapped>): RecomputableState<TMapped>;

		/**
		 * Maps the latest coalesced source value asynchronously.
		 * Superseded operations are aborted and ignored, and the returned State is disposed with the explicit owner.
		 * @param owner The owner responsible for the asynchronous mapping lifetime.
		 * @param mapper Maps a source value with a signal that aborts on supersession or disposal.
		 * @returns A readonly asynchronous State that begins with the canonical pending value.
		 */
		$mapAsync<U, E = unknown> (owner: Owner, mapper: (value: T, signal: AbortSignal) => Promise<U>): AsyncState<U, E>;

		/**
		 * A boolean state indicating whether the current value is truthy.
		 * The value is memoized per state instance for efficiency.
		 */
		readonly $truthy: RecomputableState<boolean>;

		/**
		 * A boolean state indicating whether the current value is falsy.
		 * The value is memoized per state instance for efficiency.
		 */
		readonly $falsy: RecomputableState<boolean>;

		/**
		 * Returns a new ownerless state that falls back to a computed value when this state is null, and is otherwise its value.
		 * Like an ownerless `$map`, it must gain an owner before the next tick.
		 * @param getValue Function invoked to compute the fallback value when needed.
		 * @param options Optional state configuration for the derived state.
		 */
		$else<TFallback> (getValue: () => TFallback, options?: StateOptions<Exclude<T, Nullish> | TFallback>): RecomputableState<Exclude<T, Nullish> | TFallback>;

		/**
		 * Returns a new state that falls back to a computed value when this state is null, and is otherwise its value.
		 * @param owner The owner responsible for the state's lifecycle.
		 * @param getValue Function invoked to compute the fallback value when needed.
		 * @param options Optional state configuration for the derived state.
		 */
		$else<TFallback> (owner: Owner, getValue: () => TFallback, options?: StateOptions<Exclude<T, Nullish> | TFallback>): RecomputableState<Exclude<T, Nullish> | TFallback>;

		/**
		 * Returns a boolean state that is true while this state's value is strictly equal (===) to `compareValue`.
		 * A primitive `compareValue` returns one state per this state and value, owned by this state, like `$truthy`.
		 * An object or state `compareValue` returns a new ownerless state that must gain an owner before the next tick, like an ownerless `$map`.
		 * @param compareValue The value or state to compare against.
		 */
		$equals (compareValue: T | State.Readonly<T>): RecomputableState<boolean>;

		/**
		 * Returns a new boolean state, owned by `owner`, that is true while this state's value is strictly equal (===) to `compareValue`.
		 * @param owner The owner responsible for the state's lifecycle.
		 * @param compareValue The value or state to compare against.
		 */
		$equals (owner: Owner, compareValue: T | State.Readonly<T>): RecomputableState<boolean>;

		/**
		 * Returns a boolean state that is true while this state's value is not strictly equal (!==) to `compareValue`.
		 * Owned like {@link StateExtensions.$equals}: shared per primitive value, otherwise ownerless.
		 * @param compareValue The value or state to compare against.
		 */
		$notEquals (compareValue: T | State.Readonly<T>): RecomputableState<boolean>;

		/**
		 * Returns a new boolean state, owned by `owner`, that is true while this state's value is not strictly equal (!==) to `compareValue`.
		 * @param owner The owner responsible for the state's lifecycle.
		 * @param compareValue The value or state to compare against.
		 */
		$notEquals (owner: Owner, compareValue: T | State.Readonly<T>): RecomputableState<boolean>;
	}
}

type Primitive = string | number | bigint | boolean | symbol | null | undefined;
type Shared = MutableRecomputableState<boolean>;

/** Shared states per source, keyed by the source so they go with it, then by a primitive. */
type SharedStates = WeakMap<State<unknown>, Map<Primitive, Shared>>;

const truthyStates = new WeakMap<State<unknown>, MutableRecomputableState<boolean>>();
const falsyStates = new WeakMap<State<unknown>, MutableRecomputableState<boolean>>();
const equalsStates: SharedStates = new WeakMap();
const notEqualsStates: SharedStates = new WeakMap();

function isPrimitive (value: unknown): value is Primitive {
	return value === null || (typeof value !== "object" && typeof value !== "function");
}

/** One state per source and key, owned by the source, so only the source's disposal ends it. */
function shared (states: SharedStates, source: State<unknown>, key: Primitive, create: () => Shared): Shared {
	let byKey = states.get(source);
	if (byKey === undefined) {
		byKey = new Map();
		states.set(source, byKey);
	}

	let state = byKey.get(key);
	if (state === undefined) {
		state = create();
		byKey.set(key, state);
	}
	return state;
}

const createOwnedState = State as unknown as <T>(owner: Owner, initialValue: T, options?: StateOptions<T>) => State<T>;

let patched = false;

/**
 * Maps one source, plus any extra states the mapper reads, such as a comparison's other side. Watched, it maps each source change
 * at once; unwatched, it maps on read.
 */
class MappedState extends ComputedState {
	private readonly inputList: readonly State<unknown>[];
	private lastSource: unknown;
	// Unset while super() runs; a disposed owner disposes the state before construction finishes.
	private readonly sourceDisposal: DisposeLink | undefined;

	constructor (
		private readonly source: State<unknown>,
		owner: Owner | null,
		private readonly mapValue: Mapper<unknown, unknown>,
		options: StateOptions<unknown> | undefined,
		extra: readonly State<unknown>[],
	) {
		const initial = source.value;
		super(owner, mapValue(initial), { ...options, graph: source.getGraph() } as StateOptions<unknown>);
		this.inputList = [source, ...extra];
		this.lastSource = initial;
		if (this.disposed) {
			return;
		}

		this.track();
		this._registerImplicitOwnerDependent(source);
		for (const state of extra) {
			this.onCleanup(this._registerImplicitOwnerDependent(state));
		}
		this.sourceDisposal = new DisposeLink(this as unknown as Owner);
		linkCleanup(source, this.sourceDisposal);
	}

	protected inputs (): readonly State<unknown>[] {
		return this.inputList;
	}

	protected compute (): unknown {
		const value = this.source.value;
		const previous = this.lastSource;
		this.lastSource = value;
		return this.mapValue(value, previous);
	}

	protected beforeDispose (): void {
		super.beforeDispose();
		this.sourceDisposal?.releaseCleanup();
	}
}

function createMappedState<T, TMapped> (
	source: State<T>,
	owner: Owner | null,
	mapValue: Mapper<T, TMapped>,
	options?: StateOptions<TMapped>,
	extra: readonly State<unknown>[] = [],
): MutableRecomputableState<TMapped> {
	return new MappedState(
		source as State<unknown>,
		owner,
		mapValue as Mapper<unknown, unknown>,
		options as StateOptions<unknown> | undefined,
		extra,
	) as unknown as MutableRecomputableState<TMapped>;
}

function createAsyncMappingState<T, U, E> (
	source: State<T>,
	owner: Owner,
	mapper: (value: T, signal: AbortSignal) => Promise<U>,
): AsyncState<U, E> {
	const graphOptions = {
		graph: source.getGraph(),
	};
	const asyncState = createOwnedState<AsyncResult<U, E>>(owner, AsyncPending, graphOptions as StateOptions<AsyncResult<U, E>>) as MutableAsyncState<U, E>;
	const lastSettled = createOwnedState<AsyncSettled<U, E> | null>(asyncState, null, graphOptions as StateOptions<AsyncSettled<U, E> | null>);

	Object.defineProperty(asyncState, "$lastSettled", {
		configurable: false,
		enumerable: false,
		value: lastSettled as State.Readonly<AsyncSettled<U, E> | null>,
		writable: false,
	});

	let generation = 0;
	let activeController: AbortController | null = null;

	const evaluate = (value: T): void => {
		if (asyncState.disposed) {
			return;
		}

		const currentGeneration = ++generation;
		activeController?.abort();

		const operationController = new AbortController();
		activeController = operationController;
		const signal = AbortSignal.any([
			asyncState.signal,
			operationController.signal,
		]);

		asyncState.set(AsyncPending);

		const acceptsSettlement = (): boolean => currentGeneration === generation
			&& activeController === operationController
			&& !signal.aborted
			&& !asyncState.disposed;

		void Promise.resolve()
			.then(() => {
				if (!acceptsSettlement()) {
					return undefined;
				}

				return mapper(value, signal);
			})
			.then((mappedValue) => {
				if (!acceptsSettlement()) {
					return;
				}

				activeController = null;
				const settled: AsyncResolved<U> = {
					type: "resolved",
					value: mappedValue as U,
				};
				asyncState.set(settled);

				if (!lastSettled.disposed) {
					lastSettled.set(settled);
				}
			}, (error: unknown) => {
				if (!acceptsSettlement()) {
					return;
				}

				activeController = null;
				const settled: AsyncRejected<E> = {
					error: error as E,
					type: "rejected",
				};
				asyncState.set(settled);

				if (!lastSettled.disposed) {
					lastSettled.set(settled);
				}
			});
	};

	const releaseSourceSubscription = source.subscribe(asyncState, (value) => {
		evaluate(value);
	});
	const releaseSourceCleanup = source.onCleanup(() => {
		asyncState.dispose();
	});

	asyncState.onCleanup(() => {
		generation++;
		activeController?.abort();
		activeController = null;
		releaseSourceCleanup();
		releaseSourceSubscription();
	});

	evaluate(source.value);

	return asyncState;
}

function createComparisonState<T> (
	source: State<T>,
	owner: Owner | null,
	compareValue: ComparableValue<T>,
	compare: (value: T, otherValue: T) => boolean,
): MutableRecomputableState<boolean> {
	const comparator = compareValue instanceof State ? compareValue : null;
	const extra = comparator === null || comparator === source ? [] : [comparator as State<unknown>];
	return createMappedState(source, owner, (value) => compare(value, (comparator?.value ?? compareValue) as T), undefined, extra);
}

/** `(compareValue)` or `(owner, compareValue)`: shared per primitive, owned, or ownerless. */
function comparison (
	name: string,
	source: State<unknown>,
	args: readonly unknown[],
	states: SharedStates,
	compare: (value: unknown, otherValue: unknown) => boolean,
): RecomputableState<boolean> {
	if (args.length >= 2) {
		if (!isOwner(args[0])) {
			reportUncaught(new TypeError(`${name}: owner must be an Owner.`));
			return createComparisonState(source, null, args[1] as ComparableValue<unknown>, compare);
		}
		return createComparisonState(source, args[0], args[1] as ComparableValue<unknown>, compare);
	}

	const compareValue = args[0];
	if (isPrimitive(compareValue)) {
		return shared(states, source, compareValue, () => createComparisonState(source, source, compareValue, compare));
	}
	return createComparisonState(source, null, compareValue as ComparableValue<unknown>, compare);
}

const strictEquals = (value: unknown, otherValue: unknown): boolean => value === otherValue;
const strictNotEquals = (value: unknown, otherValue: unknown): boolean => value !== otherValue;

/**
 * Extends the State class with synchronous and asynchronous mapping and transformation methods.
 * This extension adds the {@link StateExtensions.$map}, {@link StateExtensions.$mapAsync}, {@link StateExtensions.$truthy},
 * {@link StateExtensions.$falsy}, {@link StateExtensions.$else}, {@link StateExtensions.$equals},
 * and {@link StateExtensions.$notEquals} methods to all State instances.
 * Safe to call multiple times; subsequent calls are no-ops.
 */
export default function mappingExtension (): void {
	if (patched) {
		return;
	}

	patched = true;

	const StateClass = State.extend<unknown>();
	const prototype = StateClass.prototype;

	prototype.$map = function map<TMapped> (
		ownerOrMapValue: Owner | (Mapper<unknown, TMapped>),
		maybeMapValueOrOptions?: Mapper<unknown, TMapped> | StateOptions<TMapped>,
		maybeOptions?: StateOptions<TMapped>,
	): RecomputableState<TMapped> {
		if (isOwner(ownerOrMapValue)) {
			return createMappedState(this, ownerOrMapValue, maybeMapValueOrOptions as Mapper<unknown, TMapped>, maybeOptions);
		}

		return createMappedState(this, null, ownerOrMapValue, maybeMapValueOrOptions as StateOptions<TMapped> | undefined);
	};

	prototype.$mapAsync = function mapAsync<U, E = unknown> (
		owner: Owner,
		mapper: (value: unknown, signal: AbortSignal) => Promise<U>,
	): AsyncState<U, E> {
		return createAsyncMappingState(this, owner, mapper);
	};

	Object.defineProperty(prototype, "$truthy", {
		configurable: true,
		enumerable: false,
		get (this: State<unknown>): RecomputableState<boolean> {
			let mapped = truthyStates.get(this);

			if (!mapped) {
				mapped = createMappedState(this, this, (value) => Boolean(value));
				truthyStates.set(this, mapped);
			}

			return mapped;
		},
	});

	Object.defineProperty(prototype, "$falsy", {
		configurable: true,
		enumerable: false,
		get (this: State<unknown>): RecomputableState<boolean> {
			let mapped = falsyStates.get(this);

			if (!mapped) {
				mapped = createMappedState(this, this, (value) => !value);
				falsyStates.set(this, mapped);
			}

			return mapped;
		},
	});

	prototype.$else = function orElse<TFallback> (
		this: State<unknown>,
		ownerOrGetValue: Owner | (() => TFallback),
		maybeGetValueOrOptions?: (() => TFallback) | StateOptions<unknown | TFallback>,
		maybeOptions?: StateOptions<unknown | TFallback>,
	): RecomputableState<unknown | TFallback> {
		const owned = isOwner(ownerOrGetValue);
		const owner = owned ? ownerOrGetValue : null;
		const getValue = (owned ? maybeGetValueOrOptions : ownerOrGetValue) as () => TFallback;
		const options = (owned ? maybeOptions : maybeGetValueOrOptions) as StateOptions<unknown | TFallback> | undefined;
		return createMappedState<unknown, unknown | TFallback>(this, owner, (value) => {
			if (value === null) {
				return getValue();
			}

			return value;
		}, options);
	} as never;

	prototype.$equals = function equals (...args: unknown[]): RecomputableState<boolean> {
		return comparison("equals", this, args, equalsStates, strictEquals);
	};

	prototype.$notEquals = function notEquals (...args: unknown[]): RecomputableState<boolean> {
		return comparison("notEquals", this, args, notEqualsStates, strictNotEquals);
	};
}

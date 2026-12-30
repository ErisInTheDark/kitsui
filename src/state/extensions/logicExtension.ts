import { ComputedState } from "../DerivedState";
import { isOwner, Owner, State, StateStaticExtensions, type StateOptions } from "../State";

type Combine = "every" | "some";

declare module "../State" {
	interface StateExtensions<T> {
		/**
		 * Returns a boolean state that is true while this state and every other state are truthy.
		 * A leading owner that is not a State owns it; otherwise it must gain an owner before the next tick, like an ownerless `$map`.
		 * Like `$map`, its immediate listeners hear each flip at once.
		 * @param others The other states to combine with this one.
		 */
		$and (...others: State.Readonly<unknown>[]): State.Readonly<boolean>;
		/**
		 * @param owner The owner that manages the combined state's lifecycle. Must not be a State.
		 * @param others The other states to combine with this one.
		 */
		$and (owner: Owner, ...others: State.Readonly<unknown>[]): State.Readonly<boolean>;

		/**
		 * Returns a boolean state that is true while this state or any other state is truthy.
		 * A leading owner that is not a State owns it; otherwise it must gain an owner before the next tick, like an ownerless `$map`.
		 * Like `$map`, its immediate listeners hear each flip at once.
		 * @param others The other states to combine with this one.
		 */
		$or (...others: State.Readonly<unknown>[]): State.Readonly<boolean>;
		/**
		 * @param owner The owner that manages the combined state's lifecycle. Must not be a State.
		 * @param others The other states to combine with this one.
		 */
		$or (owner: Owner, ...others: State.Readonly<unknown>[]): State.Readonly<boolean>;
	}

	interface StateStaticExtensions {
		/**
		 * Creates a boolean state that is true while every input state is truthy, and true when there are none.
		 * A leading owner that is not a State owns it; otherwise it must gain an owner before the next tick, like an ownerless `$map`.
		 * @group Logic
		 */
		$every: LogicConstructor;

		/**
		 * Creates a boolean state that is true while any input state is truthy, and false when there are none.
		 * A leading owner that is not a State owns it; otherwise it must gain an owner before the next tick, like an ownerless `$map`.
		 * @group Logic
		 */
		$some: LogicConstructor;
	}
}

/** @group Logic */
type LogicConstructor = {
	/**
	 * @param owner The owner that manages the combined state's lifecycle. Must not be a State.
	 * @param states The states to combine by truthiness.
	 */
	(owner: Owner, ...states: State.Readonly<unknown>[]): State.Readonly<boolean>;
	/**
	 * @param states The states to combine by truthiness.
	 */
	(...states: State.Readonly<unknown>[]): State.Readonly<boolean>;
};

let patched = false;

/** Whether every, or some, of its inputs are truthy. Watched, it recomputes on each input change at once. */
class LogicState extends ComputedState {
	constructor (owner: Owner | null, private readonly inputList: readonly State<unknown>[], private readonly combine: Combine) {
		super(owner, combineValues(inputList, combine), {} as StateOptions<unknown>);
		if (this.disposed) {
			return;
		}

		this.track();
		for (const input of inputList) {
			this.onCleanup(this._registerImplicitOwnerDependent(input));
		}
	}

	protected inputs (): readonly State<unknown>[] {
		return this.inputList;
	}

	protected compute (): boolean {
		return combineValues(this.inputList, this.combine);
	}
}

function combineValues (inputs: readonly State<unknown>[], combine: Combine): boolean {
	return combine === "every"
		? inputs.every(input => Boolean(input.value))
		: inputs.some(input => Boolean(input.value));
}

function createLogicState (owner: Owner | null, inputs: readonly State.Readonly<unknown>[], combine: Combine): State.Readonly<boolean> {
	return new LogicState(owner, inputs as readonly State<unknown>[], combine) as unknown as State.Readonly<boolean>;
}

/** Splits a leading owner that is not a State from the states after it. */
function splitOwner (args: readonly (Owner | State.Readonly<unknown>)[]): [owner: Owner | null, states: State.Readonly<unknown>[]] {
	const first = args[0];
	const owner = isOwner(first) && !(first instanceof State) ? first : null;
	return [owner, (owner === null ? args : args.slice(1)) as State.Readonly<unknown>[]];
}

function logicConstructor (combine: Combine): LogicConstructor {
	return function combineStates (...args: (Owner | State.Readonly<unknown>)[]): State.Readonly<boolean> {
		const [owner, states] = splitOwner(args);
		return createLogicState(owner, states, combine);
	} as LogicConstructor;
}

/**
 * Extends State with boolean combinators: the instance {@link StateExtensions.$and} and {@link StateExtensions.$or},
 * and the static `State.every` and `State.some`.
 * Safe to call multiple times; subsequent calls are no-ops.
 */
export default function logicExtension (): void {
	if (patched) {
		return;
	}

	patched = true;

	const prototype = State.extend<unknown>().prototype;

	prototype.$and = function and (...args: (Owner | State.Readonly<unknown>)[]): State.Readonly<boolean> {
		const [owner, others] = splitOwner(args);
		return createLogicState(owner, [this, ...others], "every");
	};

	prototype.$or = function or (...args: (Owner | State.Readonly<unknown>)[]): State.Readonly<boolean> {
		const [owner, others] = splitOwner(args);
		return createLogicState(owner, [this, ...others], "some");
	};

	const StateWithLogic = State as typeof State & StateStaticExtensions;
	StateWithLogic.$every = logicConstructor("every");
	StateWithLogic.$some = logicConstructor("some");
}

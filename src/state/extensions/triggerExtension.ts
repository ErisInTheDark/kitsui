import type { Emitter } from "../../event/Emitter";
import { ATTACH, type AttachableTrigger } from "../../event/trigger";
import { reportUncaught } from "../../utility/reportUncaught";
import { State, type Owner } from "../State";

/** Whether a change from `previous` to `next` fires a change trigger. */
export type ChangeFilter<T> = (next: T, previous: T) => boolean;

declare module "../State" {
	interface StateExtensions<T> {
		/**
		 * A trigger firing on each change this state makes that `filter` accepts, for `until` or `component.class.animate`.
		 * Every set is seen, so a change undone within one batch still fires.
		 * @param filter Called with the new and previous value of each change.
		 * @example
		 * ```
		 * bar.class.animate(shakeStyle, health.when((next, previous) => next < previous));
		 * ```
		 */
		when (filter: ChangeFilter<T>): Emitter.ChangeTrigger;

		/** A trigger firing when this state changes from a falsy value to a truthy one. */
		readonly whenTruthy: Emitter.ChangeTrigger;

		/** A trigger firing when this state changes from a truthy value to a falsy one. */
		readonly whenFalsy: Emitter.ChangeTrigger;
	}
}

class StateChangeTrigger<T> implements Emitter.ChangeTrigger, AttachableTrigger {
	constructor (
		readonly state: State.Readonly<T>,
		private readonly filter: ChangeFilter<T>,
	) { }

	[ATTACH] (lifetime: Owner, fire: () => void): void {
		this.state.subscribeImmediate(lifetime, (next, previous) => {
			if (this.filter(next, previous)) {
				fire();
			}
		});
	}
}

const becameTruthy: ChangeFilter<unknown> = (next, previous) => !!next && !previous;
const becameFalsy: ChangeFilter<unknown> = (next, previous) => !next && !!previous;

let patched = false;

/**
 * Extends State with change triggers: `when(filter)`, `whenTruthy` and `whenFalsy`.
 * Safe to call multiple times; subsequent calls are no-ops.
 */
export default function triggerExtension (): void {
	if (patched) {
		return;
	}

	patched = true;

	const prototype = State.extend<unknown>().prototype;

	prototype.when = function when (filter: ChangeFilter<unknown>): Emitter.ChangeTrigger {
		if (typeof filter !== "function") {
			reportUncaught(new TypeError("when requires a filter function."));
			filter = () => false;
		}

		return new StateChangeTrigger(this, filter);
	};

	Object.defineProperties(prototype, {
		whenFalsy: {
			configurable: true,
			get (this: State<unknown>): Emitter.ChangeTrigger {
				return new StateChangeTrigger(this, becameFalsy);
			},
		},
		whenTruthy: {
			configurable: true,
			get (this: State<unknown>): Emitter.ChangeTrigger {
				return new StateChangeTrigger(this, becameTruthy);
			},
		},
	});
}

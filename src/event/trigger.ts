import { isOwner, State, type Owner } from "../state/State";
import { reportUncaught } from "../utility/reportUncaught";
import type { Emitter } from "./Emitter";

/** Where a trigger kind keeps how it attaches: called with the lifetime that ends the attachment and what to run each time it fires. */
export const ATTACH = Symbol("trigger attach");

/** A trigger kind that attaches itself, like an event or a filtered state change. */
export interface AttachableTrigger {
	[ATTACH] (lifetime: Owner, fire: () => void): void;
}

function isAttachable (trigger: unknown): trigger is AttachableTrigger {
	return typeof (trigger as Partial<AttachableTrigger> | null | undefined)?.[ATTACH] === "function";
}

function isThenable (value: unknown): value is PromiseLike<unknown> {
	return typeof (value as PromiseLike<unknown> | null | undefined)?.then === "function";
}

/**
 * Runs `fire` each time `trigger` fires until `lifetime` disposes: an event or filtered state change on every match, a state on every change,
 * a promise when it settles and an owner when it disposes. Anything else is reported as uncaught and attaches nothing.
 */
export function attachTrigger (trigger: Emitter.Trigger, lifetime: Owner, fire: () => void): void {
	if (isAttachable(trigger)) {
		trigger[ATTACH](lifetime, fire);
	} else if (trigger instanceof State) {
		trigger.subscribeImmediate(lifetime, fire);
	} else if (isThenable(trigger)) {
		const fireIfAlive = () => {
			if (!lifetime.disposed) {
				fire();
			}
		};
		void trigger.then(fireIfAlive, fireIfAlive);
	} else if (isOwner(trigger)) {
		trigger.onCleanup(lifetime, fire);
	} else {
		reportUncaught(new TypeError("Expected a trigger: an event from `when`, a state, an owner or a promise."));
	}
}

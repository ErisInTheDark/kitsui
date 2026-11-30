import { reportUncaught } from "./reportUncaught";

const reported = new WeakSet<object>();

/**
 * Guards an operation on something that may already be disposed, such as a late callback touching closed UI.
 * Instead of throwing into that caller, the misuse is reported as uncaught, once per target, so one stray callback
 * chaining several calls surfaces as one error whose stack points at it.
 * @returns Whether `target` is disposed, in which case the caller skips the operation.
 */
export function rejectDisposed (target: { readonly disposed: boolean }, message: string): boolean {
	if (!target.disposed) {
		return false;
	}

	if (!reported.has(target)) {
		reported.add(target);
		reportUncaught(new Error(message));
	}

	return true;
}

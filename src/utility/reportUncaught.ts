/**
 * Surfaces an error as uncaught without throwing into the current call stack,
 * so the caller keeps running while the error still reaches error reporting.
 * Uses `reportError` where the host has it, which reports synchronously the way the DOM reports a throwing listener.
 */
export function reportUncaught (error: unknown): void {
	if (typeof reportError === "function") {
		reportError(error);
		return;
	}

	queueMicrotask(() => {
		throw error;
	});
}

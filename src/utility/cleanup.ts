import { reportUncaught } from "./reportUncaught";

export type CleanupStep = () => void;

/** Runs every step even when some throw. Each failure is reported rather than thrown, since the caller asked for cleanup, not for the steps' errors. */
export function runCleanupSteps (cleanupSteps: Iterable<CleanupStep>): void {
	for (const cleanupStep of cleanupSteps) {
		try {
			cleanupStep();
		} catch (error) {
			reportUncaught(error);
		}
	}
}

export function cleanupAndRethrow (error: unknown, cleanup: CleanupStep): never {
	try {
		cleanup();
	} catch (cleanupError) {
		let attached = false;
		try {
			if (error instanceof Error) {
				if (error.cause === undefined) {
					error.cause = cleanupError;
					attached = error.cause === cleanupError;
				}
			}
		} catch { }

		if (!attached) {
			try {
				console.error("Structural rollback cleanup failed.", cleanupError);
			} catch { }
		}
	}

	throw error;
}

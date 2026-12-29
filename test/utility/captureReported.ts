import { vi } from "vitest";

export interface ReportedCapture {
	/** Every error reported as uncaught since the capture began, in order. */
	readonly errors: readonly unknown[];
	/** The reported errors' messages. */
	messages (): string[];
	restore (): void;
}

/** Runs `action`, failing the test if it throws, and returns what it reported as uncaught. */
export function reportedBy (action: () => unknown): unknown[] {
	const capture = captureReported();
	try {
		action();
		return [...capture.errors];
	} finally {
		capture.restore();
	}
}

/** Runs `action`, failing the test if it throws, and returns the messages of what it reported as uncaught. */
export function reportedMessages (action: () => unknown): string[] {
	return reportedBy(action).map(error => error instanceof Error ? error.message : String(error));
}

/** Captures what kitsui reports through `reportError` instead of throwing into its caller. */
export function captureReported (): ReportedCapture {
	const errors: unknown[] = [];
	vi.stubGlobal("reportError", (error: unknown) => void errors.push(error));
	return {
		errors,
		messages: () => errors.map(error => error instanceof Error ? error.message : String(error)),
		restore: () => vi.unstubAllGlobals(),
	};
}

/** A tool run's outcome as plain data, so a global setup can hand it to test workers without a failure aborting the whole run. */
export type Settled<T> = { readonly value: T } | { readonly error: string };

export async function settled<T> (run: () => Promise<T>): Promise<Settled<T>> {
	try {
		return { value: await run() };
	} catch (error) {
		return { error: error instanceof Error ? error.stack ?? error.message : String(error) };
	}
}

/** The run's value; a failed run fails the test that needed it. */
export function unwrap<T> (outcome: Settled<T>): T {
	if ("error" in outcome) {
		throw new Error(outcome.error);
	}

	return outcome.value;
}

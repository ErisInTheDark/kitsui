import { reportUncaught } from "./reportUncaught";
import { scheduleTimeout, type ScheduledTimeoutHandle } from "./timer";

/** Verifies a target once, after the tick it was scheduled in settles. */
export type NextTickCheck<TARGET extends object> = (target: TARGET) => void;

type AnyCheck = NextTickCheck<object>;

interface Batch {
	readonly settles: Map<object, AnyCheck>;
	readonly checks: Map<object, AnyCheck>;
	timer: ScheduledTimeoutHandle | null;
}

let pending: Batch | null = null;
let running: Batch | null = null;
/** The running batch is in its settle phase, which settles booked now join. */
let settling = false;

function run (checks: Map<object, AnyCheck>): void {
	for (const [target, check] of checks) {
		checks.delete(target);
		try {
			check(target);
		} catch (error) {
			// One failed check must neither stop the others nor go unreported.
			reportUncaught(error);
		}
	}
}

function flush (batch: Batch): void {
	if (pending !== batch) {
		return;
	}

	pending = null;
	batch.timer = null;
	running = batch;

	try {
		settling = true;
		run(batch.settles);
		settling = false;
		run(batch.checks);
	} finally {
		settling = false;
		running = null;
	}
}

function startBatch (): Batch {
	const batch: Batch = { checks: new Map(), settles: new Map(), timer: null };
	void new Promise<void>((resolve) => {
		batch.timer = scheduleTimeout(resolve, 0);
	}).then(() => flush(batch));
	return batch;
}

function schedule (target: object, check: AnyCheck, settles: boolean): void {
	if (isNextTickCheckScheduled(target)) {
		return;
	}

	if (settles && settling) {
		running!.settles.set(target, check);
		return;
	}

	pending ??= startBatch();
	(settles ? pending.settles : pending.checks).set(target, check);
}

/**
 * Runs `check(target)` once after the current tick, batched with every other check scheduled before then.
 * Scheduling a target that already has a pending check keeps the existing check.
 */
export function scheduleNextTickCheck<TARGET extends object> (target: TARGET, check: NextTickCheck<TARGET>): void {
	schedule(target, check as AnyCheck, false);
}

/**
 * Like {@link scheduleNextTickCheck}, but runs before every check of its batch: a settle decides a target's fate, like removing it,
 * which the checks of what it owns must see. Settles a settle books run in the same phase, so a cleanup cascade ends before any check.
 */
export function scheduleNextTickSettle<TARGET extends object> (target: TARGET, settle: NextTickCheck<TARGET>): void {
	schedule(target, settle as AnyCheck, true);
}

/** Cancels the target's pending check; nothing runs unless it is scheduled again. */
export function cancelNextTickCheck (target: object): void {
	running?.settles.delete(target);
	running?.checks.delete(target);

	const batch = pending;
	if (batch === null || !(batch.settles.delete(target) || batch.checks.delete(target)) || batch.settles.size + batch.checks.size > 0) {
		return;
	}

	// Release the shared timer as soon as nothing is waiting on it.
	pending = null;
	batch.timer?.cancel();
	batch.timer = null;
}

/** Runs every pending check now instead of after the tick, including checks those checks schedule. */
export function flushNextTickChecks (): void {
	while (pending !== null) {
		const batch = pending;
		batch.timer?.cancel();
		flush(batch);
	}
}

export function hasPendingNextTickChecks (): boolean {
	return pending !== null && pending.settles.size + pending.checks.size > 0;
}

export function isNextTickCheckScheduled (target: object): boolean {
	return has(pending, target) || has(running, target);
}

function has (batch: Batch | null, target: object): boolean {
	return batch !== null && (batch.settles.has(target) || batch.checks.has(target));
}

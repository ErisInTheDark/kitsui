/** Applies each step of a diff, after changing the items for that step. */
export interface DiffSteps<T> {
	insert (index: number, item: T): void;
	remove (index: number, item: T): void;
	replace (index: number, item: T, previous: T): void;
}

/**
 * Changes `items` into `next` in place, one step at a time, and reports each step: only the stretch between the longest common
 * start and end changes, as replacements first, then removals or insertions.
 */
export function applyDiff<T> (items: T[], next: readonly T[], steps: DiffSteps<T>): void {
	let start = 0;
	while (start < items.length && start < next.length && Object.is(items[start], next[start])) {
		start++;
	}

	let oldEnd = items.length;
	let newEnd = next.length;
	while (oldEnd > start && newEnd > start && Object.is(items[oldEnd - 1], next[newEnd - 1])) {
		oldEnd--;
		newEnd--;
	}

	const replaced = Math.min(oldEnd - start, newEnd - start);
	for (let index = start; index < start + replaced; index++) {
		const previous = items[index];
		if (!Object.is(previous, next[index])) {
			items[index] = next[index];
			steps.replace(index, next[index], previous);
		}
	}

	for (let index = oldEnd - 1; index >= start + replaced; index--) {
		const [item] = items.splice(index, 1);
		steps.remove(index, item);
	}

	for (let index = start + replaced; index < newEnd; index++) {
		items.splice(index, 0, next[index]);
		steps.insert(index, next[index]);
	}
}

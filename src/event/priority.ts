/** Anything dispatched in priority order. */
interface Prioritised {
	readonly priority: number;
}

export function byPriorityDescending (left: Prioritised, right: Prioritised): number {
	return left.priority > right.priority ? -1 : left.priority < right.priority ? 1 : 0;
}

/** Stable merge of two priority-sorted lists; at equal priority every entry of `first` precedes `second`. */
export function mergeByPriority<T extends Prioritised> (first: readonly T[], second: readonly T[]): readonly T[] {
	if (first.length === 0 || second.length === 0) {
		return first.length === 0 ? second : first;
	}

	// Sized up front: thousands of instances each keep one of these, and an array grown by push over-allocates.
	const result = new Array<T>(first.length + second.length);
	let firstIndex = 0;
	let secondIndex = 0;
	for (let index = 0; index < result.length; index++) {
		const takeFirst = secondIndex === second.length || (firstIndex < first.length && first[firstIndex].priority >= second[secondIndex].priority);
		result[index] = takeFirst ? first[firstIndex++] : second[secondIndex++];
	}

	return result;
}

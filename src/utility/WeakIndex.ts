/** The fewest entries worth sweeping for collected members. */
const MIN_SWEEP_SIZE = 64;

/**
 * A set of objects that never keeps them alive: an index of things something else owns. Members join and leave by a `WeakRef` the
 * caller keeps with the member, so leaving needs no lookup. Collected members are swept once the set has doubled since the last
 * sweep, and skipped and dropped while iterating.
 */
export default class WeakIndex<T extends object> implements Iterable<T> {
	private readonly refs = new Set<WeakRef<T>>();
	private sweepAt = MIN_SWEEP_SIZE;

	add (ref: WeakRef<T>): void {
		const refs = this.refs;
		refs.add(ref);
		if (refs.size < this.sweepAt) {
			return;
		}

		for (const entry of refs) {
			if (entry.deref() === undefined) {
				refs.delete(entry);
			}
		}
		this.sweepAt = Math.max(MIN_SWEEP_SIZE, refs.size * 2);
	}

	delete (ref: WeakRef<T>): void {
		this.refs.delete(ref);
	}

	/** The members, counting collected ones until the next sweep or iteration drops them. */
	get size (): number {
		return this.refs.size;
	}

	/** The live members, including ones added while iterating. */
	* [Symbol.iterator] (): Iterator<T> {
		for (const ref of this.refs) {
			const member = ref.deref();
			if (member === undefined) {
				this.refs.delete(ref);
			} else {
				yield member;
			}
		}
	}
}

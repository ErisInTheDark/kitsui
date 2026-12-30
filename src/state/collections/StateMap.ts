import { rejectDisposed } from "../../utility/rejectDisposed";
import type { Owner } from "../State";
import { MapCollection } from "./MapCollection";

const DISPOSED = "Disposed collections cannot be modified.";

/**
 * A live map: a native `Map` you change in place, whose `$` reads hear exactly what changed.
 * Setting a key to the value it has, or deleting a missing key, is no change. Writes after disposal are reported and skipped.
 */
export class StateMap<K, V> extends MapCollection<K, V> {
	private entriesByKey: Map<K, V>;

	/**
	 * @param owner Disposes the map with it.
	 * @param entries The first entries, copied.
	 */
	constructor (owner: Owner, entries: Iterable<readonly [K, V]> = []) {
		super(owner);
		this.entriesByKey = new Map(entries);
	}

	get size (): number {
		return this.entriesByKey.size;
	}

	get (key: K): V | undefined {
		return this.entriesByKey.get(key);
	}

	has (key: K): boolean {
		return this.entriesByKey.has(key);
	}

	keys (): MapIterator<K> {
		return this.entriesByKey.keys();
	}

	values (): MapIterator<V> {
		return this.entriesByKey.values();
	}

	entries (): MapIterator<[K, V]> {
		return this.entriesByKey.entries();
	}

	set (key: K, value: V): this {
		if (rejectDisposed(this, DISPOSED)) {
			return this;
		}

		const added = !this.entriesByKey.has(key);
		const previous = this.entriesByKey.get(key);
		if (!added && Object.is(previous, value)) {
			return this;
		}

		this.entriesByKey.set(key, value);
		this.emitSet(key, value, previous, added);
		return this;
	}

	/** @returns Whether `key` was there. */
	delete (key: K): boolean {
		if (rejectDisposed(this, DISPOSED) || !this.entriesByKey.has(key)) {
			return false;
		}

		const value = this.entriesByKey.get(key)!;
		this.entriesByKey.delete(key);
		this.emitDelete(key, value);
		return true;
	}

	/** Removes every entry. */
	clear (): this {
		if (rejectDisposed(this, DISPOSED) || this.entriesByKey.size === 0) {
			return this;
		}

		this.entriesByKey.clear();
		this.emitReset();
		return this;
	}

	/** Replaces every entry at once, as one change. */
	replace (entries: Iterable<readonly [K, V]>): this {
		if (rejectDisposed(this, DISPOSED)) {
			return this;
		}

		const next = new Map(entries);
		if (sameEntries(next, this.entriesByKey)) {
			return this;
		}

		this.entriesByKey = next;
		this.emitReset();
		return this;
	}
}

function sameEntries<K, V> (a: Map<K, V>, b: Map<K, V>): boolean {
	if (a.size !== b.size) {
		return false;
	}

	const other = b.entries();
	for (const [key, value] of a) {
		const [otherKey, otherValue] = other.next().value!;
		if (!Object.is(key, otherKey) || !Object.is(value, otherValue)) {
			return false;
		}
	}
	return true;
}

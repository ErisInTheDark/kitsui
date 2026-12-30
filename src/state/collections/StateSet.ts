import { rejectDisposed } from "../../utility/rejectDisposed";
import type { Owner, State } from "../State";
import { Collection } from "./Collection";

const DISPOSED = "Disposed collections cannot be modified.";

/**
 * A live set: a native `Set` you change in place, in insertion order, whose `$` reads and views hear exactly what changed.
 * `$has(item)` hears only that item. Adding an item already there, or deleting one that isn't, is no change.
 * Writes after disposal are reported and skipped.
 */
export class StateSet<T> extends Collection<T> {
	private items: Set<T>;

	/**
	 * @param owner Disposes the set with it.
	 * @param items The first items, copied.
	 */
	constructor (owner: Owner, items: Iterable<T> = []) {
		super(owner);
		this.items = new Set(items);
	}

	get length (): number {
		return this.items.size;
	}

	/** The number of items, as `length`. */
	get size (): number {
		return this.items.size;
	}

	/** The number of items, as a State, as `$length`. */
	get $size (): State.Readonly<number> {
		return this.$length;
	}

	/** In insertion order; walks the set, so prefer iterating to reading many indexes. */
	at (index: number): T | undefined {
		const size = this.items.size;
		const target = index < 0 ? index + size : index;
		if (!Number.isInteger(target) || target < 0 || target >= size) {
			return undefined;
		}

		let position = 0;
		for (const item of this.items) {
			if (position++ === target) {
				return item;
			}
		}
		return undefined;
	}

	has (item: T): boolean {
		return this.items.has(item);
	}

	includes (item: T): boolean {
		return this.items.has(item);
	}

	[Symbol.iterator] (): Iterator<T> {
		return this.items.values();
	}

	/** Whether the set has `item`, as a State that hears only changes to that item. */
	$has (item: T): State.Readonly<boolean> {
		return this.aspect("key", "has", item, () => this.items.has(item));
	}

	/** Adds `item` at the end, unless already there. */
	add (item: T): this {
		if (rejectDisposed(this, DISPOSED) || this.items.has(item)) {
			return this;
		}

		this.items.add(item);
		this.emitInsert(this.items.size - 1, item);
		return this;
	}

	/** @returns Whether `item` was there. */
	delete (item: T): boolean {
		if (rejectDisposed(this, DISPOSED) || !this.items.has(item)) {
			return false;
		}

		// Finding the index walks the set, so it's only done when something reads indexes.
		const index = this.needsIndex ? this.indexOf(item) : -1;
		this.items.delete(item);
		this.emitRemove(index, item);
		return true;
	}

	/** Removes every item. */
	clear (): this {
		if (rejectDisposed(this, DISPOSED) || this.items.size === 0) {
			return this;
		}

		this.items.clear();
		this.emitReset();
		return this;
	}

	/** Replaces every item at once, as one change. */
	replace (items: Iterable<T>): this {
		if (rejectDisposed(this, DISPOSED)) {
			return this;
		}

		const next = new Set(items);
		if (next.size === this.items.size && sameOrder(next, this.items)) {
			return this;
		}

		this.items = next;
		this.emitReset();
		return this;
	}

	indexOf (item: T): number {
		if (!this.items.has(item)) {
			return -1;
		}

		let index = 0;
		for (const candidate of this.items) {
			if (candidate === item || (candidate !== candidate && item !== item)) {
				return index;
			}
			index++;
		}
		return -1;
	}

	protected refreshAspects (change: Collection.Change<T>): void {
		super.refreshAspects(change);
		if (change.kind === "reset") {
			this.refreshKeys();
		} else {
			this.refreshKey(change.item);
		}
	}
}

function sameOrder<T> (a: Set<T>, b: Set<T>): boolean {
	const other = b.values();
	for (const item of a) {
		if (!Object.is(item, other.next().value)) {
			return false;
		}
	}
	return true;
}

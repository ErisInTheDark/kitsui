import { rejectDisposed } from "../../utility/rejectDisposed";
import { reportUncaught } from "../../utility/reportUncaught";
import type { Owner } from "../State";
import { Collection } from "./Collection";

const DISPOSED = "Disposed collections cannot be modified.";

/**
 * A live list: an array you change in place, whose `$` reads and views hear exactly what changed.
 * Extend it for your own list types, like a queue with `enqueue` and `dequeue` over `push` and `removeAt(0)`.
 * A change that leaves the list as it was, like setting an item to itself, is no change.
 * Out-of-range indexes and writes after disposal are reported and skipped.
 */
export class StateList<T> extends Collection<T> {
	private items: T[];

	/**
	 * @param owner Disposes the list with it.
	 * @param items The first items, copied.
	 */
	constructor (owner: Owner, items: Iterable<T> = []) {
		super(owner);
		this.items = [...items];
	}

	get length (): number {
		return this.items.length;
	}

	at (index: number): T | undefined {
		return this.items.at(index);
	}

	indexOf (item: T): number {
		return this.items.indexOf(item);
	}

	includes (item: T): boolean {
		return this.items.includes(item);
	}

	[Symbol.iterator] (): Iterator<T> {
		return this.items.values();
	}

	/** Adds items to the end. @returns The new length. */
	push (...items: T[]): number {
		if (rejectDisposed(this, DISPOSED)) {
			return this.items.length;
		}

		this.batch(() => {
			for (const item of items) {
				this.items.push(item);
				this.emitInsert(this.items.length - 1, item);
			}
		});
		return this.items.length;
	}

	/** Removes the last item. @returns It, or undefined when the list is empty. */
	pop (): T | undefined {
		if (rejectDisposed(this, DISPOSED) || this.items.length === 0) {
			return undefined;
		}

		const item = this.items.pop()!;
		this.emitRemove(this.items.length, item);
		return item;
	}

	/** Inserts items at `index`, from 0 to the length, shifting later ones along. */
	insert (index: number, ...items: T[]): this {
		if (rejectDisposed(this, DISPOSED) || !this.checkIndex(index, this.items.length)) {
			return this;
		}

		// One at a time, so each change record describes the list as it is when heard.
		this.batch(() => {
			for (let offset = 0; offset < items.length; offset++) {
				this.items.splice(index + offset, 0, items[offset]);
				this.emitInsert(index + offset, items[offset]);
			}
		});
		return this;
	}

	/** Removes the item at `index`. @returns It, or undefined when skipped. */
	removeAt (index: number): T | undefined {
		if (rejectDisposed(this, DISPOSED) || !this.checkIndex(index, this.items.length - 1)) {
			return undefined;
		}

		const [item] = this.items.splice(index, 1);
		this.emitRemove(index, item);
		return item;
	}

	/** Removes the first `item`, by `===`. @returns Whether it was there. */
	remove (item: T): boolean {
		if (rejectDisposed(this, DISPOSED)) {
			return false;
		}

		const index = this.items.indexOf(item);
		if (index === -1) {
			return false;
		}

		this.items.splice(index, 1);
		this.emitRemove(index, item);
		return true;
	}

	/** Moves the item at `from` to `to`, both indexes of the list as it is now. */
	move (from: number, to: number): this {
		const last = this.items.length - 1;
		if (rejectDisposed(this, DISPOSED) || !this.checkIndex(from, last) || !this.checkIndex(to, last) || from === to) {
			return this;
		}

		this.batch(() => {
			const [item] = this.items.splice(from, 1);
			this.emitRemove(from, item);
			this.items.splice(to, 0, item);
			this.emitInsert(to, item);
		});
		return this;
	}

	/** Replaces the item at `index`. */
	set (index: number, item: T): this {
		if (rejectDisposed(this, DISPOSED) || !this.checkIndex(index, this.items.length - 1)) {
			return this;
		}

		const previous = this.items[index];
		if (Object.is(previous, item)) {
			return this;
		}

		this.items[index] = item;
		this.emitReplace(index, item, previous);
		return this;
	}

	/** Removes every item. */
	clear (): this {
		if (rejectDisposed(this, DISPOSED) || this.items.length === 0) {
			return this;
		}

		this.items.length = 0;
		this.emitReset();
		return this;
	}

	/** Replaces every item at once, as one change. */
	replace (items: Iterable<T>): this {
		if (rejectDisposed(this, DISPOSED)) {
			return this;
		}

		const next = [...items];
		if (next.length === this.items.length && next.every((item, index) => Object.is(item, this.items[index]))) {
			return this;
		}

		this.items = next;
		this.emitReset();
		return this;
	}

	private checkIndex (index: number, max: number): boolean {
		if (Number.isInteger(index) && index >= 0 && index <= max) {
			return true;
		}

		reportUncaught(new TypeError(`Index ${index} is out of range for a list of ${this.items.length}.`));
		return false;
	}
}

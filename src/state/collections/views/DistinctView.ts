import { sameValueZero, type Collection } from "../Collection";
import { CollectionView } from "../CollectionView";

/** `$distinct`: each item once, where it first occurs in the source, by SameValueZero as `Set` uses. */
export class DistinctView<T> extends CollectionView<T, Collection<T>> {
	/** The source items, in source order, and whether each is its item's first occurrence. */
	private entries: T[] = [];
	private firsts: boolean[] = [];
	private counts = new Map<T, number>();

	protected rebuild (): T[] {
		this.entries = [...this.source];
		this.firsts = [];
		this.counts = new Map();
		const items: T[] = [];
		for (const item of this.entries) {
			const count = this.counts.get(item) ?? 0;
			this.counts.set(item, count + 1);
			this.firsts.push(count === 0);
			if (count === 0) {
				items.push(item);
			}
		}
		return items;
	}

	protected sourceChanged (change: CollectionView.ItemChange<T>): void {
		if (change.kind !== "insert") {
			this.removeEntry(change.index);
		}
		if (change.kind !== "remove") {
			this.insertEntry(change.index, change.item);
		}
	}

	private insertEntry (index: number, item: T): void {
		this.entries.splice(index, 0, item);
		this.firsts.splice(index, 0, false);
		const count = this.counts.get(item) ?? 0;
		this.counts.set(item, count + 1);
		if (count === 0) {
			this.firsts[index] = true;
			this.insertAt(this.outputIndex(index), item);
			return;
		}

		const first = this.firsts.findIndex((isFirst, at) => isFirst && sameValueZero(this.entries[at], item));
		if (first < index) {
			return;
		}

		// The new one comes before the old first occurrence, so the item may move up.
		const from = this.outputIndex(first);
		this.firsts[first] = false;
		this.firsts[index] = true;
		this.move(from, this.outputIndex(index), item);
	}

	private removeEntry (index: number): void {
		const item = this.entries[index];
		const wasFirst = this.firsts[index];
		const from = this.outputIndex(index);
		this.entries.splice(index, 1);
		this.firsts.splice(index, 1);
		const count = this.counts.get(item)! - 1;
		if (count === 0) {
			this.counts.delete(item);
			this.removeAt(from);
			return;
		}

		this.counts.set(item, count);
		if (!wasFirst) {
			return;
		}

		const next = this.occurrence(item, index);
		this.firsts[next] = true;
		this.move(from, this.outputIndex(next), item);
	}

	private move (from: number, to: number, item: T): void {
		if (from !== to) {
			this.removeAt(from);
			this.insertAt(to, item);
		}
	}

	private occurrence (item: T, from: number): number {
		for (let index = from; index < this.entries.length; index++) {
			if (sameValueZero(this.entries[index], item)) {
				return index;
			}
		}
		return -1;
	}

	/** The count of first occurrences before `index`. */
	private outputIndex (index: number): number {
		let output = 0;
		for (let before = 0; before < index; before++) {
			if (this.firsts[before]) {
				output++;
			}
		}
		return output;
	}
}

import type { Collection } from "../Collection";
import { CollectionView } from "../CollectionView";

/** `$slice`: the source items from `start` up to `end`, as `Array.slice` reads them, negative indexes counting from the end. */
export class SliceView<T> extends CollectionView<T, Collection<T>> {
	/** The source range the view holds, in the source's current indexes. */
	private from = 0;
	private to = 0;

	constructor (source: Collection<T>, private readonly start: number, private readonly end: number | undefined) {
		super(source);
	}

	protected rebuild (): T[] {
		const [from, to] = this.bounds(this.source.length);
		this.from = from;
		this.to = to;
		const items: T[] = [];
		let index = 0;
		for (const item of this.source) {
			if (index >= to) {
				break;
			}
			if (index++ >= from) {
				items.push(item);
			}
		}
		return items;
	}

	protected sourceChanged (change: CollectionView.ItemChange<T>): void {
		const index = change.index;
		switch (change.kind) {
			case "insert":
				if (index < this.from) {
					this.from++;
					this.to++;
				} else if (index < this.to) {
					this.insertAt(index - this.from, change.item);
					this.to++;
				}
				break;
			case "remove":
				if (index < this.from) {
					this.from--;
					this.to--;
				} else if (index < this.to) {
					this.removeAt(index - this.from);
					this.to--;
				}
				break;
			case "replace":
				if (index >= this.from && index < this.to) {
					this.replaceAt(index - this.from, change.item);
				}
				return;
		}

		this.fit();
	}

	/** Moves the held range's edges, one item at a time, to where the slice now reaches. */
	private fit (): void {
		const [from, to] = this.bounds(this.source.length);
		while (this.from < this.to && this.from < from) {
			this.removeAt(0);
			this.from++;
		}
		while (this.from < this.to && this.to > to) {
			this.removeAt(this.items.length - 1);
			this.to--;
		}
		if (this.from === this.to) {
			this.from = this.to = from;
		}
		while (this.from > from) {
			this.from--;
			this.insertAt(0, this.source.at(this.from)!);
		}
		while (this.to < to) {
			this.insertAt(this.items.length, this.source.at(this.to)!);
			this.to++;
		}
	}

	private bounds (length: number): [number, number] {
		const from = clamp(this.start, length);
		const to = this.end === undefined ? length : clamp(this.end, length);
		return [from, Math.max(from, to)];
	}
}

function clamp (index: number, length: number): number {
	return index < 0 ? Math.max(length + index, 0) : Math.min(index, length);
}

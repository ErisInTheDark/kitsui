import { reportUncaught } from "../../../utility/reportUncaught";
import { Collection } from "../Collection";
import { CollectionView } from "../CollectionView";

/** What a `$flatMap` callback gives per item: a fixed array, or a live collection followed while the view is watched. */
export type FlatMapResult<U> = readonly U[] | Collection<U>;

interface Part<U> {
	readonly items: FlatMapResult<U>;
	/** How many view items it holds now. */
	count: number;
	/** The live collection's change count when last read, to tell an unwatched read it changed. */
	seen: number;
	stop: (() => void) | null;
}

/** `$flatMap`: each source item's results, in order; a live result collection updates its own stretch of the view. */
export class FlatMapView<S, U> extends CollectionView<U, Collection<S>> {
	private parts: Part<U>[] = [];
	private live = false;

	constructor (source: Collection<S>, private readonly select: (item: S) => FlatMapResult<U>) {
		super(source);
	}

	protected rebuild (): U[] {
		for (const part of this.parts) {
			part.stop?.();
		}
		this.parts = [];
		const items: U[] = [];
		for (const item of this.source) {
			const part = this.part(item);
			this.parts.push(part);
			for (const result of part.items) {
				items.push(result);
			}
		}
		return items;
	}

	protected sourceChanged (change: CollectionView.ItemChange<S>): void {
		if (change.kind !== "insert") {
			const offset = this.offset(change.index);
			const [part] = this.parts.splice(change.index, 1);
			part.stop?.();
			for (let removed = 0; removed < part.count; removed++) {
				this.removeAt(offset);
			}
		}

		if (change.kind !== "remove") {
			const offset = this.offset(change.index);
			const part = this.part(change.item);
			this.parts.splice(change.index, 0, part);
			let at = offset;
			for (const result of part.items) {
				this.insertAt(at++, result);
			}
		}
	}

	protected isStale (): boolean {
		return this.parts.some(part => part.items instanceof Collection && part.items._version !== part.seen);
	}

	protected liveChanged (live: boolean): void {
		this.live = live;
		for (const part of this.parts) {
			if (live) {
				this.follow(part);
			} else {
				part.stop?.();
				part.stop = null;
				if (part.items instanceof Collection) {
					part.seen = part.items._version;
				}
			}
		}
	}

	private part (item: S): Part<U> {
		let items: FlatMapResult<U>;
		try {
			items = this.select(item);
		} catch (error) {
			reportUncaught(error);
			items = [];
		}

		if (!(items instanceof Collection) && !Array.isArray(items)) {
			reportUncaught(new TypeError("$flatMap callbacks must return an array or a collection."));
			items = [];
		}

		const part: Part<U> = { count: items.length, items, seen: items instanceof Collection ? items._version : 0, stop: null };
		if (this.live) {
			this.follow(part);
		}
		return part;
	}

	private follow (part: Part<U>): void {
		const items = part.items;
		if (!(items instanceof Collection) || part.stop !== null) {
			return;
		}

		part.stop = items._watch({ collectionChanged: change => this.partChanged(part, change) });
	}

	private partChanged (part: Part<U>, change: Collection.Change<U>): void {
		const index = this.parts.indexOf(part);
		if (index === -1) {
			return;
		}

		const offset = this.offset(index);
		switch (change.kind) {
			case "insert":
				this.insertAt(offset + change.index, change.item);
				part.count++;
				break;
			case "remove":
				this.removeAt(offset + change.index);
				part.count--;
				break;
			case "replace":
				this.replaceAt(offset + change.index, change.item);
				break;
			case "reset": {
				for (; part.count > 0; part.count--) {
					this.removeAt(offset);
				}
				for (const result of part.items) {
					this.insertAt(offset + part.count++, result);
				}
				break;
			}
		}
	}

	/** Where the part at `index` starts in the view. */
	private offset (index: number): number {
		let offset = 0;
		for (let before = 0; before < index; before++) {
			offset += this.parts[before].count;
		}
		return offset;
	}
}

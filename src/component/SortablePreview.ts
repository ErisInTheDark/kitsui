import { CollectionView } from "../state/collections/CollectionView";
import type { StateList } from "../state/collections/StateList";

/** A sortable's `$preview`: its items, or, while a drag targets it, the items with the dragged one at the hovered slot. */
export class SortablePreview<T> extends CollectionView<T, StateList<T>> {
	private moves = 0;
	private seenMoves = -1;

	/** @param preview The items while a drag targets the sortable, or null while none does. */
	constructor (source: StateList<T>, private readonly preview: () => readonly T[] | null) {
		super(source);
	}

	/** The drag moved, or ended. */
	refresh (): void {
		this.moves++;
		if (this.watched) {
			this.seenMoves = this.moves;
			this.syncTo(this.compute());
		}
	}

	protected rebuild (): T[] {
		this.seenMoves = this.moves;
		return this.compute();
	}

	protected isStale (): boolean {
		return this.seenMoves !== this.moves;
	}

	protected sourceChanged (change: CollectionView.ItemChange<T>): void {
		if (this.preview() !== null) {
			this.syncTo(this.compute());
			return;
		}

		switch (change.kind) {
			case "insert":
				this.insertAt(change.index, change.item);
				break;
			case "remove":
				this.removeAt(change.index);
				break;
			case "replace":
				this.replaceAt(change.index, change.item);
				break;
		}
	}

	private compute (): T[] {
		return [...this.preview() ?? this.source];
	}
}

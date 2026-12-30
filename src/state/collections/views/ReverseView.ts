import type { Collection } from "../Collection";
import { CollectionView } from "../CollectionView";

/** `$reverse`: the source items, last first. */
export class ReverseView<T> extends CollectionView<T, Collection<T>> {
	protected rebuild (): T[] {
		return [...this.source].reverse();
	}

	protected sourceChanged (change: CollectionView.ItemChange<T>): void {
		// The view's length is still the source's length before the change.
		const last = this.items.length - 1;
		switch (change.kind) {
			case "insert":
				this.insertAt(last + 1 - change.index, change.item);
				break;
			case "remove":
				this.removeAt(last - change.index);
				break;
			case "replace":
				this.replaceAt(last - change.index, change.item);
				break;
		}
	}
}

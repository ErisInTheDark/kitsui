import { sameValueZero } from "../Collection";
import { CollectionView } from "../CollectionView";
import type { MapCollection } from "../MapCollection";

/** `$keys`, `$values` and `$entries`: a map's entries as a sequence, in the map's order, each projected. */
export class MapSequenceView<K, V, T> extends CollectionView<T, MapCollection<K, V>> {
	/** The map's keys in order, to find where a key's item sits. */
	private keys: K[] = [];

	constructor (source: MapCollection<K, V>, private readonly project: (key: K, value: V) => T) {
		super(source);
	}

	protected rebuild (): T[] {
		this.keys = [];
		const items: T[] = [];
		for (const [key, value] of this.source) {
			this.keys.push(key);
			items.push(this.project(key, value));
		}
		return items;
	}

	protected sourceChanged (change: Exclude<MapCollection.Change<K, V>, { readonly kind: "reset" }>): void {
		if (change.kind === "set" && change.added) {
			this.keys.push(change.key);
			this.insertAt(this.items.length, this.project(change.key, change.value));
			return;
		}

		const index = this.keys.findIndex(key => sameValueZero(key, change.key));
		if (change.kind === "set") {
			// A view whose items don't depend on the value, like `$keys`, replaces an item with itself, which is no change.
			this.replaceAt(index, this.project(change.key, change.value));
			return;
		}

		this.keys.splice(index, 1);
		this.removeAt(index);
	}
}

import { reportUncaught } from "../../../utility/reportUncaught";
import type { Collection } from "../Collection";
import { CollectionView } from "../CollectionView";
import type { ItemInput, ItemInputs } from "../ItemInputs";

interface Sorted<T, K> {
	readonly item: T;
	key: K;
}

/**
 * `$sorted` and `$sortedBy`: the source items ordered by key, equal ones in source order, as a stable sort gives. A change
 * finds its place by binary search; a key that's a State moves only its own item when it changes.
 */
export class SortedView<T, K> extends CollectionView<T, Collection<T>> {
	private readonly inputs: ItemInputs<T, K>;
	/** One per source item, in source order. */
	private records: Sorted<T, K>[] = [];
	/** The same records, in view order. */
	private order: Sorted<T, K>[] = [];

	constructor (source: Collection<T>, key: (item: T) => ItemInput<K>, private readonly compare: (a: K, b: K) => number) {
		super(source);
		this.inputs = this.itemInputs(key, (index, value) => {
			const record = this.records[index];
			const from = this.find(record);
			this.order.splice(from, 1);
			record.key = value;
			const to = this.place(record, index);
			this.order.splice(to, 0, record);
			if (to !== from) {
				this.removeAt(from);
				this.insertAt(to, record.item);
			}
		});
	}

	protected rebuild (): T[] {
		this.inputs.reset(this.source);
		this.records = Array.from({ length: this.inputs.length }, (_, index) => ({ item: this.inputs.item(index), key: this.inputs.value(index) }));
		this.order = [...this.records].sort((a, b) => this.compareKeys(a.key, b.key));
		return this.order.map(record => record.item);
	}

	protected sourceChanged (change: CollectionView.ItemChange<T>): void {
		if (change.kind !== "insert") {
			const [record] = this.records.splice(change.index, 1);
			this.inputs.remove(change.index);
			const from = this.find(record);
			this.order.splice(from, 1);
			this.removeAt(from);
		}

		if (change.kind !== "remove") {
			const record: Sorted<T, K> = { item: change.item, key: this.inputs.insert(change.index, change.item) };
			this.records.splice(change.index, 0, record);
			const to = this.place(record, change.index);
			this.order.splice(to, 0, record);
			this.insertAt(to, record.item);
		}
	}

	/** Where `record`, at `index` in the source, goes: after every lesser key, and after equal keys earlier in the source. */
	private place (record: Sorted<T, K>, index: number): number {
		let position = this.bound(record.key);
		for (let before = 0; before < index; before++) {
			if (this.compareKeys(this.records[before].key, record.key) === 0) {
				position++;
			}
		}
		return position;
	}

	/** Where `record` is now. */
	private find (record: Sorted<T, K>): number {
		const found = this.order.indexOf(record, this.bound(record.key));
		// A compare that isn't a consistent order can't be searched; fall back to a scan.
		return found === -1 ? this.order.indexOf(record) : found;
	}

	/** The first position whose key sorts at or after `key`. */
	private bound (key: K): number {
		let low = 0;
		let high = this.order.length;
		while (low < high) {
			const middle = (low + high) >>> 1;
			if (this.compareKeys(this.order[middle].key, key) < 0) {
				low = middle + 1;
			} else {
				high = middle;
			}
		}
		return low;
	}

	private compareKeys (a: K, b: K): number {
		try {
			return this.compare(a, b) || 0;
		} catch (error) {
			reportUncaught(error);
			return 0;
		}
	}
}

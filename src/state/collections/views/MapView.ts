import type { Collection } from "../Collection";
import { CollectionView } from "../CollectionView";
import type { ItemInput, ItemInputs } from "../ItemInputs";

/** `$map`: each source item mapped, in source order; only a changed item is mapped again. */
export class MapView<S, U> extends CollectionView<U, Collection<S>> {
	private readonly inputs: ItemInputs<S, U>;

	constructor (source: Collection<S>, select: (item: S) => ItemInput<U>) {
		super(source);
		this.inputs = this.itemInputs(select, (index, value) => this.replaceAt(index, value));
	}

	protected rebuild (): U[] {
		this.inputs.reset(this.source);
		return Array.from({ length: this.inputs.length }, (_, index) => this.inputs.value(index));
	}

	protected sourceChanged (change: CollectionView.ItemChange<S>): void {
		switch (change.kind) {
			case "insert":
				this.insertAt(change.index, this.inputs.insert(change.index, change.item));
				break;
			case "remove":
				this.inputs.remove(change.index);
				this.removeAt(change.index);
				break;
			case "replace":
				this.replaceAt(change.index, this.inputs.replace(change.index, change.item));
				break;
		}
	}
}

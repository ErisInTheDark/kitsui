import type { Collection } from "../Collection";
import { CollectionView } from "../CollectionView";
import type { ItemInput, ItemInputs } from "../ItemInputs";

/** `$filter`: the source items whose predicate is truthy, in source order; a changed item is only checked again itself. */
export class FilterView<T> extends CollectionView<T, Collection<T>> {
	private readonly inputs: ItemInputs<T, unknown>;

	constructor (source: Collection<T>, predicate: (item: T) => ItemInput<unknown>) {
		super(source);
		this.inputs = this.itemInputs(predicate, (index, value, previous) => {
			if (!value === !previous) {
				return;
			}

			const output = this.outputIndex(index);
			if (value) {
				this.insertAt(output, this.inputs.item(index));
			} else {
				this.removeAt(output);
			}
		});
	}

	protected rebuild (): T[] {
		this.inputs.reset(this.source);
		const items: T[] = [];
		for (let index = 0; index < this.inputs.length; index++) {
			if (this.inputs.value(index)) {
				items.push(this.inputs.item(index));
			}
		}
		return items;
	}

	protected sourceChanged (change: CollectionView.ItemChange<T>): void {
		const index = change.index;
		switch (change.kind) {
			case "insert":
				if (this.inputs.insert(index, change.item)) {
					this.insertAt(this.outputIndex(index), change.item);
				}
				break;
			case "remove": {
				const output = this.outputIndex(index);
				if (this.inputs.remove(index)) {
					this.removeAt(output);
				}
				break;
			}
			case "replace": {
				const output = this.outputIndex(index);
				const was = !!this.inputs.value(index);
				const is = !!this.inputs.replace(index, change.item);
				if (was && is) {
					this.replaceAt(output, change.item);
				} else if (was) {
					this.removeAt(output);
				} else if (is) {
					this.insertAt(output, change.item);
				}
				break;
			}
		}
	}

	/** Where the source item at `index` sits, or would sit, in the view: the count of included items before it. */
	private outputIndex (index: number): number {
		let output = 0;
		for (let before = 0; before < index; before++) {
			if (this.inputs.value(before)) {
				output++;
			}
		}
		return output;
	}
}

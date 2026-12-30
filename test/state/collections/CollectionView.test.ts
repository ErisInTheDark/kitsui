import { afterEach, describe, expect, it } from "vitest";
import { Collection } from "../../../src/state/collections/Collection";
import { CollectionView } from "../../../src/state/collections/CollectionView";
import collectionExtension from "../../../src/state/extensions/collectionExtension";
import { Owner, State } from "../../../src/state/State";

collectionExtension();

/** The first `size` items, kept up to date change by change, as a dependent would write it. */
class WindowView<T> extends CollectionView<T> {
	constructor (source: Collection<T>, private readonly size: number) {
		super(source);
	}

	protected rebuild (): T[] {
		return [...this.source].slice(0, this.size);
	}

	protected sourceChanged (change: CollectionView.ItemChange<T>): void {
		if (change.index >= this.size) {
			return;
		}

		if (change.kind === "replace") {
			this.replaceAt(change.index, change.item);
			return;
		}

		if (change.kind === "insert") {
			this.insertAt(change.index, change.item);
			if (this.items.length > this.size) {
				this.removeAt(this.size);
			}
			return;
		}

		this.removeAt(change.index);
		const next = this.source.at(this.size - 1);
		if (this.source.length >= this.size && next !== undefined) {
			this.insertAt(this.size - 1, next);
		}
	}
}

declare module "../../../src/state/collections/Collection" {
	interface CollectionExtensions<T> {
		/** @hidden */
		$window (size: number): Collection<T>;
	}
}

Collection.extend().prototype.$window = function <T> (this: Collection<T>, size: number): Collection<T> {
	return new WindowView(this, size);
};

const owners: Owner[] = [];

afterEach(() => {
	for (const created of owners.splice(0)) {
		created.dispose();
	}
});

describe("CollectionView", () => {
	it("lets a dependent add its own view to every collection", () => {
		const lifetime = Owner();
		owners.push(lifetime);
		const list = State.List(lifetime, [1, 2, 3, 4]);
		const window = list.$filter(item => item !== 2).$window(2);
		const seconds: (number | null)[] = [];
		window.$at(1).subscribeImmediate(lifetime, value => void seconds.push(value));

		list.insert(0, 0);
		list.removeAt(1);
		list.set(1, 9);
		expect([[...window], seconds]).toEqual([[0, 9], [1, 3, 9]]);
		expect([...list.$window(3)]).toEqual([0, 9, 3]);
	});
});

import { reportUncaught } from "../../utility/reportUncaught";
import { Collection } from "../collections/Collection";
import type { ItemInput } from "../collections/ItemInputs";
import { MapCollection } from "../collections/MapCollection";
import { StateList } from "../collections/StateList";
import { StateMap } from "../collections/StateMap";
import { StateSet } from "../collections/StateSet";
import { ArrayStateView } from "../collections/views/ArrayStateView";
import { DistinctView } from "../collections/views/DistinctView";
import { FilterView } from "../collections/views/FilterView";
import { FlatMapView, type FlatMapResult } from "../collections/views/FlatMapView";
import { GroupByView } from "../collections/views/GroupByView";
import { MapSequenceView } from "../collections/views/MapSequenceViews";
import { MapView } from "../collections/views/MapView";
import { ReverseView } from "../collections/views/ReverseView";
import { SliceView } from "../collections/views/SliceView";
import { SortedView } from "../collections/views/SortedView";
import { State, type Owner, type StateStaticExtensions } from "../State";

declare module "../State" {
	interface StateStaticExtensions {
		/**
		 * Creates a live list: change it in place with `push`, `insert`, `removeAt`, `move`, `set`…, read it like an array,
		 * and react through `$length`, `$at(i)` and views like `$filter`, which hear exactly what changed. Not a State.
		 * @param owner Disposes the list with it.
		 * @param items The first items, copied.
		 * @example
		 * const jobs = State.List<Job>(owner);
		 * jobs.push(job);
		 * jobs.$length.subscribe(owner, length => console.log(length));
		 * @group Collections
		 */
		List<T> (owner: Owner, items?: Iterable<T>): StateList<T>;

		/**
		 * Creates a live set, in insertion order: change it in place with `add` and `delete`, and react through `$has(item)`,
		 * which hears only that item, `$size`, and views. Not a State.
		 * @param owner Disposes the set with it.
		 * @param items The first items, copied.
		 * @group Collections
		 */
		Set<T> (owner: Owner, items?: Iterable<T>): StateSet<T>;

		/**
		 * Creates a live map: change it in place with `set` and `delete`, and react through `$get(key)`, which hears only that
		 * key, `$has(key)`, `$size`, and the `$keys`, `$values` and `$entries` views. Not a State.
		 * @param owner Disposes the map with it.
		 * @param entries The first entries, copied.
		 * @example
		 * const stats = State.Map<Stat, number>(owner);
		 * stats.set(Stat.Strength, 5);
		 * stats.$get(Stat.Strength).subscribe(owner, strength => console.log(strength));
		 * @group Collections
		 */
		Map<K, V> (owner: Owner, entries?: Iterable<readonly [K, V]>): StateMap<K, V>;
	}

	interface StateExtensions<T> {
		/**
		 * This State's array as a live, read-only list, so views like `$filter` and `$sorted` work on it. While watched, each
		 * new array becomes changes for only the stretch that differs. The same list for a state every time.
		 */
		$items<ITEM> (this: State.Readonly<readonly ITEM[]>): Collection<ITEM>;
	}
}

declare module "../collections/Collection" {
	/**
	 * Every view is a live, read-only collection, updated change by change from its source while watched, never copied, and
	 * computed on read while unwatched. Views chain: `jobs.$filter(isUrgent).$sorted(byDeadline).$at(0)`.
	 * Callbacks that may return a State per item follow it while the view is watched, so a change to one item's State updates
	 * only that item. A callback that throws is reported, and its item reads as null.
	 */
	interface CollectionExtensions<T> {
		/** The items whose `predicate` is truthy, in order. `predicate` may return a State per item, like `job => job.$urgent`. */
		$filter<U extends T> (predicate: (item: T) => item is U): Collection<U>;
		$filter (predicate: (item: T) => ItemInput<unknown>): Collection<T>;
		/** Each item mapped, in order. `select` may return a State per item. */
		$map<U> (select: (item: T) => ItemInput<U>): Collection<U>;
		/** The items in `compare` order; equal ones keep the order they entered the view. */
		$sorted (compare: (a: T, b: T) => number): Collection<T>;
		/**
		 * The items ordered by `key`, ascending by default; equal ones keep the order they entered the view. `key` may return a
		 * State per item, like `job => job.$deadline`, and then a change moves only that item.
		 */
		$sortedBy<K> (key: (item: T) => ItemInput<K>, compare?: (a: K, b: K) => number): Collection<T>;
		/** Each item once, where it first occurs, by SameValueZero as `Set` uses. */
		$distinct (): Collection<T>;
		/** The items from `start` up to `end`, as `Array.slice` reads them; negative indexes count from the end. */
		$slice (start?: number, end?: number): Collection<T>;
		/** The items, last first. */
		$reverse (): Collection<T>;
		/** Each item's results, in order: a fixed array per item, or a live collection whose own changes update its stretch. */
		$flatMap<U> (select: (item: T) => FlatMapResult<U>): Collection<U>;
		/**
		 * The items by `key`, as a read-only map from each key to a read-only collection of its items, in order. Groups come in the
		 * order their keys first appeared, and leave the map when they empty. `key` may return a State per item.
		 */
		$groupBy<K> (key: (item: T) => ItemInput<K>): MapCollection<K, Collection<T>>;
	}
}

declare module "../collections/MapCollection" {
	interface MapCollectionExtensions<K, V> {
		/** The keys, in the map's order, as a live read-only collection. The same one every time. */
		readonly $keys: Collection<K>;
		/** The values, in the map's order, as a live read-only collection. The same one every time. */
		readonly $values: Collection<V>;
		/** The entries, in the map's order, as a live read-only collection. The same one every time. */
		readonly $entries: Collection<readonly [K, V]>;
	}
}

let patched = false;

/**
 * Extends State with the static `State.List`, `State.Set` and `State.Map` collection constructors and `state.$items`, and
 * every collection with its `$` views.
 * Safe to call multiple times; subsequent calls are no-ops.
 */
export default function collectionExtension (): void {
	if (patched) {
		return;
	}

	patched = true;

	const StateWithCollections = State as typeof State & StateStaticExtensions;
	StateWithCollections.List = <T>(owner: Owner, items?: Iterable<T>) => new StateList(owner, items);
	StateWithCollections.Set = <T>(owner: Owner, items?: Iterable<T>) => new StateSet(owner, items);
	StateWithCollections.Map = <K, V>(owner: Owner, entries?: Iterable<readonly [K, V]>) => new StateMap(owner, entries);

	const itemLists = new WeakMap<object, ArrayStateView<unknown>>();
	State.extend().prototype.$items = function $items (this: State.Readonly<readonly unknown[]>): Collection<unknown> {
		let list = itemLists.get(this);
		if (list === undefined) {
			itemLists.set(this, list = new ArrayStateView(this));
		}
		return list;
	} as State.Readonly<unknown>["$items"];

	const collection = Collection.extend<unknown>().prototype as Collection<unknown>;
	collection.$filter = function (this: Collection<unknown>, predicate: (item: unknown) => unknown) {
		return new FilterView(this, callback("$filter", predicate, () => false));
	} as Collection<unknown>["$filter"];
	collection.$map = function (this: Collection<unknown>, select: (item: unknown) => unknown) {
		return new MapView(this, callback("$map", select, () => null));
	} as Collection<unknown>["$map"];
	collection.$sorted = function (this: Collection<unknown>, compare: (a: unknown, b: unknown) => number) {
		return new SortedView(this, item => item, callback("$sorted", compare, () => 0));
	} as Collection<unknown>["$sorted"];
	collection.$sortedBy = function (this: Collection<unknown>, key: (item: unknown) => unknown, compare: (a: unknown, b: unknown) => number = ascending) {
		return new SortedView(this, callback("$sortedBy", key, () => null), callback("$sortedBy", compare, () => 0));
	} as Collection<unknown>["$sortedBy"];
	collection.$distinct = function (this: Collection<unknown>) {
		return new DistinctView(this);
	} as Collection<unknown>["$distinct"];
	collection.$slice = function (this: Collection<unknown>, start = 0, end?: number) {
		return new SliceView(this, wholeNumber("$slice", start, 0), end === undefined ? undefined : wholeNumber("$slice", end, 0));
	} as Collection<unknown>["$slice"];
	collection.$reverse = function (this: Collection<unknown>) {
		return new ReverseView(this);
	} as Collection<unknown>["$reverse"];
	collection.$flatMap = function (this: Collection<unknown>, select: (item: unknown) => FlatMapResult<unknown>) {
		return new FlatMapView(this, callback("$flatMap", select, () => []));
	} as Collection<unknown>["$flatMap"];
	collection.$groupBy = function (this: Collection<unknown>, key: (item: unknown) => unknown) {
		return new GroupByView(this, callback("$groupBy", key, () => null));
	} as Collection<unknown>["$groupBy"];

	const map = MapCollection.extend<unknown, unknown>().prototype as MapCollection<unknown, unknown>;
	defineMapView(map, "$keys", key => key);
	defineMapView(map, "$values", (_key, value) => value);
	defineMapView(map, "$entries", (key, value) => [key, value] as const);
}

function ascending (a: unknown, b: unknown): number {
	return a === b ? 0 : (a as number) < (b as number) ? -1 : (a as number) > (b as number) ? 1 : 0;
}

/** `fn`, or, reported, `fallback` when it isn't a function. */
function callback<F extends (...args: never[]) => unknown> (name: string, fn: F, fallback: F): F {
	if (typeof fn === "function") {
		return fn;
	}

	reportUncaught(new TypeError(`${name} needs a function.`));
	return fallback;
}

function wholeNumber (name: string, value: number, fallback: number): number {
	if (Number.isInteger(value)) {
		return value;
	}

	reportUncaught(new TypeError(`${name} needs whole numbers, not ${value}.`));
	return fallback;
}

function defineMapView (prototype: MapCollection<unknown, unknown>, name: "$keys" | "$values" | "$entries", project: (key: unknown, value: unknown) => unknown): void {
	const views = new WeakMap<object, Collection<unknown>>();
	Object.defineProperty(prototype, name, {
		configurable: true,
		get (this: MapCollection<unknown, unknown>): Collection<unknown> {
			let view = views.get(this);
			if (view === undefined) {
				views.set(this, view = new MapSequenceView(this, project));
			}
			return view;
		},
	});
}

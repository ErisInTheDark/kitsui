import { StateList } from "../collections/StateList";
import { StateMap } from "../collections/StateMap";
import { StateSet } from "../collections/StateSet";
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
		 * key, `$has(key)` and `$size`. Not a State.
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
}

let patched = false;

/**
 * Extends State with the static `State.List`, `State.Set` and `State.Map` collection constructors.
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
}

import type { Owner, State } from "../State";
import { CollectionCore } from "./CollectionCore";

/** Protocol interface for extending every {@link MapCollection} with more methods, as {@link CollectionExtensions} does for sequences. */
export interface MapCollectionExtensions<K, V> { }

/**
 * A live map of keys to values: a {@link StateMap}, or a read-only one like `$groupBy`'s groups.
 *
 * Not a State. Plain reads (`get`, `has`, `size`, iterating) are exact and never reactive. `$get(key)`, `$has(key)` and `$size`
 * are States, each hearing only the changes that reach it: `$get(key)` only that key's value, `$has` and `$size` only keys
 * coming and going. Nothing is kept for a map nobody watches.
 */
export abstract class MapCollection<K, V> extends CollectionCore<MapCollection.Change<K, V>> implements Iterable<[K, V]> {
	abstract get size (): number;
	abstract get (key: K): V | undefined;
	abstract has (key: K): boolean;
	abstract keys (): MapIterator<K>;
	abstract values (): MapIterator<V>;
	abstract entries (): MapIterator<[K, V]>;

	[Symbol.iterator] (): MapIterator<[K, V]> {
		return this.entries();
	}

	/** The number of entries, as a State. */
	get $size (): State.Readonly<number> {
		return this.aspect("whole", "size", null, () => this.size);
	}

	/** The value at `key`, or null when absent, as a State that hears only that key. The same State while anything links it. */
	$get (key: K): State.Readonly<V | null> {
		return this.aspect("key", "get", key, () => this.get(key) ?? null);
	}

	/** Whether `key` is present, as a State that hears only that key coming and going. */
	$has (key: K): State.Readonly<boolean> {
		return this.aspect("key", "has", key, () => this.has(key));
	}

	/** Records that `key` now maps to `value`, for subclasses: call after the entries changed. */
	protected emitSet (key: K, value: V, previous: V | undefined, added: boolean): void {
		if (this.watched) this.changed(() => ({ kind: "set", key, value, previous, added }));
		else this.touch();
	}

	/** Records that `key`, which mapped to `value`, was deleted, for subclasses: call after the entries changed. */
	protected emitDelete (key: K, value: V): void {
		if (this.watched) this.changed(() => ({ kind: "delete", key, value }));
		else this.touch();
	}

	/** Records that the entries changed wholesale, for subclasses: call after the entries changed. */
	protected emitReset (): void {
		this.changed(RESET_CHANGE);
	}

	protected refreshAspects (change: MapCollection.Change<K, V>): void {
		if (change.kind === "reset") {
			this.refreshWhole();
			this.refreshKeys();
			return;
		}

		if (change.kind === "delete" || change.added) {
			this.refreshWhole();
		}
		this.refreshKey(change.key);
	}

	/** Returns the MapCollection class for prototype extension. Declare added members on {@link MapCollectionExtensions}. */
	static extend<K = unknown, V = unknown> (): abstract new (owner: Owner | "unowned") => MapCollection<K, V> {
		return MapCollection as unknown as abstract new (owner: Owner | "unowned") => MapCollection<K, V>;
	}
}

export interface MapCollection<K, V> extends MapCollectionExtensions<K, V> { }

export namespace MapCollection {
	/** One change to a map, in order: a key set (`added` when it's new), a key deleted, or a reset, where anything may have changed. */
	export type Change<K, V> =
		| { readonly kind: "set"; readonly key: K; readonly value: V; readonly previous: V | undefined; readonly added: boolean }
		| { readonly kind: "delete"; readonly key: K; readonly value: V }
		| { readonly kind: "reset" };
}

const RESET: MapCollection.Change<never, never> = { kind: "reset" };
const RESET_CHANGE = (): MapCollection.Change<never, never> => RESET;

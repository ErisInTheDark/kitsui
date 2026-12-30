import { reportUncaught } from "../../utility/reportUncaught";
import { State, type CleanupFunction, type Owner } from "../State";
import { CollectionCore } from "./CollectionCore";
import { applyDiff } from "./diff";

/**
 * Protocol interface for extending every {@link Collection} with more methods, like custom `$` views.
 * @example
 * declare module "@inthedark/kitsui" {
 *   interface CollectionExtensions<T> {
 *     $window (size: number): Collection<T>;
 *   }
 * }
 * Collection.extend().prototype.$window = function (size) { return new WindowView(this, size); };
 */
export interface CollectionExtensions<T> { }

/**
 * A live, ordered sequence of items: a {@link StateList}, a {@link StateSet}, or a read-only view of another collection.
 *
 * A collection is not a State. Plain reads (`at`, `length`, iterating) are exact and never reactive. Its `$` members are the
 * reactive reads: `$length` and `$at(i)` are States, each hearing only the changes that reach it, and views like `$filter`
 * are live collections updated change by change, never copied. Render one with `breakdown` or `append`.
 *
 * Nothing is kept for a collection nobody watches: changing it then costs no more than changing the array or set under it.
 */
export abstract class Collection<T> extends CollectionCore<Collection.Change<T>> implements Iterable<T> {
	/** The number of items. */
	abstract get length (): number;

	/** The item at `index`, counting back from the end when negative, or undefined when out of range. */
	abstract at (index: number): T | undefined;

	abstract [Symbol.iterator] (): Iterator<T>;

	/** The first index of `item`, by `===`, or -1. */
	indexOf (item: T): number {
		let index = 0;
		for (const candidate of this) {
			if (candidate === item) {
				return index;
			}
			index++;
		}
		return -1;
	}

	/** Whether the collection has `item`, by SameValueZero, as `Array.includes`. */
	includes (item: T): boolean {
		for (const candidate of this) {
			if (sameValueZero(candidate, item)) {
				return true;
			}
		}
		return false;
	}

	/** A copy of the items, as an array. */
	toArray (): T[] {
		return [...this];
	}

	/** The number of items, as a State. */
	get $length (): State.Readonly<number> {
		return this.aspect("whole", "length", null, () => this.length);
	}

	/**
	 * Whatever is at `index`, or null when out of range, as a State. It hears every change that moves something into or out
	 * of that index, like an insert before it. The same State is returned for an index while anything links it.
	 * A negative or non-integer index is reported, and gives a State that is always null.
	 */
	$at (index: number): State.Readonly<T | null> {
		if (!Number.isInteger(index) || index < 0) {
			reportUncaught(new TypeError(`$at needs an index that is a whole number of 0 or more, not ${index}.`));
			return State.Readonly(null);
		}

		return this.aspect("index", "at", index, () => this.at(index) ?? null);
	}

	/**
	 * Records that `item` was inserted at `index`, for subclasses: call right after that one change, before the next, so watchers
	 * reading the collection while they hear it see it as the record describes. The same goes for every emitter.
	 */
	protected emitInsert (index: number, item: T): void {
		if (this.watched) this.changed(() => ({ kind: "insert", index, item }));
		else this.touch();
	}

	/** Records that `item` was removed from `index`, for subclasses: call after the items changed. */
	protected emitRemove (index: number, item: T): void {
		if (this.watched) this.changed(() => ({ kind: "remove", index, item }));
		else this.touch();
	}

	/** Records that the item at `index` became `item`, for subclasses: call after the items changed. */
	protected emitReplace (index: number, item: T, previous: T): void {
		if (this.watched) this.changed(() => ({ kind: "replace", index, item, previous }));
		else this.touch();
	}

	/** Records that the items changed wholesale, for subclasses: call after the items changed. */
	protected emitReset (): void {
		this.changed(RESET_CHANGE);
	}

	/**
	 * Changes `items`, the array this collection reads from, into `next`, as the few insertions, removals and replacements that
	 * cover the stretch that differs, emitting each and heard as one change.
	 */
	protected syncItems (items: T[], next: readonly T[]): void {
		this.batch(() => applyDiff(items, next, {
			insert: (index, item) => this.emitInsert(index, item),
			remove: (index, item) => this.emitRemove(index, item),
			replace: (index, item, previous) => this.emitReplace(index, item, previous),
		}));
	}

	protected refreshAspects (change: Collection.Change<T>): void {
		this.refreshWhole();
		if (change.kind === "reset") {
			this.refreshIndexes(0);
		} else {
			this.refreshIndexes(change.index, change.kind === "replace");
		}
	}

	/**
	 * Returns the Collection class for prototype extension, so every collection, kitsui's and yours, gains the members you add.
	 * Declare them on {@link CollectionExtensions}.
	 */
	static extend<T = unknown> (): abstract new (owner: Owner | "unowned") => Collection<T> {
		return Collection as unknown as abstract new (owner: Owner | "unowned") => Collection<T>;
	}
}

export interface Collection<T> extends CollectionExtensions<T> { }

export namespace Collection {
	/**
	 * One change to a collection, in order: an item inserted, removed or replaced at an index, or a reset, where everything may
	 * have changed. A move is a remove followed by an insert. Views apply these to update themselves.
	 */
	export type Change<T> =
		| { readonly kind: "insert"; readonly index: number; readonly item: T }
		| { readonly kind: "remove"; readonly index: number; readonly item: T }
		| { readonly kind: "replace"; readonly index: number; readonly item: T; readonly previous: T }
		| { readonly kind: "reset" };
}

const RESET: Collection.Change<never> = { kind: "reset" };
const RESET_CHANGE = (): Collection.Change<never> => RESET;

/** Equality as `Map` keys, `Set` items and `includes` use it: `===`, except that NaN equals NaN. @internal */
export function sameValueZero (a: unknown, b: unknown): boolean {
	return a === b || (a !== a && b !== b);
}

/** Whether `value` is a kitsui collection. @internal */
export function isCollection (value: unknown): value is Collection<unknown> {
	return value instanceof Collection;
}

/** The state-shaped source `breakdown` and `append` follow for a collection: its value is the collection, heard once per flush after changes. @internal */
export interface CollectionSource<C> {
	readonly value: C;
	subscribe (owner: Owner, listener: (value: C) => void): CleanupFunction;
	subscribeImmediate (owner: Owner, listener: (value: C) => void): CleanupFunction;
}

/** @internal */
export function collectionSource<C extends CollectionCore<unknown>> (collection: C): CollectionSource<C> {
	const changed = collection._changed;
	return {
		get value (): C {
			return collection;
		},
		subscribe: (owner, listener) => changed.subscribe(owner, () => listener(collection)),
		subscribeImmediate: (owner, listener) => changed.subscribeImmediate(owner, () => listener(collection)),
	};
}

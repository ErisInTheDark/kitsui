import { reportUncaught } from "../../utility/reportUncaught";
import { State, type Owner, type StateEqualityFunction } from "../State";

/** Which changes reach a live aspect: every change, changes at or before its index, or changes to its key. */
export type AspectReach = "whole" | "index" | "key";

// Typed loosely so an accessor can replace `value`, which State declares as a property.
const StateBase = State.extend() as unknown as new (owner: Owner | null, value: unknown, options: object) => any;

/**
 * One value read from a collection, like its length or one key's value, as a read-only State. Reads are always exact.
 * While linked, its collection refreshes it on each change that reaches it, and equality decides whether listeners hear.
 * It needs no owner: the collection keeps it while linked, and forgets it after.
 */
export class CollectionAspect<T> extends StateBase {
	private live = false;

	constructor (
		private readonly registry: AspectRegistry,
		readonly reach: AspectReach,
		readonly tag: string,
		readonly key: unknown,
		private readonly read: () => T,
		equals?: StateEqualityFunction<T>,
	) {
		super(null, read(), { detached: true, equals });
	}

	get value (): T {
		return this.read();
	}

	isMutable (): boolean {
		return false;
	}

	set (): T {
		reportUncaught(new TypeError("Collection aspects are read-only; change the collection instead."));
		return this.read();
	}

	update (): T {
		return this.set();
	}

	/** Lets listeners hear the current value, if it differs from what they last heard. */
	refresh (): void {
		if (this.disposed) {
			return;
		}

		const next = this.read();
		if (!this.equalityFunction(this.currentValue, next)) {
			this.commit(next, false);
		}
	}

	protected linksChanged (): void {
		const live = !this.disposed && (this.immediateLinks !== null || this.queuedLinks !== null);
		if (live === this.live) {
			return;
		}

		this.live = live;
		this.registry.setLive(this, live);
		if (live) {
			// Listeners arriving hear only later changes.
			this.clear(this.read());
		}
	}
}

type Aspects = Map<unknown, CollectionAspect<unknown>[]>;

/** A collection's linked aspects, by reach and key, so a change refreshes only those it reaches. */
export class AspectRegistry {
	private whole: Aspects | null = null;
	private index: Aspects | null = null;
	private key: Aspects | null = null;

	/** @param counted Hears each aspect becoming live (1) or not (-1). */
	constructor (private readonly collection: { readonly disposed: boolean }, private readonly counted: (delta: 1 | -1) => void) { }

	get hasIndexes (): boolean {
		return this.index !== null;
	}

	/** The live aspect of this tag and key, or a new one: the same State for a key while anything links it. */
	aspect<T> (reach: AspectReach, tag: string, key: unknown, read: () => T, equals?: StateEqualityFunction<T>): State.Readonly<T> {
		const live = this[reach]?.get(key)?.find(aspect => aspect.tag === tag);
		return (live as State.Readonly<T> | undefined) ?? this.fresh(reach, tag, key, read, equals);
	}

	/** A new aspect, never shared, even with live ones of the same tag and key. */
	fresh<T> (reach: AspectReach, tag: string, key: unknown, read: () => T, equals?: StateEqualityFunction<T>): State.Readonly<T> {
		return new CollectionAspect(this, reach, tag, key, read, equals) as unknown as State.Readonly<T>;
	}

	setLive (aspect: CollectionAspect<unknown>, live: boolean): void {
		if (this.collection.disposed) {
			return;
		}

		const reach = aspect.reach;
		const aspects = this[reach];
		if (live) {
			const registry = aspects ?? (this[reach] = new Map());
			const list = registry.get(aspect.key);
			registry.set(aspect.key, list ? [...list, aspect] : [aspect]);
			this.counted(1);
			return;
		}

		const list = aspects?.get(aspect.key)?.filter(candidate => candidate !== aspect);
		if (list?.length) {
			aspects!.set(aspect.key, list);
		} else if (aspects) {
			aspects.delete(aspect.key);
			if (aspects.size === 0) {
				this[reach] = null;
			}
		}
		this.counted(-1);
	}

	refreshWhole (): void {
		refreshAll(this.whole);
	}

	refreshWholeKey (key: unknown): void {
		refreshList(this.whole?.get(key));
	}

	refreshKey (key: unknown): void {
		refreshList(this.key?.get(key));
	}

	refreshKeys (): void {
		refreshAll(this.key);
	}

	/** Refreshes the `$at` aspects at `from` and after, or only at `from` when `only` is set. */
	refreshIndexes (from: number, only: boolean): void {
		const aspects = this.index;
		if (aspects === null) {
			return;
		}

		if (only) {
			refreshList(aspects.get(from));
			return;
		}

		for (const [index, list] of [...aspects]) {
			if ((index as number) >= from) {
				refreshList(list);
			}
		}
	}

	disposeAll (): void {
		const registries = [this.whole, this.index, this.key];
		this.whole = null;
		this.index = null;
		this.key = null;
		for (const registry of registries) {
			for (const list of registry?.values() ?? []) {
				for (const aspect of list) {
					aspect.dispose();
				}
			}
		}
	}
}

function refreshList (list: readonly CollectionAspect<unknown>[] | undefined): void {
	if (list === undefined) {
		return;
	}

	for (const aspect of list) {
		try {
			aspect.refresh();
		} catch (error) {
			reportUncaught(error);
		}
	}
}

function refreshAll (registry: Aspects | null): void {
	if (registry === null) {
		return;
	}

	for (const list of [...registry.values()]) {
		refreshList(list);
	}
}

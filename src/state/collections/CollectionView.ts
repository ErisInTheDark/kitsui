import { Collection } from "./Collection";
import type { CollectionCore } from "./CollectionCore";
import { ItemInputs, type ItemInput } from "./ItemInputs";
import { SourceLink } from "./SourceLink";

/**
 * A live, read-only collection computed from a source collection, like `$filter` or `$sorted`. Extend it for your own views.
 *
 * While watched, it hears each source change and updates incrementally in {@link sourceChanged}, telling its own watchers through
 * {@link insertAt}, {@link removeAt} and {@link replaceAt}. A source reset rebuilds it with {@link rebuild}. Unwatched, it
 * follows nothing and keeps nothing awake, and a read rebuilds it only when the source changed since.
 * Callbacks that may return a State per item go through {@link itemInputs}, which follows those States while the view is watched.
 *
 * @example
 * class WindowView<T> extends CollectionView<T> {
 *   constructor (source: Collection<T>, private readonly size: number) { super(source); }
 *   protected rebuild (): T[] { return [...this.source].slice(0, this.size); }
 *   protected sourceChanged (): void { this.resetTo(this.rebuild()); }
 * }
 */
export abstract class CollectionView<T, SOURCE extends CollectionCore<unknown> = Collection<T>> extends Collection<T> {
	/** The view's items. Change them only through the emitters, so watchers hear. */
	protected items: T[] = [];
	private readonly link: SourceLink<CollectionView.SourceChange<SOURCE>>;
	private inputLists: Array<Pick<ItemInputs<never, unknown>, "setLive" | "stale">> | null = null;

	constructor (protected readonly source: SOURCE) {
		super("unowned");
		this.link = new SourceLink(source as unknown as CollectionCore<CollectionView.SourceChange<SOURCE>>, {
			rebuildSilently: () => {
				this.items = this.rebuild();
				this.touch();
			},
			setLive: live => {
				for (const inputs of this.inputLists ?? []) {
					inputs.setLive(live);
				}
			},
			sourceChanged: change => this.sourceChanged(change as Exclude<CollectionView.SourceChange<SOURCE>, { readonly kind: "reset" }>),
			sourceReset: () => this.resetTo(this.rebuild()),
			stale: () => this.inputLists?.some(inputs => inputs.stale) === true || this.isStale(),
		});
	}

	get length (): number {
		this.link.sync();
		return this.items.length;
	}

	at (index: number): T | undefined {
		this.link.sync();
		return this.items.at(index);
	}

	indexOf (item: T): number {
		this.link.sync();
		return this.items.indexOf(item);
	}

	includes (item: T): boolean {
		this.link.sync();
		return this.items.includes(item);
	}

	[Symbol.iterator] (): Iterator<T> {
		this.link.sync();
		return this.items.values();
	}

	/** @internal */
	get _version (): number {
		this.link.sync();
		return super._version;
	}

	/** Computes every item from the source. Runs on first read, after a source reset, and on reads after unwatched changes. */
	protected abstract rebuild (): T[];

	/** Applies one source change, other than a reset, while watched. */
	protected abstract sourceChanged (change: Exclude<CollectionView.SourceChange<SOURCE>, { readonly kind: "reset" }>): void;

	/** Whether something this view reads besides its source and its item inputs changed while unwatched. */
	protected isStale (): boolean {
		return false;
	}

	/** Runs when the view starts or stops being watched, after it started or stopped following its source. */
	protected liveChanged (_live: boolean): void {
		// Views reading more than their source override.
	}

	/**
	 * Callback results, one per source item, for a callback that may return a State per item. They are followed while this
	 * view is watched; `changed` hears one changing, with its item's index, and should update that item.
	 */
	protected itemInputs<S, U> (select: (item: S) => ItemInput<U>, changed: (index: number, value: U, previous: U) => void): ItemInputs<S, U> {
		const inputs = new ItemInputs(select, changed);
		(this.inputLists ??= []).push(inputs);
		return inputs;
	}

	protected insertAt (index: number, item: T): void {
		this.items.splice(index, 0, item);
		this.emitInsert(index, item);
	}

	protected removeAt (index: number): T {
		const [item] = this.items.splice(index, 1);
		this.emitRemove(index, item);
		return item;
	}

	protected replaceAt (index: number, item: T): void {
		const previous = this.items[index];
		if (Object.is(previous, item)) {
			return;
		}

		this.items[index] = item;
		this.emitReplace(index, item, previous);
	}

	/** Replaces every item, as one reset. */
	protected resetTo (items: T[]): void {
		this.items = items;
		this.emitReset();
	}

	/** Changes the items into `next`, as the few insertions, removals and replacements that cover the stretch that differs. */
	protected syncTo (next: readonly T[]): void {
		this.syncItems(this.items, next);
	}

	protected watchedChanged (watched: boolean): void {
		this.link.watch(watched);
		this.liveChanged(watched);
	}
}

export namespace CollectionView {
	/** The change records a view's source sends. */
	export type SourceChange<SOURCE> = SOURCE extends CollectionCore<infer CHANGE> ? CHANGE : never;

	/** A sequence change a view applies in `sourceChanged`: anything but a reset. */
	export type ItemChange<T> = Exclude<Collection.Change<T>, { readonly kind: "reset" }>;
}

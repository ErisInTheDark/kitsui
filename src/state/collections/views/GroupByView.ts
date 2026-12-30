import { Collection, sameValueZero } from "../Collection";
import { ItemInputs, type ItemInput } from "../ItemInputs";
import { MapCollection } from "../MapCollection";
import { SourceLink } from "../SourceLink";

/** One group of a `$groupBy`: the source items with its key, in source order. Read-only; its map changes it. */
class Group<T> extends Collection<T> {
	items: T[] = [];

	constructor (private readonly view: GroupByView<T, unknown>) {
		super("unowned");
	}

	get length (): number {
		this.view.sync();
		return this.items.length;
	}

	at (index: number): T | undefined {
		this.view.sync();
		return this.items.at(index);
	}

	[Symbol.iterator] (): Iterator<T> {
		this.view.sync();
		return this.items.values();
	}

	get _version (): number {
		this.view.sync();
		return super._version;
	}

	get isWatched (): boolean {
		return this.watched;
	}

	insertItem (index: number, item: T): void {
		this.items.splice(index, 0, item);
		this.emitInsert(index, item);
	}

	removeItem (index: number): void {
		const [item] = this.items.splice(index, 1);
		this.emitRemove(index, item);
	}

	/** Takes new items while the map is unwatched: nobody hears, but a later read sees them. */
	replaceSilently (items: T[]): void {
		this.items = items;
		this.touch();
	}

	protected watchedChanged (watched: boolean): void {
		this.view.groupWatched(watched);
	}
}

/**
 * `$groupBy`: the source items by key, as a read-only map from each key to a read-only collection of its items in source order.
 * Groups come in the order their keys first appeared, and a group leaves the map when it empties. A key that's a State moves
 * only its own item when it changes. Watching one group keeps the whole map up to date.
 */
export class GroupByView<T, K> extends MapCollection<K, Collection<T>> {
	private readonly link: SourceLink<Collection.Change<T>>;
	private readonly inputs: ItemInputs<T, K>;
	private groups = new Map<K, Group<T>>();
	/** Emptied groups something still watches, kept so the same collection fills again if its key comes back. */
	private emptied = new Map<K, Group<T>>();
	private watchedGroups = 0;

	constructor (private readonly source: Collection<T>, key: (item: T) => ItemInput<K>) {
		super("unowned");
		this.inputs = new ItemInputs(key, (index, value, previous) => {
			this.leave(previous, this.memberIndex(index, previous));
			this.join(value, this.memberIndex(index, value), this.inputs.item(index));
		});
		this.link = new SourceLink(source, {
			rebuildSilently: () => this.rebuild(false),
			setLive: live => this.inputs.setLive(live),
			sourceChanged: change => this.sourceChanged(change as Exclude<Collection.Change<T>, { readonly kind: "reset" }>),
			sourceReset: () => this.rebuild(true),
			stale: () => this.inputs.stale,
		});
	}

	get size (): number {
		this.sync();
		return this.groups.size;
	}

	get (key: K): Collection<T> | undefined {
		this.sync();
		return this.groups.get(key);
	}

	has (key: K): boolean {
		this.sync();
		return this.groups.has(key);
	}

	keys (): MapIterator<K> {
		this.sync();
		return this.groups.keys();
	}

	values (): MapIterator<Collection<T>> {
		this.sync();
		return this.groups.values();
	}

	entries (): MapIterator<[K, Collection<T>]> {
		this.sync();
		return this.groups.entries();
	}

	/** @internal */
	get _version (): number {
		this.sync();
		return super._version;
	}

	/** @internal */
	sync (): void {
		this.link.sync();
	}

	/** @internal */
	groupWatched (watched: boolean): void {
		const before = this.watchedGroups > 0 || this.watched;
		this.watchedGroups += watched ? 1 : -1;
		const after = this.watchedGroups > 0 || this.watched;
		if (before !== after) {
			this.link.watch(after);
		}
	}

	protected watchedChanged (watched: boolean): void {
		if (this.watchedGroups === 0) {
			this.link.watch(watched);
		}
	}

	private sourceChanged (change: Exclude<Collection.Change<T>, { readonly kind: "reset" }>): void {
		const index = change.index;
		if (change.kind !== "insert") {
			const key = this.inputs.value(index);
			const member = this.memberIndex(index, key);
			this.inputs.remove(index);
			this.leave(key, member);
		}

		if (change.kind !== "remove") {
			const key = this.inputs.insert(index, change.item);
			this.join(key, this.memberIndex(index, key), change.item);
		}
	}

	private join (key: K, member: number, item: T): void {
		const group = this.groups.get(key);
		if (group !== undefined) {
			group.insertItem(member, item);
			return;
		}

		const created = this.emptied.get(key) ?? new Group(this as GroupByView<T, unknown>);
		this.emptied.delete(key);
		this.groups.set(key, created);
		created.insertItem(0, item);
		this.emitSet(key, created, undefined, true);
	}

	private leave (key: K, member: number): void {
		const group = this.groups.get(key);
		if (group === undefined) {
			return;
		}

		group.removeItem(member);
		if (group.items.length > 0) {
			return;
		}

		this.groups.delete(key);
		if (group.isWatched) {
			this.emptied.set(key, group);
		}
		this.emitDelete(key, group);
	}

	/** Where the source item at `index` sits, or would sit, in the group of `key`: the count of earlier items with that key. */
	private memberIndex (index: number, key: K): number {
		let member = 0;
		for (let before = 0; before < index; before++) {
			if (sameValueZero(this.inputs.value(before), key)) {
				member++;
			}
		}
		return member;
	}

	private rebuild (announce: boolean): void {
		this.inputs.reset(this.source);
		const members = new Map<K, T[]>();
		for (let index = 0; index < this.inputs.length; index++) {
			const key = this.inputs.value(index);
			let list = members.get(key);
			if (list === undefined) {
				members.set(key, list = []);
			}
			list.push(this.inputs.item(index));
		}

		const previous = this.groups;
		this.groups = new Map();
		for (const [key, items] of members) {
			const group = previous.get(key) ?? this.emptied.get(key) ?? new Group(this as GroupByView<T, unknown>);
			this.emptied.delete(key);
			previous.delete(key);
			this.groups.set(key, group);
			this.fill(group, items, announce);
		}
		for (const [key, group] of previous) {
			this.fill(group, [], announce);
			if (group.isWatched) {
				this.emptied.set(key, group);
			}
		}

		if (announce) {
			this.emitReset();
		} else {
			this.touch();
		}
	}

	private fill (group: Group<T>, items: T[], announce: boolean): void {
		if (!announce) {
			group.replaceSilently(items);
			return;
		}

		for (let index = group.items.length - 1; index >= 0; index--) {
			group.removeItem(index);
		}
		items.forEach((item, index) => group.insertItem(index, item));
	}
}

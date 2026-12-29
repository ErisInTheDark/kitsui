import { attachLink, CleanupLink, linkCleanup, State, StateLink, type Owner } from "../state/State";
import type { Emitter } from "./Emitter";
import { reportUncaught } from "../utility/reportUncaught";
import { byPriorityDescending, mergeByPriority } from "./priority";
import { KeyedWhere, WhereSelection, type WhereFilter } from "./Where";

/** The erased shape every event handler is stored as: an emitter's host or a DOM event first. Typed handlers are cast to this at the public boundary. */
export type StoredHandler = (subject: unknown, ...args: never[]) => unknown;

/** What a subscription is made with: a handler, or a state holding one, which `null` turns off. */
export type HandlerInput = StoredHandler | State.Readonly<StoredHandler | null | undefined>;

type EventWarning = Emitter.Warning;

/** How many subscriptions an event can have before the `possible-leak` warning, unless a `limit` says otherwise. */
const DEFAULT_LIMIT = 200;

const warned = new Set<string>();

function defaultWarn (warning: EventWarning): void {
	const key = `${warning.kind} ${warning.event}`;
	if (!warned.has(key)) {
		warned.add(key);
		console.warn(`kitsui event ${warning.kind}: ${warning.event}`, warning.host);
	}
}

let warnHandler: (warning: EventWarning) => void = defaultWarn;

/** Process-wide, like `traceOrphans`. `null` restores the default, which logs each kind of warning for each event once. */
export function setWarningHandler (handler: ((warning: EventWarning) => void) | null): void {
	warnHandler = handler ?? defaultWarn;
}

export function warn (warning: EventWarning): void {
	warnHandler(warning);
}

let nextCellIndex = 0;
const cells = new Map<string, EventCell>();

/** One event name, interned for the whole process. Its index addresses per-class tables and versions without a map lookup. */
export class EventCell {
	readonly index = nextCellIndex++;

	constructor (readonly name: string) { }
}

export function cellFor (name: string): EventCell {
	let cell = cells.get(name);
	if (cell === undefined) {
		cell = new EventCell(name);
		cells.set(name, cell);
	}

	return cell;
}

export const NO_SUBSCRIPTIONS: readonly never[] = [];

function handlerOf (value: unknown): StoredHandler | null {
	if (value === null || value === undefined) {
		return null;
	}

	if (typeof value === "function") {
		return value as StoredHandler;
	}

	reportUncaught(new TypeError("Unsupported listener source value."));
	return null;
}

/** Follows a handler state for one subscription. */
class HandlerSource extends StateLink<unknown> {
	constructor (private readonly subscription: Subscription) {
		super();
	}

	notify (value: unknown): void {
		this.subscription.handler = handlerOf(value);
	}
}

let nextSequence = 0;

/** One subscription, and its own owner cleanup link. Installing a plain handler allocates this record and no closures. */
export class Subscription extends CleanupLink {
	readonly sequence = nextSequence++;
	/** What fires now; `null` while a handler state holds none. */
	handler: StoredHandler | null;
	/** Which emitting hosts this fires for, decided by the class table's {@link WhereSelection}; `null` for every one. */
	where: WhereFilter | null = null;
	private consumed = false;
	private source: HandlerSource | null = null;

	constructor (
		private readonly list: SubscriptionList,
		readonly key: HandlerInput,
		readonly priority: number,
		public once: boolean,
	) {
		super();
		this.handler = typeof key === "function" ? key : null;
	}

	/**
	 * The handler to fire now, or `null` if this mustn't fire. A once subscription is consumed before its handler runs, so a reentrant
	 * emit, or an outer emit still walking its snapshot, cannot fire it again and a throwing handler cannot keep it.
	 * One whose handler state holds nothing is skipped, and a once one stays for a later emit.
	 */
	take (): StoredHandler | null {
		const handler = this.handler;
		if (handler === null) {
			return null;
		}
		if (!this.once) {
			return handler;
		}

		if (this.consumed) {
			return null;
		}

		this.consumed = true;
		this.remove();
		return handler;
	}

	/** Links this to `owner`, and to its handler state, replacing earlier links and where. */
	bind (owner: Owner | null, once: boolean, where: WhereFilter | null): void {
		this.once = once;
		this.where = where;
		this.releaseCleanup();
		this.source?.unsubscribe();
		this.source = null;
		if (owner !== null) {
			linkCleanup(owner, this);
		}

		const key = this.key;
		if (typeof key !== "function") {
			const state = key as State<unknown>;
			const source = this.source = new HandlerSource(this);
			// An owner gives an ownerless handler state its implicit owner, as any subscription would.
			if (owner === null) {
				attachLink(state, source);
			} else {
				state._link(owner, source);
			}
			this.handler = handlerOf(state.value);
		}
	}

	remove (): void {
		this.releaseCleanup();
		this.detach();
	}

	runCleanup (): void {
		this.detach();
	}

	private detach (): void {
		this.source?.unsubscribe();
		this.source = null;
		this.list.delete(this);
	}
}

/** The subscriptions of one event at one scope. Records stay in insertion order; dispatch reads the sorted lists built from them. */
export abstract class SubscriptionList {
	records: readonly Subscription[] = NO_SUBSCRIPTIONS;

	constructor (readonly cell: EventCell) { }

	protected abstract changed (): void;

	/** @returns the new record count, so the caller can apply its subscription limit. */
	add (owner: Owner | null, key: HandlerInput, priority: number, once: boolean, where: WhereFilter | null): number {
		const existing = this.find(key, priority);
		if (existing !== undefined) {
			existing.bind(owner, once, where);
			// The where may have changed, and with it which hosts this fires for.
			this.changed();
			return this.records.length;
		}

		const record = new Subscription(this, key, priority, once);
		this.records = [...this.records, record];
		record.bind(owner, once, where);
		this.changed();
		return this.records.length;
	}

	find (key: HandlerInput, priority: number): Subscription | undefined {
		for (const record of this.records) {
			if (record.key === key && record.priority === priority) {
				return record;
			}
		}

		return undefined;
	}

	delete (record: Subscription): void {
		const index = this.records.indexOf(record);
		if (index !== -1) {
			this.records = this.records.length === 1 ? NO_SUBSCRIPTIONS : this.records.filter(existing => existing !== record);
			this.changed();
		}
	}

	/** Releases every subscription, as their owners disposing would. */
	clear (): void {
		for (const record of this.records) {
			record.remove();
		}
	}
}

/**
 * Adds a subscription, warning once the list passes its limit.
 * @param limit The event's own limit, if it set one.
 */
export function subscribe (list: SubscriptionList, limit: number | undefined, owner: Owner | null, key: HandlerInput, priority = 0, once: boolean, host: unknown, where: WhereFilter | null = null): void {
	if (typeof key !== "function" && !(key instanceof State)) {
		reportUncaught(new TypeError("An event handler must be a function or a state of one."));
		return;
	}
	if (typeof priority !== "number") {
		reportUncaught(new TypeError(`Invalid event priority ${String(priority)}`));
		priority = 0;
	}
	if (where !== null && typeof where !== "function" && !(where instanceof KeyedWhere)) {
		reportUncaught(new TypeError("where takes a function returning a state."));
		return;
	}

	const count = list.add(owner, key, priority, once, where);
	const max = limit ?? DEFAULT_LIMIT;
	if (count > max) {
		warn({ count, event: list.cell.name, host, kind: "possible-leak", max });
	}
}

/** Whether any of `subscriptions` would fire. */
export function anyHandler (subscriptions: readonly Subscription[]): boolean {
	for (let index = 0; index < subscriptions.length; index++) {
		if (subscriptions[index].handler !== null) {
			return true;
		}
	}

	return false;
}

class ClassSubscriptionList extends SubscriptionList {
	constructor (cell: EventCell, private readonly info: ClassInfo) {
		super(cell);
	}

	protected changed (): void {
		this.info.invalidate(this.cell);
	}
}

/** One scope's lists, one per event it has had subscriptions for. An array because that is few. */
export type InstanceLists = InstanceSubscriptionList[];

export function findInstanceList<LIST extends InstanceSubscriptionList> (lists: readonly LIST[] | null, cell: EventCell): LIST | undefined {
	if (lists !== null) {
		for (let index = 0; index < lists.length; index++) {
			if (lists[index].cell === cell) {
				return lists[index];
			}
		}
	}

	return undefined;
}

export class InstanceSubscriptionList extends SubscriptionList implements TableCache {
	private sortedRecords: readonly Subscription[] | null = null;
	private merged: readonly Subscription[] | null = null;
	/** The class handlers `merged` was made from. */
	private mergedFrom: readonly Subscription[] | null = null;
	/** The table this is registered with, which clears `merged` when it's dropped. */
	private retained: ClassTable | null = null;
	private weak: WeakRef<TableCache> | null = null;

	protected changed (): void {
		this.sortedRecords = null;
		this.merged = null;
	}

	/** These subscriptions by descending priority, until they change. */
	get sorted (): readonly Subscription[] {
		return this.sortedRecords ??= this.records.slice().sort(byPriorityDescending);
	}

	/** `handlers`, from `table`, merged with these, kept while neither changes. */
	mergedWith (table: ClassTable, handlers: readonly Subscription[]): readonly Subscription[] {
		if (this.merged === null || this.mergedFrom !== handlers) {
			this.merged = mergeByPriority(handlers, this.sorted);
			this.mergedFrom = handlers;
			if (handlers.length !== 0 && this.retained !== table) {
				this.retained = table;
				table.retainedBy(this.weak ??= new WeakRef(this));
			}
		}

		return this.merged;
	}

	tableDropped (): void {
		this.merged = null;
		this.mergedFrom = null;
		this.retained = null;
	}
}

/** A host's cache of arrays built from a class table's handlers. */
export interface TableCache {
	/** The table was replaced: let go of everything built from it, so its removed subscriptions and their hosts can be collected. */
	tableDropped (): void;
}

/** How many caches a table registers before it first sweeps out collected ones. */
const FIRST_CACHE_SWEEP = 16;

/** The resolved class-level handlers of one event for one concrete class. Immutable once built, so a running emit can hold it. */
export class ClassTable {
	/** Host caches built from this table, held weakly so a dropped host isn't kept. */
	private caches: Array<WeakRef<TableCache>> | null = null;
	private sweepAt = FIRST_CACHE_SWEEP;

	constructor (
		/** The class chain's subscriptions, by descending priority. */
		readonly handlers: readonly Subscription[],
		/** Picks the handlers each host passes, when any of them has a where. */
		readonly where: WhereSelection | null,
		/** Where each host keeps its selection of this event, dense per class and kept across rebuilds; `-1` without a where. */
		readonly slot: number,
	) { }

	/** `cache` holds arrays of these handlers; it's told when this table is dropped. */
	retainedBy (cache: WeakRef<TableCache>): void {
		const caches = this.caches ??= [];
		if (caches.length === this.sweepAt) {
			let live = 0;
			for (const ref of caches) {
				if (ref.deref() !== undefined) {
					caches[live++] = ref;
				}
			}
			caches.length = live;
			this.sweepAt = Math.max(FIRST_CACHE_SWEEP, live * 2);
		}

		caches.push(cache);
	}

	/** This class's subscriptions changed: nothing may keep this table's handlers but emits already running. */
	drop (): void {
		// The next emit builds a new table; the old one's keyed wheres stop following their shared states now, not then.
		this.where?.release();
		const caches = this.caches;
		this.caches = null;
		for (const ref of caches ?? NO_CACHES) {
			ref.deref()?.tableDropped();
		}
	}
}

const NO_CACHES: ReadonlyArray<WeakRef<TableCache>> = [];

const classInfos = new WeakMap<object, ClassInfo>();

/** Per-class subscriptions and the handler tables resolved from them, shared by every instance of the class. */
export class ClassInfo {
	/** This class first, then each superclass. Sibling classes never share an entry. */
	readonly chain: readonly ClassInfo[];
	/** Outside observers of every instance, through `Emitter.of(C).on`. */
	private readonly classLists = new Map<EventCell, ClassSubscriptionList>();
	/** The class's own behaviour, through `Emitter.of(C).self`. */
	private readonly selfLists = new Map<EventCell, ClassSubscriptionList>();
	/** The class chain's handlers of each event, by cell index; cleared when this class's or a superclass's subscriptions of it change. */
	private readonly tables: Array<ClassTable | undefined> = [];
	/** Subclasses, held weakly so classes defined and dropped at runtime can still be collected. */
	private readonly children: Array<WeakRef<ClassInfo>> = [];
	/** Per event, by cell index: its {@link ClassTable.slot}, given the first time its table has a where. */
	private readonly whereSlots: number[] = [];
	private nextWhereSlot = 0;

	constructor (parent: ClassInfo | null) {
		this.chain = parent === null ? [this] : [this, ...parent.chain];
		parent?.children.push(new WeakRef(this));
	}

	classList (cell: EventCell): SubscriptionList {
		return listIn(this, this.classLists, cell);
	}

	selfList (cell: EventCell): SubscriptionList {
		return listIn(this, this.selfLists, cell);
	}

	/** This class's subscriptions of `cell` changed: its table, and its subclasses', are stale, and so are the host picks made from them. */
	invalidate (cell: EventCell): void {
		this.tables[cell.index]?.drop();
		this.tables[cell.index] = undefined;
		let live = 0;
		for (const child of this.children) {
			const info = child.deref();
			if (info !== undefined) {
				info.invalidate(cell);
				this.children[live++] = child;
			}
		}
		this.children.length = live;
	}

	table (cell: EventCell): ClassTable {
		return this.tables[cell.index] ?? this.buildTable(cell);
	}

	private buildTable (cell: EventCell): ClassTable {
		// Observers run concrete class first, behaviour parent first, as an override extends what it overrides.
		const observers: Subscription[] = [];
		const behaviour: Subscription[] = [];
		for (let index = 0; index < this.chain.length; index++) {
			observers.push(...this.chain[index].classLists.get(cell)?.records ?? NO_SUBSCRIPTIONS);
			behaviour.push(...this.chain[this.chain.length - 1 - index].selfLists.get(cell)?.records ?? NO_SUBSCRIPTIONS);
		}

		// Array.prototype.sort is stable, so equal priorities keep chain order, and registration order within a class.
		observers.sort(byPriorityDescending);
		behaviour.sort(byPriorityDescending);
		const handlers = mergeByPriority(observers, behaviour);
		const where = WhereSelection.of(handlers);
		const slot = where === null ? -1 : this.whereSlots[cell.index] ??= this.nextWhereSlot++;
		const table = new ClassTable(handlers, where, slot);
		this.tables[cell.index] = table;
		return table;
	}
}

function listIn (info: ClassInfo, lists: Map<EventCell, ClassSubscriptionList>, cell: EventCell): SubscriptionList {
	let list = lists.get(cell);
	if (list === undefined) {
		list = new ClassSubscriptionList(cell, info);
		lists.set(cell, list);
	}

	return list;
}

/** The class info of scopes without a host class: it has no subscriptions, so only instance subscriptions fire. */
export const NO_CLASS = new ClassInfo(null);

export function classInfoFor (cls: object): ClassInfo {
	let info = classInfos.get(cls);
	if (info === undefined) {
		const parent = Object.getPrototypeOf(cls) as object | null;
		info = new ClassInfo(typeof parent === "function" && parent !== Function.prototype ? classInfoFor(parent) : null);
		classInfos.set(cls, info);
	}

	return info;
}

export function classInfoForHost (host: object | null): ClassInfo {
	const constructor = host?.constructor as object | undefined;
	return typeof constructor === "function" ? classInfoFor(constructor) : NO_CLASS;
}

/** The class table's handlers of `cell` merged with one scope's subscriptions. */
export function resolveListHandlers (info: ClassInfo, list: InstanceSubscriptionList | undefined, cell: EventCell): readonly Subscription[] {
	const table = info.table(cell);
	return list === undefined ? table.handlers : list.mergedWith(table, table.handlers);
}

import { attachLink, Owner, State, StateLink } from "../state/State";
import { reportUncaught } from "../utility/reportUncaught";
import type { Emitter } from "./Emitter";
import type { ClassTable, Subscription, TableCache } from "./Subscriptions";

const NONE: readonly never[] = [];

/** The key a misused keyed where gives a host: it passes no filter. */
const NO_KEY = Symbol("kitsui.where.noKey");
let standInOwner: Owner | null = null;
let failing: State<boolean> | null = null;
let unkeyed: State<unknown> | null = null;

/** What a misused where reads as: a state that never passes, so its handlers skip every host. */
function failingState (): State<boolean> {
	return failing ??= State(standInOwner ??= Owner(), false);
}

/** The filter of a where whose arguments were misused: it passes no host. */
export const passesNoHost: HostWhere = failingState;

/**
 * Bumped when a keyed where's shared state changes, which can change what any host picks. A host's own followed state changing drops only
 * that host's picks, and a class table being dropped only the picks made from it.
 */
let epoch = 0;

/** Hosts' cached picks are valid while this stays what it was when they were picked. */
export function whereEpoch (): number {
	return epoch;
}

/** The erased shape of `Emitter.Where`: which emitting hosts a class-level subscription fires for, as a state per host. */
export type HostWhere = (host: unknown) => State.Readonly<boolean>;

/**
 * The erased shape of a keyed where: `key` returns each host's own key state, and `filter` the state shared by every host whose key holds
 * that value, asked once per key value.
 */
export class KeyedWhere {
	constructor (
		readonly key: (host: unknown) => State.Readonly<unknown>,
		readonly filter: (key: unknown) => State.Readonly<boolean>,
	) { }
}

export type WhereFilter = HostWhere | KeyedWhere;

/** The where-subscriptions of one class table, and the passing handlers it has picked for any pattern of their states' values. */
export class WhereSelection {
	/** Picks one tree level per where, so hosts whose states pass the same ones share one array. */
	private readonly picks: PickNode = new PickNode(null, false);
	/** Each where-subscription's where, in handler order. */
	private readonly wheres: readonly WhereFilter[];
	/** Per where, the links to the shared state of each key value it was asked for; `null` for a where that isn't keyed. */
	private readonly keys: ReadonlyArray<Map<unknown, KeyLink> | null>;
	private released = false;
	/** Bumped when a key's shared state changes, so hosts pick again on their next emit without following that state themselves. */
	version = 0;

	private constructor (private readonly handlers: readonly Subscription[]) {
		const wheres: WhereFilter[] = [];
		for (const record of handlers) {
			if (record.where !== null) {
				wheres.push(record.where);
			}
		}
		this.wheres = wheres;
		this.keys = wheres.map(where => where instanceof KeyedWhere ? new Map<unknown, KeyLink>() : null);
	}

	/** `null` when no handler has a where, so dispatch never reaches here. */
	static of (handlers: readonly Subscription[]): WhereSelection | null {
		return handlers.some(record => record.where !== null) ? new WhereSelection(handlers) : null;
	}

	/** Calls each where once for `host`: the states, one per where-subscription in handler order, its key state for a keyed one. */
	ask (host: unknown): Array<State<unknown>> {
		const states: Array<State<unknown>> = [];
		for (const where of this.wheres) {
			const state: unknown = where instanceof KeyedWhere ? where.key(host) : where(host);
			if (!(state instanceof State)) {
				reportUncaught(new TypeError(where instanceof KeyedWhere ? "where's key must return a state." : "where must return a state."));
				states.push(where instanceof KeyedWhere ? unkeyed ??= State(standInOwner ??= Owner(), NO_KEY) : failingState());
				continue;
			}
			states.push(state as State<unknown>);
		}

		return states;
	}

	/** The handlers that pass for the current values of `states`, as returned by {@link ask}. */
	pick (states: ReadonlyArray<State<unknown>>): readonly Subscription[] {
		let node = this.picks;
		for (let index = 0; index < states.length; index++) {
			const value = states[index].value;
			node = (this.keys[index] === null ? value : value !== NO_KEY && this.keyed(index, value).state.value) === true
				? node.passed ??= new PickNode(node, true)
				: node.failed ??= new PickNode(node, false);
		}

		return node.picked ??= this.pickAt(node);
	}

	/** A key's shared state changed. */
	changed (): void {
		this.version++;
		epoch++;
	}

	/** Stops following the keys' shared states; the class's subscriptions changed, so hosts ask the next selection. */
	release (): void {
		this.released = true;
		for (const links of this.keys) {
			if (links !== null) {
				for (const link of links.values()) {
					link.unsubscribe();
				}
				links.clear();
			}
		}
	}

	/** The link to the shared state of keyed where `index` for `key`, asking its filter the first time any host has that key. */
	private keyed (index: number, key: unknown): KeyLink {
		const links = this.keys[index]!;
		let link = links.get(key);
		if (link === undefined) {
			let state: unknown = (this.wheres[index] as KeyedWhere).filter(key);
			if (!(state instanceof State)) {
				reportUncaught(new TypeError("where's filter must return a state."));
				state = failingState();
			}
			link = new KeyLink(this, state as State<boolean>);
			if (!this.released) {
				attachLink(state as State<boolean>, link);
			}
			links.set(key, link);
		}

		return link;
	}

	/** The handlers that pass along the path to `node`, the first time a host reaches it. */
	private pickAt (node: PickNode): readonly Subscription[] {
		const path: boolean[] = [];
		for (let step: PickNode | null = node; step !== this.picks && step !== null; step = step.parent) {
			path.push(step.passes);
		}

		let depth = path.length;
		const passes = this.handlers.map(record => record.where === null || path[--depth]);
		return passes.includes(false) ? this.handlers.filter((_, index) => passes[index]) : this.handlers;
	}
}

/** One step of the picks: where it came from, whether the where at its depth passed, and what passes once every where is read. */
class PickNode {
	passed: PickNode | null = null;
	failed: PickNode | null = null;
	picked: readonly Subscription[] | null = null;

	constructor (readonly parent: PickNode | null, readonly passes: boolean) { }
}

/**
 * One host's where-selections, one per event slot of its class, and the links to the states their wheres returned. Each state is linked once
 * however many selections asked for it, and any of them changing makes every selection pick again on its next emit.
 * The handlers picked are cached on the emitter, which reads them on every emit without reaching here.
 */
export class HostWheres {
	private readonly selections: Array<HostSelection | undefined> = [];
	private follows: FollowLink[] = [];
	/** Bumped when a followed state changes. */
	changes = 0;

	constructor (private readonly emitter: Emitter<unknown, unknown>) { }

	/** The class handlers that pass for `host` of the event whose table is `table`. */
	handlers (host: unknown, table: ClassTable, where: WhereSelection): readonly Subscription[] {
		return (this.selections[table.slot] ??= new HostSelection(this)).handlers(host, table, where);
	}

	/** The table of `slot` was dropped: the emitter forgets its picked handlers. */
	dropPicks (slot: number): void {
		this.emitter["dropWherePicks"](slot);
	}

	/** A followed state changed: this host picks again, and no other. */
	changed (): void {
		this.changes++;
		this.emitter["whereStatesChanged"]();
	}

	/** Follows each of `states`, counting each time it appears, so {@link unfollow} with the same array undoes exactly this. */
	follow (states: ReadonlyArray<State<unknown>>): void {
		for (let index = 0; index < states.length; index++) {
			const state = states[index];
			const link = this.linkTo(state);
			if (link !== undefined) {
				link.count++;
			} else {
				const created = new FollowLink(this, state);
				attachLink(state, created);
				this.follows.push(created);
			}
		}
	}

	unfollow (states: ReadonlyArray<State<unknown>>): void {
		for (let index = 0; index < states.length; index++) {
			const link = this.linkTo(states[index]);
			if (link !== undefined && --link.count === 0) {
				link.unsubscribe();
				this.follows.splice(this.follows.indexOf(link), 1);
			}
		}
	}

	/** Stops following every state; the emitter closed. */
	release (): void {
		for (const link of this.follows) {
			link.unsubscribe();
		}
		this.follows = [];
		this.selections.length = 0;
	}

	private linkTo (state: State<unknown>): FollowLink | undefined {
		const follows = this.follows;
		for (let index = 0; index < follows.length; index++) {
			if (follows[index].state === state) {
				return follows[index];
			}
		}

		return undefined;
	}
}

/**
 * One host's handlers for one event that has where-subscriptions. It asks the wheres once per class table, has its {@link HostWheres} follow
 * the states they returned, and picks again, from their values alone, only after a followed state or a key's shared state changes.
 */
export class HostSelection implements TableCache {
	private table: ClassTable | null = null;
	private weak: WeakRef<TableCache> | null = null;
	private states: ReadonlyArray<State<unknown>> = NONE;
	private picked: readonly Subscription[] = NONE;
	/** The where selection's version at the last pick. */
	private version = -1;
	/** The host's followed-state changes at the last pick; `-1` to pick on the next emit. */
	private seen = -1;

	constructor (private readonly wheres: HostWheres) { }

	handlers (host: unknown, table: ClassTable, where: WhereSelection): readonly Subscription[] {
		const wheres = this.wheres;
		if (this.table !== table) {
			const asked = where.ask(host);
			// Following the new states before letting go of the old keeps a state both ask for linked throughout.
			wheres.follow(asked);
			wheres.unfollow(this.states);
			this.states = asked;
			this.table = table;
			table.retainedBy(this.weak ??= new WeakRef(this));
			this.seen = -1;
		}

		// Taken before reading values, so a state changing while they're read is picked up on the next emit.
		if (this.seen !== wheres.changes || this.version !== where.version) {
			this.seen = wheres.changes;
			this.version = where.version;
			this.picked = where.pick(this.states);
		}

		return this.picked;
	}

	/** Keeps the asked states, which are the host's own, so the next table's ask can still unfollow them. */
	tableDropped (): void {
		if (this.table !== null) {
			this.wheres.dropPicks(this.table.slot);
		}
		this.table = null;
		this.picked = NONE;
	}
}

/** Follows one key's shared state for every host with that key, telling them through the selection's version. */
class KeyLink extends StateLink<boolean> {
	constructor (private readonly selection: WhereSelection, readonly state: State<boolean>) {
		super();
	}

	notify (): void {
		this.selection.changed();
	}

	invalidate (): void {
		this.selection.changed();
	}

	sourceDisposed (): void {
		this.selection.changed();
	}
}

/** Follows one state for every selection of a host that asked for it. */
class FollowLink extends StateLink<unknown> {
	/** How many times the host's selections' asked states hold this one. */
	count = 1;

	constructor (private readonly wheres: HostWheres, readonly state: State<unknown>) {
		super();
	}

	notify (): void {
		this.wheres.changed();
	}

	/** A lazy state's value already changed; picking again now keeps the emits before its flush exact. */
	invalidate (): void {
		this.wheres.changed();
	}

	sourceDisposed (): void {
		this.wheres.changed();
	}
}

import { attachLink, State, StateLink } from "../state/State";
import { mergeByPriority } from "./priority";
import type { ClassTable, EventCell, InstanceSubscriptionList, Subscription } from "./Subscriptions";

const NONE: readonly never[] = [];

/** The where-subscriptions of one class table, and the passing handlers it has picked for any pattern of their states' values. */
export class WhereSelection {
	/** Picks one tree level per where, so hosts whose states pass the same ones share one array. */
	private readonly picks: PickNode = new PickNode(null, false);

	private constructor (private readonly handlers: readonly Subscription[]) { }

	/** `null` when no handler has a where, so dispatch never reaches here. */
	static of (handlers: readonly Subscription[]): WhereSelection | null {
		return handlers.some(record => record.where !== null) ? new WhereSelection(handlers) : null;
	}

	/** Calls each where once for `host`: the states, one per where-subscription, in handler order. */
	ask (host: unknown): Array<State<boolean>> {
		const states: Array<State<boolean>> = [];
		for (const record of this.handlers) {
			if (record.where !== null) {
				const state: unknown = record.where(host);
				if (!(state instanceof State)) {
					throw new TypeError("where must return a state.");
				}
				states.push(state as State<boolean>);
			}
		}

		return states;
	}

	/** The handlers that pass for the current values of `states`, as returned by {@link ask}. */
	pick (states: ReadonlyArray<State<boolean>>): readonly Subscription[] {
		let node = this.picks;
		for (let index = 0; index < states.length; index++) {
			node = states[index].value === true
				? node.passed ??= new PickNode(node, true)
				: node.failed ??= new PickNode(node, false);
		}

		return node.picked ??= this.pickAt(node);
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
 * One host's handlers for one event that has where-subscriptions. It asks the wheres once per class table, follows the states they
 * returned, and picks again, from their values alone, only after one of them changes; nothing else hears that change.
 */
export class HostSelection {
	private table: ClassTable | null = null;
	private states: ReadonlyArray<State<boolean>> = NONE;
	private links: readonly SelectionLink[] = NONE;
	private picked: readonly Subscription[] = NONE;
	private passing: readonly Subscription[] = NONE;
	/** The host's own subscriptions `passing` was merged with; `null` when it has none. */
	private own: readonly Subscription[] | null = null;
	/** Whether a followed state changed since the last pick. */
	stale = true;

	constructor (readonly cell: EventCell) { }

	handlers (host: unknown, table: ClassTable, where: WhereSelection, list: InstanceSubscriptionList | undefined): readonly Subscription[] {
		if (this.table !== table) {
			this.release();
			this.table = table;
			this.states = where.ask(host);
			this.follow();
			this.stale = true;
		}

		// Cleared before reading values, so a state changing while they're read is picked up on the next emit.
		if (this.stale) {
			this.stale = false;
			const picked = where.pick(this.states);
			if (picked !== this.picked) {
				this.picked = picked;
				this.own = null;
			}
		}

		if (list === undefined) {
			return this.picked;
		}

		const own = list.sorted;
		if (this.own !== own) {
			this.own = own;
			this.passing = mergeByPriority(this.picked, own);
		}

		return this.passing;
	}

	/** Stops following the states; the class table changed or the emitter closed. */
	release (): void {
		for (const link of this.links) {
			link.unsubscribe();
		}
		this.links = NONE;
		this.table = null;
	}

	private follow (): void {
		const links: SelectionLink[] = [];
		const followed: Array<State<boolean>> = [];
		for (const state of this.states) {
			if (!followed.includes(state)) {
				followed.push(state);
				const link = new SelectionLink(this);
				attachLink(state, link);
				links.push(link);
			}
		}

		this.links = links;
	}
}

class SelectionLink extends StateLink<boolean> {
	constructor (private readonly selection: HostSelection) {
		super(true);
	}

	notify (): void {
		this.selection.stale = true;
	}

	/** A lazy state's value already changed; picking again now keeps the emits before its flush exact. */
	invalidate (): void {
		this.selection.stale = true;
	}

	sourceDisposed (): void {
		this.selection.stale = true;
	}
}

import { reportUncaught } from "../../utility/reportUncaught";
import { State, type CleanupFunction } from "../State";
import { batchChanges } from "./CollectionCore";

/** What a view's callback gives for one item: a value, or a State whose value it follows. */
export type ItemInput<U> = U | State.Readonly<U>;

interface Entry<S, U> {
	readonly item: S;
	value: U;
	readonly state: State.Readonly<U> | null;
	stop: CleanupFunction | null;
}

/**
 * A view's callback results, one per source item in source order, for views whose callback may return a State per item,
 * like `$filter(job => job.$urgent)`. While live, each returned State is followed, and a change to one calls `changed` with that
 * item's index, so the view updates only that item. While not live, nothing is followed, and {@link stale} tells whether a read
 * must rebuild. A callback that throws is reported, and its item reads as null.
 */
export class ItemInputs<S, U> {
	private entries: Entry<S, U>[] = [];
	private live = false;

	/**
	 * @param select The view's callback.
	 * @param changed Hears a followed State change one item's value, with that item's index.
	 */
	constructor (private readonly select: (item: S) => ItemInput<U>, private readonly changed: (index: number, value: U, previous: U) => void) { }

	get length (): number {
		return this.entries.length;
	}

	/** The callback's current result for the item at `index`. */
	value (index: number): U {
		return this.entries[index].value;
	}

	/** The source item at `index`. */
	item (index: number): S {
		return this.entries[index].item;
	}

	/** Whether a State some item's result follows has moved since it was read; only meaningful while not live. */
	get stale (): boolean {
		return this.entries.some(entry => entry.state !== null && !Object.is(entry.state.value, entry.value));
	}

	/** Replaces every entry, running the callback for each item. */
	reset (items: Iterable<S>): void {
		this.stopAll();
		const entries: Entry<S, U>[] = [];
		for (const item of items) {
			entries.push(this.make(item));
		}
		this.entries = entries;
	}

	/** @returns The callback's result for the inserted item. */
	insert (index: number, item: S): U {
		const entry = this.make(item);
		this.entries.splice(index, 0, entry);
		return entry.value;
	}

	/** @returns The removed item's last result. */
	remove (index: number): U {
		const [entry] = this.entries.splice(index, 1);
		entry.stop?.();
		return entry.value;
	}

	/** @returns The callback's result for the new item. */
	replace (index: number, item: S): U {
		this.entries[index].stop?.();
		const entry = this.make(item);
		this.entries[index] = entry;
		return entry.value;
	}

	/** Starts or stops following each item's State. */
	setLive (live: boolean): void {
		if (live === this.live) {
			return;
		}

		this.live = live;
		if (!live) {
			this.stopAll();
			return;
		}

		for (const entry of this.entries) {
			this.follow(entry);
		}
	}

	private make (item: S): Entry<S, U> {
		let result: ItemInput<U>;
		try {
			result = this.select(item);
		} catch (error) {
			reportUncaught(error);
			result = null as U;
		}

		const state = result instanceof State ? result as State.Readonly<U> : null;
		const entry: Entry<S, U> = { item, state, stop: null, value: state === null ? result as U : state.value };
		if (this.live) {
			this.follow(entry);
		}
		return entry;
	}

	private follow (entry: Entry<S, U>): void {
		if (entry.state === null || entry.stop !== null) {
			return;
		}

		entry.stop = entry.state.subscribeImmediateUnbound(() => this.stateChanged(entry));
	}

	private stateChanged (entry: Entry<S, U>): void {
		const index = this.entries.indexOf(entry);
		if (index === -1 || entry.state === null) {
			return;
		}

		const previous = entry.value;
		const value = entry.state.value;
		if (Object.is(previous, value)) {
			return;
		}

		entry.value = value;
		// A view may answer with several records, like a move; `$` States hear the outcome once.
		batchChanges(() => this.changed(index, value, previous));
	}

	private stopAll (): void {
		for (const entry of this.entries) {
			entry.stop?.();
			entry.stop = null;
		}
	}
}

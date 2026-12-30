import { rejectDisposed } from "../../utility/rejectDisposed";
import { reportUncaught } from "../../utility/reportUncaught";
import { isOwner, Owner, State, type StateEqualityFunction } from "../State";
import { AspectRegistry } from "./CollectionAspect";

/** Hears every change record of a collection, in order, while it watches. */
export interface CollectionWatcher<CHANGE> {
	collectionChanged (change: CHANGE): void;
}

const CHANGED = Symbol("changed");

/**
 * What every kitsui collection shares: its change count, the watchers hearing its change records, and the `$` States read from it.
 * Nothing is kept for a collection nobody watches: a change then only counts.
 * Extend {@link Collection} or {@link MapCollection}, not this.
 */
export abstract class CollectionCore<CHANGE> extends Owner {
	private version = 0;
	/** Replaced, never changed in place, so a delivery can walk the array it started with. */
	private watchers: readonly CollectionWatcher<CHANGE>[] | null = null;
	/** Made by the first `$` read. */
	private aspects: AspectRegistry | null = null;
	private watchCount = 0;
	private delivering = false;
	private queued: CHANGE[] | null = null;

	/** @param owner Disposes this with it; `"unowned"` for a collection that lives as long as it's referenced, like a view. */
	constructor (owner: Owner | "unowned") {
		super();
		if (owner === "unowned") {
			return;
		}

		if (!isOwner(owner)) {
			reportUncaught(new TypeError("Collections require an Owner."));
			this.dispose();
			return;
		}

		if (rejectDisposed(owner, "Disposed owners cannot own a collection.")) {
			this.dispose();
			return;
		}

		owner.onCleanup(this, () => this.dispose());
	}

	/** Counts every change; a view rebuilt from this remembers the count it saw. @internal */
	get _version (): number {
		return this.version;
	}

	/** Changes once per change, so its queued listeners hear once per flush after any. @internal */
	get _changed (): State.Readonly<number> {
		return this.aspect("whole", "changed", CHANGED, () => this.version);
	}

	/**
	 * One value worked out from the whole collection, as a read-only State. `read` runs only when something reads or listens
	 * after a change, at most once per change: a change made of several records, like a move, runs it once, after every view
	 * caught up. Item States are followed through views, like `$map(item => item.$title).$compute(titles => titles.toArray())`;
	 * a State read inside `read` is not.
	 *
	 * @param read Works out the value from this collection's current items.
	 * @param equals Decides whether a new value is a change listeners hear.
	 */
	$compute<R> (read: (collection: this) => R, equals?: StateEqualityFunction<R>): State.Readonly<R> {
		if (typeof read !== "function") {
			reportUncaught(new TypeError("$compute needs a function."));
			return State.Readonly(null) as State.Readonly<unknown> as State.Readonly<R>;
		}

		let seen = -1;
		let value: R;
		const compute = (): R => {
			const version = this._version;
			if (version !== seen) {
				value = read(this);
				seen = version;
			}
			return value;
		};

		// Under the key every change refreshes, so a map hears value-only changes too; each call is its own State.
		return this.registry().fresh("whole", "compute", CHANGED, compute, equals);
	}

	/** Whether anything watches this: a watcher, or a linked `$` State. */
	protected get watched (): boolean {
		return this.watchCount > 0;
	}

	/** Whether a change record needs the index it happened at: some watcher or `$at` reads it. */
	protected get needsIndex (): boolean {
		return this.watchers !== null || this.aspects?.hasIndexes === true;
	}

	/** Runs when this starts or stops being watched. */
	protected watchedChanged (_watched: boolean): void {
		// Views override.
	}

	/** Refreshes the linked `$` States a change reaches, with the `refresh` methods; watchers have already heard it. */
	protected abstract refreshAspects (change: CHANGE): void;

	/** Starts delivering this collection's change records to `watcher`, until the returned cleanup. @internal */
	_watch (watcher: CollectionWatcher<CHANGE>): () => void {
		if (this.disposed) {
			return noop;
		}

		this.watchers = [...this.watchers ?? [], watcher];
		this.countWatch(1);
		let watching = true;
		return () => {
			if (!watching || this.disposed) {
				return;
			}

			watching = false;
			const watchers = this.watchers?.filter(candidate => candidate !== watcher) ?? [];
			this.watchers = watchers.length ? watchers : null;
			this.countWatch(-1);
		};
	}

	/**
	 * A `$` State reading `read()`, the same one for this tag and key while anything links it. `whole` ones are refreshed by
	 * {@link refreshWhole}, `index` ones, keyed by index, by {@link refreshIndexes}, and `key` ones by {@link refreshKey}.
	 */
	protected aspect<T> (reach: "whole" | "index" | "key", tag: string, key: unknown, read: () => T, equals?: StateEqualityFunction<T>): State.Readonly<T> {
		return this.registry().aspect(reach, tag, key, read, equals);
	}

	private registry (): AspectRegistry {
		return this.aspects ??= new AspectRegistry(this, delta => this.countWatch(delta));
	}

	/**
	 * Counts a change, and delivers it if anything watches; `change` is only called then, so an unwatched change allocates nothing.
	 * Watchers hear it at once, and views pass it on to theirs. The `$` States it reaches refresh only once every view has, so no
	 * listener ever sees a view behind its source.
	 */
	protected changed (change: () => CHANGE): void {
		this.version++;
		if (this.watchCount === 0) {
			return;
		}

		const record = change();
		if (this.delivering) {
			// A change made while one is delivered waits its turn, so every watcher hears changes in the order they happened.
			(this.queued ??= []).push(record);
			return;
		}

		this.delivering = true;
		deliveries++;
		try {
			let next: CHANGE | undefined = record;
			while (next !== undefined) {
				this.deliver(next);
				next = this.queued?.shift();
			}
		} finally {
			this.delivering = false;
			this.queued = null;
			deliveries--;
		}

		if (deliveries === 0) {
			refreshPending();
		}
	}

	/**
	 * Runs `run`, holding back `$` State refreshes until it's done, so one change made of several records, like a move, is heard
	 * as a whole and never half done.
	 */
	protected batch (run: () => void): void {
		batchChanges(run);
	}

	/** Counts a change nobody needs to hear, like a view rebuilding itself while unwatched. */
	protected touch (): void {
		this.version++;
	}

	protected refreshWhole (): void {
		this.aspects?.refreshWhole();
	}

	protected refreshKey (key: unknown): void {
		this.aspects?.refreshKey(key);
	}

	protected refreshKeys (): void {
		this.aspects?.refreshKeys();
	}

	/** Refreshes the index States at `from` and after, or only at `from` when `only` is set. */
	protected refreshIndexes (from: number, only = false): void {
		this.aspects?.refreshIndexes(from, only);
	}

	protected beforeDispose (): void {
		const wasWatched = this.watchCount > 0;
		const aspects = this.aspects;
		this.watchers = null;
		this.aspects = null;
		this.watchCount = 0;
		if (wasWatched) {
			this.watchedChanged(false);
		}
		aspects?.disposeAll();
	}

	private deliver (change: CHANGE): void {
		const watchers = this.watchers;
		if (watchers !== null) {
			for (let index = 0; index < watchers.length; index++) {
				try {
					watchers[index].collectionChanged(change);
				} catch (error) {
					reportUncaught(error);
				}
			}
		}

		if (this.aspects !== null) {
			pending.push(this, change);
		}
	}

	private refreshAfter (change: CHANGE): void {
		this.refreshAspects(change);
		// Every change reaches it, including ones that reach no other whole State, like a map key's new value.
		this.aspects?.refreshWholeKey(CHANGED);
	}

	private countWatch (delta: 1 | -1): void {
		const before = this.watchCount;
		this.watchCount += delta;
		if ((before === 0) !== (this.watchCount === 0)) {
			this.watchedChanged(this.watchCount > 0);
		}
	}
}

const noop = (): void => {
	// Intentionally empty.
};

/** Deliveries in progress, across every collection. */
let deliveries = 0;
/** Pairs of a collection and a change whose `$` States still need refreshing, in order. */
const pending: unknown[] = [];
let refreshing = false;

/** Runs `run` as one delivery, so `$` States refresh only after it. @internal */
export function batchChanges (run: () => void): void {
	deliveries++;
	try {
		run();
	} finally {
		deliveries--;
	}

	if (deliveries === 0) {
		refreshPending();
	}
}

/** Refreshes `$` States once no delivery is in progress. A listener changing a collection appends to the same run. */
function refreshPending (): void {
	if (refreshing) {
		return;
	}

	refreshing = true;
	try {
		for (let index = 0; index < pending.length; index += 2) {
			try {
				(pending[index] as CollectionCore<unknown>)["refreshAfter"](pending[index + 1]);
			} catch (error) {
				reportUncaught(error);
			}
		}
	} finally {
		pending.length = 0;
		refreshing = false;
	}
}

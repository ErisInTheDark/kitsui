import type { CollectionCore, CollectionWatcher } from "./CollectionCore";

/** The view side of a {@link SourceLink}. */
export interface LinkedView<CHANGE> {
	/** Recomputes the whole view from its source, without telling anyone. */
	rebuildSilently (): void;
	/** Applies one source change that isn't a reset. */
	sourceChanged (change: CHANGE): void;
	/** Recomputes the whole view after a source reset, telling its watchers. */
	sourceReset (): void;
	/** Whether something besides the source, like a State an item's callback returned, moved since the last rebuild. */
	stale (): boolean;
	/** Starts or stops following what besides the source the view reads. */
	setLive (live: boolean): void;
}

/**
 * How a view follows its source: change by change while the view is watched, and otherwise not at all, rebuilding on read only
 * when the source changed since.
 */
export class SourceLink<CHANGE> implements CollectionWatcher<CHANGE> {
	private builtFrom = -1;
	private stop: (() => void) | null = null;

	constructor (private readonly source: CollectionCore<CHANGE>, private readonly view: LinkedView<CHANGE>) { }

	get watching (): boolean {
		return this.stop !== null;
	}

	watch (watched: boolean): void {
		if (watched === (this.stop !== null)) {
			return;
		}

		if (watched) {
			this.stop = this.source._watch(this);
			this.syncNow();
			this.view.setLive(true);
			return;
		}

		this.stop!();
		this.stop = null;
		this.view.setLive(false);
		this.builtFrom = this.source._version;
	}

	/** Brings an unwatched view up to date before a read. */
	sync (): void {
		if (this.stop === null) {
			this.syncNow();
		}
	}

	collectionChanged (change: CHANGE): void {
		if ((change as { readonly kind: string }).kind === "reset") {
			this.view.sourceReset();
		} else {
			this.view.sourceChanged(change);
		}
	}

	private syncNow (): void {
		const version = this.source._version;
		if (version === this.builtFrom && !this.view.stale()) {
			return;
		}

		this.builtFrom = version;
		this.view.rebuildSilently();
	}
}

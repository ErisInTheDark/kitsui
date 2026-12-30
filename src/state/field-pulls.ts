import { hostRecord, recordOf, type HostRecord } from "./field-host";
import type { FieldHost } from "./field-inputs";
import { pushlessEpoch, pushlessMoved, type State } from "./State";
import WeakIndex from "../utility/WeakIndex";

/**
 * Something a host's key reads that can change with no write reaching the host, like a forward's pick of a checked derived. The host
 * pulls it before trusting a cached derived, so the change is found and dirties the readers.
 */
export interface PullLink {
	/** The host key the link feeds. */
	readonly key: string;
	/** Whether what this follows can change unpushed now. */
	readonly pushless: boolean;
	/** Whether the host pulls this, as {@link FieldPulls} last sorted it. Owned by FieldPulls. */
	pulling: boolean;
	/** The {@link pushlessEpoch} this was last sorted in: a pulling link sorts again on its first pull after the epoch moves. Owned by FieldPulls. */
	sortedAt: number;
	/** Reads or checks what this follows; a change it finds dirties the host's readers of `key`. */
	pull (): void;
}

/** Reads a state a pull link follows, so a change it finds is pushed back through the link. */
export function pullState (state: State<unknown> | null): void {
	if (state !== null && !state.disposed) {
		void state.value;
	}
}

/** What pulls need from the Fields runtime. */
export interface PullsCore {
	/** Whether `host[key]` changes with no write reaching it, by its class alone. */
	polled (host: FieldHost, key: string): boolean;
	/** Tells the lazy readers of `host[key]` that it may have changed. */
	propagate (host: FieldHost, key: string): void;
	/** The host's pulling links changed: its observed `$x` must be classified again. */
	reclassified (host: FieldHost): void;
	/** For each dirty word slot of the host's lineage, the bits of the derived `pulling` reach. */
	masks (host: FieldHost, pulling: readonly PullLink[]): Readonly<Record<string, number>>;
}

/** On each model prototype: for each key of the class, the derived a change to it dirties. A new map whenever the graph is rebuilt. */
export const REACH_SLOT = "_$reach";

type Reach = ReadonlyMap<string, ReadonlySet<string>> | null;

const NO_MASKS: Readonly<Record<string, number>> = Object.freeze({});

/** A host's pull links, kept in its {@link HostRecord}. */
export class HostLinks {
	readonly all: PullLink[] = [];
	/** The links the host pulls; its pull gate is open while there are any. */
	readonly pulling: PullLink[] = [];
	/** For each key asked about, the pulling links that reach it. Holds for `pulling` and the reach map `reach` only. */
	reaching: Map<string, readonly PullLink[]> | null = null;
	reach: Reach = null;
	/**
	 * By dirty word slot, the derived bits `pulling` reaches, so a derived getter calls pull only when a link reaches it. Set while
	 * `pulling` has links; refilled when it changes or the class's graph is rebuilt.
	 */
	masks: Readonly<Record<string, number>> = NO_MASKS;
	running = false;
	/** The host's entry in {@link FieldPulls}' registry, made on its first link. */
	ref: WeakRef<FieldHost> | null = null;
}

const NO_LINKS: readonly PullLink[] = [];

/** Whether a link feeding `from` can change what `key` reads. */
function reaches (reach: Reach, from: string, key: string): boolean {
	return from === key || (reach?.get(from)?.has(key) ?? false);
}

export class FieldPulls {
	/** Every host with pull links, present while its `links.all` is non-empty. An index, never an owner: an unreachable host still collects. */
	private readonly linked = new WeakIndex<FieldHost>();

	constructor (private readonly core: PullsCore) { }

	/** Sets the prototype defaults every host of a model class reads. */
	prepare (prototype: FieldHost): void {
		prototype[REACH_SLOT] = null;
	}

	add (host: FieldHost, link: PullLink): void {
		const record = hostRecord(host);
		const links = record.links ??= new HostLinks();
		links.all.push(link);
		if (links.all.length === 1) {
			this.linked.add(links.ref ??= new WeakRef(host));
		}
		this.sort(host, record, links, link);
	}

	/**
	 * A class's graph gained edges, with no value changed: every host with links sorts them and refills its masks, again while that
	 * moves what is pushless, since one host's pulling link can make a state another host follows pushless.
	 */
	regraphed (): void {
		let epoch: number;
		do {
			epoch = pushlessEpoch();
			for (const host of this.linked) {
				this.reclassifyAll(host);
				if ((recordOf(host)?.pulls ?? null) !== null) {
					this.core.reclassified(host);
				}
			}
		} while (epoch !== pushlessEpoch());
	}

	remove (host: FieldHost, link: PullLink): void {
		const record = recordOf(host);
		const links = record?.links ?? null;
		const index = links?.all.indexOf(link) ?? -1;
		if (record === null || links === null || index === -1) {
			return;
		}

		links.all.splice(index, 1);
		if (links.all.length === 0 && links.ref !== null) {
			this.linked.delete(links.ref);
		}
		if (link.pulling) {
			link.pulling = false;
			links.pulling.splice(links.pulling.indexOf(link), 1);
			pushlessMoved();
			this.pullingChanged(host, record, links);
		}
	}

	/** A link's state moved, so it may now change unpushed, or stop to. A removed link follows nothing, so it never sorts in. */
	reclassify (host: FieldHost, link: PullLink): void {
		const record = recordOf(host);
		const links = record?.links ?? null;
		if (record !== null && links !== null) {
			this.sort(host, record, links, link);
		}
	}

	/** What every link of the host follows may have moved, as after a compose or forward change. */
	reclassifyAll (host: FieldHost): void {
		const record = recordOf(host);
		const links = record?.links ?? null;
		if (record === null || links === null) {
			return;
		}

		const all = links.all.slice();
		for (let index = 0; index < all.length; index++) {
			this.sort(host, record, links, all[index]);
		}
		// The graph may have changed what the pulling links reach.
		if (links.pulling.length !== 0) {
			links.masks = this.core.masks(host, links.pulling);
		}
	}

	/**
	 * Sorts one link into pulling or not. Either way the host's keys it reaches change pushlessness unannounced, so the epoch moves:
	 * pulling links elsewhere sort again on their next pull, and readers of a key that starts pulling are told it may have changed.
	 */
	private sort (host: FieldHost, record: HostRecord, links: HostLinks, link: PullLink): void {
		const pushless = link.pushless;
		if (pushless === link.pulling) {
			link.sortedAt = pushlessEpoch();
			return;
		}

		link.pulling = pushless;
		if (pushless) {
			links.pulling.push(link);
		} else {
			links.pulling.splice(links.pulling.indexOf(link), 1);
		}
		pushlessMoved();
		link.sortedAt = pushlessEpoch();
		this.pullingChanged(host, record, links);
		if (pushless) {
			this.core.propagate(host, link.key);
		}
	}

	private pullingChanged (host: FieldHost, record: HostRecord, links: HostLinks): void {
		links.reaching = null;
		links.masks = links.pulling.length === 0 ? NO_MASKS : this.core.masks(host, links.pulling);
		record.pulls = links.pulling.length === 0 ? null : links;
		this.core.reclassified(host);
	}

	/**
	 * Reads what the derived `host[key]` may have to see changed before trusting its cached value: its own pushless `keys`, then the
	 * pulling links that reach it, sorting again each one it pulled that was sorted before the epoch last moved.
	 */
	pull (host: FieldHost, keys: readonly string[] | null, key: string): void {
		if (keys !== null) {
			for (let index = 0; index < keys.length; index++) {
				void host[keys[index]];
			}
		}

		const record = recordOf(host);
		const links = record?.pulls ?? null;
		// A link whose state reads back into this host would otherwise loop.
		if (record === null || links === null || links.running) {
			return;
		}

		const reaching = this.reaching(host, links, key);
		if (reaching.length === 0) {
			return;
		}

		links.running = true;
		try {
			for (let index = 0; index < reaching.length; index++) {
				const link = reaching[index];
				link.pull();
				// A link the pull removed stays out.
				if (link.pulling && link.sortedAt !== pushlessEpoch()) {
					this.sort(host, record, links, link);
				}
			}
		} finally {
			links.running = false;
		}
	}

	/** Whether `host[key]` can change with no write reaching it: by its class, or through a pulling link that reaches it. */
	pushless (host: FieldHost, key: string): boolean {
		if (this.core.polled(host, key)) {
			return true;
		}

		const links = recordOf(host)?.pulls ?? null;
		return links !== null && this.reaching(host, links, key).length !== 0;
	}

	/** The pulling links whose key is `key` or reaches it, cached until the pulling set or the class's graph changes. */
	private reaching (host: FieldHost, links: HostLinks, key: string): readonly PullLink[] {
		const reach = host[REACH_SLOT] as Reach;
		if (links.reach !== reach) {
			links.reach = reach;
			links.reaching = null;
		}

		const cache = links.reaching ??= new Map();
		let reaching = cache.get(key);
		if (reaching === undefined) {
			let found: PullLink[] | null = null;
			const pulling = links.pulling;
			for (let index = 0; index < pulling.length; index++) {
				if (reaches(reach, pulling[index].key, key)) {
					(found ??= []).push(pulling[index]);
				}
			}
			reaching = found ?? NO_LINKS;
			cache.set(key, reaching);
		}
		return reaching;
	}
}

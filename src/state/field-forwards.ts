import { hostRecord, recordOf, type HostRecord } from "./field-host";
import { type DirtyTarget, type FieldHost, InputEntry, type InputSelector } from "./field-inputs";
import { type FieldPulls, pullState, type PullLink } from "./field-pulls";
import { anyWriteListeners, type WriteListener, written } from "./field-writes";
import { attachLink, isOwner, linkCleanup, State, StateLink, type Owner } from "./State";
import WeakIndex from "../utility/WeakIndex";
import { reportUncaught } from "../utility/reportUncaught";

type ForwardSelect = (host: FieldHost, input: unknown) => unknown;
export type ForwardAdder = (owner: Owner, inputOrSelect: unknown, select?: unknown) => void;

/** How many forwarded keys of a class get a memo bit; a host's mask of them is one small integer. */
const MEMO_BITS = 31;

/** A class's forward contributors for one key, in the order they run, and the key's memo bit in that class (0 past {@link MEMO_BITS}). */
export class ForwardChain {
	constructor (readonly entries: readonly ForwardEntry[], readonly bit: number) { }
}

/** The part of a model class's registration forwards read and keep: its declaration, lineage and contributors. */
export interface ClassFields {
	readonly cls: Function;
	readonly table: { readonly name: string; readonly state: readonly string[]; readonly forwards: readonly string[] };
	readonly derivedKeys: readonly string[];
	readonly children: readonly ClassFields[];
	readonly forwards: Map<string, ForwardEntry[]>;
	forwardChains: ReadonlyMap<string, ForwardChain>;
	/** For each own field forward inputs of the lineage select as `$x`, the forwarded keys reading it. Also each `o_` slot. */
	ownReaders: ReadonlyMap<string, readonly string[]>;
	forward: Record<string, ForwardAdder> | undefined;
	lineage (): readonly ClassFields[];
}

/** What forwards need from the Fields runtime that owns the classes they're added to. */
export interface FieldsCore {
	/** Something `host[key]` reads changed: dirty its consumers and tell its `$x`. */
	changed (host: FieldHost, target: DirtyTarget, key: string): void;
	dirtyTarget (host: FieldHost, key: string): DirtyTarget;
	fieldsOf (cls: Function): ClassFields | undefined;
	/** What every host reads may have changed: cached derived and `$x` states must look again. */
	invalidate (): void;
	/** Whether `state` is the `$x` of `host[key]`. */
	isOwnField (state: State<unknown>, host: object, key: string): boolean;
	readonly pulls: FieldPulls;
}

/** A host's forward records by key, kept in its {@link HostRecord}. */
export type ForwardRecords = Map<string, ForwardRecord>;
const EMPTY_CHAINS: ReadonlyMap<string, ForwardChain> = new Map();
/**
 * What a host's forwarded field picked, while it's still trusted: until a contributor changes, an input notifies, an own field its
 * input selects is written, or the link is lost. A key with a memo bit keeps one only while it picks a state; picking nothing sets its bit in the host record instead.
 */
class ForwardRecord {
	state: State<unknown> | undefined = undefined;
	link: FieldForward | null = null;
	epoch = -1;
	stale = true;
}

/**
 * Makes a field that reads through another state act as written whenever that state changes: the host's consumers of the field dirty
 * and its `$x` hears, as from the field's own setter. Losing the state, to the host's release or the state's disposal, does the same.
 * While the state can change unpushed, the host pulls it through this link.
 */
class FieldForward extends StateLink<unknown> implements PullLink {
	private running = false;
	pulling = false;
	sortedAt = -1;
	/** The picked value the host's class-wide write listeners last heard, kept only while it has some. */
	last: unknown = undefined;
	/** The pick links of this key, while this is one: a removed contributor unlinks them. */
	tracked: WeakIndex<FieldForward> | null = null;
	/** This link's entry in `tracked`, made when first tracked. */
	ref: WeakRef<FieldForward> | null = null;

	constructor (private readonly forwards: FieldForwards, readonly host: FieldHost, readonly key: string, private readonly target: DirtyTarget, private readonly record: ForwardRecord | null) {
		super();
	}

	unsubscribe (): void {
		super.unsubscribe();
		this.forwards.core.pulls.remove(this.host, this);
		this.untrack();
	}

	untrack (): void {
		if (this.tracked !== null) {
			this.tracked.delete(this.ref!);
			this.tracked = null;
		}
	}

	get pushless (): boolean {
		return this.source?._pushless === true;
	}

	pull (): void {
		pullState(this.source);
	}

	notify (): void {
		this.invalidate();
	}

	get lazy (): boolean {
		return true;
	}

	invalidate (): void {
		this.changed(true);
	}

	/** Sets `last` to the picked state's value, as the field reads it. */
	sync (): unknown {
		const value = this.source?.value;
		return this.last = value === null ? undefined : value;
	}

	private changed (written: boolean): void {
		// A forward selecting a state that leads back to this field would otherwise loop.
		if (this.running) {
			return;
		}

		this.running = true;
		try {
			this.forwards.keyChanged(this.host, this.target, this.key);
			// The state may now pick, or stop picking, something that changes unpushed.
			this.forwards.core.pulls.reclassify(this.host, this);
			// A field's own forward pick, not a declared forward field, and not losing the pick: that's no write.
			if (written && this.record !== null) {
				this.forwards.heard(this);
			}
		} finally {
			this.running = false;
		}
	}

	runCleanup (): void {
		super.runCleanup();
		this.lost();
	}

	sourceDisposed (): void {
		this.forwards.core.pulls.remove(this.host, this);
		this.untrack();
		this.lost();
	}

	private lost (): void {
		if (this.record !== null) {
			this.record.stale = true;
		}
		if (!(this.host as unknown as Owner).disposed) {
			this.changed(false);
		}
	}
}

/** A forward contributor: picks the State a forwarded field reads and writes through, for each host. */
export class ForwardEntry extends InputEntry {
	constructor (key: string, private readonly select: ForwardSelect, input: InputSelector | null, private readonly forwards: FieldForwards, private readonly fields: ClassFields, readonly seq: number) {
		super(key, input, `forward.${key}`);
	}

	/** Plain state fields other than this one: their setters, or their own picks changing, reach this through the class's `o_` slots. */
	protected override ownable (host: FieldHost, key: string): boolean {
		const fields = this.forwards.core.fieldsOf(host.constructor);
		return key !== this.key && fields !== undefined && plainDeclarer(fields, key) !== undefined;
	}

	protected learned (): void {
		this.forwards.refreshOwn(this.fields);
	}

	/** The live State this contributor picks for host, or undefined. */
	pick (host: FieldHost): State<unknown> | undefined {
		const state = this.select(host, this.input === null ? undefined : this.value(host));
		if (state === undefined || state === null) {
			return undefined;
		}
		if (!(state instanceof State)) {
			reportUncaught(new TypeError(`${this.label}: select must return a state, null or undefined.`));
			return undefined;
		}
		const picked = state as State<unknown>;
		if (this.forwards.core.isOwnField(picked, host, this.key)) {
			reportUncaught(new TypeError(`${this.label}: a field can't forward to its own state.`));
			return undefined;
		}
		return picked.disposed ? undefined : picked;
	}

	protected override targetOf (host: FieldHost & Owner): DirtyTarget {
		return this.forwards.core.dirtyTarget(host, this.key);
	}

	dirtied (host: FieldHost, target: DirtyTarget): void {
		this.forwards.markStale(host, this.key);
		this.forwards.keyChanged(host, target, this.key);
	}

	get pulls (): FieldPulls {
		return this.forwards.core.pulls;
	}
}

/**
 * Class-level forwards: contributors that make a plain state field of every host read and write through a State they pick per host.
 * Generated accessors read the class's chain of contributors for a key from a prototype slot, `null` while there are none, so keys
 * nobody forwards cost one slot check. A host's pick is kept until a contributor is added or removed, its inputs notify, or its link is lost.
 */
export class FieldForwards {
	/** Bumped whenever any class's contributors change, so every host's kept pick is checked again. */
	private epoch = 0;
	/** Each key's live pick links, so a removed contributor's hosts stop being held by what they picked. Weak: an index never keeps a host alive. */
	private links = new Map<string, WeakIndex<FieldForward>>();
	private serial = 0;

	constructor (readonly core: FieldsCore) { }

	/** The `forward` object of a class: an adder per plain state key of its lineage. */
	adders (fields: ClassFields): Record<string, ForwardAdder> {
		if (fields.forward) {
			return fields.forward;
		}

		const adders: Record<string, ForwardAdder> = {};
		for (const each of fields.lineage()) {
			for (const key of each.table.state) {
				if (plainDeclarer(fields, key) !== undefined) {
					adders[key] = (owner, inputOrSelect, select) => this.add(fields, key, owner, inputOrSelect, select);
				}
			}
		}
		return fields.forward = Object.freeze(adders);
	}

	/**
	 * Writes each plain key's chain to the prototype slot the generated accessors read, for this class and every subclass.
	 * Contributors run in the order they were added, across the lineage.
	 */
	refresh (fields: ClassFields): void {
		this.writeSlots(fields);
		for (const child of fields.children) {
			this.refresh(child);
		}
	}

	writeSlots (fields: ClassFields): void {
		const lineage = fields.lineage();
		const chains = chainsOf(lineage);
		fields.forwardChains = chains;
		const prototype = fields.cls.prototype as Record<string, unknown>;
		for (const each of lineage) {
			for (const key of each.table.state) {
				if (!each.table.forwards.includes(key)) {
					prototype[`_$${each.table.name}$w_${key}`] = chains.get(key) ?? null;
				}
			}
		}
		this.writeOwnSlots(fields);
	}

	/** A forward input learned an own read: writes the `o_` slots of the class it was added to and every subclass. */
	refreshOwn (fields: ClassFields): void {
		this.writeOwnSlots(fields);
		for (const child of fields.children) {
			this.refreshOwn(child);
		}
	}

	/** Each plain key's `o_` slot, which its setters check: the forwarded keys whose inputs select it as `$x`, or null. */
	private writeOwnSlots (fields: ClassFields): void {
		const readers = readersOf(fields.forwardChains);
		fields.ownReaders = readers;
		const prototype = fields.cls.prototype as Record<string, unknown>;
		for (const each of fields.lineage()) {
			for (const key of each.table.state) {
				if (!each.table.forwards.includes(key)) {
					prototype[`_$${each.table.name}$o_${key}`] = readers.get(key) ?? null;
				}
			}
		}
	}

	/** The value `host[key]` reads: the picked state's, with null as undefined, or the field's own while nothing picks. */
	read (host: FieldHost, key: string, chain: ForwardChain, own: unknown): unknown {
		const picked = this.pickOf(host, key, chain);
		if (picked === undefined) {
			return own;
		}
		const value = picked.value;
		return value === null ? undefined : value;
	}

	/** Writes `value` to the picked state, with undefined as null, and says whether one was picked. A readonly pick is reported and left unwritten. */
	write (host: FieldHost, key: string, chain: ForwardChain, value: unknown): boolean {
		const picked = this.pickOf(host, key, chain);
		if (picked === undefined) {
			return false;
		}
		if (!picked.isMutable()) {
			reportUncaught(new TypeError(`forward.${key}: the picked state is readonly.`));
			return true;
		}
		picked.set(value === undefined ? null : value);
		return true;
	}

	isForwarded (host: object, key: string): boolean {
		const chain = this.core.fieldsOf(host.constructor)?.forwardChains.get(key);
		return chain !== undefined && this.pickOf(host as FieldHost, key, chain) !== undefined;
	}

	/** Links a generated forward field's state to its host. */
	bind (host: FieldHost & Owner, key: string, state: State<unknown>): void {
		this.attach(host, key, state, null);
	}

	/** Drops the link {@link bind} made from a generated forward field's state to its host. */
	unbind (host: FieldHost, key: string, state: State<unknown>): void {
		const link = recordOf(host)?.links?.all.find((each): each is FieldForward => each instanceof FieldForward && each.key === key && each.source === state);
		link?.unsubscribe();
	}

	markStale (host: FieldHost, key: string): void {
		const owner = recordOf(host);
		if (owner === null) {
			return;
		}
		const record = owner.forwards?.get(key);
		if (record !== undefined) {
			record.stale = true;
		}
		owner.unpicked &= ~(this.core.fieldsOf(host.constructor)?.forwardChains.get(key)?.bit ?? 0);
	}

	/** The host's class-wide write listeners for `key`, or null. */
	private listenersOf (host: FieldHost, key: string): readonly WriteListener[] | null {
		if (!anyWriteListeners()) {
			return null;
		}

		const fields = this.core.fieldsOf(host.constructor);
		const declarer = fields === undefined ? undefined : plainDeclarer(fields, key);
		return declarer === undefined
			? null
			: (host as unknown as Record<string, readonly WriteListener[] | null>)[`_$${declarer.table.name}$h_${key}`] ?? null;
	}

	/** A forwarding host's picked state changed: its class-wide write listeners hear the new value, if it differs from the last they heard. */
	heard (link: FieldForward): void {
		const listeners = this.listenersOf(link.host, link.key);
		if (listeners === null) {
			return;
		}

		const previous = link.last;
		const value = link.sync();
		if (value !== previous) {
			written(link.host, listeners, value, previous);
		}
	}

	/** Listeners for `key` were added: each pick link of it starts from the value it reads now. */
	listened (key: string): void {
		for (const link of this.links.get(key) ?? []) {
			link.sync();
		}
	}

	/** `host[key]` changed: dirties its consumers, tells its `$x`, and has the forwards whose inputs select it as `$x` select again. */
	keyChanged (host: FieldHost, target: DirtyTarget, key: string): void {
		this.core.changed(host, target, key);
		const readers = this.core.fieldsOf(host.constructor)?.ownReaders.get(key);
		if (readers !== undefined) {
			this.ownWrite(host, readers);
		}
	}

	/**
	 * A field that the inputs of the forwarded `keys` select as `$x` changed on host: each key that kept a pick, or none, selects again on
	 * its next read, and its readers hear now. A key already stale has told its readers, which ends cycles of forwards reading each other.
	 */
	ownWrite (host: FieldHost, keys: readonly string[]): void {
		const owner = recordOf(host);
		if (owner === null) {
			return;
		}

		const chains = this.core.fieldsOf(host.constructor)!.forwardChains;
		for (let index = 0; index < keys.length; index++) {
			const key = keys[index];
			const chain = chains.get(key)!;
			const record = owner.forwards?.get(key);
			if (record !== undefined ? record.stale : owner.unpickedEpoch !== this.epoch || (owner.unpicked & chain.bit) === 0) {
				continue;
			}
			if (record !== undefined) {
				record.stale = true;
			}
			owner.unpicked &= ~chain.bit;
			this.keyChanged(host, this.core.dirtyTarget(host, key), key);
		}
	}

	private add (fields: ClassFields, key: string, owner: Owner, inputOrSelect: unknown, select?: unknown): void {
		if (!isOwner(owner)) {
			reportUncaught(new TypeError(`forward.${key}: owner must be an Owner.`));
			return;
		}

		const reactive = select !== undefined;
		const chosen = reactive ? select : inputOrSelect;
		if (typeof chosen !== "function" || reactive && typeof inputOrSelect !== "function") {
			reportUncaught(new TypeError(`forward.${key}: ${reactive ? "input and select" : "select"} must be functions.`));
			return;
		}
		const entry = new ForwardEntry(key, chosen as ForwardSelect, reactive ? inputOrSelect as InputSelector : null, this, fields, this.serial++);

		let entries = fields.forwards.get(key);
		if (!entries) {
			fields.forwards.set(key, entries = []);
		}
		entries.push(entry);
		this.changed(fields);

		owner.onCleanup(() => {
			const current = fields.forwards.get(key)!;
			current.splice(current.indexOf(entry), 1);
			if (current.length === 0) {
				fields.forwards.delete(key);
			}
			entry.dispose();
			this.unlink(key);
			this.changed(fields);
		});
	}

	private changed (fields: ClassFields): void {
		this.epoch++;
		this.refresh(fields);
		this.core.invalidate();
	}

	/** The live State `host[key]` reads and writes through, or undefined for its own slot. Keeps the host's link on it. */
	private pickOf (host: FieldHost, key: string, chain: ForwardChain): State<unknown> | undefined {
		const owner = recordOf(host);
		const record = owner?.forwards?.get(key);
		if (record !== undefined) {
			if (record.epoch === this.epoch && !record.stale && (record.state === undefined || !record.state.disposed)) {
				return record.state;
			}
		} else if (owner !== null && owner.unpickedEpoch === this.epoch && (owner.unpicked & chain.bit) !== 0) {
			return undefined;
		}
		return this.select(host, hostRecord(host), key, chain, record);
	}

	/** Runs the chain for `host[key]` and keeps what it picked: a record while it picks a state, else the key's memo bit where it has one. */
	private select (host: FieldHost, owner: HostRecord, key: string, chain: ForwardChain, known: ForwardRecord | undefined): State<unknown> | undefined {
		// Trusted while picking, so a select that reads this field sees the last pick, or none, instead of recursing.
		const memo = known === undefined && chain.bit !== 0;
		let record = known;
		if (memo) {
			this.setUnpicked(owner, chain.bit);
		} else {
			record ??= this.addRecord(owner, key);
			record.epoch = this.epoch;
			record.stale = false;
		}

		let picked: State<unknown> | undefined;
		try {
			const entries = chain.entries;
			for (let index = 0; index < entries.length && picked === undefined; index++) {
				picked = entries[index].pick(host);
			}
		} catch (error) {
			if (record === undefined) {
				owner.unpicked &= ~chain.bit;
			} else {
				record.stale = true;
			}
			throw error;
		}

		if (picked === undefined) {
			if (record !== undefined) {
				record.state = undefined;
				this.syncLink(host, key, record, undefined);
				if (chain.bit !== 0) {
					owner.forwards!.delete(key);
					this.setUnpicked(owner, chain.bit);
				}
			}
			return undefined;
		}

		if (record === undefined) {
			owner.unpicked &= ~chain.bit;
			record = this.addRecord(owner, key);
			record.epoch = this.epoch;
			record.stale = false;
		}
		record.state = picked;
		this.syncLink(host, key, record, picked);
		return picked;
	}

	private setUnpicked (owner: HostRecord, bit: number): void {
		if (owner.unpickedEpoch !== this.epoch) {
			owner.unpickedEpoch = this.epoch;
			owner.unpicked = 0;
		}
		owner.unpicked |= bit;
	}

	private addRecord (owner: HostRecord, key: string): ForwardRecord {
		const record = new ForwardRecord();
		(owner.forwards ??= new Map()).set(key, record);
		return record;
	}

	private syncLink (host: FieldHost, key: string, record: ForwardRecord, picked: State<unknown> | undefined): void {
		const link = record.link;
		if (picked !== undefined && link?.source === picked) {
			return;
		}

		link?.unsubscribe();
		record.link = null;
		if (picked === undefined) {
			return;
		}
		if (!isOwner(host)) {
			reportUncaught(new TypeError(`forward.${key}: the host must be an Owner.`));
			// Unlinked, nothing would mark the pick stale, so it picks again on every read.
			record.stale = true;
			return;
		}
		record.link = this.attach(host, key, picked, record);
	}

	/** Links the host to the state it reads through. The host bounds the link; the state stays whoever made it's, never the host's. */
	private attach (host: FieldHost & Owner, key: string, state: State<unknown>, record: ForwardRecord | null): FieldForward {
		const link = new FieldForward(this, host, key, this.core.dirtyTarget(host, key), record);
		// A disposed host owns nothing: registering would run the link's cleanup at once, and its reads would relink forever.
		if (host.disposed) {
			return link;
		}
		attachLink(state, link);
		linkCleanup(host, link);
		this.core.pulls.add(host, link);
		if (record !== null) {
			this.track(key, link);
			if (this.listenersOf(host, key) !== null) {
				link.sync();
			}
		}
		return link;
	}

	private track (key: string, link: FieldForward): void {
		let links = this.links.get(key);
		if (!links) {
			this.links.set(key, links = new WeakIndex());
		}
		links.add(link.ref ??= new WeakRef(link));
		link.tracked = links;
	}

	/** Drops every pick link of a key. Hosts that still pick relink on their next read, which the epoch makes them do. */
	private unlink (key: string): void {
		const links = this.links.get(key);
		if (!links) {
			return;
		}
		this.links.delete(key);
		for (const link of [...links]) {
			link.untrack();
			link.unsubscribe();
		}
	}
}

/** Each key's forward contributors across the lineage, in registration order. Most lineages have none, so they share one empty map. */
function chainsOf (lineage: readonly ClassFields[]): ReadonlyMap<string, ForwardChain> {
	let entriesByKey: Map<string, ForwardEntry[]> | null = null;
	for (const each of lineage) {
		for (const [key, entries] of each.forwards) {
			entriesByKey ??= new Map();
			const chain = entriesByKey.get(key) ?? [];
			entriesByKey.set(key, chain);
			chain.push(...entries);
		}
	}
	if (entriesByKey === null) {
		return EMPTY_CHAINS;
	}
	const chains = new Map<string, ForwardChain>();
	for (const [key, entries] of entriesByKey) {
		entries.sort((a, b) => a.seq - b.seq);
		chains.set(key, new ForwardChain(entries, chains.size < MEMO_BITS ? 1 << chains.size : 0));
	}
	return chains;
}

const NO_READERS: ReadonlyMap<string, readonly string[]> = new Map();

/** For each own field the chains' inputs select as `$x`, the forwarded keys reading it. Most classes have none, so they share one empty map. */
function readersOf (chains: ReadonlyMap<string, ForwardChain>): ReadonlyMap<string, readonly string[]> {
	let readers: Map<string, string[]> | null = null;
	for (const [key, chain] of chains) {
		for (const entry of chain.entries) {
			for (const read of entry.ownReads) {
				readers ??= new Map();
				const keys = readers.get(read) ?? [];
				readers.set(read, keys);
				if (!keys.includes(key)) {
					keys.push(key);
				}
			}
		}
	}
	return readers ?? NO_READERS;
}

/** The class whose plain accessor `key` reads, or undefined for a derived, a forward-section key or a key no class declares. */
export function plainDeclarer (fields: ClassFields, key: string): ClassFields | undefined {
	const lineage = fields.lineage();
	for (let index = lineage.length - 1; index >= 0; index--) {
		const each = lineage[index];
		if (each.table.forwards.includes(key) || each.derivedKeys.includes(key)) {
			return undefined;
		}
		if (each.table.state.includes(key)) {
			return each;
		}
	}
	return undefined;
}

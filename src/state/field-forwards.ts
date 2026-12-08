import { hostRecord, recordOf } from "./field-host";
import { type DirtyTarget, type FieldHost, InputEntry, type InputSelector } from "./field-inputs";
import { type FieldPulls, pullState, type PullLink } from "./field-pulls";
import { attachLink, isOwner, linkCleanup, State, StateLink, type Owner } from "./State";

type ForwardSelect = (host: FieldHost, input: unknown) => unknown;
export type ForwardAdder = (owner: Owner, inputOrSelect: unknown, select?: unknown) => void;
export type ForwardChain = readonly ForwardEntry[];

/** The part of a model class's registration forwards read and keep: its declaration, lineage and contributors. */
export interface ClassFields {
	readonly cls: Function;
	readonly table: { readonly name: string; readonly state: readonly string[]; readonly forwards: readonly string[] };
	readonly derivedKeys: readonly string[];
	readonly children: readonly ClassFields[];
	readonly forwards: Map<string, ForwardEntry[]>;
	forwardChains: ReadonlyMap<string, ForwardChain>;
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
/** What a host's forwarded field picked, while it's still trusted: until a contributor changes, an input notifies, or the link is lost. */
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
	/** The pick links of this key, while this is one: a removed contributor unlinks them. */
	tracked: Set<FieldForward> | null = null;

	constructor (private readonly core: FieldsCore, private readonly host: FieldHost, readonly key: string, private readonly target: DirtyTarget, private readonly record: ForwardRecord | null) {
		super(true);
	}

	unsubscribe (): void {
		super.unsubscribe();
		this.core.pulls.remove(this.host, this);
		this.tracked?.delete(this);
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
		// A forward selecting a state that leads back to this field would otherwise loop.
		if (this.running) {
			return;
		}

		this.running = true;
		try {
			this.core.changed(this.host, this.target, this.key);
			// The state may now pick, or stop picking, something that changes unpushed.
			this.core.pulls.reclassify(this.host, this);
		} finally {
			this.running = false;
		}
	}

	runCleanup (): void {
		super.runCleanup();
		this.lost();
	}

	sourceDisposed (): void {
		this.core.pulls.remove(this.host, this);
		this.tracked?.delete(this);
		this.lost();
	}

	private lost (): void {
		if (this.record !== null) {
			this.record.stale = true;
		}
		if (!(this.host as unknown as Owner).disposed) {
			this.invalidate();
		}
	}
}

/** A forward contributor: picks the State a forwarded field reads and writes through, for each host. */
export class ForwardEntry extends InputEntry {
	constructor (key: string, private readonly select: ForwardSelect, input: InputSelector | null, private readonly forwards: FieldForwards, readonly seq: number) {
		super(key, input, `forward.${key}`);
	}

	/** The live State this contributor picks for host, or undefined. */
	pick (host: FieldHost): State<unknown> | undefined {
		const state = this.select(host, this.input === null ? undefined : this.value(host));
		if (state === undefined || state === null) {
			return undefined;
		}
		if (!(state instanceof State)) {
			throw new TypeError(`${this.label}: select must return a state, null or undefined.`);
		}
		const picked = state as State<unknown>;
		if (this.forwards.core.isOwnField(picked, host, this.key)) {
			throw new TypeError(`${this.label}: a field can't forward to its own state.`);
		}
		return picked.disposed ? undefined : picked;
	}

	protected override targetOf (host: FieldHost & Owner): DirtyTarget {
		return this.forwards.core.dirtyTarget(host, this.key);
	}

	dirtied (host: FieldHost, target: DirtyTarget): void {
		this.forwards.markStale(host, this.key);
		this.forwards.core.changed(host, target, this.key);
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
	/** Each key's live pick links, so a removed contributor's hosts stop being held by what they picked. */
	private links = new Map<string, Set<FieldForward>>();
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

	/** Writes `value` to the picked state, with undefined as null, and says whether one was picked. */
	write (host: FieldHost, key: string, chain: ForwardChain, value: unknown): boolean {
		const picked = this.pickOf(host, key, chain);
		if (picked === undefined) {
			return false;
		}
		if (!picked.isMutable()) {
			throw new TypeError(`forward.${key}: the picked state is readonly.`);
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

	markStale (host: FieldHost, key: string): void {
		const record = recordOf(host)?.forwards?.get(key);
		if (record !== undefined) {
			record.stale = true;
		}
	}

	private add (fields: ClassFields, key: string, owner: Owner, inputOrSelect: unknown, select?: unknown): void {
		if (!isOwner(owner)) {
			throw new TypeError(`forward.${key}: owner must be an Owner.`);
		}

		const reactive = select !== undefined;
		const chosen = reactive ? select : inputOrSelect;
		if (typeof chosen !== "function" || reactive && typeof inputOrSelect !== "function") {
			throw new TypeError(`forward.${key}: ${reactive ? "input and select" : "select"} must be functions.`);
		}
		const entry = new ForwardEntry(key, chosen as ForwardSelect, reactive ? inputOrSelect as InputSelector : null, this, this.serial++);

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
		const record = this.recordOf(host, key);
		if (record.epoch === this.epoch && !record.stale && (record.state === undefined || !record.state.disposed)) {
			return record.state;
		}

		// Trusted while picking, so a select that reads this field sees the last pick instead of recursing.
		record.epoch = this.epoch;
		record.stale = false;
		let picked: State<unknown> | undefined;
		try {
			for (let index = 0; index < chain.length && picked === undefined; index++) {
				picked = chain[index].pick(host);
			}
		} catch (error) {
			record.stale = true;
			throw error;
		}

		record.state = picked;
		this.syncLink(host, key, record, picked);
		return picked;
	}

	private recordOf (host: FieldHost, key: string): ForwardRecord {
		const records = hostRecord(host).forwards ??= new Map();
		let record = records.get(key);
		if (record === undefined) {
			records.set(key, record = new ForwardRecord());
		}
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
			throw new TypeError(`forward.${key}: the host must be an Owner.`);
		}
		record.link = this.attach(host, key, picked, record);
	}

	/** Links the host to the state it reads through. The host bounds the link; the state stays whoever made it's, never the host's. */
	private attach (host: FieldHost & Owner, key: string, state: State<unknown>, record: ForwardRecord | null): FieldForward {
		const link = new FieldForward(this.core, host, key, this.core.dirtyTarget(host, key), record);
		// A disposed host owns nothing: registering would run the link's cleanup at once, and its reads would relink forever.
		if (host.disposed) {
			return link;
		}
		attachLink(state, link);
		linkCleanup(host, link);
		this.core.pulls.add(host, link);
		if (record !== null) {
			this.track(key, link);
		}
		return link;
	}

	private track (key: string, link: FieldForward): void {
		let links = this.links.get(key);
		if (!links) {
			this.links.set(key, links = new Set());
		}
		links.add(link);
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
			link.tracked = null;
			link.unsubscribe();
		}
	}
}

/** Each key's forward contributors across the lineage, in registration order. Most lineages have none, so they share one empty map. */
function chainsOf (lineage: readonly ClassFields[]): ReadonlyMap<string, ForwardChain> {
	let chains: Map<string, ForwardEntry[]> | null = null;
	for (const each of lineage) {
		for (const [key, entries] of each.forwards) {
			chains ??= new Map();
			const chain = chains.get(key) ?? [];
			chains.set(key, chain);
			chain.push(...entries);
		}
	}
	if (chains === null) {
		return EMPTY_CHAINS;
	}
	for (const chain of chains.values()) {
		chain.sort((a, b) => a.seq - b.seq);
	}
	return chains;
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

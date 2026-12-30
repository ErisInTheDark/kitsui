import { assertIdentifier, buildModel, type LayoutDerived } from "./field-accessors";
import { type ForwardAdder, type ForwardChain, type ForwardEntry, FieldForwards } from "./field-forwards";
import { type WriteAdder, type WriteListener, writeAdders, writeWriteSlots, written } from "./field-writes";
import { HOST_SLOT, recordOf } from "./field-host";
import { type DirtyTarget, type FieldHost, InputEntry, type InputSelector } from "./field-inputs";
import { FieldPulls, type PullLink, REACH_SLOT } from "./field-pulls";
import { isOwner, State, type Owner, type StateLink } from "./State";
import { reportUncaught } from "../utility/reportUncaught";

const BITS_PER_WORD = 22;
const ALL_DIRTY = (1 << BITS_PER_WORD) - 1;
const GENERATION_STEP = 1 << BITS_PER_WORD;
const GENERATION_MASK = 0xff << BITS_PER_WORD;

type InputMapper = (host: unknown, value: unknown, input?: unknown) => unknown;

/** One composed mapper, and the input states it watches for each host that has computed with it. */
class ComposeEntry extends InputEntry {
	constructor (key: string, readonly mapper: InputMapper, input: InputSelector | null, private readonly fields: ClassFields) {
		super(key, input, `compose.${key}`);
	}

	/**
	 * Rebuild turns own reads into mask edges, so a write to one dirties the derived like a declared read. An entry learns a read on its
	 * first selection anywhere, so no cached value read it through this entry: nothing is invalidated. Only what pulls and what is polled
	 * can have moved.
	 */
	protected learned (): void {
		const polledBefore = polledSets(this.fields);
		rebuild(this.fields);
		pulls.regraphed();
		if (polledBefore.some(([fields, keys]) => !sameKeys(keys, polledSet(fields)))) {
			runtime.classifyObserved();
		}
	}

	protected override targetOf (host: FieldHost & Owner): DirtyTarget {
		return dirtyTarget(host, this.key);
	}

	dirtied (host: FieldHost, target: DirtyTarget): void {
		changed(host, target, this.key);
	}

	get pulls (): FieldPulls {
		return pulls;
	}
}

/**
 * Something a host's field reads changed: dirty its consumers and tell its `$x` and their lazy readers. Always propagates, like a setter:
 * bits already dirty don't mean readers heard, since a volatile's bits stay set after it computes.
 */
function changed (host: FieldHost, target: DirtyTarget, key: string): void {
	dirty(host, target);
	propagate(host, key);
}

/** ORs the target into the host's words. A word of an old generation is all dirty already. */
function dirty (host: FieldHost, target: DirtyTarget): void {
	const generation = runtime.generation;
	for (let index = 0; index < target.length; index += 2) {
		const slot = target[index] as string;
		const word = host[slot] as number;
		if (((word ^ generation) & GENERATION_MASK) === 0) {
			host[slot] = word | (target[index + 1] as number);
		}
	}
}

/**
 * A field of a host changed, or a derived of it was dirtied: every linked `$x` of it and of its own-class consumers hears now. Lazy readers,
 * like input hubs dirtying their hosts, are invalidated at once, which carries on through those hosts' `$x`, so lazy values stay exact
 * mid-tick across hosts. Cycles end at those readers, which ignore an invalidation arriving while they pass one on. Eager listeners are left to the next flush.
 */
function propagate (host: FieldHost, key: string, touch = true): void {
	const record = recordOf(host);
	const lazy = record !== null && record.live !== 0 ? record.lazy : null;
	if (lazy === null) {
		return;
	}

	const keys = (host[AFFECTED_SLOT] as ReadonlyMap<string, readonly string[]>).get(key) ?? [key];
	for (let index = 0; index < keys.length; index++) {
		const state = lazy.get(keys[index]);
		if (state === undefined) {
			continue;
		}

		if (touch) {
			runtime.touch(state);
		}
		const links = state.immediateLinks;
		if (links !== null) {
			for (let at = 0; at < links.length; at++) {
				links[at]?.invalidate();
			}
		}
	}
}

/** Prototype map of each key to itself and the derived it dirties, for propagation. */
const AFFECTED_SLOT = "_$affected";
/** Prototype set of derived that can change with no write reaching them (pushless guards, reruns), so their `$x` is polled every flush. */
const POLLED_SLOT = "_$polled";

function dirtyTarget (host: FieldHost, key: string): DirtyTarget {
	return cachedTarget(fieldsOf(host.constructor)!.dirtyTargets, host, key);
}

/** The readers a discovered change to the derived `key` dirties: its dirty target without itself, which has just computed. */
function discoveryTarget (host: FieldHost, key: string): DirtyTarget {
	return cachedTarget(fieldsOf(host.constructor)!.discoveryTargets, host, key);
}

function cachedTarget (targets: Map<string, DirtyTarget>, host: FieldHost, key: string): DirtyTarget {
	let target = targets.get(key);
	if (!target) {
		const fields = fieldsOf(host.constructor)!;
		targets.set(key, target = []);
		fillTarget(fields, key, target, targets === fields.discoveryTargets);
	}
	return target;
}

function fillTarget (fields: ClassFields, key: string, target: DirtyTarget, readersOnly: boolean): void {
	target.length = 0;
	let keys = fields.reach.get(key);
	if (readersOnly && keys?.has(key)) {
		keys = new Set(keys);
		(keys as Set<string>).delete(key);
	}
	targetWords(fields.lineage(), keys, null, target);
}

/** Appends the dirty word slots and masks covering `keys` in every class of the lineage but `except`. */
function targetWords (lineage: readonly ClassFields[], keys: ReadonlySet<string> | undefined, except: ClassFields | null, target: DirtyTarget): DirtyTarget {
	if (keys === undefined) {
		return target;
	}

	for (const each of lineage) {
		if (each === except) {
			continue;
		}
		maskWords(each, keys).forEach((mask, word) => {
			if (mask !== 0) {
				target.push(`_$${each.table.name}$d${word}`, mask);
			}
		});
	}
	return target;
}

/** What a model class registers: the keys it declares, the reads that become dirty bits, and its checks by path. */
export interface Table {
	/** Unique within an inheritance chain; prefixes the class's slots. */
	readonly name: string;
	/** Plain and forward-section keys alike: each is a state, read from its own slot or through a forward. */
	readonly state: readonly string[];
	/** The keys of the declaration's forward section: states read through a forward, which `forward` contributors can't pick. */
	readonly forwards: readonly string[];
	/** Each derived with the state and derived of the lineage it reads unguarded. Order gives each its dirty bit. */
	readonly derived: Readonly<Record<string, readonly string[]>>;
	/**
	 * Each derived that compares other reads on every access, with the path each reads as written, `?.` as `.`:
	 * `"this.type"`, `"this.description.attack"`. Paths rooted at a state or derived of the lineage are pushed.
	 */
	readonly guards: Readonly<Record<string, readonly string[]>>;
	/** Derived whose body runs on every read. */
	readonly volatile: readonly string[];
}

const EMPTY_TABLE: Table = { derived: {}, forwards: [], guards: {}, name: "", state: [], volatile: [] };

/**
 * One guard, by the path it reads. Rooted at a state or derived of the lineage, it is pushed like any read: a write reaching the root
 * dirties the reader. A path into a state's object isn't: the state holds a live object, which changes with no write here. A path into
 * a derived is, since derived values are snapshots that change only when the derived does.
 */
interface Guard {
	/** The `this.<root>` the path starts at, or null for any other root, like `super.x` or a module variable. */
	readonly root: string | null;
	readonly deep: boolean;
}

function parseGuard (path: string): Guard {
	const segments = path.split(".");
	return segments[0] === "this" && segments.length > 1
		? { root: segments[1], deep: segments.length > 2 }
		: { root: null, deep: false };
}

/** What one class declared, and what mods have composed and forwarded at that class. Everything on its prototype is rebuilt from these. */
class ClassFields {
	readonly children: ClassFields[] = [];
	readonly entries = new Map<string, ComposeEntry[]>();
	readonly forwards = new Map<string, ForwardEntry[]>();
	readonly dirtyTargets = new Map<string, DirtyTarget>();
	readonly discoveryTargets = new Map<string, DirtyTarget>();
	readonly derivedKeys: readonly string[];
	readonly guards: ReadonlyMap<string, readonly Guard[]>;
	/** For each key of the lineage, the derived a change to it dirties, itself included when derived. Refilled by rebuild. */
	reach = new Map<string, ReadonlySet<string>>();
	/** For each key, the forward contributors of the lineage in registration order. Refilled with the prototype's chain slots. */
	forwardChains: ReadonlyMap<string, ForwardChain> = new Map();
	/** For each own field forward inputs select as `$x`, the forwarded keys reading it. Refilled with the prototype's `o_` slots. */
	ownReaders: ReadonlyMap<string, readonly string[]> = new Map();
	compose: Record<string, unknown> | undefined;
	forward: Record<string, ForwardAdder> | undefined;
	/** Class-wide write listeners added to this class, by key. Its subclasses' `h_` slots include them. */
	readonly writes = new Map<string, WriteListener[]>();
	written: Record<string, WriteAdder> | undefined;

	constructor (readonly cls: Function, readonly parent: ClassFields | null, readonly table: Table) {
		this.derivedKeys = Object.keys(table.derived);
		this.guards = new Map(Object.entries(table.guards).map(([key, paths]) => [key, paths.map(parseGuard)]));
		parent?.children.push(this);
	}

	get wordCount (): number {
		return Math.ceil(this.derivedKeys.length / BITS_PER_WORD);
	}

	lineage (): ClassFields[] {
		return this.parent ? [...this.parent.lineage(), this] : [this];
	}
}

const classFields = new WeakMap<Function, ClassFields>();

function fieldsOf (cls: Function): ClassFields | undefined {
	const known = classFields.get(cls);
	if (known) {
		return known;
	}

	const parent = typeof cls === "function" ? parentFields(cls) : undefined;
	if (!parent) {
		return undefined;
	}

	// A plain subclass declares nothing, but `Sub.compose.x` must stay scoped to Sub.
	const fields = new ClassFields(cls, parent, EMPTY_TABLE);
	classFields.set(cls, fields);
	rebuild(fields);
	return fields;
}

function parentFields (cls: Function): ClassFields | undefined {
	const parent: unknown = Object.getPrototypeOf(cls);
	return typeof parent === "function" && parent !== Function.prototype ? fieldsOf(parent) : undefined;
}

function rebuild (fields: ClassFields): void {
	const lineage = fields.lineage();
	const prototype = fields.cls.prototype as FieldHost;

	// The latest declaration of a key wins, as it does for the accessor every class's code reads through `this`.
	const declarers = new Map<string, ClassFields>();
	for (const each of lineage) {
		for (const key of [...each.table.state, ...each.derivedKeys]) {
			declarers.set(key, each);
		}
	}
	const isState = (key: string) => declarers.get(key)?.table.state.includes(key) ?? false;

	// Reads without a guard, which only the dirty bit keeps exact, and every read a write reaches, guard roots included.
	const plainReads = new Map<string, Set<string>>();
	const pushedReads = new Map<string, Set<string>>();
	const addRead = (graph: Map<string, Set<string>>, key: string, read: string) => {
		let reads = graph.get(key);
		if (!reads) graph.set(key, reads = new Set());
		reads.add(read);
	};
	const volatile = new Set<string>();
	const pushless = new Set<string>();
	for (const each of lineage) {
		for (const key of each.table.volatile) {
			volatile.add(key);
		}
		for (const key of each.derivedKeys) {
			for (const read of each.table.derived[key]) {
				if (!declarers.has(read)) {
					volatile.add(key);
					continue;
				}
				addRead(plainReads, key, read);
				addRead(pushedReads, key, read);
			}
			for (const guard of each.guards.get(key) ?? []) {
				if (guard.root === null || !declarers.has(guard.root) || guard.deep && isState(guard.root)) {
					pushless.add(key);
				} else {
					addRead(pushedReads, key, guard.root);
				}
			}
		}
	}

	const chains = new Map<string, ComposeEntry[]>();
	const composedReads = new Map<string, Set<string>>();
	for (const each of lineage) {
		for (const [key, entries] of each.entries) {
			const chain = chains.get(key) ?? [];
			chains.set(key, chain);
			for (const entry of entries) {
				chain.push(entry);
				for (const read of entry.ownReads) {
					// A key only a subclass declares has no slot this class's setters reach: the mapper reruns to stay exact.
					if (declarers.has(read)) {
						addRead(composedReads, key, read);
						addRead(plainReads, key, read);
						addRead(pushedReads, key, read);
					} else {
						volatile.add(key);
					}
				}
			}
		}
	}

	for (const key of volatile) {
		pushless.add(key);
	}
	closeOver(volatile, plainReads);
	closeOver(pushless, pushedReads);

	const affected = new Map<string, readonly string[]>();
	const reach = new Map<string, ReadonlySet<string>>();
	for (const key of declarers.keys()) {
		const consumers = consumersOf(key, pushedReads, isState(key) ? new Set() : new Set([key]));
		reach.set(key, consumers);
		affected.set(key, isState(key) ? [key, ...consumers] : [...consumers]);
	}
	fields.reach = reach;
	prototype[REACH_SLOT] = reach;

	for (const each of lineage) {
		for (const key of [...each.table.state, ...each.derivedKeys]) {
			maskWords(each, reach.get(key)!).forEach((mask, word) => {
				prototype[`_$${each.table.name}$m${word}_${key}`] = mask;
			});
		}
		for (const key of each.table.state) {
			// The setter dirties its own class's words itself; this reaches the rest of the lineage.
			const others = targetWords(lineage, reach.get(key), each, []);
			prototype[`_$${each.table.name}$t_${key}`] = others.length === 0 ? null : others;
		}
		maskWords(each, volatile).forEach((mask, word) => {
			prototype[`_$${each.table.name}$x${word}`] = mask;
		});
		for (const key of each.derivedKeys) {
			// With an override calling `super.x`, the mappers must run once, on the outermost value.
			prototype[`_$${each.table.name}$c_${key}`] = declarers.get(key) === each ? chains.get(key) ?? null : null;
			// Reads that change unpushed are read before the cached value is trusted, so a change they find dirties this.
			// A volatile composed read already makes this rerun, and pulling it would compute it on hosts whose mapper never selects it.
			const composed = declarers.get(key) === each ? [...composedReads.get(key) ?? []].filter(read => !volatile.has(read)) : [];
			const reads = composed.length === 0 ? each.table.derived[key] : [...new Set([...each.table.derived[key], ...composed])];
			const pulled = reads.filter(read => pushless.has(read));
			prototype[`_$${each.table.name}$l_${key}`] = pulled.length === 0 ? null : pulled;
		}
	}

	prototype[AFFECTED_SLOT] = affected;
	prototype[POLLED_SLOT] = pushless;

	forwards.writeSlots(fields);
	writeWriteSlots(fields);

	for (const [key, target] of fields.dirtyTargets) {
		fillTarget(fields, key, target, false);
	}
	for (const [key, target] of fields.discoveryTargets) {
		fillTarget(fields, key, target, true);
	}

	for (const child of fields.children) {
		rebuild(child);
	}
}

/** Adds every consumer of the keys already in `keys`. */
function closeOver (keys: Set<string>, graph: ReadonlyMap<string, ReadonlySet<string>>): void {
	for (const key of [...keys]) {
		consumersOf(key, graph, keys);
	}
}

function consumersOf (key: string, graph: ReadonlyMap<string, ReadonlySet<string>>, into = new Set<string>()): Set<string> {
	for (const [derived, reads] of graph) {
		if (reads.has(key) && !into.has(derived)) {
			into.add(derived);
			consumersOf(derived, graph, into);
		}
	}
	return into;
}

function maskWords (fields: ClassFields, keys: ReadonlySet<string>): number[] {
	const words = new Array<number>(fields.wordCount).fill(0);
	fields.derivedKeys.forEach((key, index) => {
		if (keys.has(key)) {
			words[Math.floor(index / BITS_PER_WORD)] |= 1 << (index % BITS_PER_WORD);
		}
	});
	return words;
}

/** Set by every compute. Without one since the last bump, no instance can hold a clean bit, so a burst of composes costs one generation. */
let generationUsed = false;

function bumpGeneration (): void {
	if (!generationUsed) {
		return;
	}

	generationUsed = false;
	const next = (runtime.generation + GENERATION_STEP) & GENERATION_MASK;
	runtime.generation = next === 0 ? GENERATION_STEP : next;
	runtime.touchAll();
}

function composeOf (cls: Function): Record<string, unknown> {
	const fields = fieldsOf(cls)!;
	if (fields.compose) {
		return fields.compose;
	}

	const compose: Record<string, unknown> = {};
	for (const each of fields.lineage()) {
		for (const key of each.derivedKeys) {
			compose[key] = (owner: Owner, inputOrMapper: InputSelector | InputMapper, mapper?: InputMapper) => addComposed(fields, owner, mapper === undefined
				? new ComposeEntry(key, inputOrMapper as InputMapper, null, fields)
				: new ComposeEntry(key, mapper, inputOrMapper as InputSelector, fields));
		}
	}
	return fields.compose = Object.freeze(compose);
}

function addComposed (fields: ClassFields, owner: Owner, entry: ComposeEntry): void {
	if (!isOwner(owner)) {
		reportUncaught(new TypeError(`compose.${entry.key}: owner must be an Owner.`));
		return;
	}

	let entries = fields.entries.get(entry.key);
	if (!entries) {
		fields.entries.set(entry.key, entries = []);
	}
	entries.push(entry);
	composeChanged(fields);

	owner.onCleanup(() => {
		const current = fields.entries.get(entry.key)!;
		current.splice(current.indexOf(entry), 1);
		if (current.length === 0) {
			fields.entries.delete(entry.key);
		}
		entry.dispose();
		composeChanged(fields);
	});
}

/** Whether `host[key]` can change with no write reaching it, by its class alone: through a check, a rerun, or a read of one. */
function polled (host: FieldHost, key: string): boolean {
	return (host[POLLED_SLOT] as ReadonlySet<string> | undefined)?.has(key) ?? false;
}

function polledSet (fields: ClassFields): ReadonlySet<string> | undefined {
	return (fields.cls.prototype as FieldHost)[POLLED_SLOT] as ReadonlySet<string> | undefined;
}

/** The polled set of a class and of every class a rebuild of it reaches. */
function polledSets (fields: ClassFields, into: [ClassFields, ReadonlySet<string> | undefined][] = []): [ClassFields, ReadonlySet<string> | undefined][] {
	into.push([fields, polledSet(fields)]);
	for (const child of fields.children) {
		polledSets(child, into);
	}
	return into;
}

function sameKeys (a: ReadonlySet<string> | undefined, b: ReadonlySet<string> | undefined): boolean {
	if (a === undefined || b === undefined) {
		return a === b;
	}
	if (a.size !== b.size) {
		return false;
	}
	for (const key of a) {
		if (!b.has(key)) {
			return false;
		}
	}
	return true;
}

const pulls = new FieldPulls({
	polled,
	propagate,
	reclassified (host) {
		runtime.reclassify(host);
	},
	masks: pullMasks,
});

/** By each dirty word slot of the host's lineage, the derived bits the links reach: each link's key and the derived it dirties. */
function pullMasks (host: FieldHost, pulling: readonly PullLink[]): Readonly<Record<string, number>> {
	const fields = fieldsOf(host.constructor)!;
	const reached = new Set<string>();
	for (const link of pulling) {
		reached.add(link.key);
		for (const key of fields.reach.get(link.key) ?? []) {
			reached.add(key);
		}
	}
	const masks: Record<string, number> = {};
	for (const each of fields.lineage()) {
		maskWords(each, reached).forEach((mask, word) => {
			masks[`_$${each.table.name}$d${word}`] = mask;
		});
	}
	return masks;
}

const forwards = new FieldForwards({
	changed,
	dirtyTarget,
	fieldsOf,
	pulls,
	invalidate () {
		// A forward changes what hosts read, like a compose, but `$x` observers must hear even when nothing has computed since the last bump.
		bumpGeneration();
		runtime.touchAll();
	},
	isOwnField (state, host, key) {
		const field = state._field;
		return field?.host === host && field.key === key;
	},
});

const locks = new Set<State.Readonly<boolean>>();
/** Classes whose composes changed while locked. Rebuilt on unlock, or by the next compute, which must see them. */
let pendingRebuild: Set<ClassFields> | null = null;

function isLocked (): boolean {
	for (const lock of locks) {
		if (lock.value && !lock.disposed) {
			return true;
		}
	}
	return false;
}

/** A compose changed what a class's hosts compute: rebuilds now, or at unlock, then bumps the generation of cached reads. */
function composeChanged (fields: ClassFields): void {
	if (isLocked()) {
		(pendingRebuild ??= new Set()).add(fields);
	} else {
		rebuild(fields);
	}
	// Even while locked: cached values must take the slow path, whose enter applies the pending rebuild.
	bumpGeneration();
}

function rebuildPending (): void {
	const classes = pendingRebuild;
	if (classes === null) {
		return;
	}

	pendingRebuild = null;
	for (const fields of classes) {
		// A rebuild reaches every subclass, so one under another pending class is already covered.
		if (!fields.lineage().some(each => each !== fields && classes.has(each))) {
			rebuild(fields);
		}
	}
	runtime.touchAll();
}

function lock (owner: Owner, locked: State.Readonly<boolean>): void {
	if (!isOwner(owner)) {
		reportUncaught(new TypeError("Fields.lock: owner must be an Owner."));
		return;
	}

	locks.add(locked);
	const release = () => {
		if (!isLocked()) {
			rebuildPending();
		}
	};
	locked.subscribeImmediate(owner, value => {
		if (!value) {
			release();
		}
	});
	owner.onCleanup(() => {
		locks.delete(locked);
		release();
	});
}

/** Registers a generated model class's table. The accessors it describes are already on the prototype. */
function register (cls: Function, table: Table): void {
	const prototype = cls.prototype as object;
	if (!(HOST_SLOT in prototype)) {
		(prototype as FieldHost)[HOST_SLOT] = null;
		pulls.prepare(prototype as FieldHost);
	}

	const parent = parentFields(cls) ?? null;
	const fields = new ClassFields(cls, parent, table);
	classFields.set(cls, fields);
	if (!parent) {
		Object.defineProperty(cls, "compose", {
			configurable: true,
			get (this: Function) {
				return composeOf(this);
			},
		});
		Object.defineProperty(cls, "forward", {
			configurable: true,
			get (this: Function) {
				return forwards.adders(fieldsOf(this)!);
			},
		});
		Object.defineProperty(cls, "written", {
			configurable: true,
			get (this: Function) {
				return writeAdders(fieldsOf(this)!, key => forwards.listened(key));
			},
		});
	}
	rebuild(fields);
}

function verify (host: object, compare: (a: unknown, b: unknown) => boolean = equals): Fields.Mismatch[] {
	const fields = fieldsOf(host.constructor);
	if (!fields) {
		return [];
	}

	const target = host as FieldHost;
	const lineage = fields.lineage();
	const keys = [...new Set(lineage.flatMap(each => each.derivedKeys))];
	const cached = keys.map(key => target[key]);
	for (const each of lineage) {
		for (let word = 0; word < each.wordCount; word++) {
			target[`_$${each.table.name}$d${word}`] = ALL_DIRTY | runtime.generation;
		}
	}

	const mismatches: Fields.Mismatch[] = [];
	keys.forEach((key, index) => {
		const fresh = target[key];
		if (!compare(cached[index], fresh)) {
			mismatches.push({ cached: cached[index], fresh, key });
		}
	});
	return mismatches;
}

const valueEquality = new Map<Function, (a: never, b: never) => boolean>();

function equals (a: unknown, b: unknown): boolean {
	if (Object.is(a, b)) {
		return true;
	}
	if (typeof a !== "object" || a === null || typeof b !== "object" || b === null || a.constructor !== b.constructor) {
		return false;
	}
	const classEquals = valueEquality.get(a.constructor);
	return classEquals !== undefined && classEquals(a as never, b as never);
}

/**
 * What generated model code and LazyState reach. Not public: models are made with {@link Fields.define}.
 * A plain object, because generated code reads `generation` on every derived access.
 * @internal
 */
export const runtime = {
	/** The compose generation, already shifted into the high bits of a dirty word. Never zero, so an unset word reads as stale. */
	generation: GENERATION_STEP,
	/** How many observed lazy states must be polled every flush. Written by LazyState. */
	observing: 0,
	/** Nonzero while a model write must schedule a flush: something is polled and no flush is pending. Written by LazyState. */
	wake: 0,
	/** Above zero while a derived computes. Anything that must not run inside one, like a seeded random, can throw on this. */
	computing: 0,
	/** The class and key of the last derived a read found changed unpushed, to name in a livelock report. The class, so no host outlives its work. */
	discoveredClass: null as Function | null,
	discoveredKey: "",
	/** The derived whose discovered change is being passed on now, by host and key. Read by LazyState. */
	discovering: [] as [object, string][],
	/** A lazy state's value may have changed: queues it for the next flush if anything eager listens. Set by LazyState. */
	touch: (_state: unknown): void => { },
	/** Every lazy state's value may have changed, after a compose loaded or unloaded. Set by LazyState. */
	touchAll: (): void => { },
	/** Which derived are polled moved, with no value changed: every observed `$x` sorts itself into or out of polling. Set by LazyState. */
	classifyObserved: (): void => { },
	/** The `$x` state of a field, made on first use. Set by LazyState. */
	of: (_host: object, _key: string, _writable: boolean): unknown => {
		throw new Error("kitsui: LazyState isn't loaded.");
	},
	/** A model's state was written, on a host with a linked `$x` or while `wake` is set. Set by LazyState. */
	onWrite: (_host: object, _key: string): void => { },
	/** A state write changed a value on a class with class-wide write listeners. */
	written (host: object, listeners: unknown, value: unknown, previous: unknown): void {
		written(host, listeners as readonly WriteListener[], value, previous);
	},
	/** Carries a write to `host[key]` to everything lazy that reads it. */
	propagate (host: object, key: string): void {
		propagate(host as FieldHost, key);
	},
	/** A host's pulling links changed: its observed `$x` classify again. Set by LazyState. */
	reclassify: (_host: object): void => { },
	/**
	 * Whether `host[key]` can change with no write reaching it, through a check, a rerun, or a link to a state that can: its `$x` must
	 * be polled, and readers that cache must read it again.
	 */
	pushless (host: object, key: string): boolean {
		return pulls.pushless(host as FieldHost, key);
	},
	/** Before the derived `host[key]` trusts its cached value: reads what it may find changed, so the change dirties it. */
	pull (host: object, keys: readonly string[] | null, key: string): void {
		pulls.pull(host as FieldHost, keys, key);
	},
	/**
	 * A derived just computed `value`: if it changes unpushed and differs, its readers are dirtied and lazy ones told, as for a write.
	 * Its watched `$x` aren't touched: they're polled, and a delivery from inside a read could arrive after a newer one.
	 */
	discover (host: object, key: string, previous: unknown, value: unknown): void {
		if (!polled(host as FieldHost, key) || equals(previous, value)) {
			return;
		}
		// A reader reading back synchronously recomputes a volatile, whose bit stays set, and may find a fresh value again.
		if (runtime.discovering.some(([each, eachKey]) => each === host && eachKey === key)) {
			return;
		}

		runtime.discoveredClass = host.constructor;
		runtime.discoveredKey = key;
		runtime.discovering.push([host, key]);
		try {
			dirty(host as FieldHost, discoveryTarget(host as FieldHost, key));
			propagate(host as FieldHost, key, false);
		} finally {
			runtime.discovering.pop();
		}
	},
	/** A host computes for the first time since a compose or forward change: its pull links classify again. */
	regenerated (host: object): void {
		pulls.reclassifyAll(host as FieldHost);
	},
	/** Dirties the derived a state's write reaches in other classes of the lineage. */
	dirty (host: object, target: unknown): void {
		dirty(host as FieldHost, target as DirtyTarget);
	},
	/** Links a forward field's state to its host, for generated forward fields. */
	bindForward (host: object, key: string, state: unknown): State<unknown> {
		if (!(state instanceof State)) {
			reportUncaught(new TypeError(`Fields.define: the forward field "${key}" must select a state.`));
			return State.Readonly(null) as State<unknown>;
		}
		if (!isOwner(host)) {
			reportUncaught(new TypeError(`Fields.define: the host of the forward field "${key}" must be an Owner.`));
			return state as State<unknown>;
		}
		forwards.bind(host as FieldHost & Owner, key, state as State<unknown>);
		return state as State<unknown>;
	},
	/** Drops a generated forward field's link to `state`, bound before the host's constructor set its slots. */
	unbindForward (host: object, key: string, state: unknown): void {
		forwards.unbind(host as FieldHost, key, state as State<unknown>);
	},
	/** What a plain state field reads while its class has forward contributors for it. */
	forwardRead (host: object, key: string, chain: unknown, own: unknown): unknown {
		return forwards.read(host as FieldHost, key, chain as ForwardChain, own);
	},
	/** Writes a plain state field through its pick, if it has one; says whether it did. */
	forwardWrite (host: object, key: string, chain: unknown, value: unknown): boolean {
		return forwards.write(host as FieldHost, key, chain as ForwardChain, value);
	},
	/** A plain state field whose `o_` slot is `keys` was written: those forwarded keys select again. */
	ownWrite (host: object, keys: unknown): void {
		forwards.ownWrite(host as FieldHost, keys as readonly string[]);
	},
	enter (): void {
		if (pendingRebuild !== null) {
			rebuildPending();
		}
		generationUsed = true;
		runtime.computing++;
	},
	exit (): void {
		runtime.computing--;
	},
	/** Runs composed mappers over a computed value. */
	chain (chain: unknown, host: object, value: unknown): unknown {
		const entries = chain as readonly ComposeEntry[];
		for (let index = 0; index < entries.length; index++) {
			const entry = entries[index];
			value = entry.input === null ? entry.mapper(host, value) : entry.mapper(host, value, entry.value(host as FieldHost));
		}
		return value;
	},
};

/** Forces the closure accessors, as under a Content-Security-Policy that refuses code generation. For tests. @internal */
export const accessorMode = { closures: false };

function define (Base: abstract new (...args: never[]) => object, name: string, declaration: Fields.Declaration): Function {
	if (typeof Base !== "function") {
		reportUncaught(new TypeError(`Fields.define: ${name} needs a base class.`));
		Base = Object;
	}
	assertIdentifier("class name", name);
	if (fieldsOf(Base as Function)?.lineage().some(each => each.table.name === name)) {
		throw new Error(`Fields.define: "${name}" is already a class name in this inheritance chain.`);
	}

	const state = declaration.state ?? {};
	const derived = keptEntries(declaration.derived, entry => typeof entry.get === "function", key => `Fields.define: ${name}.${key} needs a get function.`);
	const forward = keptEntries(declaration.forward, select => typeof select === "function", key => `Fields.define: the forward field ${name}.${key} needs a select function.`);
	const seen = new Set<string>();
	for (const key of [...Object.keys(state), ...Object.keys(derived), ...Object.keys(forward)]) {
		assertIdentifier("field", key);
		if (seen.has(key)) {
			throw new Error(`Fields.define: ${name} declares "${key}" twice.`);
		}
		seen.add(key);
	}

	const guards: Record<string, readonly string[]> = {};
	const layoutDerived: Record<string, LayoutDerived> = {};
	for (const [key, entry] of Object.entries(derived)) {
		const checks = Object.entries(entry.checks ?? {});
		if (checks.length !== 0) {
			guards[key] = checks.map(([path]) => path);
		}
		layoutDerived[key] = { checks: checks.map(([, check]) => check), get: entry.get };
	}

	const cls = buildModel(Base, { derived: layoutDerived, forward, name, state }, runtime, accessorMode.closures || undefined);
	register(cls, {
		derived: Object.fromEntries(Object.entries(derived).map(([key, entry]) => [key, entry.reads ?? []])),
		forwards: Object.keys(forward),
		guards,
		name,
		state: [...Object.keys(state), ...Object.keys(forward)],
		volatile: Object.keys(derived).filter(key => derived[key].volatile),
	});
	return cls;
}

/** The declared entries `valid` accepts; the rest are reported and left out. */
function keptEntries<E> (entries: Readonly<Record<string, E>> | undefined, valid: (entry: E) => boolean, message: (key: string) => string): Record<string, E> {
	const kept: Record<string, E> = {};
	for (const [key, entry] of Object.entries(entries ?? {})) {
		if (valid(entry)) {
			kept[key] = entry;
		} else {
			reportUncaught(new TypeError(message(key)));
		}
	}
	return kept;
}

/**
 * Reactive models: classes whose fields are plain slots, whose derived values are cached until something they read changes, and whose
 * fields become real states only when asked for. Thousands of instances cost nothing beyond their slots until something watches them.
 *
 * ```ts
 * interface ItemHost { quality: number; bonus: number; description: { attack: number }; readonly baseAttack: number }
 *
 * class Item extends Fields.define(Owner, "Item", {
 *   state: { quality: 1, bonus: 0 },
 *   derived: {
 *     baseAttack: {
 *       reads: ["bonus"],
 *       checks: { "this.description.attack": (item: ItemHost) => item.description.attack },
 *       get: (item: ItemHost) => item.description.attack + item.bonus,
 *     },
 *     attack: { reads: ["quality", "baseAttack"], get: (item: ItemHost) => Math.round(item.baseAttack * item.quality) },
 *   },
 * }) {
 *   description = { attack: 3 }
 * }
 *
 * const item = new Item()
 * item.attack                                            // computed once, then cached until quality, bonus or the description's attack changes
 * Component("span").text.set(item.$attack.map(String))   // a real State, made on first ask
 * ```
 *
 * Reads are exact on every read, mid-tick included. `$x` states follow the usual timing: `subscribeImmediate` listeners hear during the
 * write and `subscribe` listeners at the next flush. A derived with checks, or a volatile one, has no write to react to, so a watched
 * `$x` of it is compared once per flush and both kinds of listener hear then. A derived reading one, through `reads` or a forward,
 * reads it again before trusting its own cached value, so it stays exact on every read too.
 *
 * Plugins wrap derived values through the class's `compose`, owned so they unload cleanly. Use compose for values that are state, read by
 * formulas, stats or UI; use an `Emitter`'s `reduce` or `first` for decisions made from one call's arguments, like the damage of one hit.
 * A plugin can also make a state field read and write through another state, per host, with the class's `forward`.
 *
 * Accessors are generated code, as fast as hand-written ones. Where code generation is refused, as under a Content-Security-Policy
 * without `unsafe-eval`, they're built from closures instead: the same behaviour, slower once many classes share them.
 * @group Fields
 */
export const Fields = {
	/**
	 * Returns a class extending `Base` with the declared fields. Extend it, adding your own members; derived bodies receive the instance.
	 * `name` prefixes the class's slots and must be unique within an inheritance chain. A model extending a model inherits its fields.
	 *
	 * - `state`: writable fields, with their initial values.
	 * - `derived`: cached values. `reads` lists the state and derived of the class or its ancestors the body reads: a write to one marks
	 *   the value stale. `checks` maps each other read, by its path from `this`, to a function reading it; it is compared on every read.
	 *   A check rooted at a state or derived, like `"this.description.attack"` under a derived `description`, is pushed by its writes too.
	 *   `volatile` runs the body on every read, for bodies that call methods or loop over other objects.
	 * - `forward`: fields that read and write whichever state `select` returns, usually a `$forward` of one of the model's own states.
	 *   Made on first use per instance; their `$x` is that state.
	 *
	 * Every field `x` also gets `$x`, its State, made on first use; an `undefined` value reads as `null` there.
	 *
	 * Initial state values are shared by every instance, so give objects and arrays their own in the constructor, after `super()`.
	 * Don't redeclare a model field as a class field in the subclass: a class field replaces the accessor on the instance, so writes
	 * to it reach nothing. Use `declare` for a narrower type.
	 */
	define: define as <BASE extends abstract new (...args: never[]) => object, DECLARATION extends Fields.Declaration> (Base: BASE, name: string, declaration: DECLARATION) => Fields.Model<BASE, DECLARATION>,
	/**
	 * Whether a class's `forward` contributor currently picks a State for `host[key]`, so a saver can skip the field. Exact on every call.
	 * Fields of a declaration's `forward` section always read through a state, and aren't counted.
	 * @example
	 * ```
	 * if (!Fields.isForwarded(item, "quality")) save(item.quality);
	 * ```
	 */
	isForwarded (host: object, key: string): boolean {
		return forwards.isForwarded(host, key);
	},
	/**
	 * While `locked` is true, adding or removing composes only marks their class, and going false rebuilds each marked class once.
	 * Wrap bursts of compose changes, like loading or unloading mods, in it. Reads stay exact: a derived computing while
	 * locked applies the pending rebuild first, so reads in the middle of a burst cost a rebuild each. Several locks hold while
	 * any is true. Lasts until the owner is disposed.
	 */
	lock,
	/** Recomputes every derived on a host and returns the ones whose cached value was wrong. Development sweep; catches checks or mappers that miss a read. */
	verify,
	/** Makes instances of a class (any constructor visibility) compare by value wherever field values are compared, such as `$x` deciding whether to notify. */
	equality<T> (cls: Function & { readonly prototype: T } & (0 extends 1 & T ? { readonly prototype: never } : unknown), classEquals: (a: T, b: T) => boolean): void {
		valueEquality.set(cls, classEquals as (a: never, b: never) => boolean);
	},
	/** `Object.is`, then the equality registered for both values' class. */
	equals,
	/** Above zero while a derived computes. Anything that must not run inside one, like a seeded random, can throw on this. */
	get computing (): number {
		return runtime.computing;
	},
};

type StateFields<S> = { -readonly [KEY in keyof S]: S[KEY] } & { readonly [KEY in keyof S & string as `$${KEY}`]: State<Exclude<S[KEY], undefined> | (undefined extends S[KEY] ? null : never)> };
type DerivedFields<D> = { readonly [KEY in keyof D]: D[KEY] extends Fields.Derived<infer VALUE> ? VALUE : never } & { readonly [KEY in keyof D & string as `$${KEY}`]: State.Readonly<D[KEY] extends Fields.Derived<infer VALUE> ? Exclude<VALUE, undefined> | (undefined extends VALUE ? null : never) : never> };
type ForwardState<F> = F extends (host: never) => infer S ? S : never;
type ForwardValue<F> = ForwardState<F> extends State.Readonly<infer VALUE> ? VALUE : never;
type ForwardFields<F> = { -readonly [KEY in keyof F as ForwardState<F[KEY]> extends State<unknown> ? KEY : never]: ForwardValue<F[KEY]> }
	& { readonly [KEY in keyof F as ForwardState<F[KEY]> extends State<unknown> ? never : KEY]: ForwardValue<F[KEY]> }
	& { readonly [KEY in keyof F & string as `$${KEY}`]: ForwardState<F[KEY]> };
type Section<DECLARATION, KEY extends keyof Fields.Declaration> = DECLARATION extends { readonly [K in KEY]: infer SECTION } ? SECTION : Record<never, never>;

export namespace Fields {
	/** One derived value of a model. */
	export interface Derived<VALUE = unknown> {
		/** State and derived of the class or its ancestors the body reads; a write to one marks the value stale. */
		readonly reads?: readonly string[];
		/** Every other read, by its path from `this` (`"this.description.attack"`), to a function reading it. Compared on every read. */
		readonly checks?: Readonly<Record<string, (host: never) => unknown>>;
		readonly get: (host: never) => VALUE;
		/** Runs the body on every read. */
		readonly volatile?: boolean;
	}

	/** What {@link Fields.define} builds a model from. */
	export interface Declaration {
		readonly state?: Readonly<Record<string, unknown>>;
		readonly derived?: Readonly<Record<string, Derived>>;
		readonly forward?: Readonly<Record<string, (host: never) => State.Readonly<unknown>>>;
	}

	/** The fields a declaration gives each instance, with a `$x` State for each. */
	export type Instance<DECLARATION extends Declaration> = StateFields<Section<DECLARATION, "state">> & DerivedFields<Section<DECLARATION, "derived">> & ForwardFields<Section<DECLARATION, "forward">>;

	/**
	 * The class {@link Fields.define} returns: `Base`, plus the declared fields, a `compose` for the derived ones and a `forward` for the state ones.
	 */
	export type Model<BASE extends abstract new (...args: never[]) => object, DECLARATION extends Declaration> = Omit<BASE, "prototype"> & {
		new (...args: ConstructorParameters<BASE>): InstanceType<BASE> & Instance<DECLARATION>;
		readonly prototype: InstanceType<BASE> & Instance<DECLARATION>;
		readonly compose: Compose<Instance<DECLARATION>, keyof Section<DECLARATION, "derived"> & keyof Instance<DECLARATION>>;
		/**
		 * Makes a state field of every instance read and write through another state, chosen per host, the state-field sibling of `compose`.
		 * Contributors run in registration order; the first whose `select` returns a live State wins, and `null`, `undefined` or a disposed
		 * state pick nothing. With no pick, the field keeps its own value, which reads return again once the pick goes. A host's pick is
		 * kept until its `input` states change, the host is released, the picked state is disposed, or contributors are added or removed;
		 * `select` runs only then. An input selecting the host's own plain state fields as `$x` costs the host nothing: a write to one
		 * selects again, and a host that picks nothing keeps only a bit. Picks stay owned by whoever made them, and writing through a
		 * readonly one throws. Until the host is released or disposed, its inputs and pick hold it. Lasts until the owner is disposed.
		 *
		 * ```ts
		 * Item.forward.quality(mod, item => ({ held: item.$heldDoodad }), (item, { held }) => held?.$quality);
		 * Item.forward.quality(mod, item => item.sharedQuality);
		 * ```
		 */
		readonly forward: Forwards<Instance<DECLARATION>, keyof Section<DECLARATION, "state"> & keyof Instance<DECLARATION>>;
		/**
		 * Hears every write that changes a state field on any instance of the class or a subclass, inside the write, with the new and
		 * previous values. Costs instances nothing. A listener on a subclass hears only that subclass's instances; listeners run concrete
		 * class first, then up the chain, each in registration order. A field a `forward` contributor picks a state for hears every change
		 * of that state's value, made through the field or straight to the state, once the host has read or written the field; the state's
		 * own host hears it too. Picking another state is no write, so it fires nothing. A `null` owner lives as long as the class.
		 *
		 * ```ts
		 * Item.written.durability(owner, (item, durability, previous) => finder.invalidate(item));
		 * ```
		 */
		readonly written: Writes<Instance<DECLARATION>, keyof Section<DECLARATION, "state"> & keyof Instance<DECLARATION>>;
	};

	/** Adds a class-wide listener for writes to one state field. */
	export interface Writer<HOST, VALUE> {
		(owner: Owner | null, listener: (host: HOST, value: VALUE, previous: VALUE) => void): void;
	}

	/** The static `written` of a class, for the named state members. */
	export type Writes<HOST, KEYS extends keyof HOST> = { readonly [KEY in KEYS]: Writer<HOST, HOST[KEY]> };

	export interface Mismatch {
		readonly key: string;
		readonly cached: unknown;
		readonly fresh: unknown;
	}

	/** What an input selects for a host: one state, a tuple of them, or a record of them by name. */
	export type Input = State.Readonly<unknown> | readonly State.Readonly<unknown>[] | { readonly [name: string]: State.Readonly<unknown> };

	/** The values a mapper receives for an input: the state's value, or a tuple or record of values, as `State.Group` gives them. */
	export type InputValue<INPUT extends Input> = INPUT extends State.Readonly<infer VALUE>
		? VALUE
		: { readonly [KEY in keyof INPUT]: INPUT[KEY] extends State.Readonly<infer VALUE> ? VALUE : never };

	/**
	 * Maps a derived value until the owner is disposed. The value stays cached between reads.
	 *
	 * With an input, `input(host)` runs on each compute and its states are watched for that host: a change dirties the derived
	 * at once, so the next read is exact. Pass a tuple, or a record of states by name, for several: the mapper gets their values the same
	 * way, a record like `State.Group`'s value without a State per host.
	 * A host with inputs must be an Owner; it owns its watching, so its release or disposal stops it, and until then the states it
	 * watches hold it. A `$x` of the host itself is watched through its own setter, so it's exact too, and costs the host nothing: asked
	 * for while the input runs, it isn't kept.
	 *
	 * Mappers read host data through inputs or the derived body, never `host.x` directly: nothing watches that read, so its value goes
	 * stale. `verify` catches it in development.
	 *
	 * Compose is for values that are state: read by formulas, stats or UI. For a decision made from one call's arguments, like whether
	 * a creature can move in one direction, use an `Emitter`'s `first` or `reduce`.
	 * @example
	 * ```
	 * Item.compose.attack(mod, (item, attack) => attack + 2);
	 * const multiplier = State(mod, 1.5);
	 * Item.compose.attack(mod, () => multiplier, (item, attack, scale) => Math.round(attack * scale));
	 * Human.compose.defense(mod, human => human.$tactics, (human, defense, tactics) => defense + tactics);
	 * Human.compose.defense(mod, human => ({ tactics: human.$tactics, armor: human.$armor }), (human, defense, { tactics, armor }) => defense + tactics + armor);
	 * ```
	 */
	export interface Composer<HOST, VALUE> {
		(owner: Owner, mapper: (host: HOST, value: VALUE) => VALUE): void;
		<const INPUT extends Input> (owner: Owner, input: (host: HOST) => INPUT, mapper: (host: HOST, value: VALUE, input: InputValue<INPUT>) => VALUE): void;
	}

	/** The static `compose` of a class, for the named derived members. */
	export type Compose<HOST, KEYS extends keyof HOST> = { readonly [KEY in KEYS]: Composer<HOST, HOST[KEY]> };

	/**
	 * The State a forwarded field of `VALUE` reads and writes through: the same State type `$x` gives that field, so `null` stands in for `undefined`.
	 */
	export type Picked<VALUE> = State<Exclude<VALUE, undefined> | (undefined extends VALUE ? null : never)>;

	/**
	 * Makes a state field of `HOST` read and write through the State `select` picks for each host, as a forward does. With `input`, the
	 * input states are watched per host and `select` runs again when they change. The first contributor to pick a live State wins.
	 * @example
	 * ```
	 * Item.forward.quality(mod, item => ({ held: item.$heldDoodad }), (item, { held }) => held?.$quality);
	 * ```
	 */
	export interface Forwarder<HOST, VALUE> {
		(owner: Owner, select: (host: HOST) => Picked<VALUE> | null | undefined): void;
		<const INPUT extends Input> (owner: Owner, input: (host: HOST) => INPUT, select: (host: HOST, input: InputValue<INPUT>) => Picked<VALUE> | null | undefined): void;
	}

	/** The static `forward` of a class, for the named state members. */
	export type Forwards<HOST, KEYS extends keyof HOST> = { readonly [KEY in KEYS]: Forwarder<HOST, HOST[KEY]> };
}

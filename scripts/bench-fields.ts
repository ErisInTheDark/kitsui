// Measures model field and State reads and writes with nothing listening, against plain fields and listened-to baselines. No DOM.
//   pnpm bench:fields [--save <name>]
// Times are the fastest of several runs, per operation. --save writes .bench/<name>.json.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import forwardExtension from "../src/state/extensions/forwardExtension";
import { Fields } from "../src/state/Fields";
import { LazyState } from "../src/state/LazyState";
import { Owner, State } from "../src/state/State";

forwardExtension();

const HOSTS = 5400;
const TICKS = 300;
const OPERATIONS = HOSTS * TICKS;
const MEASURED_RUNS = 9;

interface DoodadHost {
	decay: number;
	quality: number;
	other: number;
	readonly worth: number;
}

const declaration = {
	state: { decay: 0, other: 0, quality: 1 },
	derived: { worth: { get: (host: DoodadHost) => host.decay * host.quality, reads: ["decay", "quality"] } },
};

/** A fresh class per scenario, so one scenario's inline caches can't help or hurt another's. */
function doodads (): DoodadHost[] {
	const Doodad = class extends Fields.define(Owner, "Doodad", declaration) { };
	return Array.from({ length: HOSTS }, () => new Doodad() as unknown as DoodadHost);
}

interface EquipmentHost {
	items: readonly Record<string, State<number>>[];
	readonly total: number;
	readonly count: number;
}

/**
 * Hosts whose cached `total` reads a lazy list forward of three items' states, read before and after equipping so the forward has
 * moved and picked again, as after a load. Pushless picks
 * a volatile derived, which every read must pull; otherwise each pick is a plain state, which no read needs to pull.
 */
function holders (pushless: boolean): EquipmentHost[] {
	const Item = class extends Fields.define(Owner, "Item", {
		state: { quality: 1 },
		derived: { live: { get: (host: { quality: number }) => host.quality, volatile: true } },
	}) { };
	const key = pushless ? "$live" : "$quality";
	const Holder = class extends Fields.define(Owner, "Equipment", {
		state: { items: [] as readonly Record<string, State<number>>[] },
		forward: { qualities: (host: EquipmentHost & { $items: State<EquipmentHost["items"]> }) => host.$items.$lazyForward(host as unknown as Owner, items => items.map(item => item[key])) },
		derived: {
			total: { get: (host: { qualities: readonly number[] }) => host.qualities.reduce((sum, each) => sum + each, 0), reads: ["qualities"] },
			count: { get: (host: { items: readonly unknown[] }) => host.items.length, reads: ["items"] },
		},
	}) { };
	return Array.from({ length: HOSTS }, () => {
		const host = new Holder() as unknown as EquipmentHost;
		void host.total;
		host.items = Array.from({ length: 3 }, () => new Item() as unknown as Record<string, State<number>>);
		void host.total;
		return host;
	});
}

interface ConcernHost {
	readonly options: number;
	readonly $concern: State<unknown>;
}

/** Hosts forwarding `options` through the concern a state of theirs holds, as `-> this.concern?.$options ?? none` lowers, read settled. */
function concernHolders (): ConcernHost[] {
	const none = State(Owner(), 0);
	const Concern = class extends Fields.define(Owner, "Concern", {
		state: { base: 3 },
		derived: { options: { get: (host: { base: number }) => host.base * 2, reads: ["base"] } },
	}) { };
	const Holder = class extends Fields.define(Owner, "Concerned", {
		state: { concern: null as object | null },
		forward: { options: (host: { $concern: State<{ $options: State<number> } | null> }) => host.$concern.$lazyForward(host as unknown as Owner, concern => concern?.$options ?? none) },
	}) { };
	return Array.from({ length: HOSTS }, () => {
		const host = new Holder() as unknown as ConcernHost & { concern: object };
		host.concern = new Concern();
		void host.options;
		return host;
	});
}

let sink = 0;

function fastestNanoseconds (run: () => void): number {
	let best = Infinity;
	for (let attempt = 0; attempt < MEASURED_RUNS; attempt++) {
		const start = process.hrtime.bigint();
		run();
		best = Math.min(best, Number(process.hrtime.bigint() - start) / OPERATIONS);
	}

	return best;
}

let loops = 0;

/**
 * Times `statement` over every item for every tick, in a function compiled for this call alone. A shared loop would see every
 * scenario's classes at its one property access and go megamorphic, timing that instead of the scenario.
 */
function timeLoop (items: readonly object[], statement: string): number {
	const loop = new Function("items", "ticks", `/* loop ${loops++} */ let sink = 0; for (let tick = 0; tick < ticks; tick++) { for (let index = 0; index < items.length; index++) { const item = items[index]; ${statement}; } } return sink;`) as (items: readonly object[], ticks: number) => number;
	return fastestNanoseconds(() => {
		sink += loop(items, TICKS);
	});
}

function writeDecay (hosts: readonly { decay: number }[]): number {
	return timeLoop(hosts, "item.decay = tick + index");
}

function readDecay (hosts: readonly { readonly decay: number }[]): number {
	return timeLoop(hosts, "sink += item.decay");
}

function setStates (states: readonly State<number>[]): number {
	return timeLoop(states, "item.set(tick + index)");
}

class PlainDoodad {
	decay = 0;
}

function measure (): Record<string, number> {
	const results: Record<string, number> = {};
	const owner = Owner();

	const plain = Array.from({ length: HOSTS }, () => new PlainDoodad());
	results["plain field write"] = writeDecay(plain);
	results["plain field read"] = readDecay(plain);

	const bare = doodads();
	results["model write, no $x"] = writeDecay(bare);
	results["model read, no $x"] = readDecay(bare);

	const other = doodads();
	for (const host of other) {
		void (host as unknown as { $other: unknown }).$other;
	}
	results["model write, unwatched $other"] = writeDecay(other);

	const own = doodads();
	for (const host of own) {
		void (host as unknown as { $decay: unknown }).$decay;
	}
	results["model write, unwatched $decay"] = writeDecay(own);
	results["model read, unwatched $decay"] = readDecay(own);

	results["model derived read, cached"] = timeLoop(doodads(), "sink += item.worth");
	results["model derived read, settled lazy list forward"] = timeLoop(holders(false), "sink += item.total");
	const pulling = holders(true);
	results["model derived read, pushless lazy list forward"] = timeLoop(pulling, "sink += item.total");
	results["model derived read, pushed, host pulls another key"] = timeLoop(pulling, "sink += item.count");

	const concerned = concernHolders();
	results["forward field read, settled holder lazyForward"] = timeLoop(concerned, "sink += item.options");
	results["$x.value read, model state"] = timeLoop(concerned.map(host => host.$concern), "sink += item.value === null ? 0 : 1");

	const states = Array.from({ length: HOSTS }, () => State(owner, 0));
	results["State.set, no listeners"] = setStates(states);
	results["State.value read"] = timeLoop(states, "sink += item.value");

	// One watched derived that can change unpushed makes every model write anywhere schedule a flush.
	const Polled = class extends Fields.define(Owner, "Polled", { derived: { now: { get: () => sink, volatile: true } } }) { };
	const polledOwner = Owner();
	(new Polled() as unknown as { $now: State.Readonly<number> }).$now.subscribe(polledOwner, () => { });
	results["model write, no $x, something polled"] = writeDecay(doodads());
	results["model write, unwatched $decay, something polled"] = writeDecay(own);
	polledOwner.dispose();

	const watched = doodads();
	for (const host of watched) {
		(host as unknown as { $decay: State<number> }).$decay.subscribe(owner, () => { });
	}
	results["model write, $decay subscribed"] = writeDecay(watched);
	for (const state of states) {
		state.subscribe(owner, () => { });
	}
	results["State.set, subscribed"] = setStates(states);
	LazyState.flush();

	owner.dispose();
	return results;
}

function print (results: Record<string, number>): void {
	const width = Math.max(...Object.keys(results).map(name => name.length));
	for (const [name, nanoseconds] of Object.entries(results)) {
		console.log(`${name.padEnd(width)}  ${nanoseconds.toFixed(1).padStart(7)} ns`);
	}
}

async function main (): Promise<void> {
	const { values } = parseArgs({ options: { save: { type: "string" } } });
	const results = measure();
	print(results);
	console.log(`(sink ${sink > 0})`);

	if (values.save) {
		const directory = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".bench");
		await mkdir(directory, { recursive: true });
		await writeFile(path.join(directory, `${values.save}.json`), `${JSON.stringify(results, null, "\t")}\n`, "utf8");
	}
}

void main().catch((error: unknown) => {
	console.error(error);
	process.exitCode = 1;
});

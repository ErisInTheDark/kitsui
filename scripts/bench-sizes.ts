// Measures retained heap bytes per instance of kitsui's state pieces and model host shapes. No DOM.
//   pnpm bench:sizes [--save <name>] [--compare <name>]
// Each row makes many instances and divides the heap growth after collection. --save writes .bench/<name>.json.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import forwardExtension from "../src/state/extensions/forwardExtension";
import mappingExtension from "../src/state/extensions/mappingExtension";
import { Fields } from "../src/state/Fields";
import "../src/state/LazyState";
import { Owner, State } from "../src/state/State";

forwardExtension();
mappingExtension();

const INSTANCES = 20_000;
const KEYS = Array.from({ length: 8 }, (_, index) => `key${index}`);

type Host = Owner & Record<string, any>;
type Model = (new () => Host) & { forward: Record<string, (owner: Owner, inputOrSelect: unknown, select?: unknown) => void> };

function collect (): number {
	const gc = globalThis.gc;
	if (!gc) {
		throw new Error("Run with --expose-gc.");
	}
	gc();
	gc();
	return process.memoryUsage().heapUsed;
}

const kept: unknown[] = new Array(INSTANCES);

function bytesEach (make: () => unknown): number {
	kept.fill(undefined);
	const before = collect();
	for (let index = 0; index < INSTANCES; index++) {
		kept[index] = make();
	}
	const bytes = (collect() - before) / INSTANCES;
	kept.fill(undefined);
	return bytes;
}

function model (name: string): Model {
	return Fields.define(Owner, name, { state: { holds: null, ...Object.fromEntries(KEYS.map(key => [key, 1])) } }) as unknown as Model;
}

function readAll (host: Host): Host {
	for (const key of KEYS) void host[key];
	return host;
}

function measure (): Record<string, number> {
	const owner = Owner();
	const shared = State(owner, 0);
	const noHeld = State.Readonly<Host | null>(null);
	const results: Record<string, number> = {};

	results["Owner()"] = bytesEach(() => Owner());
	results["State(owner, 0)"] = bytesEach(() => State(owner, 0));
	results["immediate link (subscribeImmediate)"] = bytesEach(() => shared.subscribeImmediate(owner, () => { }));
	results["queued link (subscribe)"] = bytesEach(() => shared.subscribe(owner, () => { }));
	results["unwatched map"] = bytesEach(() => shared.$map(owner, value => value));
	results["unwatched forward"] = bytesEach(() => shared.$forward(owner, () => noHeld));

	const Plain = model("SizesPlain");
	results["model host, 9 keys"] = bytesEach(() => readAll(new Plain()));
	results["model host + $x"] = bytesEach(() => {
		const host = new Plain();
		void host.$key0;
		return host;
	});
	results["model host + $x.$forward"] = bytesEach(() => {
		const host = new Plain();
		host.$holds.$forward(host, (holds: Host | null) => holds === null ? noHeld : holds.$held);
		return host;
	});

	const mod = Owner();
	const Shared = model("SizesSharedInput");
	for (const key of KEYS) Shared.forward[key](mod, () => shared, () => undefined);
	results["host, 8 forwards on a shared input"] = bytesEach(() => readAll(new Shared()));

	const Slot = model("SizesSlotInput");
	const slots = new WeakMap<Host, State.Readonly<unknown>>();
	const slotOf = (host: Host): State.Readonly<unknown> => {
		const known = slots.get(host);
		if (known !== undefined) {
			return known;
		}
		const slot: State.Readonly<unknown> = host.$holds.$forward(host, (holds: Host | null) => holds === null ? noHeld : holds.$held);
		slots.set(host, slot);
		return slot;
	};
	for (const key of KEYS) Slot.forward[key](mod, slotOf, (_host: Host, held: Host | null) => held === null ? undefined : held[`$${key}`]);
	results["host, 8 forwards on a per-host slot input"] = bytesEach(() => readAll(new Slot()));

	const Select = model("SizesSelect");
	for (const key of KEYS) Select.forward[key](mod, (host: Host) => host.holds?.[`$${key}`]);
	results["host, 8 select-only forwards picking nothing"] = bytesEach(() => readAll(new Select()));

	const Own = model("SizesOwnInput");
	for (const key of KEYS) Own.forward[key](mod, (host: Host) => host.$holds, (_host: Host, holds: Host | null) => holds?.[`$${key}`]);
	results["host, 8 forwards on an own-field input picking nothing"] = bytesEach(() => readAll(new Own()));

	mod.dispose();
	owner.dispose();
	return results;
}

function print (results: Record<string, number>, baseline: Record<string, number> | null): void {
	const width = Math.max(...Object.keys(results).map(name => name.length));
	for (const [name, bytes] of Object.entries(results)) {
		const previous = baseline?.[name];
		const delta = previous === undefined ? "" : `  (${bytes - previous >= 0 ? "+" : ""}${(bytes - previous).toFixed(0)} B)`;
		console.log(`${name.padEnd(width)}  ${bytes.toFixed(0).padStart(6)} B${delta}`);
	}
}

async function main (): Promise<void> {
	const { values } = parseArgs({ options: { compare: { type: "string" }, save: { type: "string" } } });
	const directory = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".bench");
	const results = measure();
	const baseline = values.compare
		? JSON.parse(await readFile(path.join(directory, `${values.compare}.json`), "utf8")) as Record<string, number>
		: null;
	print(results, baseline);

	if (values.save) {
		await mkdir(directory, { recursive: true });
		await writeFile(path.join(directory, `${values.save}.json`), `${JSON.stringify(results, null, "\t")}\n`, "utf8");
	}
}

void main().catch((error: unknown) => {
	console.error(error);
	process.exitCode = 1;
});

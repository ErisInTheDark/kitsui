// Measures Emitter dispatch cost and per-emitter memory on a 5-deep class hierarchy, with no DOM.
//   pnpm bench:emitter [--adapter <module>]... [--save <name>]
// --adapter adds another emitter implementation as a control: a module whose default export is an EmitterBenchAdapter.
// Times are the fastest of several runs. --save writes .bench/<name>.json.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { Emitter } from "../src/event/Emitter";
import { Owner, State } from "../src/state/State";

const HOT_ITERATIONS = 3_000_000;
const MEASURED_RUNS = 7;
const ROTATING_HOSTS = 1000;
const MEMORY_HOSTS = 10_000;

export type BenchHandler = (host: unknown, value: number) => number;

/** One subscription setup of one emitter implementation. Loops live in the adapter so each has its own call sites. */
export interface BenchFixture {
	create (): object;
	/** Fires `tick` `iterations` times, cycling through `hosts`. */
	emit (hosts: object[], iterations: number): void;
	first (hosts: object[], iterations: number): void;
	reduce (hosts: object[], iterations: number): void;
	/** Touches the verbs a typical entity uses, so lazily created state is included in memory figures. */
	touch (host: object): void;
	subscribeInstance (host: object, handler: BenchHandler): void;
}

export interface BenchAdapter {
	readonly name: string;
	/** Defines a fresh 5-deep hierarchy with `classHandlers` spread over its levels and `ownHandlers` as one level's built-in handlers, like decorated methods. */
	fixture (classHandlers: readonly BenchHandler[], ownHandlers: readonly BenchHandler[]): BenchFixture;
}

interface TickEvents {
	tick (value: number): number;
	other (value: number): number;
	third (value: number): number;
}

class EmitterRoot {
	readonly event = new Emitter<this, TickEvents>(this);
}

const kitsuiAdapter: BenchAdapter = {
	name: "kitsui",
	fixture (classHandlers, ownHandlers) {
		class Level1 extends EmitterRoot { }
		class Level2 extends Level1 { }
		class Level3 extends Level2 { }
		class Level4 extends Level3 { }
		const levels = [Level4, Level3, Level2, Level1, EmitterRoot];
		classHandlers.forEach((handler, index) => Emitter.of(levels[index % levels.length]).on.tick(null, handler));
		ownHandlers.forEach(handler => Emitter.of(Level2).on.tick(null, handler));

		return {
			create: () => new Level4(),
			emit (hosts, iterations) {
				const instances = hosts as EmitterRoot[];
				for (let index = 0; index < iterations; index++) {
					instances[index % instances.length].event.emit.tick(index);
				}
			},
			first (hosts, iterations) {
				const instances = hosts as EmitterRoot[];
				for (let index = 0; index < iterations; index++) {
					sink += instances[index % instances.length].event.first.tick(index) ?? 0;
				}
			},
			reduce (hosts, iterations) {
				const instances = hosts as EmitterRoot[];
				for (let index = 0; index < iterations; index++) {
					sink += instances[index % instances.length].event.reduce.tick(index);
				}
			},
			touch (host) {
				const instance = host as EmitterRoot;
				instance.event.emit.tick(1);
				instance.event.emit.other(1);
				instance.event.first.tick(1);
				instance.event.reduce.third(1);
			},
			subscribeInstance (host, handler) {
				(host as EmitterRoot).event.on.tick(null, handler);
			},
		};
	},
};

let sink = 0;

/** Distinct compiled functions, so call sites see the polymorphism real handlers cause rather than one inlinable closure. */
function createHandlers (count: number, label: string): BenchHandler[] {
	const handlers: BenchHandler[] = [];
	for (let index = 0; index < count; index++) {
		handlers.push(new Function("host", "value", `/* ${label} ${index} */ return value + ${index};`) as BenchHandler);
	}

	return handlers;
}

function fastestNanoseconds (iterations: number, run: () => void): number {
	let best = Infinity;
	for (let attempt = 0; attempt < MEASURED_RUNS; attempt++) {
		const start = process.hrtime.bigint();
		run();
		const perOperation = Number(process.hrtime.bigint() - start) / iterations;
		best = Math.min(best, perOperation);
	}

	return best;
}

function heapUsed (): number {
	const gc = globalThis.gc;
	if (!gc) {
		throw new Error("Run the benchmark with --expose-gc.");
	}

	gc();
	gc();
	return process.memoryUsage().heapUsed;
}

function bytesPerHost (create: () => object): number {
	const before = heapUsed();
	const hosts: object[] = [];
	for (let index = 0; index < MEMORY_HOSTS; index++) {
		hosts.push(create());
	}

	const used = heapUsed() - before;
	sink += hosts.length;
	return used / MEMORY_HOSTS;
}

interface Measurement {
	readonly adapter: string;
	readonly results: Record<string, number>;
}

function measure (adapter: BenchAdapter): Measurement {
	const results: Record<string, number> = {};
	const timed = (name: string, iterations: number, run: () => void): void => {
		results[`${name} ns`] = fastestNanoseconds(iterations, run);
	};

	for (const classCount of [0, 1, 4]) {
		const fixture = adapter.fixture(createHandlers(classCount, `class ${adapter.name}`), []);
		const one = [fixture.create()];
		const many = Array.from({ length: ROTATING_HOSTS }, () => fixture.create());
		timed(`emit ${classCount} class subs, one host`, HOT_ITERATIONS, () => fixture.emit(one, HOT_ITERATIONS));
		timed(`emit ${classCount} class subs, ${ROTATING_HOSTS} hosts`, HOT_ITERATIONS, () => fixture.emit(many, HOT_ITERATIONS));
		timed(`first ${classCount} class subs, ${ROTATING_HOSTS} hosts`, HOT_ITERATIONS, () => fixture.first(many, HOT_ITERATIONS));
		timed(`reduce ${classCount} class subs, ${ROTATING_HOSTS} hosts`, HOT_ITERATIONS, () => fixture.reduce(many, HOT_ITERATIONS));
	}

	const instanceFixture = adapter.fixture(createHandlers(1, `mixed ${adapter.name}`), []);
	const instanceHosts = Array.from({ length: ROTATING_HOSTS }, () => instanceFixture.create());
	const [instanceHandler] = createHandlers(1, `instance ${adapter.name}`);
	for (const host of instanceHosts) {
		instanceFixture.subscribeInstance(host, instanceHandler);
	}
	timed(`emit 1 class + 1 instance sub, ${ROTATING_HOSTS} hosts`, HOT_ITERATIONS, () => instanceFixture.emit(instanceHosts, HOT_ITERATIONS));

	const ownFixture = adapter.fixture([], createHandlers(3, `own ${adapter.name}`));
	const ownHosts = Array.from({ length: ROTATING_HOSTS }, () => ownFixture.create());
	timed(`emit 3 own handlers, ${ROTATING_HOSTS} hosts`, HOT_ITERATIONS, () => ownFixture.emit(ownHosts, HOT_ITERATIONS));

	const emptyFixture = adapter.fixture([], []);
	results["memory bare B/emitter"] = bytesPerHost(() => emptyFixture.create());
	results["memory after emitting B/emitter"] = bytesPerHost(() => {
		const host = emptyFixture.create();
		emptyFixture.touch(host);
		return host;
	});
	results["memory 3 own handlers, after emitting B/emitter"] = bytesPerHost(() => {
		const host = ownFixture.create();
		ownFixture.touch(host);
		return host;
	});
	const [memoryHandler] = createHandlers(1, `memory ${adapter.name}`);
	results["memory 1 instance sub, after emitting B/emitter"] = bytesPerHost(() => {
		const host = emptyFixture.create();
		emptyFixture.subscribeInstance(host, memoryHandler);
		emptyFixture.touch(host);
		return host;
	});

	return { adapter: adapter.name, results };
}

const FILTER_HOSTS = 5400;
const FILTER_SUBS = 10;
const FILTER_ROUNDS = 100;
const FILTER_TYPES = 60;

interface DoodadEvents {
	tick (value: number): void;
	pick (value: number): number | undefined;
}

/** `handler check`: each handler returns early for types it doesn't handle, the cost of not limiting subscriptions at all. */
type FilterMode = "handler check" | "where";

interface FilterFixture {
	readonly hosts: Array<{ readonly event: Emitter<unknown, DoodadEvents> }>;
	/** Flips one state and back: whether a type is handled, as registering a mod would, or with states per host, one host's own. */
	flip (): void;
}

/**
 * Class-level subscriptions for some types of host each, like a game registering handlers per doodad type. Each host passes about one.
 * The states saying whether a subscription handles a host are shared per type, or with `perHost`, each host's own, as states forwarded
 * from a host's own type would be.
 */
function filterHosts (mode: FilterMode, instanceSubs: boolean, perHost: boolean): FilterFixture {
	class Doodad {
		readonly event = new Emitter<this, DoodadEvents>(this);
		readonly own: Array<State<boolean>>;

		constructor (readonly type: number) {
			this.own = perHost ? handled.map(states => State(owner, states[type].value)) : [];
		}
	}

	const owner = Owner();
	const handlers = createHandlers(FILTER_SUBS, `${mode} ${instanceSubs} ${perHost}`);
	const handled: Array<Array<State<boolean>>> = [];
	for (let index = 0; index < FILTER_SUBS; index++) {
		const states = Array.from({ length: FILTER_TYPES }, (_, type) => State(owner, type % FILTER_SUBS === index));
		handled.push(states);
		const handler = handlers[index];
		const stateOf = perHost ? (doodad: Doodad) => doodad.own[index] : (doodad: Doodad) => states[doodad.type];
		if (mode === "where") {
			const where = Emitter.of(Doodad).where(stateOf);
			where.on.tick(null, handler);
			where.on.pick(null, handler);
		} else {
			const checked = (doodad: Doodad, value: number) => stateOf(doodad).value ? handler(doodad, value) : undefined;
			Emitter.of(Doodad).on.tick(null, checked);
			Emitter.of(Doodad).on.pick(null, checked);
		}
	}

	const hosts = Array.from({ length: FILTER_HOSTS }, (_, index) => new Doodad(index % FILTER_TYPES));
	if (instanceSubs) {
		const [instanceHandler] = createHandlers(1, `instance ${mode}`);
		for (const host of hosts) {
			host.event.on.tick(null, instanceHandler);
		}
	}

	const flipped = perHost ? hosts[0].own[0] : handled[0][0];
	return {
		flip () {
			flipped.set(!flipped.value);
			flipped.set(!flipped.value);
		},
		hosts,
	};
}

function measureFilters (mode: FilterMode): Measurement {
	const results: Record<string, number> = {};
	const iterations = FILTER_HOSTS * FILTER_ROUNDS;
	for (const [instanceSubs, perHost] of [[false, false], [true, false], [false, true], [true, true]]) {
		const { flip, hosts } = filterHosts(mode, instanceSubs, perHost);
		const label = `${FILTER_SUBS} class subs${instanceSubs ? " + 1 instance sub" : ""}${perHost ? ", states per host" : ""}, ${FILTER_HOSTS} hosts`;
		results[`emit after a state change ${label} ns`] = fastestNanoseconds(iterations, () => {
			for (let round = 0; round < FILTER_ROUNDS; round++) {
				flip();
				for (const host of hosts) {
					host.event.emit.tick(round);
				}
			}
		});
		results[`emit ${label} ns`] = fastestNanoseconds(iterations, () => {
			for (let round = 0; round < FILTER_ROUNDS; round++) {
				for (const host of hosts) {
					host.event.emit.tick(round);
				}
			}
		});
		results[`first ${label} ns`] = fastestNanoseconds(iterations, () => {
			for (let round = 0; round < FILTER_ROUNDS; round++) {
				for (const host of hosts) {
					sink += host.event.first.pick(round) ?? 0;
				}
			}
		});
		results[`has ${label} ns`] = fastestNanoseconds(iterations, () => {
			for (let round = 0; round < FILTER_ROUNDS; round++) {
				for (const host of hosts) {
					sink += host.event.has.tick() ? 1 : 0;
				}
			}
		});
	}

	return { adapter: mode, results };
}

function print (measurements: readonly Measurement[]): void {
	const names = Object.keys(measurements[0]?.results ?? {});
	const width = Math.max(...names.map(name => name.length));
	console.log(`${"".padEnd(width)}  ${measurements.map(measurement => measurement.adapter.padStart(10)).join("  ")}`);
	for (const name of names) {
		console.log(`${name.padEnd(width)}  ${measurements.map(measurement => (measurement.results[name]?.toFixed(name.endsWith(" ns") ? 1 : 0) ?? "-").padStart(10)).join("  ")}`);
	}
}

async function main (): Promise<void> {
	const { values } = parseArgs({
		options: {
			adapter: { multiple: true, type: "string" },
			save: { type: "string" },
		},
	});

	const adapters = [kitsuiAdapter];
	for (const modulePath of values.adapter ?? []) {
		const loaded = await import(pathToFileURL(path.resolve(modulePath)).href) as { default: BenchAdapter };
		adapters.push(loaded.default);
	}

	const measurements = adapters.map(measure);
	print(measurements);
	console.log();
	const filterMeasurements = [measureFilters("handler check"), measureFilters("where")];
	print(filterMeasurements);
	console.log(`(sink ${sink})`);

	if (values.save) {
		const directory = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".bench");
		await mkdir(directory, { recursive: true });
		await writeFile(path.join(directory, `${values.save}.json`), `${JSON.stringify([...measurements, ...filterMeasurements], null, "\t")}\n`, "utf8");
	}
}

void main().catch((error: unknown) => {
	console.error(error);
	process.exitCode = 1;
});

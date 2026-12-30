import { afterEach, describe, expect, it } from "vitest";
import { Emitter, Fields, Owner, State } from "../../src/index";
import { LazyState } from "../../src/state/LazyState";
import { reportedMessages } from "../utility/captureReported";

interface PingEvents {
	ping (): void;
}

afterEach(() => {
	LazyState.flush();
});

const linksOn = (state: State.Readonly<unknown>) => ((state as unknown as { immediateLinks: unknown[] | null }).immediateLinks ?? []).filter(link => link !== null).length;

/** Fresh classes per test, since class tables are per class: hosts with a type state, and states shared per type saying whether it's handled. */
function doodads () {
	class Doodad extends Owner {
		readonly event = new Emitter<Doodad, PingEvents>(this);
		readonly $type: State<string>;

		constructor (type: string) {
			super();
			this.$type = State(this, type);
		}
	}
	class Tree extends Doodad { }
	class Rock extends Doodad { }

	const owner = Owner();
	const shared = new Map<string, State<boolean>>();
	const filtered: string[] = [];
	const keyed: Doodad[] = [];
	const handled = (type: string) => {
		let state = shared.get(type);
		if (state === undefined) {
			state = State(owner, type === "torch");
			shared.set(type, state);
		}
		return state;
	};
	const filter = (type: string) => {
		filtered.push(type);
		return handled(type);
	};
	const key = (doodad: Doodad) => {
		keyed.push(doodad);
		return doodad.$type;
	};

	const log: string[] = [];
	const recording = (name: string) => () => { log.push(name); };
	const pingLog = (doodad: Doodad) => {
		log.length = 0;
		doodad.event.emit.ping();
		return [...log];
	};

	return { Doodad, filter, filtered, handled, key, keyed, owner, pingLog, Rock, recording, Tree };
}

describe("Emitter where keyed by a host's own state", () => {
	it("fires for the hosts whose key's shared state is true, keeping its place among the other handlers", () => {
		const { Doodad, filter, key, pingLog, recording } = doodads();
		Emitter.of(Doodad).on.ping(null, recording("first"));
		Emitter.of(Doodad).where(key, filter).on.ping(null, recording("keyed"));
		Emitter.of(Doodad).where(doodad => doodad.$type.$map(doodad, type => type === "rock")).on.ping(null, recording("rocks"));
		Emitter.of(Doodad).on.ping(null, recording("last"));
		const torch = new Doodad("torch");
		const rock = new Doodad("rock");

		expect(pingLog(torch)).toEqual(["first", "keyed", "last"]);
		expect(pingLog(rock)).toEqual(["first", "rocks", "last"]);
		expect(torch.event.has.ping()).toBe(true);
	});

	it("asks the key once per host and the filter once per key, and links each shared state once", () => {
		const { Doodad, filter, filtered, handled, key, keyed, pingLog, recording } = doodads();
		Emitter.of(Doodad).where(key, filter).on.ping(null, recording("keyed"));
		const hosts = Array.from({ length: 20 }, (_, index) => new Doodad(index % 2 === 0 ? "torch" : "rock"));

		for (let round = 0; round < 2; round++) {
			expect(hosts.map(host => pingLog(host).length)).toEqual(hosts.map((_, index) => index % 2 === 0 ? 1 : 0));
		}
		expect(keyed).toEqual(hosts);
		expect(filtered).toEqual(["torch", "rock"]);
		expect([linksOn(handled("torch")), linksOn(handled("rock"))]).toEqual([1, 1]);
		expect(hosts.map(host => linksOn(host.$type))).toEqual(hosts.map(() => 1));
	});

	it("picks again for every host of a key when its shared state changes, and for no other key", () => {
		const { Doodad, filter, handled, key, pingLog, recording } = doodads();
		Emitter.of(Doodad).where(key, filter).on.ping(null, recording("keyed"));
		const torches = [new Doodad("torch"), new Doodad("torch")];
		const rock = new Doodad("rock");
		expect([...torches, rock].map(pingLog)).toEqual([["keyed"], ["keyed"], []]);

		handled("torch").set(false);
		expect([...torches, rock].map(pingLog)).toEqual([[], [], []]);
		handled("rock").set(true);
		expect([...torches, rock].map(pingLog)).toEqual([[], [], ["keyed"]]);
	});

	it("follows the host's key to another key's shared state", () => {
		const { Doodad, filter, filtered, key, pingLog, recording } = doodads();
		Emitter.of(Doodad).where(key, filter).on.ping(null, recording("keyed"));
		const doodad = new Doodad("rock");
		expect(pingLog(doodad)).toEqual([]);

		doodad.$type.set("torch");
		expect(pingLog(doodad)).toEqual(["keyed"]);
		expect(filtered).toEqual(["rock", "torch"]);
	});

	it("sees a lazy key written before the flush", () => {
		const Base = Fields.define(Owner, "KeyedWhereDoodad", { state: { type: "rock" } }) as unknown as new () => Owner & { type: string; readonly $type: State<string> };
		class Doodad extends Base {
			readonly event = new Emitter<Doodad, PingEvents>(this);
		}
		const { filter } = doodads();
		const fired: string[] = [];
		Emitter.of(Doodad).where(doodad => doodad.$type, filter).on.ping(null, () => { fired.push("keyed"); });
		const doodad = new Doodad();
		doodad.event.emit.ping();
		expect(fired).toEqual([]);

		doodad.type = "torch";
		doodad.event.emit.ping();
		expect(fired).toEqual(["keyed"]);
	});

	it("stops following the shared states once its subscriptions change, before any emit", () => {
		const { Doodad, filter, handled, key, pingLog, recording } = doodads();
		const mod = Owner();
		const handler = recording("keyed");
		Emitter.of(Doodad).where(key, filter).on.ping(mod, handler);
		const torch = new Doodad("torch");
		expect(pingLog(torch)).toEqual(["keyed"]);
		expect(linksOn(handled("torch"))).toBe(1);

		mod.dispose();
		expect(linksOn(handled("torch"))).toBe(0);
		expect(pingLog(torch)).toEqual([]);

		Emitter.of(Doodad).where(key, filter).on.ping(null, handler);
		expect(pingLog(torch)).toEqual(["keyed"]);
		Emitter.of(Doodad).off.ping(handler);
		expect(linksOn(handled("torch"))).toBe(0);
	});

	it("unlinks a host's key state when its emitter closes, leaving the shared state to the other hosts", () => {
		const { Doodad, filter, handled, key, pingLog, recording } = doodads();
		Emitter.of(Doodad).where(key, filter).on.ping(null, recording("keyed"));
		const torches = [new Doodad("torch"), new Doodad("torch")];
		torches.map(pingLog);

		torches[0].dispose();
		expect(linksOn(torches[0].$type)).toBe(0);
		expect(linksOn(handled("torch"))).toBe(1);
		expect(pingLog(torches[1])).toEqual(["keyed"]);
	});

	it("keeps the keys of each subclass's table apart", () => {
		const { Doodad, filter, filtered, handled, key, pingLog, recording, Rock, Tree } = doodads();
		Emitter.of(Doodad).where(key, filter).on.ping(null, recording("keyed"));
		Emitter.of(Tree).on.ping(null, recording("tree"));
		const tree = new Tree("torch");
		const rock = new Rock("torch");

		expect(pingLog(tree)).toEqual(["tree", "keyed"]);
		expect(pingLog(rock)).toEqual(["keyed"]);
		expect(filtered).toEqual(["torch", "torch"]);

		handled("torch").set(false);
		expect([pingLog(tree), pingLog(rock)]).toEqual([["tree"], []]);
	});

	it("reports a filter that isn't a function, and keys or filters that don't return states, and never matches them", () => {
		const { Doodad, filter, key, pingLog, recording } = doodads();
		expect(reportedMessages(() => Emitter.of(Doodad).where(key, 1 as never).on.ping(null, recording("no filter")))).toEqual(["where's filter must be a function returning a state."]);

		Emitter.of(Doodad).where(() => "torch" as never, filter).on.ping(null, recording("bad key"));
		let log: string[] = [];
		expect(reportedMessages(() => log = pingLog(new Doodad("torch")))).toEqual(["where's key must return a state."]);
		expect(log).toEqual([]);

		const { Doodad: Other, pingLog: otherLog } = doodads();
		Emitter.of(Other).where(key as never, () => true as never).on.ping(null, recording("bad filter"));
		expect(reportedMessages(() => log = otherLog(new Other("torch")))).toEqual(["where's filter must return a state."]);
		expect(log).toEqual([]);
	});
});

interface TickEvents {
	ping (): void;
	pong (): void;
	tick (): void;
}

/** Fresh classes per test: hosts with a type and a flag of their own, emitting three events. */
function tickers () {
	class Ticker extends Owner {
		readonly event = new Emitter<Ticker, TickEvents>(this);
		readonly $type: State<string>;
		readonly $flag: State<boolean>;

		constructor (type: string) {
			super();
			this.$type = State(this, type);
			this.$flag = State(this, false);
		}
	}
	class Left extends Ticker { }
	class Right extends Ticker { }

	const owner = Owner();
	const handled = State(owner, "torch");
	const shared = new Map<string, State.Readonly<boolean>>();
	const filter = (type: string): State.Readonly<boolean> => {
		let state = shared.get(type);
		if (state === undefined) {
			state = handled.$map(owner, handledType => handledType === type);
			shared.set(type, state);
		}
		return state;
	};
	const log: string[] = [];
	const recording = (name: string) => () => { log.push(name); };
	const tickLog = (ticker: Ticker) => {
		log.length = 0;
		ticker.event.emit.ping();
		ticker.event.emit.pong();
		ticker.event.emit.tick();
		return [...log];
	};

	return { filter, handled, Left, recording, Right, Ticker, tickLog };
}

describe("Emitter where selections across a host's events", () => {
	it("links a host's key state once however many events' wheres ask for it", () => {
		const { filter, recording, Ticker, tickLog } = tickers();
		for (const name of ["ping", "pong", "tick"] as const) {
			Emitter.of(Ticker).where(ticker => ticker.$type, filter).on[name](null, recording(name));
			Emitter.of(Ticker).where(ticker => ticker.$type, filter).on[name](null, recording(`${name} again`));
		}
		const torch = new Ticker("torch");
		const rock = new Ticker("rock");

		expect(tickLog(torch)).toEqual(["ping", "ping again", "pong", "pong again", "tick", "tick again"]);
		expect(tickLog(rock)).toEqual([]);
		expect([linksOn(torch.$type), linksOn(rock.$type)]).toEqual([1, 1]);
		expect([torch.event.has.pong(), rock.event.has.pong()]).toEqual([true, false]);
	});

	it("picks again for every event once the host's own state changes", () => {
		const { filter, recording, Ticker, tickLog } = tickers();
		Emitter.of(Ticker).where(ticker => ticker.$type, filter).on.ping(null, recording("ping"));
		Emitter.of(Ticker).where(ticker => ticker.$flag).on.pong(null, recording("pong"));
		Emitter.of(Ticker).where(ticker => ticker.$type, filter).on.tick(null, recording("tick"));
		const ticker = new Ticker("rock");
		expect(tickLog(ticker)).toEqual([]);

		ticker.$type.set("torch");
		expect(tickLog(ticker)).toEqual(["ping", "tick"]);
		ticker.$flag.set(true);
		expect(tickLog(ticker)).toEqual(["ping", "pong", "tick"]);
	});

	it("picks again for every host once a shared state changes, after they cached their picks", () => {
		const { filter, handled, recording, Ticker, tickLog } = tickers();
		Emitter.of(Ticker).where(ticker => ticker.$type, filter).on.ping(null, recording("ping"));
		Emitter.of(Ticker).where(ticker => ticker.$type, filter).on.tick(null, recording("tick"));
		const torch = new Ticker("torch");
		const rock = new Ticker("rock");
		expect([tickLog(torch), tickLog(rock)]).toEqual([["ping", "tick"], []]);

		handled.set("rock");
		expect([tickLog(torch), tickLog(rock)]).toEqual([[], ["ping", "tick"]]);
	});

	it("lets go of only the states an event's old class table asked for when its subscriptions change", () => {
		const { filter, recording, Ticker, tickLog } = tickers();
		const mod = Owner();
		Emitter.of(Ticker).where(ticker => ticker.$flag).on.ping(mod, recording("flagged"));
		Emitter.of(Ticker).where(ticker => ticker.$type, filter).on.ping(null, recording("ping"));
		Emitter.of(Ticker).where(ticker => ticker.$type, filter).on.pong(null, recording("pong"));
		const ticker = new Ticker("torch");
		ticker.$flag.set(true);
		expect(tickLog(ticker)).toEqual(["flagged", "ping", "pong"]);
		expect([linksOn(ticker.$flag), linksOn(ticker.$type)]).toEqual([1, 1]);

		mod.dispose();
		expect(tickLog(ticker)).toEqual(["ping", "pong"]);
		expect([linksOn(ticker.$flag), linksOn(ticker.$type)]).toEqual([0, 1]);

		ticker.$type.set("rock");
		expect(tickLog(ticker)).toEqual([]);
	});

	it("unlinks every followed state when the emitter closes, and follows them again once reopened", () => {
		const { filter, recording, Ticker, tickLog } = tickers();
		Emitter.of(Ticker).where(ticker => ticker.$flag).on.ping(null, recording("flagged"));
		Emitter.of(Ticker).where(ticker => ticker.$type, filter).on.pong(null, recording("pong"));
		const ticker = new Ticker("torch");
		tickLog(ticker);
		expect([linksOn(ticker.$flag), linksOn(ticker.$type)]).toEqual([1, 1]);

		ticker.event.close();
		expect([linksOn(ticker.$flag), linksOn(ticker.$type)]).toEqual([0, 0]);

		ticker.event.open();
		expect(tickLog(ticker)).toEqual(["pong"]);
		expect([linksOn(ticker.$flag), linksOn(ticker.$type)]).toEqual([1, 1]);
		ticker.$flag.set(true);
		expect(tickLog(ticker)).toEqual(["flagged", "pong"]);
	});

	it("merges the host's own subscriptions with its picks as they change", () => {
		const { filter, handled, recording, Ticker, tickLog } = tickers();
		Emitter.of(Ticker).where(ticker => ticker.$type, filter).on.ping(null, recording("class"));
		const ticker = new Ticker("torch");
		ticker.event.on.ping(null, recording("high"), 1);
		ticker.event.on.ping(null, recording("own"));
		expect(tickLog(ticker)).toEqual(["high", "class", "own"]);

		handled.set("rock");
		expect(tickLog(ticker)).toEqual(["high", "own"]);
		handled.set("torch");
		expect(tickLog(ticker)).toEqual(["high", "class", "own"]);
	});

	it("picks again once a superclass's subscriptions change, after a subclass's host cached its picks", () => {
		const { filter, Left, recording, Ticker, tickLog } = tickers();
		Emitter.of(Left).where(ticker => ticker.$type, filter).on.ping(null, recording("left ping"));
		Emitter.of(Left).where(ticker => ticker.$flag).on.pong(null, recording("left pong"));
		const left = new Left("torch");
		left.$flag.set(true);
		expect(tickLog(left)).toEqual(["left ping", "left pong"]);

		const mod = Owner();
		Emitter.of(Ticker).where(ticker => ticker.$type, filter).on.ping(mod, recording("ticker ping"));
		expect(tickLog(left)).toEqual(["left ping", "ticker ping", "left pong"]);

		mod.dispose();
		expect(tickLog(left)).toEqual(["left ping", "left pong"]);
		left.$flag.set(false);
		expect(tickLog(left)).toEqual(["left ping"]);
	});

	it("keeps sibling classes' where events apart", () => {
		const { filter, Left, recording, Right, tickLog } = tickers();
		Emitter.of(Left).where(ticker => ticker.$type, filter).on.ping(null, recording("left ping"));
		Emitter.of(Right).where(ticker => ticker.$type, filter).on.tick(null, recording("right tick"));
		Emitter.of(Right).where(ticker => ticker.$type, filter).on.ping(null, recording("right ping"));

		expect(tickLog(new Left("torch"))).toEqual(["left ping"]);
		expect(tickLog(new Right("torch"))).toEqual(["right ping", "right tick"]);
	});
});

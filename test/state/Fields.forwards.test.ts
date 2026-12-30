/* eslint-disable */
import { afterEach, describe, expect, it } from "vitest";
import { accessorMode, Fields } from "../../src/state/Fields";
import { recordOf } from "../../src/state/field-host";
import { LazyState } from "../../src/state/LazyState";
import forwardExtension from "../../src/state/extensions/forwardExtension";
import mappingExtension from "../../src/state/extensions/mappingExtension";
import { Owner, State } from "../../src/state/State";
import { flushNextTickChecks } from "../../src/utility/nextTickCheck";
import { reportedMessages } from "../utility/captureReported";

forwardExtension();
mappingExtension();

const F = Fields;
type Slots = Record<string, any>;

let serial = 0;
let computes = 0;

afterEach(() => {
	LazyState.flush();
});

// Every test builds its own classes, so contributors never leak between tests.
const makeDoodad = (): any => F.define(Owner, `FwdDoodad${serial++}`, { state: { quality: 1 as number | undefined } });
const makeHolder = (): any => F.define(Owner, `FwdHolder${serial++}`, {
	derived: { score: { reads: ["quality"], get: (self: Slots) => (computes++, self.quality * 10) } },
	state: { held: null as Slots | null, quality: 0, shared: null as Slots | null },
});

const computesDuring = (run: () => unknown) => {
	const before = computes;
	run();
	return computes - before;
};

/** A holder whose quality is forwarded to the doodad it holds. */
const heldHolder = () => {
	const mod = Owner();
	const Holder = makeHolder();
	Holder.forward.quality(mod, (holder: Slots) => holder.$held, (_holder: Slots, held: Slots | null) => held?.$quality);
	return { Holder, mod };
};

describe("Fields: class forwards, reads and writes", () => {
	it("reads and writes the picked state, and the own value returns when the pick goes", () => {
		const { Holder, mod } = heldHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const doodad = new Doodad();

		holder.quality = 3;
		expect(holder.quality).toBe(3);

		holder.held = doodad;
		expect(holder.quality).toBe(1);
		holder.quality = 4;
		expect(doodad.quality).toBe(4);

		holder.held = null;
		expect(holder.quality).toBe(3);
		mod.dispose();
	});

	it("maps an undefined write to a null state, and a null state back to undefined", () => {
		const { Holder, mod } = heldHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const doodad = new Doodad();

		holder.held = doodad;
		holder.quality = undefined;
		expect(doodad.quality).toBeUndefined();
		expect(doodad.$quality.value).toBeNull();
		expect(holder.quality).toBeUndefined();
		expect(holder.$quality.value).toBeNull();
		mod.dispose();
	});

	it("a plain State pick dirties the host's readers when it changes", () => {
		const mod = Owner();
		const Holder = makeHolder();
		const picked = State(mod, 4);
		Holder.forward.quality(mod, () => picked);
		const holder = new Holder();

		expect(holder.score).toBe(40);
		picked.set(5);
		expect(holder.score).toBe(50);
		expect(computesDuring(() => void holder.score)).toBe(0);
		mod.dispose();
	});

	it("an input change re-picks: another state, then none falls back to the own value", () => {
		const { Holder, mod } = heldHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const first = new Doodad();
		first.quality = 5;
		const second = new Doodad();
		second.quality = 7;

		holder.quality = 2;
		holder.held = first;
		expect(holder.quality).toBe(5);
		holder.held = second;
		expect(holder.quality).toBe(7);
		expect(holder.score).toBe(70);

		holder.held = null;
		expect(holder.quality).toBe(2);
		expect(holder.score).toBe(20);
		second.quality = 8;
		expect(holder.score).toBe(20);
		mod.dispose();
	});

	it("the first contributor to pick a state wins, and the next applies once the first picks nothing", () => {
		const mod = Owner();
		const Doodad = makeDoodad();
		const Holder = makeHolder();
		const shared = new Doodad();
		shared.quality = 9;
		Holder.forward.quality(mod, (holder: Slots) => holder.$held, (_holder: Slots, held: Slots | null) => held?.$quality);
		Holder.forward.quality(mod, () => shared.$quality);
		const holder = new Holder();
		const doodad = new Doodad();
		doodad.quality = 3;

		expect(holder.quality).toBe(9);
		holder.held = doodad;
		expect(holder.quality).toBe(3);
		holder.held = null;
		expect(holder.quality).toBe(9);
		mod.dispose();
	});
});

describe("Fields: class forwards, observers and dirty readers", () => {
	it("$x hears a pick change and a picked-value change, one flush each", () => {
		const { Holder, mod } = heldHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const doodad = new Doodad();
		const owner = Owner();
		const heard: number[] = [];
		holder.quality = 3;
		holder.$quality.subscribe(owner, (value: number) => heard.push(value));

		holder.held = doodad;
		LazyState.flush();
		expect(heard).toEqual([1]);
		doodad.quality = 5;
		LazyState.flush();
		expect(heard).toEqual([1, 5]);
		owner.dispose();
		mod.dispose();
	});

	it("a subscribeImmediate on $x hears a pick change and a picked-value change during the write", () => {
		const { Holder, mod } = heldHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const doodad = new Doodad();
		const owner = Owner();
		const heard: number[] = [];
		holder.quality = 3;
		holder.$quality.subscribeImmediate(owner, (value: number) => heard.push(value));

		holder.held = doodad;
		expect(heard).toEqual([1]);
		doodad.quality = 5;
		expect(heard).toEqual([1, 5]);
		owner.dispose();
		mod.dispose();
	});

	it("a derived reading the field dirties on a pick change and a picked change, and stays cached otherwise", () => {
		const { Holder, mod } = heldHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const doodad = new Doodad();
		const unrelated = new Doodad();

		expect(holder.score).toBe(0);
		holder.held = doodad;
		expect(holder.score).toBe(10);
		doodad.quality = 4;
		expect(holder.score).toBe(40);

		expect(computesDuring(() => {
			unrelated.quality = 9;
			void holder.score;
		})).toBe(0);

		holder.quality = 6;
		expect(holder.score).toBe(60);
		mod.dispose();
	});

	it("$x hears a contributor added and removed, with nothing computed in between", () => {
		const Holder = makeHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const doodad = new Doodad();
		doodad.quality = 1;
		holder.quality = 3;
		holder.held = doodad;
		const owner = Owner();
		const heard: number[] = [];
		holder.$quality.subscribe(owner, (value: number) => heard.push(value));

		const mod = Owner();
		Holder.forward.quality(mod, (host: Slots) => host.$held, (_host: Slots, held: Slots | null) => held?.$quality);
		LazyState.flush();
		expect(heard).toEqual([1]);
		mod.dispose();
		LazyState.flush();
		expect(heard).toEqual([1, 3]);
		owner.dispose();
	});

	it("a released host that is read again follows its pick", () => {
		const { Holder, mod } = heldHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const doodad = new Doodad();
		holder.held = doodad;
		expect(holder.quality).toBe(1);

		holder.release();
		holder.held = doodad;
		expect(holder.quality).toBe(1);
		doodad.quality = 7;
		expect(holder.quality).toBe(7);
		expect(holder.score).toBe(70);
		mod.dispose();
	});

	it("a released host no longer links the input it selected or the state it picked", () => {
		const { Holder, mod } = heldHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const doodad = new Doodad();
		holder.held = doodad;
		expect(holder.quality).toBe(1);
		const linksOn = (state: Slots) => state.immediateLinks?.filter((link: Slots | null) => link !== null && !link.isListener).length ?? 0;
		// Its own `$held` needs no link: writes to `held` reach the forward through the class.
		expect([linksOn(holder.$held), linksOn(doodad.$quality)]).toEqual([0, 1]);

		holder.release();
		expect([linksOn(holder.$held), linksOn(doodad.$quality)]).toEqual([0, 0]);
		mod.dispose();
	});
});

describe("Fields: class forwards, contributors", () => {
	it("disposing a contributor removes it for every host, which read their own values again", () => {
		const { Holder, mod } = heldHolder();
		const Doodad = makeDoodad();
		const first = new Holder();
		const second = new Holder();
		const doodad = new Doodad();
		doodad.quality = 6;
		first.quality = 2;
		second.quality = 4;
		first.held = doodad;
		second.held = doodad;
		expect(first.quality).toBe(6);
		expect(second.quality).toBe(6);

		mod.dispose();
		expect(first.quality).toBe(2);
		expect(second.quality).toBe(4);
		expect(F.isForwarded(first, "quality")).toBe(false);
		first.quality = 5;
		expect(doodad.quality).toBe(6);
	});

	it("a subclass contributor reaches its own instances only", () => {
		const Base = makeHolder();
		class Sub extends Base {}
		const Doodad = makeDoodad();
		const mod = Owner();
		const doodad = new Doodad();
		doodad.quality = 3;
		Sub.forward.quality(mod, () => doodad.$quality);

		const base = new Base();
		base.quality = 2;
		expect(base.quality).toBe(2);
		expect(F.isForwarded(base, "quality")).toBe(false);
		expect(new Sub().quality).toBe(3);
		mod.dispose();
	});

	it("contributors across a lineage run in the order they were added, not base first", () => {
		const Doodad = makeDoodad();
		const early = new Doodad();
		early.quality = 3;
		const late = new Doodad();
		late.quality = 8;
		const mod = Owner();

		const SubFirst = makeHolder();
		class SubFirstChild extends SubFirst {}
		SubFirstChild.forward.quality(mod, () => early.$quality);
		SubFirst.forward.quality(mod, () => late.$quality);
		expect(new SubFirstChild().quality).toBe(3);

		const BaseFirst = makeHolder();
		class BaseFirstChild extends BaseFirst {}
		BaseFirst.forward.quality(mod, () => late.$quality);
		BaseFirstChild.forward.quality(mod, () => early.$quality);
		expect(new BaseFirstChild().quality).toBe(8);
		mod.dispose();
	});

	it("selects only for hosts that are read; a constant pick once per host", () => {
		const mod = Owner();
		const Holder = makeHolder();
		const Doodad = makeDoodad();
		const doodad = new Doodad();
		doodad.quality = 2;
		let selects = 0;
		Holder.forward.quality(mod, () => (selects++, doodad.$quality));

		const first = new Holder();
		const second = new Holder();
		expect(selects).toBe(0);
		void [first.quality, first.quality];
		expect(selects).toBe(1);
		void second.quality;
		expect(selects).toBe(2);
		mod.dispose();
	});

	it("a reactive pick selects again only when its watched values change", () => {
		const mod = Owner();
		const Holder = makeHolder();
		const Doodad = makeDoodad();
		const doodad = new Doodad();
		const other = new Doodad();
		let selects = 0;
		Holder.forward.quality(mod, (holder: Slots) => holder.$held, (_holder: Slots, held: Slots | null) => (selects++, held?.$quality));
		const holder = new Holder();

		void holder.quality;
		void holder.quality;
		expect(selects).toBe(1);
		holder.held = doodad;
		expect(holder.quality).toBe(1);
		expect(selects).toBe(2);
		doodad.quality = 5;
		expect(holder.quality).toBe(5);
		expect(selects).toBe(2);
		holder.held = other;
		void holder.quality;
		expect(selects).toBe(3);
		mod.dispose();
	});

	it("isForwarded is true exactly while a contributor picks a state for the host", () => {
		const { Holder, mod } = heldHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const doodad = new Doodad();

		expect(F.isForwarded(holder, "quality")).toBe(false);
		holder.held = doodad;
		expect(F.isForwarded(holder, "quality")).toBe(true);
		holder.held = null;
		expect(F.isForwarded(holder, "quality")).toBe(false);
		expect(F.isForwarded(holder, "score")).toBe(false);
		mod.dispose();
	});

	it("under Fields.lock, a pick added while locked is exact on read, and removal is exact too", () => {
		const lock = Owner();
		const locked = State(lock, true);
		F.lock(lock, locked);
		const Holder = makeHolder();
		const Doodad = makeDoodad();
		const doodad = new Doodad();
		doodad.quality = 6;
		const holder = new Holder();
		holder.held = doodad;

		const mod = Owner();
		Holder.forward.quality(mod, (host: Slots) => host.$held, (_host: Slots, held: Slots | null) => held?.$quality);
		expect(holder.quality).toBe(6);
		mod.dispose();
		expect(holder.quality).toBe(0);
		lock.dispose();
	});
});

describe("Fields: class forwards, failures", () => {
	it("reports a select returning a non-state, and reads the own value", () => {
		const mod = Owner();
		const Holder = F.define(Owner, `FwdThrown${serial++}`, { state: { quality: 1 } }) as any;
		Holder.forward.quality(mod, () => 5 as any);
		let quality: unknown;
		expect(reportedMessages(() => quality = new Holder().quality)).toEqual([expect.stringContaining("select must return a state, null or undefined")]);
		expect(quality).toBe(1);
		mod.dispose();
	});

	it("reports a reactive pick whose host isn't an Owner, without throwing", () => {
		const mod = Owner();
		const shared = State(mod, 1);
		const Plain = F.define(class {}, `FwdPlain${serial++}`, { state: { quality: 1 } }) as any;
		Plain.forward.quality(mod, () => shared, (_host: unknown, value: number | null) => State(mod, value ?? 9));

		const reported = reportedMessages(() => void new Plain().quality);
		expect(reported.length).toBeGreaterThan(0);
		expect(reported.every(message => message.includes("must be an Owner"))).toBe(true);
		mod.dispose();
	});

	it("reports adding a forward without an owner or select, and adds nothing", () => {
		const Holder = makeHolder();
		const pick = State(Owner(), 5);
		expect(reportedMessages(() => Holder.forward.quality({} as Owner, () => pick))).toEqual(["forward.quality: owner must be an Owner."]);
		expect(reportedMessages(() => Holder.forward.quality(Owner(), 5 as any))).toEqual(["forward.quality: select must be functions."]);
		const holder = new Holder();
		expect([holder.quality, F.isForwarded(holder, "quality")]).toEqual([0, false]);
	});
});

describe("Fields: class forwards, picks", () => {
	it("never owns a pick: its own owner keeps it, however many hosts read through it", () => {
		const mod = Owner();
		const creator = Owner();
		const pick = State(5);
		pick.subscribe(creator, () => { });
		const Holder = makeHolder();
		Holder.forward.quality(mod, () => pick);
		const first = new Holder();
		const second = new Holder();
		expect([first.quality, second.quality]).toEqual([5, 5]);

		first.dispose();
		expect(pick.disposed).toBe(false);
		expect(() => flushNextTickChecks()).not.toThrow();
		creator.dispose();
		expect(pick.disposed).toBe(true);
		mod.dispose();
	});

	it("a disposed pick is no pick: reads, writes, isForwarded and readers return to the own value at once", () => {
		const { Holder, mod } = heldHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const doodad = new Doodad();
		doodad.quality = 7;
		holder.quality = 3;
		holder.held = doodad;
		expect(holder.score).toBe(70);

		doodad.dispose();
		expect(holder.score).toBe(30);
		expect(holder.quality).toBe(3);
		expect(F.isForwarded(holder, "quality")).toBe(false);
		holder.quality = 4;
		expect(holder.quality).toBe(4);
		mod.dispose();
	});

	it("a select returning null picks nothing", () => {
		const mod = Owner();
		const Holder = makeHolder();
		Holder.forward.quality(mod, () => null);
		const holder = new Holder();
		holder.quality = 2;
		expect(holder.quality).toBe(2);
		expect(F.isForwarded(holder, "quality")).toBe(false);
		mod.dispose();
	});

	it("writing through a readonly pick is reported and writes nothing, like State.forward", () => {
		const mod = Owner();
		const Doodad = F.define(Owner, `FwdDerivedDoodad${serial++}`, {
			derived: { twice: { reads: ["quality"], get: (self: Slots) => self.quality * 2 } },
			state: { quality: 2 },
		}) as any;
		const doodad = new Doodad();
		const Holder = makeHolder();
		Holder.forward.quality(mod, () => doodad.$twice);
		const holder = new Holder();

		expect(holder.quality).toBe(4);
		expect(reportedMessages(() => { holder.quality = 1; })).toEqual(["forward.quality: the picked state is readonly."]);
		expect([holder.quality, doodad.quality]).toEqual([4, 2]);
		mod.dispose();
		expect(holder.quality).toBe(0);
	});

	it("picking the field's own state is reported instead of recursing, and reads the own value", () => {
		const mod = Owner();
		const Holder = makeHolder();
		Holder.forward.quality(mod, (holder: Slots) => holder.$quality);
		let quality: unknown;
		expect(reportedMessages(() => quality = new Holder().quality)).toEqual([expect.stringContaining("a field can't forward to its own state")]);
		expect(quality).toBe(0);
		mod.dispose();
	});

	it("a pick of another field of the same host reads, writes and dirties through it", () => {
		const mod = Owner();
		const Holder = F.define(Owner, `FwdSibling${serial++}`, {
			derived: { score: { reads: ["quality"], get: (self: Slots) => self.quality * 10 } },
			state: { bonus: 2, quality: 0 },
		}) as any;
		Holder.forward.quality(mod, (holder: Slots) => holder.$bonus);
		const holder = new Holder();

		expect(holder.score).toBe(20);
		holder.bonus = 4;
		expect(holder.score).toBe(40);
		holder.quality = 6;
		expect(holder.bonus).toBe(6);
		mod.dispose();
	});

	it("a tuple input re-picks when any of its states changes", () => {
		const mod = Owner();
		const Doodad = makeDoodad();
		const Holder = makeHolder();
		const useShared = State(mod, false);
		Holder.forward.quality(mod, (holder: Slots) => [holder.$held, useShared] as const, (_holder: Slots, [held, shared]: [Slots | null, boolean]) => shared ? undefined : held?.$quality);
		const holder = new Holder();
		const doodad = new Doodad();
		doodad.quality = 5;
		holder.quality = 1;
		holder.held = doodad;

		expect(holder.score).toBe(50);
		useShared.set(true);
		expect(holder.score).toBe(10);
		mod.dispose();
	});
});

describe("Fields: class forwards, accessors", () => {
	it("a subclass's own accessor override keeps applying through a forward and after it goes", () => {
		const Base = makeHolder();
		class Sub extends Base {
			get quality (): number {
				return super.quality + 1000;
			}

			set quality (value: number) {
				super.quality = value;
			}
		}
		const Doodad = makeDoodad();
		const doodad = new Doodad();
		doodad.quality = 9;
		const mod = Owner();
		(Sub as any).forward.quality(mod, () => doodad.$quality);
		const sub = new Sub();

		expect(sub.quality).toBe(1009);
		mod.dispose();
		expect(sub.quality).toBe(1000);
	});

	it("a derived cached before a contributor is added reads through it after", () => {
		const Holder = makeHolder();
		const Doodad = makeDoodad();
		const doodad = new Doodad();
		doodad.quality = 5;
		const holder = new Holder();
		holder.quality = 2;
		expect(holder.score).toBe(20);

		const mod = Owner();
		Holder.forward.quality(mod, () => doodad.$quality);
		expect(holder.score).toBe(50);
		mod.dispose();
		expect(holder.score).toBe(20);
	});

	it("after a release, changing the input re-picks", () => {
		const { Holder, mod } = heldHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const first = new Doodad();
		first.quality = 3;
		const second = new Doodad();
		second.quality = 8;
		holder.held = first;
		expect(holder.quality).toBe(3);

		holder.release();
		expect(holder.quality).toBe(3);
		holder.held = second;
		expect(holder.score).toBe(80);
		mod.dispose();
	});
});

describe("Fields: forward fields on a disposed host", () => {
	it("reads a forward whose select reads a derived of another forward without recursing", () => {
		const Host = F.define(Owner, `FwdDisposed${serial++}`, {
			derived: { doubled: { reads: ["slots"], get: (self: Slots) => (self.slots ?? 0) * 2 } },
			forward: {
				bonus: (self: Slots) => self.$doubled.$forward(self, () => self.$own),
				slots: (self: Slots) => self.$standing.$forward(self, () => self.$own),
			},
			state: { own: 1, standing: null as number | null },
		}) as any;

		const read = new Host();
		void read.bonus;
		read.dispose();
		expect(() => [read.bonus, read.slots, read.doubled]).not.toThrow();

		const unread = new Host();
		unread.dispose();
		expect(() => [unread.bonus, unread.slots, unread.doubled]).not.toThrow();
	});
});

describe.each([false, true])("Fields: forwards to a derived with checks (closures %s)", closures => {
	/** Moves according to a plain object nothing watches, so `swimming` changes with no write reaching it. */
	const define = (name: string, declaration: Fields.Declaration): any => {
		accessorMode.closures = closures;
		try {
			return F.define(Owner, `${name}${serial++}`, declaration);
		} finally {
			accessorMode.closures = false;
		}
	};

	const makeMover = () => define("FwdMover", {
		derived: {
			swimming: {
				checks: { "this.body.moveTypes": (self: Slots) => self.body.moveTypes },
				get: (self: Slots) => self.wet && !self.body.moveTypes.includes("Flying"),
				reads: ["wet"],
			},
		},
		state: { wet: true },
	});

	const heatOf = (forward: Fields.Declaration["forward"], state: Record<string, unknown> = {}) => define("FwdInsulation", {
		derived: { heat: { reads: ["swimming"], get: (self: Slots) => (computes++, self.swimming ? 0.5 : 0) } },
		forward,
		state: { mover: null as Slots | null, ...state },
	});

	const moverWith = () => {
		const Mover = makeMover();
		const body = { moveTypes: [] as string[] };
		const mover = new Mover();
		mover.body = body;
		return { body, mover };
	};

	it("a forward field's consumer sees a change only the check sees", () => {
		const { body, mover } = moverWith();
		const Insulation = heatOf({ swimming: (self: Slots) => self.mover.$swimming });
		const insulation = new Insulation();
		insulation.mover = mover;
		expect(insulation.heat).toBe(0.5);
		expect(computesDuring(() => insulation.heat)).toBe(0);

		body.moveTypes = ["Flying"];
		expect(insulation.heat).toBe(0);
		expect(computesDuring(() => insulation.heat)).toBe(0);
		body.moveTypes = [];
		expect(insulation.heat).toBe(0.5);
	});

	const forwardKind = (lazy: boolean) => lazy ? "$lazyForward" : "$forward";

	const listHolder = (lazy = true) => {
		let selects = 0;
		const Holder = define("FwdHolderLazy", {
			derived: { effects: { reads: ["picked"], get: (self: Slots) => (computes++, self.picked.join()) } },
			forward: { picked: (self: Slots) => self.$mover[forwardKind(lazy)](self, (held: Slots | null) => (selects++, held ? [held.$swimming] : [])) },
			state: { mover: null as Slots | null },
		});
		return { holder: new Holder(), selects: () => selects };
	};

	it("a lazyForward write undone before any read selects nothing, and the consumer stays exact", () => {
		const { mover } = moverWith();
		const { mover: other } = moverWith();
		const { holder, selects } = listHolder();
		holder.mover = mover;
		expect(holder.effects).toBe("true");
		const selected = selects();

		holder.mover = other;
		holder.mover = mover;
		expect(selects()).toBe(selected);
		expect(holder.effects).toBe("true");
		expect(selects()).toBe(selected);
	});

	it.each([false, true])("a pick that starts changing unpushed after a write is pulled from the first read on (lazy %s)", lazy => {
		const { body, mover } = moverWith();
		const { holder } = listHolder(lazy);
		expect(holder.effects).toBe("");

		holder.mover = mover;
		expect(holder.effects).toBe("true");
		body.moveTypes = ["Flying"];
		expect(holder.effects).toBe("false");
		expect(computesDuring(() => holder.effects)).toBe(0);
	});

	it.each([false, true])("a watched consumer hears a pick that starts changing unpushed, from the next flush on (lazy %s)", lazy => {
		const { body, mover } = moverWith();
		const { holder } = listHolder(lazy);
		const owner = Owner();
		const heard: string[] = [];
		holder.$effects.subscribe(owner, (value: string) => heard.push(value));

		holder.mover = mover;
		LazyState.flush();
		expect(heard).toEqual(["true"]);
		body.moveTypes = ["Flying"];
		LazyState.flush();
		expect(heard).toEqual(["true", "false"]);
		owner.dispose();
	});

	const wideHolder = (lazy = true) => {
		let selects = 0;
		const Holder = define("FwdHolderWide", {
			derived: {
				effects: { reads: ["picked"], get: (self: Slots) => self.picked.join() },
				summary: { reads: ["effects"], get: (self: Slots) => `[${self.effects}]` },
				scaled: { reads: ["level"], get: (self: Slots) => self.level * 2 },
			},
			forward: { picked: (self: Slots) => self.$mover[forwardKind(lazy)](self, (held: Slots | null) => (selects++, held ? [held.$swimming] : [])) },
			state: { mover: null as Slots | null, level: 1 },
		});
		return { holder: new Holder(), selects: () => selects };
	};

	it("reading a derived a moved lazyForward doesn't reach selects nothing", () => {
		const { mover } = moverWith();
		const { mover: other } = moverWith();
		other.wet = false;
		const { holder, selects } = wideHolder();
		holder.mover = mover;
		expect(holder.summary).toBe("[true]");
		const selected = selects();

		holder.mover = other;
		expect(holder.scaled).toBe(2);
		expect(selects()).toBe(selected);
		expect(holder.summary).toBe("[false]");
		expect(selects()).toBe(selected + 1);
	});

	it("a lazyForward of pushed picks stops being pulled once a read picks", () => {
		const Doodad = makeDoodad();
		const Holder = define("FwdHolderSettled", {
			derived: { effects: { reads: ["qualities"], get: (self: Slots) => self.qualities.join() } },
			forward: { qualities: (self: Slots) => self.$items.$lazyForward(self, (items: Slots[]) => items.map(item => item.$quality)) },
			state: { items: [] as Slots[] },
		});
		const holder = new Holder();
		const first = new Doodad();
		const second = new Doodad();
		second.quality = 2;
		expect(holder.effects).toBe("");

		holder.items = [first, second];
		expect(holder.effects).toBe("1,2");
		expect(recordOf(holder)?.pulls ?? null).toBeNull();

		first.quality = 3;
		expect(holder.effects).toBe("3,2");
		holder.items = [second];
		expect(holder.effects).toBe("2");
		expect(recordOf(holder)?.pulls ?? null).toBeNull();
	});

	it("a lazyForward still pulled after a read stops being pulled once it moves to pushed picks", () => {
		const { body, mover } = moverWith();
		const { holder } = listHolder();
		holder.mover = mover;
		expect(holder.effects).toBe("true");
		expect(holder.effects).toBe("true");
		expect(recordOf(holder)?.pulls ?? null).not.toBeNull();
		body.moveTypes = ["Flying"];
		expect(holder.effects).toBe("false");

		holder.mover = null;
		expect(holder.effects).toBe("");
		expect(recordOf(holder)?.pulls ?? null).toBeNull();
	});

	it("a forward field and a derived over it read during the host's own construction, then select again on the built host", () => {
		const Doodad = makeDoodad();
		const fallback = State(Owner(), -1);
		class Built extends Owner {
			seen: unknown;
			constructor () {
				super();
				this.seen = this.probe();
			}
			probe (): unknown {
				return undefined;
			}
		}
		accessorMode.closures = closures;
		const Model = F.define(Built as any, `FwdConstructed${serial++}`, {
			derived: { kind: { reads: ["picked"], get: (self: Slots) => `kind ${self.picked}` } },
			forward: { picked: (self: Slots) => self.held ? self.held.$quality : fallback },
			state: { held: null as Slots | null },
		}) as any;
		accessorMode.closures = false;
		const doodad = new Doodad();
		doodad.quality = 4;
		class Host extends Model {
			constructor () {
				super();
				this.held = doodad;
			}
			probe (): unknown {
				return [this.kind, this.picked];
			}
		}

		const host = new Host();
		expect(host.seen).toEqual(["kind -1", -1]);
		expect(host.kind).toBe("kind 4");
		expect(recordOf(host)?.links?.all.filter(link => link.key === "picked")).toHaveLength(1);
		doodad.quality = 5;
		expect(host.kind).toBe("kind 5");
	});

	const pullingKeys = (host: Slots) => recordOf(host)?.links?.pulling.map(link => link.key) ?? [];

	/** An item whose `remaining` follows its timer, read by a holder's lazy list forward of each item's `amount`. */
	const timedItems = () => {
		const Still = define("FwdStill", { state: { swimming: false } });
		const Item = define("FwdTimedItem", {
			derived: {
				amount: { reads: ["remaining"], get: (self: Slots) => self.remaining ? 10 : 1 },
				glow: { reads: ["remaining", "holderTotal"], get: (self: Slots) => `${self.holderTotal}/${self.remaining}` },
			},
			forward: {
				remaining: (self: Slots) => self.$timer.$lazyForward(self, (timer: Slots | null) => timer?.$swimming),
				holderTotal: (self: Slots) => self.$holder.$lazyForward(self, (holder: Slots | null) => holder?.$total),
			},
			state: { timer: null as Slots | null, holder: null as Slots | null },
		});
		const Holder = define("FwdTimedHolder", {
			derived: { total: { reads: ["amounts", "external"], get: (self: Slots) => self.amounts.reduce((sum: number, amount: number) => sum + amount, 0) + (self.external ? 100 : 0) } },
			forward: {
				amounts: (self: Slots) => self.$items.$lazyForward(self, (items: Slots[]) => items.map(item => item.$amount)),
				external: (self: Slots) => self.$outside.$lazyForward(self, (outside: Slots | null) => outside?.$swimming),
			},
			state: { items: [] as Slots[], outside: null as Slots | null },
		});
		const holder = new Holder();
		const item = new Item();
		item.timer = new Still();
		holder.items = [item];
		holder.outside = new Still();
		return { Still, holder, item };
	};

	it("a lazyForward stops being pulled once its pick settles inside a pull that read back into its host", () => {
		const { Still, holder, item } = timedItems();
		const { mover: outside } = moverWith();
		const { mover } = moverWith();
		item.holder = holder;
		holder.outside = outside;
		expect([item.glow, holder.total]).toEqual(["101/false", 101]);

		item.timer = mover;
		expect([item.glow, holder.total, item.glow, holder.total]).toEqual(["110/true", 110, "110/true", 110]);

		item.timer = new Still();
		expect(item.glow).toBe("101/false");
		expect(holder.total).toBe(101);
		expect(pullingKeys(item)).toEqual(["holderTotal"]);
		expect(pullingKeys(holder)).toEqual(["external"]);
	});

	it("a cached derived sees its lazyForward's pick start changing unpushed right after a write", () => {
		const { holder, item } = timedItems();
		const { body, mover } = moverWith();
		expect([holder.total, holder.total]).toEqual([1, 1]);

		item.timer = mover;
		expect([holder.total, holder.total]).toEqual([10, 10]);
		body.moveTypes = ["Flying"];
		expect(holder.total).toBe(1);
		body.moveTypes = [];
		expect(holder.total).toBe(10);
	});

	it.each([false, true])("a pick that starts changing unpushed is pulled two derived on, after reading an unrelated derived first (lazy %s)", lazy => {
		const { body, mover } = moverWith();
		const { holder } = wideHolder(lazy);
		expect(holder.summary).toBe("[]");

		holder.mover = mover;
		expect(holder.scaled).toBe(2);
		expect(holder.summary).toBe("[true]");
		body.moveTypes = ["Flying"];
		expect(holder.scaled).toBe(2);
		expect(holder.summary).toBe("[false]");
	});

	it.each([false, true])("a watched derived two on hears a pick that starts changing unpushed, with unrelated reads between (lazy %s)", lazy => {
		const { body, mover } = moverWith();
		const { holder } = wideHolder(lazy);
		const owner = Owner();
		const heard: string[] = [];
		holder.$summary.subscribe(owner, (value: string) => heard.push(value));

		holder.mover = mover;
		expect(holder.scaled).toBe(2);
		LazyState.flush();
		expect(heard).toEqual(["[true]"]);
		body.moveTypes = ["Flying"];
		expect(holder.scaled).toBe(2);
		LazyState.flush();
		expect(heard).toEqual(["[true]", "[false]"]);
		owner.dispose();
	});

	it("a forward over a state's list forward sees a change only the check sees", () => {
		const { body, mover } = moverWith();
		const Holder = define("FwdHolderList", {
			derived: { effects: { reads: ["picked"], get: (self: Slots) => (computes++, self.picked.join()) } },
			forward: { picked: (self: Slots) => self.$mover.$forward(self, (held: Slots | null) => held ? [held.$swimming] : []) },
			state: { mover: null as Slots | null },
		});
		const holder = new Holder();
		holder.mover = mover;
		expect(holder.effects).toBe("true");

		body.moveTypes = ["Flying"];
		expect(holder.effects).toBe("false");
		expect(computesDuring(() => holder.effects)).toBe(0);
	});

	it("a class forward contributor's consumer sees a change only the check sees", () => {
		const { body, mover } = moverWith();
		const mod = Owner();
		const Holder = define("FwdHolderContributed", {
			derived: { heat: { reads: ["swimming"], get: (self: Slots) => self.swimming ? 0.5 : 0 } },
			state: { mover: null as Slots | null, swimming: false },
		});
		Holder.forward.swimming(mod, (self: Slots) => self.$mover, (_self: Slots, held: Slots | null) => held?.$swimming);
		const holder = new Holder();
		holder.mover = mover;
		expect(holder.heat).toBe(0.5);

		body.moveTypes = ["Flying"];
		expect(holder.heat).toBe(0);
		mod.dispose();
	});

	it("reaches through a chain of forwards", () => {
		const { body, mover } = moverWith();
		const Insulation = heatOf({ swimming: (self: Slots) => self.mover.$swimming });
		const insulation = new Insulation();
		insulation.mover = mover;
		const Wearer = define("FwdWearer", {
			derived: { comfort: { reads: ["heat"], get: (self: Slots) => 1 - self.heat } },
			forward: { heat: (self: Slots) => self.insulation.$heat },
			state: { insulation: null as Slots | null },
		});
		const wearer = new Wearer();
		wearer.insulation = insulation;
		expect(wearer.comfort).toBe(0.5);

		body.moveTypes = ["Flying"];
		expect(wearer.comfort).toBe(1);
	});

	it("a watched consumer hears at the next flush", () => {
		const { body, mover } = moverWith();
		const Insulation = heatOf({ swimming: (self: Slots) => self.mover.$swimming });
		const insulation = new Insulation();
		insulation.mover = mover;
		const owner = Owner();
		const heard: number[] = [];
		insulation.$heat.subscribe(owner, (value: number) => heard.push(value));

		body.moveTypes = ["Flying"];
		LazyState.flush();
		expect(heard).toEqual([0]);
		owner.dispose();
	});

	it.each([false, true])("a forward picking from a checked derived that computes a fresh value each time settles (volatile %s)", volatile => {
		const host = { islandId: "a" };
		const lookups = new Map<string, State<string>>();
		const owner = Owner();
		const lookup = (id: string) => {
			let state = lookups.get(id);
			if (!state) lookups.set(id, state = State(owner, `doodad ${id}`));
			return state;
		};
		const none = State(owner, "none");
		const Rest = define("FwdRest", {
			derived: {
				key: volatile
					? { get: (self: Slots) => self.doodadId === undefined ? undefined : [self.host.islandId, self.doodadId], volatile: true }
					: {
						checks: { "this.host.islandId": (self: Slots) => self.host.islandId },
						get: (self: Slots) => self.doodadId === undefined ? undefined : [self.host.islandId, self.doodadId],
						reads: ["doodadId"],
					},
				doodad: { reads: ["lookedUp"], get: (self: Slots) => self.lookedUp },
			},
			forward: {
				lookedUp: (self: Slots) => self.$key.$forward(self, (key: [string, number] | null) => key ? lookup(key.join(":")) : none),
			},
			state: { doodadId: 1 as number | undefined },
		});
		const rest = new Rest();
		rest.host = host;
		expect(rest.doodad).toBe("doodad a:1");

		host.islandId = "b";
		expect(rest.doodad).toBe("doodad b:1");
		rest.doodadId = undefined;
		expect(rest.doodad).toBe("none");
		owner.dispose();
	});

	it("stays exact when the pick moves off the checked derived and back", () => {
		const { body, mover } = moverWith();
		const Insulation = heatOf(
			{ swimming: (self: Slots) => self.$useOwn.$forward(self, (own: boolean) => own ? self.$ownSwimming : self.mover.$swimming) },
			{ ownSwimming: true, useOwn: false },
		);
		const insulation = new Insulation();
		insulation.mover = mover;
		expect(insulation.heat).toBe(0.5);

		insulation.useOwn = true;
		body.moveTypes = ["Flying"];
		expect(insulation.heat).toBe(0.5);
		insulation.ownSwimming = false;
		expect(insulation.heat).toBe(0);

		insulation.useOwn = false;
		expect(insulation.heat).toBe(0);
		body.moveTypes = [];
		expect(insulation.heat).toBe(0.5);
	});

	/** A mover whose body counts how often anything reads its move types. */
	const countedMover = () => {
		const Mover = makeMover();
		const body = { reads: 0, types: [] as string[], get moveTypes () { this.reads++; return this.types; } };
		const mover = new Mover();
		mover.body = body;
		return { body, mover };
	};
	const readsDuring = (bodies: { reads: number }[], run: () => unknown) => {
		const before = bodies.map(body => body.reads);
		run();
		return bodies.map((body, index) => body.reads - before[index]);
	};

	/** Two derived, each fed by its own forward to a checked derived, and one reading neither. */
	const pairOf = (swimA: (self: Slots) => State<unknown> = self => self.a.$swimming, state: Record<string, unknown> = {}) => {
		const Pair = define("FwdPair", {
			derived: {
				heatA: { reads: ["swimA"], get: (self: Slots) => self.swimA ? 1 : 0 },
				heatB: { reads: ["swimB"], get: (self: Slots) => self.swimB ? 1 : 0 },
				plain: { reads: ["level"], get: (self: Slots) => self.level * 2 },
			},
			forward: { swimA, swimB: (self: Slots) => self.b.$swimming },
			state: { a: null as Slots | null, b: null as Slots | null, level: 1, ...state },
		});
		const a = countedMover();
		const b = countedMover();
		const pair = new Pair();
		pair.a = a.mover;
		pair.b = b.mover;
		return { Pair, a: a.body, b: b.body, pair };
	};

	it("reading a derived pulls only the links that reach it", () => {
		const { a, b, pair } = pairOf();
		expect([pair.heatA, pair.heatB, pair.plain]).toEqual([1, 1, 2]);

		const [readA, readB] = readsDuring([a, b], () => pair.heatA);
		expect(readA).toBeGreaterThan(0);
		expect(readB).toBe(0);
		expect(readsDuring([a, b], () => pair.plain)).toEqual([0, 0]);

		a.types = ["Flying"];
		expect([pair.heatA, pair.heatB]).toEqual([0, 1]);
		b.types = ["Flying"];
		expect([pair.heatA, pair.heatB]).toEqual([0, 0]);
	});

	it("pulls a link that starts reaching a pushless state after the derived was read", () => {
		const { a, b, pair } = pairOf(
			self => self.$useOwn.$forward(self, (own: boolean) => own ? self.$ownSwim : self.a.$swimming),
			{ ownSwim: true, useOwn: true },
		);
		expect([pair.heatA, pair.heatB]).toEqual([1, 1]);
		expect(readsDuring([a, b], () => pair.heatA)).toEqual([0, 0]);

		pair.useOwn = false;
		expect(pair.heatA).toBe(1);
		a.types = ["Flying"];
		expect(pair.heatA).toBe(0);
	});

	it("pulls a link a compose newly makes reach the derived", () => {
		const { Pair, a, pair } = pairOf();
		expect(pair.plain).toBe(2);
		const mod = Owner();
		try {
			Pair.compose.plain(mod, (self: Slots) => self.$heatA, (_self: Slots, plain: number, heat: number) => plain + heat);
			expect(pair.plain).toBe(3);
			a.types = ["Flying"];
			expect(pair.plain).toBe(2);
		} finally {
			mod.dispose();
		}
	});
});

describe("Fields: own-field inputs", () => {
	/** A holder whose quality forwards to its held doodad's through a record input of its own `$held`, counting selects. */
	const ownHolder = () => {
		const mod = Owner();
		const Holder = makeHolder();
		const selects = { count: 0 };
		Holder.forward.quality(mod, (holder: Slots) => (selects.count++, { held: holder.$held }), (_holder: Slots, { held }: { held: Slots | null }) => held?.$quality);
		return { Holder, mod, selects };
	};

	for (const closures of [false, true]) {
		it(`a forward follows a write to the own field its input selects, and readers and $x hear (closure accessors ${closures})`, () => {
			accessorMode.closures = closures;
			try {
				const { Holder, mod } = ownHolder();
				const Doodad = makeDoodad();
				const holder = new Holder();
				const doodad = new Doodad();
				doodad.quality = 5;
				const owner = Owner();
				const heard: number[] = [];
				holder.quality = 2;
				holder.$quality.subscribeImmediate(owner, (value: number) => heard.push(value));
				expect(holder.score).toBe(20);

				holder.held = doodad;
				expect(heard).toEqual([5]);
				expect(holder.quality).toBe(5);
				expect(holder.score).toBe(50);
				expect(F.isForwarded(holder, "quality")).toBe(true);
				holder.quality = 6;
				expect(doodad.quality).toBe(6);
				doodad.quality = 7;
				expect(holder.score).toBe(70);

				holder.held = null;
				expect(holder.quality).toBe(2);
				expect(holder.score).toBe(20);
				expect(F.isForwarded(holder, "quality")).toBe(false);
				doodad.quality = 8;
				expect(holder.score).toBe(20);
				expect(heard).toEqual([5, 6, 7, 2]);
				owner.dispose();
				mod.dispose();
			} finally {
				accessorMode.closures = false;
			}
		});
	}

	it("a host that picks nothing keeps no state, binding or record for it, and selects again only after a write", () => {
		const { Holder, mod, selects } = ownHolder();
		const holder = new Holder();
		holder.held = null;
		expect(selects.count).toBe(0);

		for (let read = 0; read < 3; read++) {
			void holder.quality;
			void F.isForwarded(holder, "quality");
		}
		expect(selects.count).toBe(1);
		const record = recordOf(holder)!;
		expect(record.lazy).toBeNull();
		expect(record.inputs).toBeNull();
		expect(record.forwards).toBeNull();

		holder.shared = null;
		void holder.quality;
		expect(selects.count).toBe(1);
		holder.held = null;
		void holder.quality;
		expect(selects.count).toBe(1);
		holder.held = new (makeDoodad())();
		holder.held = null;
		void holder.quality;
		expect(selects.count).toBe(2);
		mod.dispose();
	});

	it("a `$x` the host already made stays itself and keeps working", () => {
		const { Holder, mod } = ownHolder();
		const Doodad = makeDoodad();
		const holder = new Holder();
		const held = holder.$held;
		const owner = Owner();
		const heard: unknown[] = [];
		held.subscribeImmediate(owner, (value: unknown) => heard.push(value));

		void holder.quality;
		const doodad = new Doodad();
		holder.held = doodad;
		expect(holder.$held).toBe(held);
		expect(holder.quality).toBe(1);
		expect(heard).toEqual([doodad]);
		owner.dispose();
		mod.dispose();
	});

	it("a forward selecting another forwarded field as `$x` follows that field's pick", () => {
		const mod = Owner();
		const Doodad = makeDoodad();
		const Holder = makeHolder();
		const first = new Doodad();
		first.quality = 3;
		const second = new Doodad();
		second.quality = 4;
		const source = State<Slots | null>(mod, first);
		Holder.forward.held(mod, () => source);
		Holder.forward.quality(mod, (holder: Slots) => ({ held: holder.$held }), (_holder: Slots, { held }: { held: Slots | null }) => held?.$quality);
		const holder = new Holder();
		expect(holder.quality).toBe(3);
		expect(holder.score).toBe(30);

		source.set(second);
		expect(holder.quality).toBe(4);
		expect(holder.score).toBe(40);
		source.set(null);
		expect(holder.quality).toBe(0);
		mod.dispose();
	});

	it("a forward selecting a derived of the host as `$x` stays exact through a kept watch", () => {
		const mod = Owner();
		const Doodad = makeDoodad();
		const Holder = makeHolder();
		const doodad = new Doodad();
		const picked = State<Slots | null>(mod, doodad);
		Holder.forward.held(mod, (holder: Slots) => ({ score: holder.$score }), (_holder: Slots, { score }: { score: number }) => score > 50 ? picked : undefined);
		const holder = new Holder();
		holder.quality = 2;
		expect(holder.held).toBeNull();

		holder.quality = 6;
		expect(holder.held).toBe(doodad);
		holder.quality = 1;
		expect(holder.held).toBeNull();
		mod.dispose();
	});

	it("forwards selecting each other's fields as `$x` settle on a write", () => {
		const mod = Owner();
		const Holder = makeHolder();
		Holder.forward.held(mod, (holder: Slots) => ({ shared: holder.$shared }), () => undefined);
		Holder.forward.shared(mod, (holder: Slots) => ({ held: holder.$held }), () => undefined);
		const holder = new Holder();
		void holder.held;
		void holder.shared;

		const doodad = new (makeDoodad())();
		holder.held = doodad;
		holder.shared = doodad;
		expect(holder.held).toBe(doodad);
		expect(holder.shared).toBe(doodad);
		mod.dispose();
	});

	it("writes stop selecting again once the contributor is removed", () => {
		const { Holder, mod, selects } = ownHolder();
		const holder = new Holder();
		void holder.quality;
		mod.dispose();

		holder.held = new (makeDoodad())();
		void holder.quality;
		expect(selects.count).toBe(1);
		expect(holder.quality).toBe(0);
	});

	it("a compose input of the host's own fields alone keeps no binding, and named values reach the mapper", () => {
		const mod = Owner();
		const Doodad = makeDoodad();
		const Holder = makeHolder();
		type Selected = { quality: number; held: Slots | null; heldQuality?: number };
		Holder.compose.score(mod, (holder: Slots) => holder.held === null
			? { quality: holder.$quality, held: holder.$held }
			: { quality: holder.$quality, held: holder.$held, heldQuality: holder.held.$quality }, (_holder: Slots, score: number, { quality, heldQuality }: Selected) => score + quality + (heldQuality ?? 0));
		const holder = new Holder();
		holder.quality = 2;
		// The first compute learns the input's own `$quality`, which rebuilds the class and leaves that value uncached.
		expect(holder.score).toBe(22);
		expect(holder.score).toBe(22);
		expect(recordOf(holder)?.inputs ?? null).toBeNull();
		expect(recordOf(holder)?.lazy ?? null).toBeNull();

		const doodad = new Doodad();
		doodad.quality = 5;
		holder.held = doodad;
		expect(holder.score).toBe(27);
		expect(recordOf(holder)!.inputs!.size).toBe(1);
		doodad.quality = 7;
		expect(holder.score).toBe(29);
		holder.held = null;
		expect(holder.score).toBe(22);
		expect(recordOf(holder)!.inputs!.size).toBe(0);
		mod.dispose();
	});

	it("every key of a class with more forwarded keys than memo bits picks and unpicks the same", () => {
		const mod = Owner();
		const keys = Array.from({ length: 34 }, (_, index) => `k${index}`);
		const Source = F.define(Owner, `OwnSource${serial++}`, { state: Object.fromEntries(keys.map(key => [key, 1])) }) as any;
		const Wide = F.define(Owner, `OwnWide${serial++}`, { state: { source: null as Slots | null, ...Object.fromEntries(keys.map(key => [key, 0])) } }) as any;
		for (const key of keys) {
			Wide.forward[key](mod, (host: Slots) => ({ source: host.$source }), (_host: Slots, { source }: { source: Slots | null }) => source?.[`$${key}`]);
		}
		const host = new Wide();
		const source = new Source();
		expect(keys.map(key => host[key])).toEqual(keys.map(() => 0));

		host.source = source;
		expect(keys.map(key => host[key])).toEqual(keys.map(() => 1));
		expect(keys.every(key => F.isForwarded(host, key))).toBe(true);

		host.source = null;
		expect(keys.map(key => host[key])).toEqual(keys.map(() => 0));
		expect(keys.some(key => F.isForwarded(host, key))).toBe(false);
		mod.dispose();
	});
});

describe("Fields: picks first made inside an input selection", () => {
	for (const closures of [false, true]) {
		it(`a forward field read first by a compose input hears writes to the field it forwards over (closure accessors ${closures})`, () => {
			const mod = Owner();
			const none = State(mod, 0);
			const Concern = F.define(Owner, `FwdConcern${serial++}`, { state: { bonus: 0 } }) as any;
			accessorMode.closures = closures;
			let Human: any;
			try {
				Human = F.define(Owner, `FwdHuman${serial++}`, {
					derived: { strength: { get: () => 10 } },
					forward: { bonus: (self: Slots) => self.$concern.$forward(self, (concern: Slots | null) => concern?.$bonus ?? none) },
					state: { concern: null as Slots | null },
				});
			} finally {
				accessorMode.closures = false;
			}
			Human.compose.strength(mod, (human: Slots) => human.$bonus, (_human: Slots, strength: number, bonus: number) => strength + bonus);
			const human = new Human();
			expect(human.strength).toBe(10);

			const raft = new Concern();
			raft.bonus = 5;
			human.concern = raft;
			expect(human.strength).toBe(15);
			raft.bonus = 7;
			expect(human.strength).toBe(17);
			mod.dispose();
		});
	}

	it("a class forward contributor picked first inside an input selection hears writes to the field its pick is built over", () => {
		const mod = Owner();
		const none = State(mod, 0);
		const Doodad = makeDoodad();
		const Holder = F.define(Owner, `FwdPickedInSelection${serial++}`, {
			derived: { total: { get: () => 0 } },
			state: { held: null as Slots | null, quality: 0 },
		}) as any;
		Holder.forward.quality(mod, (holder: Slots) => holder.$held.$forward(holder, (held: Slots | null) => held?.$quality ?? none));
		Holder.compose.total(mod, (holder: Slots) => (void holder.quality, holder.$quality), (_holder: Slots, total: number, quality: number) => total + quality);
		const holder = new Holder();
		expect(holder.total).toBe(0);
		// Learning the own `$quality` read recomputes every derived once, which would hide a missed write.
		expect(holder.total).toBe(0);

		const doodad = new Doodad();
		doodad.quality = 5;
		holder.held = doodad;
		expect(holder.total).toBe(5);
		mod.dispose();
	});

	it("a compose input selecting a state built over an own `$x` hears writes to that field", () => {
		const mod = Owner();
		const Human = F.define(Owner, `FwdBuiltInput${serial++}`, { derived: { strength: { get: () => 10 } }, state: { bonus: 0 } }) as any;
		Human.compose.strength(mod, (human: Slots) => human.$bonus.$map(human, (bonus: number) => bonus * 2), (_human: Slots, strength: number, bonus: number) => strength + bonus);
		const human = new Human();
		expect(human.strength).toBe(10);

		human.bonus = 5;
		expect(human.strength).toBe(20);
		mod.dispose();
	});

	it("a state memoized while built over an own `$x` inside a selection hears writes once subscribed elsewhere", () => {
		const mod = Owner();
		const owner = Owner();
		const Human = F.define(Owner, `FwdMemoInput${serial++}`, { derived: { strength: { get: () => 10 } }, state: { bonus: 0 } }) as any;
		const doubled = new WeakMap<object, State.Readonly<number>>();
		const doubledOf = (human: Slots) => {
			let state = doubled.get(human);
			if (state === undefined) {
				doubled.set(human, state = human.$bonus.$map(human, (bonus: number) => bonus * 2) as State.Readonly<number>);
			}
			return state;
		};
		Human.compose.strength(mod, doubledOf, (_human: Slots, strength: number, bonus: number) => strength + bonus);
		const human = new Human();
		expect(human.strength).toBe(10);

		const heard: number[] = [];
		doubledOf(human).subscribe(owner, value => heard.push(value));
		human.bonus = 5;
		LazyState.flush();
		expect(heard).toEqual([10]);
		expect(human.strength).toBe(20);
		owner.dispose();
		mod.dispose();
	});
});

describe("Fields: class forwards, closure accessors", () => {
	it("forwards the same under closure accessors", () => {
		accessorMode.closures = true;
		try {
			const { Holder, mod } = heldHolder();
			const Doodad = makeDoodad();
			const holder = new Holder();
			const doodad = new Doodad();
			const owner = Owner();
			const heard: number[] = [];
			holder.quality = 3;
			holder.$quality.subscribe(owner, (value: number) => heard.push(value));

			holder.held = doodad;
			expect(holder.quality).toBe(1);
			holder.quality = 4;
			expect(doodad.quality).toBe(4);
			LazyState.flush();
			expect(heard).toEqual([4]);
			expect(F.isForwarded(holder, "quality")).toBe(true);
			holder.held = null;
			expect(holder.quality).toBe(3);
			owner.dispose();
			mod.dispose();
		} finally {
			accessorMode.closures = false;
		}
	});
});

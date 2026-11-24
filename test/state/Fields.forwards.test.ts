/* eslint-disable */
import { afterEach, describe, expect, it } from "vitest";
import { accessorMode, Fields } from "../../src/state/Fields";
import { LazyState } from "../../src/state/LazyState";
import forwardExtension from "../../src/state/extensions/forwardExtension";
import { Owner, State } from "../../src/state/State";
import { flushNextTickChecks } from "../../src/utility/nextTickCheck";

forwardExtension();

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
	it("throws for a select returning a non-state", () => {
		const mod = Owner();
		const Holder = F.define(Owner, `FwdThrown${serial++}`, { state: { quality: 1 } }) as any;
		Holder.forward.quality(mod, () => 5 as any);
		expect(() => new Holder().quality).toThrow(TypeError);
		mod.dispose();
	});

	it("throws for a reactive pick whose host isn't an Owner", () => {
		const mod = Owner();
		const shared = State(mod, 1);
		const Plain = F.define(class {}, `FwdPlain${serial++}`, { state: { quality: 1 } }) as any;
		Plain.forward.quality(mod, () => shared, (_host: unknown, value: number) => State(mod, value));

		expect(() => new Plain().quality).toThrow(/must be an Owner/);
		mod.dispose();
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

	it("writing through a readonly pick throws, like State.forward", () => {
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
		expect(() => { holder.quality = 1; }).toThrow(/readonly/);
		mod.dispose();
	});

	it("picking the field's own state throws a TypeError instead of recursing", () => {
		const mod = Owner();
		const Holder = makeHolder();
		Holder.forward.quality(mod, (holder: Slots) => holder.$quality);
		expect(() => new Holder().quality).toThrow(TypeError);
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
				bonus: (self: Slots) => self.$doubled.forward(self, () => self.$own),
				slots: (self: Slots) => self.$standing.forward(self, () => self.$own),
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

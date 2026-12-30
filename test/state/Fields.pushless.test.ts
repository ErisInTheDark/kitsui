/* eslint-disable */
import { afterEach, describe, expect, it } from "vitest";
import { accessorMode, Fields } from "../../src/state/Fields";
import { recordOf } from "../../src/state/field-host";
import { LazyState } from "../../src/state/LazyState";
import forwardExtension from "../../src/state/extensions/forwardExtension";
import mappingExtension from "../../src/state/extensions/mappingExtension";
import { Owner } from "../../src/state/State";
import { captureReported } from "../utility/captureReported";

forwardExtension();
mappingExtension();

type Slots = Record<string, any>;

let serial = 0;
let computes = 0;

afterEach(() => {
	LazyState.flush();
});

const computesDuring = (run: () => unknown) => {
	const before = computes;
	run();
	return computes - before;
};

describe.each([false, true])("Fields: derived reading a derived with checks (closures %s)", closures => {
	const define = (declaration: Fields.Declaration): any => {
		accessorMode.closures = closures;
		try {
			return Fields.define(Owner, `Pushless${serial++}`, declaration);
		} finally {
			accessorMode.closures = false;
		}
	};

	/** `base` reads a plain object nothing watches; `attack` and `doubled` only list it in `reads`. */
	const makeItem = () => {
		const Item = define({
			derived: {
				attack: { reads: ["quality", "base"], get: (self: Slots) => (computes++, self.base * self.quality) },
				base: {
					checks: { "this.description.attack": (self: Slots) => self.description.attack },
					get: (self: Slots) => self.description.attack,
				},
				doubled: { reads: ["attack"], get: (self: Slots) => self.attack * 2 },
				preservation: { get: (self: Slots) => self.description.preservation, volatile: true },
				kept: { reads: ["preservation"], get: (self: Slots) => self.preservation > 1 },
			},
			state: { quality: 1 },
		});
		const item = new Item();
		item.description = { attack: 3, preservation: 1 };
		return item;
	};

	it("sees a change only the read derived's check sees", () => {
		const item = makeItem();
		expect(item.attack).toBe(3);
		item.description.attack = 5;
		expect(item.attack).toBe(5);
		expect(computesDuring(() => item.attack)).toBe(0);
	});

	it("reaches through derived reading derived", () => {
		const item = makeItem();
		expect(item.doubled).toBe(6);
		item.description.attack = 5;
		expect(item.doubled).toBe(10);
	});

	it("sees a volatile read change", () => {
		const item = makeItem();
		expect(item.kept).toBe(false);
		item.description.preservation = 2;
		expect(item.kept).toBe(true);
	});

	it("caches while nothing changed", () => {
		const item = makeItem();
		void item.attack;
		expect(computesDuring(() => {
			for (let index = 0; index < 10; index++) {
				void item.attack;
			}
		})).toBe(0);
	});

	it("a compose input selecting another host's checked derived sees a change only the check sees", () => {
		const item = makeItem();
		const Reader = define({ derived: { total: { get: () => 0 } } });
		const mod = Owner();
		Reader.compose.total(mod, (reader: Slots) => reader.item.$base, (_reader: Slots, total: number, base: number) => total + base);
		const reader = new Reader();
		reader.item = item;
		try {
			expect(reader.total).toBe(3);
			item.description.attack = 5;
			expect(reader.total).toBe(5);
		} finally {
			mod.dispose();
		}
	});

	it("a watched reader hears at the next flush", () => {
		const item = makeItem();
		const owner = Owner();
		const heard: number[] = [];
		item.$doubled.subscribe(owner, (value: number) => heard.push(value));
		item.description.attack = 4;
		LazyState.flush();
		expect(heard).toEqual([8]);
		owner.dispose();
	});
});

describe("Fields: a watched volatile derived returning a new unequal value each compute", () => {
	/** Lets queued flushes run: a flush that keeps scheduling the next one runs on every turn. */
	const settle = async () => {
		for (let turn = 0; turn < 200; turn++) {
			await Promise.resolve();
		}
	};

	const makeHuman = () => {
		const Human = Fields.define(Owner, `FreshHuman${serial++}`, {
			derived: { bonuses: { get: (self: Slots) => new Map([["strength", self.base]]), volatile: true } },
			state: { base: 1 },
		}) as any;
		return new Human();
	};

	/** Subscribes through `watch`, stopping after enough deliveries to show a loop. */
	const hearAfterWrite = async (watch: (owner: Owner, heard: () => void) => void, write: () => void) => {
		const owner = Owner();
		let heard = 0;
		watch(owner, () => {
			if (++heard >= 20) {
				owner.dispose();
			}
		});
		await settle();
		const before = heard;
		write();
		await settle();
		owner.dispose();
		// A loop may have stopped itself before the write.
		return heard >= 20 ? heard : heard - before;
	};

	it("is heard once per write by a subscriber", async () => {
		const human = makeHuman();
		expect(await hearAfterWrite((owner, heard) => human.$bonuses.subscribe(owner, heard), () => human.base = 2)).toBe(1);
	});

	it("is heard once per write through a map", async () => {
		const human = makeHuman();
		const watch = (owner: Owner, heard: () => void) => human.$bonuses.$map(owner, (bonuses: Map<string, number>) => [...bonuses.values()]).subscribe(owner, heard);
		expect(await hearAfterWrite(watch, () => human.base = 2)).toBe(1);
	});

	it("is heard once per write by a subscriber reading it back", async () => {
		const human = makeHuman();
		const watch = (owner: Owner, heard: () => void) => human.$bonuses.subscribe(owner, () => {
			heard();
			void human.bonuses;
		});
		expect(await hearAfterWrite(watch, () => human.base = 2)).toBe(1);
	});

	it("is heard once per write behind a forward", async () => {
		const Item = Fields.define(Owner, `FreshItem${serial++}`, {
			derived: { effect: { get: (self: Slots) => ({ amount: self.amount }), volatile: true } },
			state: { amount: 1 },
		}) as any;
		const Holder = Fields.define(Owner, `FreshHolder${serial++}`, {
			derived: { effects: { reads: ["picked"], get: (self: Slots) => [...self.picked] } },
			forward: { picked: (self: Slots) => self.$items.$forward(self, (items: Slots[]) => items.map(item => item.$effect)) },
			state: { items: [] as Slots[] },
		}) as any;
		const holder = new Holder();
		const item = new Item();
		holder.items = [item];
		expect(await hearAfterWrite((owner, heard) => holder.$effects.subscribe(owner, heard), () => item.amount = 2)).toBe(1);
	});
});

describe("Fields: flushes that keep scheduling each other", () => {
	it("are reported, naming the watched field that keeps changing and the volatile derived behind it", () => {
		const itemName = `LivelockItem${serial++}`;
		const humanName = `LivelockHuman${serial++}`;
		const Item = Fields.define(Owner, itemName, {
			derived: { effect: { get: () => ({ amount: 1 }), volatile: true } },
		}) as any;
		const Human = Fields.define(Owner, humanName, {
			derived: { effects: { reads: ["picked"], get: (self: Slots) => [...self.picked] } },
			forward: { picked: (self: Slots) => self.$items.$forward(self, (items: Slots[]) => items.map(item => item.$effect)) },
			state: { heard: 0, items: [] as Slots[] },
		}) as any;
		const human = new Human();
		human.items = [new Item()];
		const owner = Owner();
		// Each new value is heard as a change, and the write it causes asks for the next flush.
		human.$effects.subscribe(owner, () => human.heard++);

		const capture = captureReported();
		try {
			for (let flushes = 0; flushes < 5000 && capture.errors.length === 0; flushes++) {
				LazyState.flush();
			}
			owner.dispose();
			expect(capture.messages()).toEqual([expect.stringMatching(new RegExp(`${humanName}\\.effects.*${itemName}\\.effect\\b`, "s"))]);
		} finally {
			owner.dispose();
			capture.restore();
		}
	});
});

describe("Fields: a disposed host's pull links", () => {
	const makeReader = () => {
		const Item = Fields.define(Owner, `DisposedPulledItem${serial++}`, {
			derived: {
				base: {
					checks: { "this.description.attack": (self: Slots) => self.description.attack },
					get: (self: Slots) => self.description.attack,
				},
			},
		}) as any;
		const Reader = Fields.define(Owner, `DisposedPullingReader${serial++}`, { derived: { total: { get: () => 0 } } }) as any;
		const mod = Owner();
		Reader.compose.total(mod, (reader: Slots) => reader.item.$base, (_reader: Slots, total: number, base: number) => total + base);
		const item = new Item();
		item.description = { attack: 3 };
		const reader = new Reader();
		reader.item = item;
		expect(reader.total).toBe(3);
		expect(recordOf(reader)?.links?.all.length).toBe(1);
		return { item, reader, mod };
	};

	it("are gone when the host is disposed first", () => {
		const { item, reader, mod } = makeReader();
		reader.dispose();
		item.dispose();
		expect(recordOf(reader)?.links?.all.length ?? 0).toBe(0);
		mod.dispose();
	});

	it("are gone when the input's source was disposed first", () => {
		const { item, reader, mod } = makeReader();
		item.dispose();
		reader.dispose();
		expect(recordOf(reader)?.links?.all.length ?? 0).toBe(0);
		mod.dispose();
	});
});

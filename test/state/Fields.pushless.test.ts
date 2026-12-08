/* eslint-disable */
import { afterEach, describe, expect, it } from "vitest";
import { accessorMode, Fields } from "../../src/state/Fields";
import { LazyState } from "../../src/state/LazyState";
import { Owner } from "../../src/state/State";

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

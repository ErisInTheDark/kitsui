/* eslint-disable */
import { describe, expect, it } from "vitest";
import { accessorMode, Fields } from "../../src/state/Fields";
import "../../src/state/LazyState";
import { Owner } from "../../src/state/State";
import { reportedBy } from "../utility/captureReported";

type Slots = Record<string, any>;
type Write = [host: Slots, value: unknown, previous: unknown];

let serial = 0;

describe.each([false, true])("Fields: class-wide write listeners (closures %s)", closures => {
	const define = (Base: any, declaration: Fields.Declaration): any => {
		accessorMode.closures = closures;
		try {
			return Fields.define(Base, `Writes${serial++}`, declaration);
		} finally {
			accessorMode.closures = false;
		}
	};

	const makeItem = () => define(Owner, {
		state: { durability: 10, quality: 1 },
		derived: { worn: { reads: ["durability"], get: (item: Slots) => item.durability < 5 } },
	});

	const record = (writes: Write[]) => (host: Slots, value: unknown, previous: unknown) => void writes.push([host, value, previous]);

	it("hears each changing write inside it, with the new and previous values, after derived values are marked", () => {
		const Item = makeItem();
		const owner = Owner();
		const writes: Write[] = [];
		const wornDuring: boolean[] = [];
		Item.written.durability(owner, (item: Slots, value: unknown, previous: unknown) => {
			writes.push([item, value, previous]);
			wornDuring.push(item.worn);
		});
		const item = new Item();

		item.durability = 3;
		expect(writes).toEqual([[item, 3, 10]]);
		expect(wornDuring).toEqual([true]);

		item.durability = 3;
		item.quality = 2;
		expect(writes).toHaveLength(1);
		owner.dispose();
	});

	it("hears writes made through the field's $x", () => {
		const Item = makeItem();
		const owner = Owner();
		const writes: Write[] = [];
		Item.written.durability(owner, record(writes));
		const item = new Item();

		item.$durability.set(7);
		expect(writes).toEqual([[item, 7, 10]]);
		owner.dispose();
	});

	it("hears subclass instances, including plain subclasses defined later, concrete class first", () => {
		const Item = makeItem();
		const Sword = define(Item, { state: { sharpness: 1 } });
		const owner = Owner();
		const heard: string[] = [];
		Item.written.durability(owner, () => heard.push("item"));
		Sword.written.durability(owner, () => heard.push("sword"));
		class Rusty extends Sword { }

		new Item().durability = 1;
		expect(heard).toEqual(["item"]);

		heard.length = 0;
		new Sword().durability = 1;
		expect(heard).toEqual(["sword", "item"]);

		heard.length = 0;
		new Rusty().durability = 1;
		expect(heard).toEqual(["sword", "item"]);
		owner.dispose();
	});

	it("keeps a listener on a plain subclass to that subclass", () => {
		const Item = makeItem();
		class Plain extends Item { }
		const owner = Owner();
		const writes: Write[] = [];
		(Plain as any).written.durability(owner, record(writes));
		const plain = new Plain();

		new Item().durability = 1;
		plain.durability = 2;
		expect(writes).toEqual([[plain, 2, 10]]);
		owner.dispose();
	});

	const heldSetup = () => {
		const Doodad = define(Owner, { state: { quality: 1 } });
		const Holder = define(Owner, { state: { held: null as Slots | null, quality: 0 } });
		const owner = Owner();
		const holderWrites: Write[] = [];
		const doodadWrites: Write[] = [];
		Holder.forward.quality(owner, (holder: Slots) => holder.$held, (_holder: Slots, held: Slots | null) => held?.$quality);
		Holder.written.quality(owner, record(holderWrites));
		Doodad.written.quality(owner, record(doodadWrites));
		const holder = new Holder();
		const doodad = new Doodad();
		holder.held = doodad;
		return { doodad, doodadWrites, holder, holderWrites, owner };
	};

	it("fires both the forwarding host and the picked state's host for a write through the field", () => {
		const { doodad, doodadWrites, holder, holderWrites, owner } = heldSetup();

		holder.quality = 4;
		expect(doodadWrites).toEqual([[doodad, 4, 1]]);
		expect(holderWrites).toEqual([[holder, 4, 1]]);
		owner.dispose();
	});

	it("fires the forwarding host for a write straight to the picked state, once it has read the field", () => {
		const { doodad, holder, holderWrites, owner } = heldSetup();

		doodad.quality = 2;
		expect(holderWrites).toEqual([]);

		expect(holder.quality).toBe(2);
		doodad.quality = 3;
		expect(holderWrites).toEqual([[holder, 3, 2]]);
		owner.dispose();
	});

	it("starts a forwarding host from its current value when listeners arrive after it picked", () => {
		const Doodad = define(Owner, { state: { quality: 1 } });
		const Holder = define(Owner, { state: { held: null as Slots | null, quality: 0 } });
		const owner = Owner();
		const holderWrites: Write[] = [];
		Holder.forward.quality(owner, (holder: Slots) => holder.$held, (_holder: Slots, held: Slots | null) => held?.$quality);
		const holder = new Holder();
		const doodad = new Doodad();
		holder.held = doodad;
		expect(holder.quality).toBe(1);
		doodad.quality = 6;

		Holder.written.quality(owner, record(holderWrites));
		doodad.quality = 7;
		expect(holderWrites).toEqual([[holder, 7, 6]]);
		owner.dispose();
	});

	it("doesn't fire for picking another state, and fires the own value again once nothing is picked", () => {
		const { holder, holderWrites, owner } = heldSetup();
		expect(holder.quality).toBe(1);

		holder.held = null;
		expect(holder.quality).toBe(0);
		expect(holderWrites).toEqual([]);

		holder.quality = 5;
		expect(holderWrites).toEqual([[holder, 5, 0]]);
		owner.dispose();
	});

	it("stops when the owner cleans up, and a null owner lasts as long as the class", () => {
		const Item = makeItem();
		const owner = Owner();
		const owned: Write[] = [];
		const lasting: Write[] = [];
		Item.written.durability(owner, record(owned));
		Item.written.durability(null, record(lasting));
		const item = new Item();

		owner.dispose();
		item.durability = 2;
		expect(owned).toEqual([]);
		expect(lasting).toEqual([[item, 2, 10]]);
	});

	it("reports a throwing listener while the rest still hear and the write completes", () => {
		const Item = makeItem();
		const owner = Owner();
		const writes: Write[] = [];
		Item.written.durability(owner, () => {
			throw new Error("listener failed");
		});
		Item.written.durability(owner, record(writes));
		const item = new Item();

		expect(reportedBy(() => item.durability = 4)).toHaveLength(1);
		expect(item.durability).toBe(4);
		expect(writes).toEqual([[item, 4, 10]]);
		owner.dispose();
	});

	it("lets a listener write other fields, whose listeners hear in turn", () => {
		const Item = makeItem();
		const owner = Owner();
		const qualities: Write[] = [];
		Item.written.durability(owner, (item: Slots, value: unknown) => {
			item.quality = value === 0 ? 0 : 1;
		});
		Item.written.quality(owner, record(qualities));
		const item = new Item();

		item.durability = 0;
		expect(qualities).toEqual([[item, 0, 1]]);
		owner.dispose();
	});
});

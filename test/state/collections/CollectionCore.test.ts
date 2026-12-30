import { afterEach, describe, expect, it } from "vitest";
import collectionExtension from "../../../src/state/extensions/collectionExtension";
import { Owner, State } from "../../../src/state/State";
import { reportedMessages } from "../../utility/captureReported";

collectionExtension();

const owners: Owner[] = [];

function owner (): Owner {
	const created = Owner();
	owners.push(created);
	return created;
}

afterEach(() => {
	for (const created of owners.splice(0)) {
		created.dispose();
	}
});

/** Every value an immediate listener of `state` hears. */
function heard<T> (lifetime: Owner, state: State.Readonly<T>): T[] {
	const values: T[] = [];
	state.subscribeImmediate(lifetime, value => void values.push(value));
	return values;
}

describe("$compute", () => {
	it("works out a value once per change while listened to, even for a change of several records", () => {
		const lifetime = owner();
		const list = State.List(lifetime, ["a", "b", "c"]);
		let runs = 0;
		const $joined = list.$compute(items => (runs++, items.toArray().join("")));
		const values = heard(lifetime, $joined);
		runs = 0;

		list.move(0, 2);
		expect(values).toEqual(["bca"]);
		expect(runs).toBe(1);

		expect($joined.value).toBe("bca");
		expect(runs).toBe(1);
	});

	it("works out a value on read only after a change while nobody listens", () => {
		const list = State.List(owner(), [1, 2]);
		let runs = 0;
		const $sum = list.$compute(items => (runs++, items.toArray().reduce((total, item) => total + item, 0)));

		expect($sum.value).toBe(3);
		expect($sum.value).toBe(3);
		expect(runs).toBe(1);

		list.push(3);
		list.push(4);
		expect(runs).toBe(1);
		expect($sum.value).toBe(10);
		expect(runs).toBe(2);
	});

	it("follows item States through a view, but not ones read inside it", () => {
		const lifetime = owner();
		const first = State(lifetime, "a");
		const second = State(lifetime, "b");
		const list = State.List(lifetime, [first, second]);
		const $viaView = list.$map(item => item).$compute(items => items.toArray().join(""));
		const $inside = list.$compute(items => items.toArray().map(item => item.value).join(""));
		const viaView = heard(lifetime, $viaView);
		const inside = heard(lifetime, $inside);

		second.set("z");
		expect(viaView).toEqual(["az"]);
		expect(inside).toEqual([]);
	});

	it("keeps listeners quiet when equals says the value is the same", () => {
		const lifetime = owner();
		const list = State.List(lifetime, [3, 1, 2]);
		const sameItems = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((item, index) => item === b[index]);
		const $sorted = list.$compute(items => items.toArray().sort(), sameItems);
		const values = heard(lifetime, $sorted);

		list.move(0, 2);
		expect(values).toEqual([]);

		list.push(0);
		expect(values).toEqual([[0, 1, 2, 3]]);
	});

	it("hears a map's value-only changes, which $size does not", () => {
		const lifetime = owner();
		const stats = State.Map<string, number>(lifetime, [["strength", 1]]);
		const values = heard(lifetime, stats.$compute(map => map.get("strength") ?? null));

		stats.set("strength", 5);
		expect(values).toEqual([5]);
	});

	it("gives each call its own State", () => {
		const list = State.List(owner(), [1]);
		const lifetime = owner();
		const $first = list.$compute(items => items.length);
		const $second = list.$compute(items => items.length * 10);
		heard(lifetime, $first);
		heard(lifetime, $second);

		expect($first).not.toBe($second);
		expect($second.value).toBe(10);
	});

	it("reports a missing function and gives a State that is always null", () => {
		const list = State.List(owner(), [1]);
		let $broken: State.Readonly<unknown> | undefined;
		const messages = reportedMessages(() => {
			$broken = list.$compute(undefined as unknown as () => number);
		});

		expect(messages).toEqual(["$compute needs a function."]);
		expect($broken?.value).toBeNull();
	});
});

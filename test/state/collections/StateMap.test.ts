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

function heard<T> (lifetime: Owner, state: State.Readonly<T>): T[] {
	const values: T[] = [];
	state.subscribeImmediate(lifetime, value => void values.push(value));
	return values;
}

describe("StateMap", () => {
	it("reads and changes like a map", () => {
		const map = State.Map(owner(), [["a", 1]]);
		map.set("b", 2).set("a", 3);
		expect(map.delete("b")).toBe(true);
		expect(map.delete("missing")).toBe(false);
		expect([[...map], map.size, map.get("a"), map.has("b"), [...map.keys()], [...map.values()]]).toEqual([[["a", 3]], 1, 3, false, ["a"], [3]]);
		map.replace([["z", 0]]);
		expect([...map.entries()]).toEqual([["z", 0]]);
		map.clear();
		expect(map.size).toBe(0);
	});

	it("$get hears only its own key, and reads null when absent", () => {
		const lifetime = owner();
		const map = State.Map<string, number>(lifetime, [["strength", 3]]);
		const strength = heard(lifetime, map.$get("strength"));
		const dexterity = map.$get("dexterity");
		const dexterityHeard = heard(lifetime, dexterity);
		map.set("wisdom", 1);
		map.set("strength", 5);
		map.set("dexterity", 2);
		map.delete("strength");
		expect([strength, dexterityHeard, dexterity.value]).toEqual([[5, null], [2], 2]);
	});

	it("$has and $size never hear a value-only change", () => {
		const lifetime = owner();
		const map = State.Map(lifetime, [["a", 1]]);
		const has = heard(lifetime, map.$has("a"));
		const sizes = heard(lifetime, map.$size);
		map.set("a", 2);
		map.set("b", 1);
		map.delete("a");
		expect([has, sizes]).toEqual([[false], [2, 1]]);
	});

	it("a clear or replace reaches every key", () => {
		const lifetime = owner();
		const map = State.Map(lifetime, [["a", 1], ["b", 2]]);
		const a = heard(lifetime, map.$get("a"));
		const b = heard(lifetime, map.$get("b"));
		map.replace([["a", 1], ["b", 3]]);
		map.clear();
		expect([a, b]).toEqual([[null], [3, null]]);
	});

	it("its change count hears value-only changes too", () => {
		const lifetime = owner();
		const map = State.Map(lifetime, [["a", 1]]);
		const changes = heard(lifetime, map._changed);
		map.set("a", 2);
		map.set("a", 2);
		map.replace([["a", 2]]);
		expect(changes).toHaveLength(1);
	});

	it("$get is exact on read with nothing listening", () => {
		const map = State.Map<string, number>(owner());
		const a = map.$get("a");
		map.set("a", 1);
		expect(a.value).toBe(1);
		map.delete("a");
		expect(a.value).toBeNull();
	});

	it("reports and skips writes after disposal", () => {
		const map = State.Map(owner(), [["a", 1]]);
		map.dispose();
		expect(reportedMessages(() => map.set("a", 2).clear())).toEqual(["Disposed collections cannot be modified."]);
		expect(map.get("a")).toBe(1);
	});
});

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

describe("StateSet", () => {
	it("reads and changes like a set, in insertion order", () => {
		const set = State.Set(owner(), ["a", "b"]);
		set.add("c").add("a");
		expect(set.delete("b")).toBe(true);
		expect(set.delete("missing")).toBe(false);
		expect([[...set], set.size, set.length, set.at(1), set.at(-1), set.indexOf("c"), set.has("a")]).toEqual([["a", "c"], 2, 2, "c", "c", 1, true]);
		set.replace(["z"]);
		expect([...set]).toEqual(["z"]);
		set.clear();
		expect(set.size).toBe(0);
	});

	it("$has hears only its own item", () => {
		const lifetime = owner();
		const set = State.Set(lifetime, ["a"]);
		const hasA = heard(lifetime, set.$has("a"));
		const hasB = heard(lifetime, set.$has("b"));
		set.add("c");
		set.delete("c");
		set.add("b");
		set.delete("a");
		expect([hasA, hasB]).toEqual([[false], [true]]);
	});

	it("$has hears a clear or replace", () => {
		const lifetime = owner();
		const set = State.Set(lifetime, ["a", "b"]);
		const hasA = heard(lifetime, set.$has("a"));
		set.replace(["b", "c"]);
		set.replace(["a"]);
		set.clear();
		expect(hasA).toEqual([false, true, false]);
	});

	it("$size hears items coming and going, not adding one already there", () => {
		const lifetime = owner();
		const set = State.Set(lifetime, ["a"]);
		const sizes = heard(lifetime, set.$size);
		set.add("a");
		set.add("b");
		set.delete("missing");
		set.delete("a");
		expect(sizes).toEqual([2, 1]);
	});

	it("$at sees deletes before its index shift it", () => {
		const lifetime = owner();
		const set = State.Set(lifetime, ["a", "b", "c"]);
		const second = heard(lifetime, set.$at(1));
		set.delete("a");
		set.delete("c");
		expect(second).toEqual(["c", null]);
	});

	it("treats NaN as one item, as Set does", () => {
		const lifetime = owner();
		const set = State.Set(lifetime, [Number.NaN]);
		const first = heard(lifetime, set.$at(0));
		expect([set.includes(Number.NaN), set.indexOf(Number.NaN)]).toEqual([true, 0]);
		expect(set.delete(Number.NaN)).toBe(true);
		expect(first).toEqual([null]);
	});

	it("a replace with the same items in the same order is no change", () => {
		const lifetime = owner();
		const set = State.Set(lifetime, ["a", "b"]);
		const changes = heard(lifetime, set._changed);
		set.replace(["a", "b", "a"]);
		set.replace(["b", "a"]);
		expect(changes).toHaveLength(1);
	});

	it("reports and skips writes after disposal", () => {
		const set = State.Set(owner(), ["a"]);
		set.dispose();
		expect(reportedMessages(() => set.add("b").delete("a"))).toEqual(["Disposed collections cannot be modified."]);
		expect([...set]).toEqual(["a"]);
	});
});

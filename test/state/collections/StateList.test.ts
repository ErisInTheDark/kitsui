import { afterEach, describe, expect, it } from "vitest";
import { Collection } from "../../../src/state/collections/Collection";
import { StateList } from "../../../src/state/collections/StateList";
import collectionExtension from "../../../src/state/extensions/collectionExtension";
import { Owner, State } from "../../../src/state/State";
import { captureOrphanCheck } from "../../utility/captureOrphanCheck";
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

async function flush (): Promise<void> {
	const { scheduler } = globalThis as typeof globalThis & { scheduler?: { yield?: () => Promise<unknown> } };
	await (typeof scheduler?.yield === "function" ? scheduler.yield() : Promise.resolve());
}

/** Every value an immediate listener of `state` hears. */
function heard<T> (lifetime: Owner, state: State.Readonly<T>): T[] {
	const values: T[] = [];
	state.subscribeImmediate(lifetime, value => void values.push(value));
	return values;
}

describe("StateList", () => {
	it("reads and changes like an array", () => {
		const list = State.List(owner(), ["a", "b"]);
		expect(list.push("c", "d")).toBe(4);
		expect(list.pop()).toBe("d");
		list.insert(1, "x", "y");
		expect(list.toArray()).toEqual(["a", "x", "y", "b", "c"]);
		expect(list.removeAt(0)).toBe("a");
		expect(list.remove("y")).toBe(true);
		expect(list.remove("missing")).toBe(false);
		list.move(0, 2).set(1, "B");
		expect([...list]).toEqual(["b", "B", "x"]);
		expect([list.length, list.at(-1), list.indexOf("B"), list.includes("c")]).toEqual([3, "x", 1, false]);
		list.replace(["only"]);
		expect(list.toArray()).toEqual(["only"]);
		list.clear();
		expect(list.length).toBe(0);
		expect(list.pop()).toBeUndefined();
	});

	it("copies its first items", () => {
		const items = [1, 2];
		const list = State.List(owner(), items);
		items.push(3);
		expect(list.length).toBe(2);
	});

	it("is a collection, not a State", () => {
		const list = State.List(owner(), [1]);
		expect(list).toBeInstanceOf(Collection);
		expect("value" in list).toBe(false);
		expect("subscribe" in list).toBe(false);
	});

	it("$length and $at are exact on read with nothing listening", () => {
		const list = State.List(owner(), ["a"]);
		const length = list.$length;
		const first = list.$at(0);
		const second = list.$at(1);
		list.push("b");
		list.insert(0, "z");
		expect([length.value, first.value, second.value]).toEqual([3, "z", "a"]);
	});

	it("$at is whatever sits at its index, hearing shifts from changes before it", () => {
		const lifetime = owner();
		const list = State.List(lifetime, ["a", "b", "c"]);
		const atOne = heard(lifetime, list.$at(1));
		const atTwo = heard(lifetime, list.$at(2));
		list.insert(0, "z");
		expect([atOne, atTwo]).toEqual([["a"], ["b"]]);
		list.set(2, "B");
		expect(atTwo).toEqual(["b", "B"]);
		list.move(0, 3);
		expect([list.toArray(), atOne, atTwo]).toEqual([["a", "B", "c", "z"], ["a", "B"], ["b", "B", "c"]]);
		list.removeAt(3);
		list.pop();
		expect(atTwo).toEqual(["b", "B", "c", null]);
	});

	it("a change past an index never reaches its $at", () => {
		const lifetime = owner();
		const list = State.List(lifetime, ["a", "b"]);
		const first = heard(lifetime, list.$at(0));
		list.push("c");
		list.set(1, "B");
		list.removeAt(2);
		expect(first).toEqual([]);
	});

	it("$length hears inserts and removes, not replacements", () => {
		const lifetime = owner();
		const list = State.List(lifetime, ["a"]);
		const lengths = heard(lifetime, list.$length);
		list.set(0, "b");
		list.move(0, 0);
		list.push("c");
		list.move(0, 1);
		list.clear();
		expect(lengths).toEqual([2, 0]);
	});

	it("a change that leaves the list as it was is no change", () => {
		const lifetime = owner();
		const list = State.List(lifetime, ["a", "b"]);
		const changes = heard(lifetime, list._changed);
		list.set(0, "a");
		list.replace(["a", "b"]);
		list.move(1, 1);
		list.remove("missing");
		State.List(lifetime).clear();
		expect(changes).toEqual([]);
	});

	it("queued listeners hear once per flush, with the final value", async () => {
		const lifetime = owner();
		const list = State.List(lifetime, [1]);
		const lengths: number[] = [];
		list.$length.subscribe(lifetime, length => void lengths.push(length));
		list.push(2);
		list.push(3);
		list.pop();
		await flush();
		expect(lengths).toEqual([2]);
	});

	it("gives the same $ State for an index while it's linked, and forgets it after", () => {
		const lifetime = owner();
		const list = State.List(lifetime, ["a"]);
		const first = list.$at(0);
		expect(list.$at(0)).not.toBe(first);
		const stop = first.subscribeImmediate(lifetime, () => { });
		expect(list.$at(0)).toBe(first);
		expect(list.$length).not.toBe(list.$at(0));
		stop();
		expect(list.$at(0)).not.toBe(first);
	});

	it("a $ State listener's owner never becomes its owner, so other listeners keep hearing after it goes", () => {
		const lifetime = owner();
		const list = State.List(lifetime, ["a"]);
		const length = list.$length;
		const brief = Owner();
		length.subscribeImmediate(brief, () => { });
		const lengths = heard(lifetime, length);
		brief.dispose();
		list.push("b");
		expect([length.disposed, lengths]).toEqual([false, [2]]);
	});

	it("$ States need no owner", () => {
		const capture = captureOrphanCheck();
		try {
			const list = State.List(owner(), ["a"]);
			void list.$length;
			void list.$at(0);
			expect(capture.orphanError()).toBeUndefined();
		} finally {
			capture.restore();
		}
	});

	it("$ States are read-only", () => {
		const list = State.List(owner(), ["a"]);
		const length = list.$length as State<number>;
		expect(length.isMutable()).toBe(false);
		expect(reportedMessages(() => length.set(5))).toEqual(["Collection aspects are read-only; change the collection instead."]);
		expect(length.value).toBe(1);
	});

	it("disposes with its owner, disposing its linked $ States, and keeps reading as it was", () => {
		const lifetime = Owner();
		const list = State.List(lifetime, ["a"]);
		const length = list.$length;
		length.subscribeImmediate(lifetime, () => { });
		lifetime.dispose();
		expect([list.disposed, length.disposed, list.toArray()]).toEqual([true, true, ["a"]]);
	});

	it("reports and skips writes after disposal", () => {
		const list = State.List(owner(), ["a"]);
		list.dispose();
		expect(reportedMessages(() => {
			list.push("b");
			list.set(0, "z");
			list.clear();
		})).toEqual(["Disposed collections cannot be modified."]);
		expect(list.toArray()).toEqual(["a"]);
	});

	it("reports and skips out-of-range indexes", () => {
		const list = State.List(owner(), ["a"]);
		expect(reportedMessages(() => {
			list.insert(2, "x");
			list.removeAt(1);
			list.set(-1, "x");
			list.move(0, 1);
			list.insert(0.5, "x");
		})).toHaveLength(5);
		expect(list.toArray()).toEqual(["a"]);
		expect(reportedMessages(() => expect(list.$at(-1).value).toBeNull())).toHaveLength(1);
	});

	it("reports a missing owner and stands in disposed", () => {
		let list: StateList<number> | undefined;
		expect(reportedMessages(() => list = State.List(null as never))).toEqual(["Collections require an Owner."]);
		expect(list!.disposed).toBe(true);
	});

	it("reports a disposed owner and stands in disposed", () => {
		const lifetime = Owner();
		lifetime.dispose();
		let list: StateList<number> | undefined;
		expect(reportedMessages(() => list = State.List(lifetime))).toEqual(["Disposed owners cannot own a collection."]);
		expect(list!.disposed).toBe(true);
	});

	it("extends into custom list types", () => {
		class Queue<T> extends StateList<T> {
			enqueue (item: T): void {
				this.push(item);
			}

			dequeue (): T | undefined {
				return this.length ? this.removeAt(0) : undefined;
			}
		}

		const lifetime = owner();
		const queue = new Queue<string>(lifetime);
		const next = heard(lifetime, queue.$at(0));
		queue.enqueue("a");
		queue.enqueue("b");
		expect(queue.dequeue()).toBe("a");
		expect([next, queue.toArray()]).toEqual([["a", "b"], ["b"]]);
	});

	it("a listener changing the list hears changes in order", () => {
		const lifetime = owner();
		const list = State.List(lifetime, [0]);
		const lengths = heard(lifetime, list.$length);
		list.$at(0).subscribeImmediate(lifetime, first => {
			if (first === 1) {
				list.push(2);
			}
		});
		list.insert(0, 1);
		expect([list.toArray(), lengths]).toEqual([[1, 0, 2], [2, 3]]);
	});
});

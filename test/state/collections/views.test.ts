import { afterEach, describe, expect, it } from "vitest";
import type { Collection } from "../../../src/state/collections/Collection";
import type { StateList } from "../../../src/state/collections/StateList";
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

/** A small seeded generator, so a failing sequence repeats. */
function random (seed: number): (below: number) => number {
	let state = seed >>> 0;
	return below => {
		state = (state + 0x6D2B79F5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * below);
	};
}

function mutate (list: StateList<number>, next: (below: number) => number): void {
	const length = list.length;
	const value = next(6);
	switch (next(10)) {
		case 0: case 1:
			list.push(value);
			break;
		case 2: case 3:
			list.insert(next(length + 1), value);
			break;
		case 4: case 5:
			if (length) list.removeAt(next(length));
			break;
		case 6:
			if (length) list.move(next(length), next(length));
			break;
		case 7: case 8:
			if (length) list.set(next(length), value);
			break;
		case 9:
			if (next(4) === 0) list.replace(Array.from({ length: next(8) }, () => next(6)));
			else list.insert(0, value, next(6));
			break;
	}
}

type Case = readonly [name: string, view: (list: StateList<number>) => Collection<unknown>, recompute: (items: number[]) => unknown[]];

const byDescending = (a: number, b: number) => b - a;
const cases: Case[] = [
	["$filter", list => list.$filter(item => item % 2 === 0), items => items.filter(item => item % 2 === 0)],
	["$map", list => list.$map(item => item * 10), items => items.map(item => item * 10)],
	["$sorted", list => list.$sorted(byDescending), items => [...items].sort(byDescending)],
	["$sortedBy", list => list.$sortedBy(item => item % 3), items => [...items].sort((a, b) => a % 3 - b % 3)],
	["$distinct", list => list.$distinct(), items => [...new Set(items)]],
	["$slice(1, 4)", list => list.$slice(1, 4), items => items.slice(1, 4)],
	["$slice(-3)", list => list.$slice(-3), items => items.slice(-3)],
	["$slice(2, -1)", list => list.$slice(2, -1), items => items.slice(2, -1)],
	["$reverse", list => list.$reverse(), items => [...items].reverse()],
	["$flatMap", list => list.$flatMap(item => item % 2 ? [item, item] : []), items => items.flatMap(item => item % 2 ? [item, item] : [])],
	["chained", list => list.$filter(item => item > 0).$sorted(byDescending).$slice(0, 3).$map(item => -item),
		items => items.filter(item => item > 0).sort(byDescending).slice(0, 3).map(item => -item)],
	["$reverse then $distinct", list => list.$reverse().$distinct(), items => [...new Set([...items].reverse())]],
];

describe("collection views", () => {
	describe.each(cases)("%s equals a from-scratch recompute after every change", (_name, view, recompute) => {
		it.each([1, 2, 3, 4])("while watched (seed %i)", seed => {
			const lifetime = owner();
			const next = random(seed);
			const list = State.List(lifetime, [1, 2, 3]);
			const viewed = view(list);
			const first = viewed.$at(0);
			const firsts: unknown[] = [];
			first.subscribeImmediate(lifetime, value => void firsts.push(value));
			for (let step = 0; step < 150; step++) {
				mutate(list, next);
				const expected = recompute([...list]);
				expect([...viewed], `step ${step}`).toEqual(expected);
				expect(first.value).toEqual(expected[0] ?? null);
			}
			expect(firsts.every((value, index) => index === 0 || !Object.is(value, firsts[index - 1]))).toBe(true);
		});

		it.each([1, 2])("while unwatched (seed %i)", seed => {
			const next = random(seed);
			const list = State.List(owner(), [1, 2, 3]);
			const viewed = view(list);
			for (let step = 0; step < 100; step++) {
				mutate(list, next);
				if (step % 3 === 0) {
					expect([...viewed], `step ${step}`).toEqual(recompute([...list]));
				}
			}
			expect([...viewed]).toEqual(recompute([...list]));
		});

		it("when watched, then unwatched, then watched again", () => {
			const lifetime = owner();
			const next = random(9);
			const list = State.List(lifetime, [4, 1, 3]);
			const viewed = view(list);
			for (let round = 0; round < 6; round++) {
				const stop = viewed.$length.subscribeImmediate(lifetime, () => { });
				for (let step = 0; step < 20; step++) mutate(list, next);
				expect([...viewed]).toEqual(recompute([...list]));
				stop();
				for (let step = 0; step < 20; step++) mutate(list, next);
				expect([...viewed]).toEqual(recompute([...list]));
			}
		});
	});

	it("$groupBy keeps each group equal to a from-scratch recompute, watched or not", () => {
		for (const watched of [true, false]) {
			const lifetime = owner();
			const next = random(watched ? 5 : 6);
			const list = State.List(lifetime, [1, 2, 3]);
			const groups = list.$groupBy(item => item % 3);
			if (watched) groups.$size.subscribeImmediate(lifetime, () => { });
			for (let step = 0; step < 150; step++) {
				mutate(list, next);
				const expected = new Map<number, number[]>();
				for (const item of list) expected.set(item % 3, [...expected.get(item % 3) ?? [], item]);
				const actual = new Map([...groups].map(([key, group]) => [key, [...group]]));
				expect(actual, `step ${step}`).toEqual(expected);
			}
		}
	});

	it("a watched view applies a change incrementally, never resetting", () => {
		const lifetime = owner();
		const list = State.List(lifetime, [5, 1, 4]);
		const sorted = list.$sorted((a, b) => a - b);
		const heard: Collection.Change<number>[] = [];
		sorted._watch({ collectionChanged: change => void heard.push(change) });
		list.push(3);
		list.removeAt(0);
		list.set(0, 9);
		expect(heard).toEqual([
			{ index: 1, item: 3, kind: "insert" },
			{ index: 3, item: 5, kind: "remove" },
			{ index: 0, item: 1, kind: "remove" },
			{ index: 2, item: 9, kind: "insert" },
		]);
	});

	it("an unwatched view does no work until read", () => {
		const list = State.List(owner(), [1, 2]);
		let calls = 0;
		const mapped = list.$map(item => (calls++, item));
		expect(calls).toBe(0);
		expect([...mapped]).toEqual([1, 2]);
		list.push(3);
		list.push(4);
		expect(calls).toBe(2);
		expect(mapped.length).toBe(4);
		expect(mapped.length).toBe(4);
		expect(calls).toBe(6);
	});

	describe("callbacks returning a State per item", () => {
		const job = (lifetime: Owner, urgent: boolean) => ({ urgent: State(lifetime, urgent) });

		it("follow each item's State while watched, checking only that item again", () => {
			const lifetime = owner();
			const jobs = [job(lifetime, false), job(lifetime, true), job(lifetime, false)];
			const list = State.List(lifetime, jobs);
			let calls = 0;
			const urgent = list.$filter(item => (calls++, item.urgent));
			const lengths: number[] = [];
			urgent.$length.subscribeImmediate(lifetime, length => void lengths.push(length));
			const before = calls;
			jobs[2].urgent.set(true);
			jobs[1].urgent.set(false);
			expect([[...urgent], lengths, calls - before]).toEqual([[jobs[2]], [2, 1], 0]);
		});

		it("are read again on an unwatched read after one changed", () => {
			const lifetime = owner();
			const jobs = [job(lifetime, false), job(lifetime, true)];
			const urgent = State.List(lifetime, jobs).$filter(item => item.urgent);
			expect([...urgent]).toEqual([jobs[1]]);
			jobs[0].urgent.set(true);
			expect([...urgent]).toEqual(jobs);
		});

		it("stop being followed once the view is unwatched", () => {
			const lifetime = owner();
			const jobs = [job(lifetime, false)];
			const urgent = State.List(lifetime, jobs).$filter(item => item.urgent);
			const heard: number[] = [];
			const stop = urgent.$length.subscribeImmediate(lifetime, length => void heard.push(length));
			stop();
			jobs[0].urgent.set(true);
			expect([heard, urgent.length]).toEqual([[], 1]);
		});

		it("$sortedBy moves only the item whose key State changed", () => {
			const lifetime = owner();
			const a = { rank: State(lifetime, 1) };
			const b = { rank: State(lifetime, 2) };
			const c = { rank: State(lifetime, 3) };
			const sorted = State.List(lifetime, [c, a, b]).$sortedBy(item => item.rank);
			const heard: Collection.Change<unknown>[] = [];
			sorted._watch({ collectionChanged: change => void heard.push(change) });
			a.rank.set(5);
			expect([[...sorted], heard.map(change => change.kind)]).toEqual([[b, c, a], ["remove", "insert"]]);
		});

		it("$groupBy moves an item between groups when its key State changes", () => {
			const lifetime = owner();
			const a = { team: State(lifetime, "red") };
			const b = { team: State(lifetime, "red") };
			const teams = State.List(lifetime, [a, b]).$groupBy(item => item.team);
			const red = teams.get("red")!;
			red.$length.subscribeImmediate(lifetime, () => { });
			b.team.set("blue");
			a.team.set("blue");
			expect([teams.has("red"), [...teams.get("blue")!], [...red]]).toEqual([false, [a, b], []]);
			a.team.set("red");
			expect(teams.get("red")).toBe(red);
		});
	});

	it("$sorted keeps equal items in source order, as a stable sort does", () => {
		const lifetime = owner();
		const list = State.List(lifetime, ["b1", "a1", "b2"]);
		const sorted = list.$sorted((x, y) => x[0].localeCompare(y[0]));
		sorted.$length.subscribeImmediate(lifetime, () => { });
		list.insert(0, "a2");
		list.move(1, 3);
		expect([...sorted]).toEqual(["a2", "a1", "b2", "b1"]);
	});

	it("$groupBy orders groups by when their keys first appeared", () => {
		const lifetime = owner();
		const list = State.List(lifetime, ["apple", "berry"]);
		const groups = list.$groupBy(word => word[0]);
		groups.$size.subscribeImmediate(lifetime, () => { });
		list.insert(0, "cherry");
		expect([...groups.keys()]).toEqual(["a", "b", "c"]);
	});

	it("$flatMap follows a live collection an item maps to", () => {
		const lifetime = owner();
		const inner = State.List(lifetime, ["x"]);
		const flat = State.List(lifetime, ["start", "end"]).$flatMap(item => item === "start" ? inner : [item]);
		const lengths: number[] = [];
		flat.$length.subscribeImmediate(lifetime, length => void lengths.push(length));
		inner.push("y");
		inner.removeAt(0);
		expect([[...flat], lengths]).toEqual([["y", "end"], [3, 2]]);
		inner.replace(["p", "q"]);
		expect([...flat]).toEqual(["p", "q", "end"]);
	});

	it("$flatMap reads a live collection again on an unwatched read after it changed", () => {
		const lifetime = owner();
		const inner = State.List(lifetime, [1]);
		const flat = State.List(lifetime, [0]).$flatMap(() => inner);
		expect([...flat]).toEqual([1]);
		inner.push(2);
		expect([...flat]).toEqual([1, 2]);
	});

	describe("map views", () => {
		it("$keys, $values and $entries follow the map in its order", () => {
			const lifetime = owner();
			const map = State.Map(lifetime, [["a", 1], ["b", 2]]);
			const { $keys: keys, $values: values, $entries: entries } = map;
			keys.$length.subscribeImmediate(lifetime, () => { });
			values.$length.subscribeImmediate(lifetime, () => { });
			map.set("c", 3).set("a", 9);
			map.delete("b");
			expect([[...keys], [...values], [...entries]]).toEqual([["a", "c"], [9, 3], [["a", 9], ["c", 3]]]);
			map.replace([["z", 0]]);
			expect([[...keys], [...values], [...entries]]).toEqual([["z"], [0], [["z", 0]]]);
		});

		it("$keys never hears a value-only change", () => {
			const lifetime = owner();
			const map = State.Map(lifetime, [["a", 1]]);
			const changes: unknown[] = [];
			map.$keys._changed.subscribeImmediate(lifetime, change => void changes.push(change));
			map.set("a", 2);
			expect(changes).toEqual([]);
		});

		it("are the same view each time", () => {
			const map = State.Map(owner());
			expect(map.$values).toBe(map.$values);
		});
	});

	describe("state.$items", () => {
		it("follows a State's arrays, turning only the stretch that differs into changes", () => {
			const lifetime = owner();
			const items = State(lifetime, [1, 2, 3, 4]);
			const list = items.$items();
			const heard: Collection.Change<number>[] = [];
			list._watch({ collectionChanged: change => void heard.push(change) });
			items.set([1, 9, 3, 4, 5]);
			expect([[...list], heard]).toEqual([[1, 9, 3, 4, 5], [
				{ index: 1, item: 9, kind: "replace", previous: 2 },
				{ index: 4, item: 5, kind: "insert" },
			]]);
		});

		it("is exact on read while unwatched, including after an in-place update", () => {
			const items = State(owner(), [1]);
			const evens = items.$items().$filter(item => item % 2 === 0);
			expect([...evens]).toEqual([]);
			items.update(array => void array.push(2));
			expect([...evens]).toEqual([2]);
		});

		it("keeps a watched view over it equal to a recompute as arrays come and go", () => {
			const lifetime = owner();
			const next = random(11);
			const items = State<number[]>(lifetime, []);
			const sorted = items.$items().$sorted((a, b) => a - b);
			sorted.$length.subscribeImmediate(lifetime, () => { });
			for (let step = 0; step < 100; step++) {
				const array = [...items.value];
				array.splice(next(array.length + 1), next(3), ...Array.from({ length: next(3) }, () => next(6)));
				items.set(array);
				expect([...items.$items()], `step ${step}`).toEqual(array);
				expect([...sorted], `step ${step}`).toEqual([...array].sort((a, b) => a - b));
			}
		});

		it("is the same list for a state each time", () => {
			const items = State(owner(), [1]);
			expect(items.$items()).toBe(items.$items());
		});
	});

	it("reports a callback that isn't a function, and a callback that throws", () => {
		const list = State.List(owner(), [1, 2]);
		expect(reportedMessages(() => expect([...list.$filter(null as never)]).toEqual([]))).toEqual(["$filter needs a function."]);
		const failing = list.$map(item => {
			if (item === 2) throw new Error("bad item");
			return item;
		});
		expect(reportedMessages(() => expect([...failing]).toEqual([1, null]))).toEqual(["bad item"]);
		expect(reportedMessages(() => list.$slice(0.5))).toEqual(["$slice needs whole numbers, not 0.5."]);
	});
});

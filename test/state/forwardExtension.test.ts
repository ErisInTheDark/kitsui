import { describe, expect, it } from "vitest";
import forwardExtension from "../../src/state/extensions/forwardExtension";
import { Fields } from "../../src/state/Fields";
import "../../src/state/LazyState";
import { Owner, State, StateLink } from "../../src/state/State";
import { captureOrphanCheck } from "../utility/captureOrphanCheck";
import { reportedMessages } from "../utility/captureReported";

forwardExtension();

let clocks = 0;
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));
const linksOf = (state: State.Readonly<unknown>) => (state as unknown as { immediateLinks: unknown[] | null }).immediateLinks?.filter(link => link !== null) ?? null;

function setup (lazy = false) {
	const owner = Owner();
	const key = State<"a" | "b">(owner, "a");
	const a = State(owner, 1);
	const b = State(owner, 2);
	let selects = 0;
	const select = (value: string) => {
		selects++;
		return value === "a" ? a : b;
	};
	const forward = lazy ? key.$lazyForward(owner, select) : key.$forward(owner, select);
	return { a, b, forward, key, owner, selects: () => selects };
}

describe("State.forward", () => {
	it("reads and writes through the current pick", () => {
		const { a, b, forward } = setup();
		expect(forward.value).toBe(1);

		forward.set(5);
		expect(a.value).toBe(5);
		expect(b.value).toBe(2);
		expect(forward.value).toBe(5);

		forward.update(value => value + 1);
		expect(a.value).toBe(6);
	});

	it("follows a source change, hearing only the new pick", () => {
		const { a, b, forward, key, owner } = setup();
		const heard: Array<[number, number]> = [];
		forward.subscribeImmediate(owner, (value, previous) => heard.push([value, previous]));

		key.set("b");
		expect(forward.value).toBe(2);
		expect(heard).toEqual([[2, 1]]);

		a.set(9);
		expect(heard).toEqual([[2, 1]]);
		b.set(3);
		expect(heard).toEqual([[2, 1], [3, 2]]);

		forward.set(4);
		expect(b.value).toBe(4);
		expect(a.value).toBe(9);
	});

	it("doesn't notify a re-point to an equal value, by the new pick's equality", () => {
		const owner = Owner();
		const key = State<"a" | "b">(owner, "a");
		const a = State(owner, { n: 1 });
		const b = State(owner, { n: 1 }, { equals: (x, y) => x.n === y.n });
		const forward = key.$forward(owner, value => value === "a" ? a : b);
		let heard = 0;
		forward.subscribeImmediate(owner, () => heard++);

		key.set("b");
		expect(forward.value).toBe(b.value);
		expect(heard).toBe(0);

		b.set({ n: 2 });
		expect(heard).toBe(1);
		expect(forward.value).toEqual({ n: 2 });
	});

	it("selects only when the source changes, not per read or pick write", () => {
		const { a, forward, key, selects } = setup();
		expect(selects()).toBe(1);

		void forward.value;
		void forward.value;
		a.set(7);
		forward.set(8);
		expect(selects()).toBe(1);

		key.set("b");
		void forward.value;
		expect(selects()).toBe(2);
	});

	it("batches eager listeners like map, coalescing to the final value", async () => {
		const { a, forward, key, owner } = setup();
		const heard: Array<[number, number]> = [];
		forward.subscribe(owner, (value, previous) => heard.push([value, previous]));

		a.set(3);
		key.set("b");
		key.set("a");
		expect(heard).toEqual([]);
		await tick();
		expect(heard).toEqual([[3, 1]]);
	});

	it("refuses to write a readonly pick", () => {
		const owner = Owner();
		const key = State(owner, 0);
		const fixed = State.Readonly(4);
		const forward = key.$forward(owner, () => fixed);

		expect(forward.isMutable()).toBe(false);
		expect(reportedMessages(() => (forward as unknown as State<number>).set(1))).toEqual(["forward: the selected state is readonly."]);
		expect(forward.value).toBe(4);
		expect(fixed.value).toBe(4);
	});

	it("reports a missing owner or select, and a select not returning a state", () => {
		const owner = Owner();
		const key = State(owner, 3);
		let ownerless!: State<number>;
		let selectless!: State<number>;
		let unpicked!: State<number>;
		expect(reportedMessages(() => ownerless = key.$forward(null as never, () => key))).toEqual(["forward: owner must be an Owner."]);
		expect(reportedMessages(() => selectless = key.$forward(owner, null as never))).toEqual(["forward: select must be a function."]);
		expect([ownerless.value, ownerless.isMutable(), selectless.value]).toEqual([3, false, 3]);

		expect(reportedMessages(() => unpicked = key.$forward(owner, () => 1 as never))).toEqual(["forward: select must return a state or a list of states."]);
		expect(unpicked.value).toBeNull();
		expect(unpicked.isMutable()).toBe(false);
	});

	it("leaves nothing linked on the source or picks once its owner disposes", () => {
		const sources = Owner();
		const key = State(sources, "a");
		const a = State(sources, 1);
		const b = State(sources, 2);
		let selects = 0;
		const scope = Owner();
		const forward = key.$forward(scope, value => (selects++, value === "a" ? a : b));
		forward.subscribe(scope, () => { });
		expect(linksOf(a)).toHaveLength(1);
		expect(linksOf(key)).toHaveLength(1);

		scope.dispose();
		expect(forward.disposed).toBe(true);
		expect(linksOf(a)).toBeNull();
		expect(linksOf(key)).toBeNull();
		key.set("b");
		expect(selects).toBe(1);
		expect(linksOf(b)).toBeNull();
	});

	it("unlinks the old pick on a re-point", () => {
		const { a, b, forward, key, owner } = setup();
		forward.subscribe(owner, () => { });
		key.set("b");
		expect(linksOf(a)).toBeNull();
		expect(linksOf(b)).toHaveLength(1);
	});

	it("is disposed with its source", () => {
		const { forward, key } = setup();
		key.dispose();
		expect(forward.disposed).toBe(true);
	});

	it("links nothing while nobody listens, selecting only when read", () => {
		const { a, b, forward, key, selects } = setup();
		expect(linksOf(key)).toBeNull();
		expect(linksOf(a)).toBeNull();

		key.set("b");
		key.set("a");
		key.set("b");
		expect(selects()).toBe(1);
		expect(forward.value).toBe(2);
		expect(selects()).toBe(2);
		expect(linksOf(b)).toBeNull();
	});

	it("links while subscribed and unlinks after the last listener leaves, without a stale delivery on return", () => {
		const { a, b, forward, key, owner, selects } = setup();
		const heard: Array<[number, number]> = [];
		const stop = forward.subscribeImmediate(owner, (value, previous) => heard.push([value, previous]));
		const other = forward.subscribeImmediate(owner, () => { });
		a.set(5);
		expect(heard).toEqual([[5, 1]]);

		stop();
		expect(linksOf(a)).toHaveLength(1);
		other();
		expect(linksOf(key)).toBeNull();
		expect(linksOf(a)).toBeNull();

		key.set("b");
		b.set(3);
		expect(selects()).toBe(1);

		forward.subscribeImmediate(owner, (value, previous) => heard.push([value, previous]));
		b.set(4);
		expect(heard).toEqual([[5, 1], [4, 3]]);
		key.set("a");
		expect(heard).toEqual([[5, 1], [4, 3], [5, 4]]);
	});

	it("a forward of a forward links its source only while the outer one is subscribed", () => {
		const owner = Owner();
		const outerKey = State(owner, 0);
		const { a, forward, key } = setup();
		const outer = outerKey.$forward(owner, () => forward);
		expect(linksOf(key)).toBeNull();

		const heard: number[] = [];
		const stop = outer.subscribeImmediate(owner, value => heard.push(value));
		a.set(6);
		key.set("b");
		expect(heard).toEqual([6, 2]);

		stop();
		expect(linksOf(forward)).toBeNull();
		expect(linksOf(key)).toBeNull();
	});

	describe("with only lazy readers", () => {
		/** A lazy reader, as a model field forwarding through the state is: told of changes at write time, reading when it wants. */
		class LazyReader extends StateLink<unknown> {
			tells = 0;

			get lazy (): boolean {
				return true;
			}

			notify (): void {
				this.tells++;
			}

			invalidate (): void {
				this.tells++;
			}
		}

		function link (parts: ReturnType<typeof setup>) {
			const reader = new LazyReader();
			(parts.forward as unknown as { _link (owner: Owner, link: StateLink<unknown>): void })._link(parts.owner, reader);
			return reader;
		}

		function lazilyRead (lazy = false) {
			const parts = setup(lazy);
			const reader = link(parts);
			return { ...parts, reader, selected: parts.selects() };
		}

		it.each([false, true])("stays exact read after read across pick and source writes (lazy %s)", lazy => {
			const { a, b, forward, key } = lazilyRead(lazy);
			expect([forward.value, forward.value]).toEqual([1, 1]);
			a.set(5);
			expect([forward.value, forward.value]).toEqual([5, 5]);
			key.set("b");
			expect([forward.value, forward.value]).toEqual([2, 2]);
			b.set(7);
			a.set(8);
			expect(forward.value).toBe(7);
			key.set("a");
			expect(forward.value).toBe(8);
		});

		it("reads a pick that changes unpushed afresh every time", () => {
			let now = 1;
			const Clock = Fields.define(Owner, `ForwardClock${clocks++}`, { derived: { now: { checks: { now: () => now }, get: () => now } } }) as unknown as new () => { readonly $now: State<number> };
			const parts = setup();
			const clock = new Clock();
			const forward = parts.key.$forward(parts.owner, (value: string) => value === "a" ? clock.$now : parts.b);
			(forward as unknown as { _link (owner: Owner, link: StateLink<unknown>): void })._link(parts.owner, new LazyReader());
			expect([forward.value, forward.value]).toEqual([1, 1]);
			now = 2;
			expect(forward.value).toBe(2);
			now = 3;
			expect(forward.value).toBe(3);
		});

		it("picks at each source write, so writes to the new pick reach its readers before any read", () => {
			const { b, key, reader, selected, selects } = lazilyRead();
			key.set("b");
			expect(selects()).toBe(selected + 1);

			const tells = reader.tells;
			b.set(3);
			expect(reader.tells).toBe(tells + 1);
		});

		it("picks before its first link, after source writes made while nothing linked it", () => {
			const parts = setup();
			parts.key.set("b");
			const selected = parts.selects();
			const reader = link(parts);
			expect(parts.selects()).toBe(selected + 1);

			parts.b.set(3);
			expect(reader.tells).toBe(1);
		});

		it("selects nothing when a reader leaves, as one disposing does", () => {
			const { forward, key, reader, selects } = lazilyRead();
			key.set("b");
			const selected = selects();
			reader.unsubscribe();
			expect(selects()).toBe(selected);
			expect(forward.value).toBe(2);
			expect(selects()).toBe(selected);
		});

		describe("lazyForward", () => {
			it("picks when read, so a source write undone before then selects nothing", () => {
				const { forward, key, reader, selected, selects } = lazilyRead(true);
				key.set("b");
				key.set("a");
				expect(selects()).toBe(selected);
				expect(reader.tells).toBe(1);
				expect(forward.value).toBe(1);
				expect(selects()).toBe(selected);
			});

			it("follows the source when read, and writes to the new pick reach its readers from then on", () => {
				const { a, b, forward, key, reader, selected, selects } = lazilyRead(true);
				key.set("b");
				expect(selects()).toBe(selected);
				expect(forward.value).toBe(2);
				expect(selects()).toBe(selected + 1);

				const tells = reader.tells;
				a.set(7);
				expect(reader.tells).toBe(tells);
				b.set(3);
				expect(reader.tells).toBe(tells + 1);
				expect(forward.value).toBe(3);
			});

			it("tells its readers once until one reads, then again on the next change", () => {
				const { b, forward, key, reader } = lazilyRead(true);
				key.set("b");
				b.set(5);
				key.set("a");
				expect(reader.tells).toBe(1);

				void forward.value;
				key.set("b");
				expect(reader.tells).toBe(2);
				expect(forward.value).toBe(5);
			});

			it("selects nothing when a reader leaves, picking on the next read instead", () => {
				const { forward, key, reader, selected, selects } = lazilyRead(true);
				key.set("b");
				reader.unsubscribe();
				expect(selects()).toBe(selected);
				expect(forward.value).toBe(2);
				expect(selects()).toBe(selected + 1);
			});

			it("picks on each change while something listens, as forward does", () => {
				const { b, forward, key, owner, selects } = setup(true);
				const heard: number[] = [];
				forward.subscribeImmediate(owner, value => heard.push(value));
				const selected = selects();
				key.set("b");
				expect(selects()).toBe(selected + 1);
				b.set(4);
				expect(heard).toEqual([2, 4]);
			});
		});
	});

	describe("without an owner", () => {
		it("takes its first subscriber as owner, and an ownerless source along with it, but never the picks", () => {
			const capture = captureOrphanCheck();
			try {
				const pickOwner = Owner();
				const pick = State(pickOwner, 1);
				const key = State(0);
				const forward = key.$forward(() => pick);
				expect(forward.owner.get()).toBeNull();

				const subscriber = Owner();
				forward.subscribe(subscriber, () => undefined);
				expect(forward.owner.get()).toBe(subscriber);
				expect(key.owner.get()).toBe(subscriber);
				expect(pick.owner.get()).toBe(pickOwner);
				expect(() => capture.orphanCheck?.()).not.toThrow();
				expect(capture.queuedError).toBeNull();

				subscriber.dispose();
				expect(forward.disposed).toBe(true);
				expect(pick.disposed).toBe(false);
				pickOwner.dispose();
			} finally {
				capture.restore();
			}
		});

		it("is an orphan if nothing owns it by the next tick", () => {
			const capture = captureOrphanCheck();
			try {
				const owner = Owner();
				const forward = State(owner, 0).$forward(() => State(owner, 1));
				expect((capture.orphanError() as { orphan?: unknown }).orphan).toBe(forward);
				owner.dispose();
			} finally {
				capture.restore();
			}
		});
	});
});

describe("State.forward to a list", () => {
	function setupList () {
		const owner = Owner();
		const a = State(owner, 1);
		const b = State(owner, 2);
		const c = State(owner, 3);
		const picked = State<readonly State<number>[]>(owner, [a, b]);
		let selects = 0;
		const forward = picked.$forward(owner, states => (selects++, states));
		return { a, b, c, forward, owner, picked, selects: () => selects };
	}

	it("reads every pick's value, exact after each write, and keeps one array while nothing changed", () => {
		const { a, b, forward } = setupList();
		const first = forward.value;
		expect(first).toEqual([1, 2]);
		expect(forward.value).toBe(first);

		b.set(5);
		expect(forward.value).toEqual([1, 5]);
		a.set(4);
		expect(forward.value).toEqual([4, 5]);
	});

	it("notifies once per change, comparing each value by its own state's equality", () => {
		const owner = Owner();
		const plain = State(owner, 1);
		const loose = State(owner, { n: 1 }, { equals: (x, y) => x.n === y.n });
		const key = State(owner, 0);
		const forward = key.$forward(owner, () => [plain, loose] as const);
		const heard: Array<readonly [number, { n: number }]> = [];
		forward.subscribeImmediate(owner, value => heard.push(value));

		loose.set({ n: 1 });
		expect(heard).toEqual([]);
		plain.set(2);
		expect(heard).toEqual([[2, { n: 1 }]]);
	});

	it("follows a new list, keeping links of states still picked and dropping the rest", () => {
		const { a, b, c, forward, owner, picked } = setupList();
		const heard: number[][] = [];
		forward.subscribeImmediate(owner, value => heard.push([...value]));
		const kept = linksOf(b)![0];

		picked.set([b, c]);
		expect(forward.value).toEqual([2, 3]);
		expect(heard).toEqual([[2, 3]]);
		expect(linksOf(a)).toBeNull();
		expect(linksOf(b)![0]).toBe(kept);
		expect(linksOf(c)).toHaveLength(1);

		a.set(9);
		expect(heard).toEqual([[2, 3]]);
		c.set(4);
		expect(heard).toEqual([[2, 3], [2, 4]]);
	});

	it("re-selects only when the source changes", () => {
		const { a, forward, picked, selects } = setupList();
		void forward.value;
		a.set(7);
		void forward.value;
		expect(selects()).toBe(1);
		picked.set([a]);
		void forward.value;
		expect(selects()).toBe(2);
	});

	it("links a state picked twice once, and an empty list reads empty", () => {
		const { a, forward, owner, picked } = setupList();
		forward.subscribe(owner, () => { });
		picked.set([a, a]);
		expect(forward.value).toEqual([1, 1]);
		expect(linksOf(a)).toHaveLength(1);
		picked.set([]);
		expect(forward.value).toEqual([]);
		expect(linksOf(a)).toBeNull();
	});

	it("is readonly, and a select changing its form or returning non-states picks nothing, reported", () => {
		const { a, forward, owner } = setupList();
		expect(forward.isMutable()).toBe(false);
		expect(reportedMessages(() => (forward as unknown as State<number[]>).set([1]))).toEqual(["forward: the selected state is readonly."]);

		const key = State(owner, 0);
		const mixed = key.$forward(owner, value => (value === 0 ? [a] : a) as never);
		key.set(1);
		let value: unknown;
		expect(reportedMessages(() => value = mixed.value)).toEqual(["forward: select must keep returning a list of states."]);
		expect(value).toEqual([]);

		let listed!: State.Readonly<unknown>;
		expect(reportedMessages(() => listed = key.$forward(owner, () => [1] as never))).toEqual(["forward: select must return a state or a list of states."]);
		expect(listed.value).toEqual([]);
	});

	it("leaves nothing linked once its owner disposes", () => {
		const sources = Owner();
		const a = State(sources, 1);
		const picked = State<readonly State<number>[]>(sources, [a]);
		const scope = Owner();
		picked.$forward(scope, states => states).subscribe(scope, () => { });
		expect(linksOf(a)).toHaveLength(1);
		scope.dispose();
		expect(linksOf(a)).toBeNull();
		expect(linksOf(picked)).toBeNull();
	});
});

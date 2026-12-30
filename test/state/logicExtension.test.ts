import { afterEach, describe, expect, it, vi } from "vitest";
import logicExtension from "../../src/state/extensions/logicExtension";
import { Owner, State } from "../../src/state/State";
import { OrphanError } from "../../src/utility/orphanCheck";
import { captureOrphanCheck } from "../utility/captureOrphanCheck";

logicExtension();

type Mixed = number | string | object | null;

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

describe("State logic combinators", () => {
	it("every and and are true only while every input is truthy", () => {
		const lifetime = owner();
		const visible = State<Mixed>(lifetime, 1);
		const enabled = State<Mixed>(lifetime, "yes");
		const ready = State<Mixed>(lifetime, {});
		const every = State.$every(lifetime, visible, enabled, ready);
		const and = visible.$and(lifetime, enabled, ready);

		expect([every.value, and.value]).toEqual([true, true]);
		enabled.set("");
		expect([every.value, and.value]).toEqual([false, false]);
		enabled.set(2);
		ready.set(null);
		expect([every.value, and.value]).toEqual([false, false]);
		ready.set([]);
		expect([every.value, and.value]).toEqual([true, true]);
	});

	it("some and or are true while any input is truthy", () => {
		const lifetime = owner();
		const hovered = State(lifetime, false);
		const focused = State(lifetime, 0);
		const some = State.$some(lifetime, hovered, focused);
		const or = hovered.$or(lifetime, focused);

		expect([some.value, or.value]).toEqual([false, false]);
		focused.set(1);
		expect([some.value, or.value]).toEqual([true, true]);
		hovered.set(true);
		focused.set(0);
		expect([some.value, or.value]).toEqual([true, true]);
		hovered.set(false);
		expect([some.value, or.value]).toEqual([false, false]);
	});

	it("tells immediate listeners at once, and only when the result flips", () => {
		const lifetime = owner();
		const hovered = State(lifetime, true);
		const focused = State(lifetime, false);
		const some = State.$some(lifetime, hovered, focused);
		const listener = vi.fn();
		some.subscribeImmediate(lifetime, listener);

		focused.set(true);
		hovered.set(false);
		expect(listener).not.toHaveBeenCalled();

		focused.set(false);
		expect(listener).toHaveBeenCalledTimes(1);
		expect(listener).toHaveBeenLastCalledWith(false, true);

		hovered.set(true);
		expect(listener).toHaveBeenCalledTimes(2);
		expect(listener).toHaveBeenLastCalledWith(true, false);
	});

	it("reads exact values while unwatched", () => {
		const lifetime = owner();
		const a = State(lifetime, true);
		const b = State(lifetime, true);
		const both = a.$and(lifetime, b);

		b.set(false);
		expect(both.value).toBe(false);
		b.set(true);
		expect(both.value).toBe(true);
	});

	it("disposes instance combinators with their explicit owner, not with their inputs", () => {
		const inputs = owner();
		const lifetime = owner();
		const a = State(inputs, true);
		const b = State(inputs, false);
		const and = a.$and(lifetime, b);
		const or = b.$or(lifetime, a);

		expect(and.owner.get()).toBe(lifetime);
		lifetime.dispose();
		expect([and.disposed, or.disposed, a.disposed, b.disposed]).toEqual([true, true, false, false]);
	});

	it("gives ownerless instance combinators to their first subscriber's owner", () => {
		const inputs = owner();
		const subscriber = owner();
		const a = State(inputs, true);
		const b = State(inputs, false);
		const or = a.$or(b);
		or.subscribeImmediate(subscriber, () => {});

		expect(or.owner.get()).toBe(subscriber);
		subscriber.dispose();
		expect([or.disposed, a.disposed]).toEqual([true, false]);
	});

	it("reports an ownerless instance combinator nobody adopts", () => {
		const capture = captureOrphanCheck();
		try {
			const lifetime = owner();
			State(lifetime, true).$and(State(lifetime, false));
			expect(capture.orphanError()).toBeInstanceOf(OrphanError);
		} finally {
			capture.restore();
		}
	});

	it("disposes static combinators with their explicit owner", () => {
		const inputs = owner();
		const lifetime = owner();
		const every = State.$every(lifetime, State(inputs, true));

		lifetime.dispose();
		expect(every.disposed).toBe(true);
	});

	it("treats a leading State as an input, not as the owner", () => {
		const lifetime = owner();
		const a = State(lifetime, false);
		const b = State(lifetime, true);
		const some = State.$some(a, b);
		some.subscribeImmediate(lifetime, () => {});

		expect(some.value).toBe(true);
		a.dispose();
		expect(some.disposed).toBe(false);
		lifetime.dispose();
		expect(some.disposed).toBe(true);
	});

	it("ownerless combinators and their ownerless inputs take a subscriber as implicit owner", () => {
		const subscriber = owner();
		const a = State(true);
		const b = State(false);
		const or = State.$some(a, b);
		or.subscribeImmediate(subscriber, () => {});

		subscriber.dispose();
		expect([or.disposed, a.disposed, b.disposed]).toEqual([true, true, true]);
	});

	it("follows array semantics without inputs", () => {
		const lifetime = owner();
		const alone = State(lifetime, 0);

		expect(State.$every(lifetime).value).toBe(true);
		expect(State.$some(lifetime).value).toBe(false);
		expect(alone.$and(lifetime).value).toBe(false);
		alone.set(1);
		expect(alone.$or(lifetime).value).toBe(true);
	});
});

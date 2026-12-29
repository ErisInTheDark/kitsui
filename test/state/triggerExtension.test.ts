import { afterEach, describe, expect, it, vi } from "vitest";
import { Emitter } from "../../src/event/Emitter";
import { attachTrigger } from "../../src/event/trigger";
import triggerExtension from "../../src/state/extensions/triggerExtension";
import { Owner, State } from "../../src/state/State";
import { reportedBy } from "../utility/captureReported";

triggerExtension();

const owners: Owner[] = [];

function owner (): Owner {
	const created = Owner();
	owners.push(created);
	return created;
}

function fires (trigger: Emitter.Trigger): { readonly count: () => number; readonly lifetime: Owner } {
	const lifetime = owner();
	const fire = vi.fn();
	attachTrigger(trigger, lifetime, fire);
	return { count: () => fire.mock.calls.length, lifetime };
}

afterEach(() => {
	for (const created of owners.splice(0)) {
		created.dispose();
	}
});

describe("State change triggers", () => {
	it("when fires only on changes its filter accepts, with the new and previous value", () => {
		const health = State(owner(), 10);
		const filter = vi.fn((next: number, previous: number) => next < previous);
		const dropped = fires(health.when(filter));

		health.set(12);
		expect(dropped.count()).toBe(0);
		health.set(7);
		expect(dropped.count()).toBe(1);
		expect(filter).toHaveBeenLastCalledWith(7, 12);
	});

	it("when sees a change that is undone before queued listeners run", () => {
		const health = State(owner(), 10);
		const dropped = fires(health.when((next, previous) => next < previous));

		health.set(5);
		health.set(10);

		expect(dropped.count()).toBe(1);
	});

	it("whenTruthy and whenFalsy fire on transitions only", () => {
		const value = State<number | null>(owner(), null);
		const truthy = fires(value.whenTruthy);
		const falsy = fires(value.whenFalsy);

		value.set(1);
		value.set(2);
		value.set(0);
		value.set(null);
		value.set(3);

		expect(truthy.count()).toBe(2);
		expect(falsy.count()).toBe(1);
	});

	it("reports a throwing filter and keeps firing for later changes", () => {
		const value = State(owner(), 0);
		const error = new Error("filter failed");
		let shouldThrow = true;
		const changed = fires(value.when(() => {
			if (shouldThrow) {
				throw error;
			}
			return true;
		}));

		expect(reportedBy(() => value.set(1))).toEqual([error]);
		shouldThrow = false;
		value.set(2);

		expect(changed.count()).toBe(1);
	});

	it("stops firing once its lifetime disposes", () => {
		const value = State(owner(), false);
		const truthy = fires(value.whenTruthy);

		truthy.lifetime.dispose();
		value.set(true);

		expect(truthy.count()).toBe(0);
	});

	it("reports a when without a filter function, and gives a trigger that never fires", () => {
		const value = State(owner(), 0);
		let trigger!: Emitter.Trigger;

		expect(reportedBy(() => trigger = value.when(null as unknown as (next: number, previous: number) => boolean))).toEqual([expect.any(TypeError)]);
		const fired = fires(trigger);
		value.set(1);
		value.set(2);
		expect(fired.count()).toBe(0);
	});

	it("ends an until subscription on an accepted change", () => {
		interface PingEvents {
			Ping (): void;
		}

		const emitter = new Emitter<null, PingEvents>(null);
		const health = State(owner(), 10);
		const handler = vi.fn();
		emitter.until(health.when((next, previous) => next < previous)).on.Ping(handler);

		health.set(20);
		emitter.emit.Ping();
		health.set(1);
		emitter.emit.Ping();

		expect(handler).toHaveBeenCalledTimes(1);
	});
});

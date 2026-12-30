import { types } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { Component } from "../../src/component/Component";
import placeExtension from "../../src/component/extensions/placeExtension";
import { isOwner, Owner, State } from "../../src/state/State";
import { OrphanError, traceOrphans } from "../../src/utility/orphanCheck";
import { captureOrphanCheck } from "../utility/captureOrphanCheck";
import { captureReported, reportedBy } from "../utility/captureReported";

if (false) {
	// @ts-expect-error State<string | undefined> should no longer be accepted.
	State<string | undefined>(mountedOwner(), "ready");
	// @ts-expect-error State<string | undefined> should no longer accept undefined-valued state construction.
	State<string | undefined>(mountedOwner(), undefined);
	// @ts-expect-error State.Readonly<string | undefined> should no longer accept undefined-valued construction.
	State.Readonly<string | undefined>(undefined);
}
import groupExtension from "../../src/state/extensions/groupExtension";
import mappingExtension from "../../src/state/extensions/mappingExtension";

placeExtension();

declare module "../../src/state/State" {
	interface StateExtensions<T> {
		/** @hidden */
		testStateExtension (): T;
	}
}

mappingExtension();
groupExtension();

function mountedOwner<NAME extends keyof HTMLElementTagNameMap = "div">(tagName: NAME = "div" as NAME): Component<HTMLElementTagNameMap[NAME]> {
	return Component(tagName).appendTo(document.body);
}

function cleanupRegistrationCount (owner: Owner): number {
	type Link = { cleanupOwner: unknown; nextCleanup: Link | null };
	let count = 0;
	for (let link = (owner as unknown as { cleanupHead: Link | null }).cleanupHead; link; link = link.nextCleanup) {
		if (link.cleanupOwner === owner) count++;
	}
	return count;
}

async function flushEffects (): Promise<void> {
	const schedulerRef = globalThis as typeof globalThis & {
		scheduler?: {
			yield?: () => Promise<unknown>;
		};
	};

	if (typeof schedulerRef.scheduler?.yield === "function") {
		await schedulerRef.scheduler.yield();
		return;
	}

	await Promise.resolve();
}


describe("Owner", () => {
	it("creates distinct standalone owner scopes", () => {
		const firstOwner = Owner();
		const secondOwner = Owner();

		expect(firstOwner).not.toBe(secondOwner);
		expect(firstOwner).toBeInstanceOf(Owner);
		expect(secondOwner).toBeInstanceOf(Owner);
		expect(Owner).not.toHaveProperty("create");
	});

	it("is callable, constructible and extendable, with no proxy for instanceof to look through", () => {
		class Host extends Owner { id = 1; }
		class Entity extends Host { }
		const entity = new Entity();

		expect(entity).toBeInstanceOf(Entity);
		expect(entity).toBeInstanceOf(Owner);
		expect(isOwner(entity)).toBe(true);
		expect(entity.id).toBe(1);
		expect(entity.disposed).toBe(false);
		expect(isOwner(Owner())).toBe(true);
		expect(isOwner(new (Owner as unknown as new () => Owner)())).toBe(true);
		expect({}).not.toBeInstanceOf(Owner);

		for (let link: object | null = Entity; link !== null; link = Object.getPrototypeOf(link) as object | null) {
			expect(types.isProxy(link)).toBe(false);
		}
	});

	it("owns State lifecycles from a standalone scope", () => {
		const owner = Owner();
		const state = State(owner, "active");

		expect(state.owner.get()).toBe(owner);
		expect(state.disposed).toBe(false);

		owner.dispose();

		expect(state.disposed).toBe(true);
	});

	it("runs standalone owner cleanup exactly once", () => {
		const owner = Owner();
		const cleanup = vi.fn();

		owner.onCleanup(cleanup);
		owner.dispose();
		owner.dispose();

		expect(cleanup).toHaveBeenCalledOnce();
	});

	it("runs owner-bound cleanup when the receiver is disposed and releases both registrations", () => {
		const target = Owner();
		const registrationOwner = Owner();
		const cleanup = vi.fn();
		const release = target.onCleanup(registrationOwner, cleanup);

		expect(cleanupRegistrationCount(target)).toBe(1);
		expect(cleanupRegistrationCount(registrationOwner)).toBe(1);

		target.dispose();

		expect(cleanup).toHaveBeenCalledOnce();
		expect(cleanupRegistrationCount(registrationOwner)).toBe(0);

		release();
		registrationOwner.dispose();
		expect(cleanup).toHaveBeenCalledOnce();
	});

	it("unregisters owner-bound cleanup without running it when the registration owner is disposed first", () => {
		const target = Owner();
		const registrationOwner = Owner();
		const cleanup = vi.fn();
		target.onCleanup(registrationOwner, cleanup);

		registrationOwner.dispose();

		expect(cleanup).not.toHaveBeenCalled();
		expect(cleanupRegistrationCount(target)).toBe(0);

		target.dispose();
		expect(cleanup).not.toHaveBeenCalled();
	});

	it("manually releases owner-bound cleanup from both owners", () => {
		const target = Owner();
		const registrationOwner = Owner();
		const cleanup = vi.fn();
		const release = target.onCleanup(registrationOwner, cleanup);

		release();
		release();

		expect(cleanupRegistrationCount(target)).toBe(0);
		expect(cleanupRegistrationCount(registrationOwner)).toBe(0);
		target.dispose();
		registrationOwner.dispose();
		expect(cleanup).not.toHaveBeenCalled();
	});

	it("settles owner-bound cleanup registration when either owner is already disposed", () => {
		const disposedTarget = Owner();
		const liveRegistrationOwner = Owner();
		const targetCleanup = vi.fn();
		disposedTarget.dispose();

		disposedTarget.onCleanup(liveRegistrationOwner, targetCleanup);

		expect(targetCleanup).toHaveBeenCalledOnce();
		expect(cleanupRegistrationCount(liveRegistrationOwner)).toBe(0);

		const liveTarget = Owner();
		const disposedRegistrationOwner = Owner();
		const registrationCleanup = vi.fn();
		disposedRegistrationOwner.dispose();

		liveTarget.onCleanup(disposedRegistrationOwner, registrationCleanup);
		liveTarget.dispose();

		expect(registrationCleanup).not.toHaveBeenCalled();
		expect(cleanupRegistrationCount(liveTarget)).toBe(0);
		liveRegistrationOwner.dispose();
	});

	it("treats the receiver as its own registration owner without duplicating registration", () => {
		const owner = Owner();
		const cleanup = vi.fn();
		owner.onCleanup(owner, cleanup);

		expect(cleanupRegistrationCount(owner)).toBe(1);

		owner.dispose();

		expect(cleanup).toHaveBeenCalledOnce();
	});

	it("creates one stable signal lazily and does not allocate it during disposal", () => {
		const owner = Owner();
		const controllerSlot = owner as unknown as { abortController: AbortController | null };

		expect(controllerSlot.abortController).toBeNull();
		owner.dispose();
		expect(controllerSlot.abortController).toBeNull();

		const signal = owner.signal;
		expect(controllerSlot.abortController).toBeInstanceOf(AbortController);
		expect(signal.aborted).toBe(true);
		expect(owner.signal).toBe(signal);
		expect(controllerSlot.abortController?.signal).toBe(signal);
	});

	it("aborts an existing signal synchronously before cleanup and only once", () => {
		const owner = Owner();
		const signal = owner.signal;
		const phases: string[] = [];
		const abortListener = vi.fn(() => {
			phases.push("abort");
		});
		signal.addEventListener("abort", abortListener);
		owner.onCleanup(() => {
			phases.push(`cleanup:${signal.aborted}`);
		});

		expect(signal.aborted).toBe(false);
		owner.dispose();
		owner.dispose();

		expect(signal.aborted).toBe(true);
		expect(phases).toEqual(["abort", "cleanup:true"]);
		expect(abortListener).toHaveBeenCalledOnce();
		expect(owner.signal).toBe(signal);
	});

	it("gives State instances the same Owner lifetime signal", () => {
		const owner = Owner();
		const state = State(owner, 1);
		const signal = state.signal;

		expect(signal.aborted).toBe(false);
		state.dispose();
		expect(signal.aborted).toBe(true);
		expect(state.signal).toBe(signal);

		owner.dispose();
	});

	it("preserves subclass identity and lifecycle hooks", () => {
		const beforeDispose = vi.fn();

		class TestOwner extends Owner {
			protected override beforeDispose (): void {
				beforeDispose();
			}
		}

		const owner = new TestOwner();

		expect(owner).toBeInstanceOf(TestOwner);
		expect(owner).toBeInstanceOf(Owner);

		owner.dispose();

		expect(beforeDispose).toHaveBeenCalledOnce();
	});

	it("exposes the synchronous disposal phase across hooks and cleanup", () => {
		const phases: Array<readonly [string, boolean, boolean]> = [];
		const owner = new class extends Owner {
			protected beforeDispose (): void {
				phases.push(["before", this.disposed, this.disposing]);
				this.dispose();
			}

			protected afterDispose (): void {
				phases.push(["after", this.disposed, this.disposing]);
			}
		}();

		owner.onCleanup(() => {
			phases.push(["cleanup", owner.disposed, owner.disposing]);
		});

		expect(owner.disposed).toBe(false);
		expect(owner.disposing).toBe(false);
		owner.dispose();

		expect(phases).toEqual([
			["before", true, true],
			["cleanup", true, true],
			["after", true, true],
		]);
		expect(owner.disposed).toBe(true);
		expect(owner.disposing).toBe(false);
	});

	it("runs later cleanup and afterDispose, reporting every cleanup error instead of throwing", () => {
		const firstCleanupError = new Error("first cleanup failed");
		const laterCleanupError = new Error("later cleanup failed");
		const phases: string[] = [];
		const owner = new class extends Owner {
			protected override afterDispose (): void {
				phases.push("after");
			}
		}();
		owner.onCleanup(() => {
			phases.push("first cleanup");
			throw firstCleanupError;
		});
		owner.onCleanup(() => {
			phases.push("later cleanup");
			throw laterCleanupError;
		});

		const reported = captureReported();
		try {
			expect.soft(() => owner.dispose()).not.toThrow();
			expect.soft(reported.errors).toEqual([firstCleanupError, laterCleanupError]);
		} finally {
			reported.restore();
		}

		expect.soft(phases).toEqual(["first cleanup", "later cleanup", "after"]);
		expect.soft(owner.disposed).toBe(true);
		expect(owner.disposing).toBe(false);
	});

	it("clears the disposal phase when a lifecycle hook throws", () => {
		const owner = new class extends Owner {
			protected beforeDispose (): void {
				throw new Error("lifecycle failed");
			}
		}();

		const reported = captureReported();
		try {
			expect(() => owner.dispose()).not.toThrow();
			expect(reported.messages()).toEqual(["lifecycle failed"]);
		} finally {
			reported.restore();
		}
		expect(owner.disposed).toBe(true);
		expect(owner.disposing).toBe(false);
	});

	it.each(["abort", "before", "cleanup"] as const)("settles every Owner phase when %s is the first failing phase", (firstFailure) => {
		const errors = {
			abort: new Error("abort failed"),
			before: new Error("before failed"),
			cleanup: new Error("cleanup failed"),
		};
		const phases: string[] = [];
		const failureOrder = ["abort", "before", "cleanup"] as const;
		const mustFail = (phase: keyof typeof errors) => failureOrder.indexOf(phase) >= failureOrder.indexOf(firstFailure);
		const owner = new class extends Owner {
			protected override beforeDispose (): void {
				phases.push("before");
				this.dispose();
				if (mustFail("before")) throw errors.before;
			}

			protected override afterDispose (): void {
				phases.push("after");
				this.dispose();
			}
		}();
		const signal = owner.signal;
		let abortSpy: ReturnType<typeof vi.spyOn> | null = null;
		if (firstFailure === "abort") {
			const controller = (owner as unknown as { abortController: AbortController }).abortController;
			abortSpy = vi.spyOn(controller, "abort").mockImplementation(() => {
				phases.push("abort");
				owner.dispose();
				throw errors.abort;
			});
		} else {
			signal.addEventListener("abort", () => {
				phases.push("abort");
				owner.dispose();
			});
		}
		owner.onCleanup(() => {
			phases.push("cleanup");
			owner.dispose();
			if (mustFail("cleanup")) throw errors.cleanup;
		});
		owner.onCleanup(() => {
			phases.push("later cleanup");
			throw new Error("later cleanup failed");
		});

		const reported = captureReported();
		try {
			expect.soft(() => owner.dispose()).not.toThrow();
			owner.dispose();
			expect.soft(reported.errors[0]).toBe(errors[firstFailure]);
		} finally {
			reported.restore();
			abortSpy?.mockRestore();
		}

		expect.soft(phases).toEqual(["abort", "before", "cleanup", "later cleanup", "after"]);
		expect.soft(owner.disposed).toBe(true);
		expect(owner.disposing).toBe(false);
	});
});

describe("Owner.release", () => {
	class ReusableOwner extends Owner {
		override release (): void {
			super.release();
		}
	}

	it("runs current cleanups once in order, and leaves the owner alive", () => {
		const owner = new ReusableOwner();
		const log: string[] = [];
		owner.onCleanup(() => log.push("first"));
		owner.onCleanup(() => log.push("second"));

		owner.release();
		expect(log).toEqual(["first", "second"]);
		expect(owner.disposed).toBe(false);
		expect(owner.disposing).toBe(false);

		owner.release();
		expect(log).toEqual(["first", "second"]);
	});

	it("runs cleanups registered after a release at the next release, and at disposal", () => {
		const owner = new ReusableOwner();
		const log: string[] = [];
		owner.onCleanup(() => log.push("generation 1"));
		owner.release();

		owner.onCleanup(() => log.push("generation 2"));
		owner.release();
		expect(log).toEqual(["generation 1", "generation 2"]);

		owner.onCleanup(() => log.push("generation 3"));
		owner.dispose();
		expect(log).toEqual(["generation 1", "generation 2", "generation 3"]);
	});

	it("does not run disposal hooks", () => {
		const log: string[] = [];

		class HookedOwner extends ReusableOwner {
			protected override beforeDispose (): void {
				log.push("before");
			}

			protected override afterDispose (): void {
				log.push("after");
			}
		}

		const owner = new HookedOwner();
		owner.release();
		expect(log).toEqual([]);

		owner.dispose();
		expect(log).toEqual(["before", "after"]);
	});

	it("aborts the current signal and gives a fresh one afterwards", () => {
		const owner = new ReusableOwner();
		const first = owner.signal;
		const reasons: string[] = [];
		first.addEventListener("abort", () => reasons.push("aborted"));

		owner.release();
		expect(first.aborted).toBe(true);
		expect(reasons).toEqual(["aborted"]);

		const second = owner.signal;
		expect(second).not.toBe(first);
		expect(second.aborted).toBe(false);

		owner.dispose();
		expect(second.aborted).toBe(true);
	});

	it("gives the next generation's signal to a cleanup or abort listener reading it mid-release", () => {
		const owner = new ReusableOwner();
		const first = owner.signal;
		let fromCleanup: AbortSignal | undefined;
		let fromListener: AbortSignal | undefined;
		first.addEventListener("abort", () => {
			fromListener = owner.signal;
		});
		owner.onCleanup(() => {
			fromCleanup = owner.signal;
		});

		owner.release();
		expect(fromListener?.aborted).toBe(false);
		expect(fromCleanup).toBe(fromListener);
		expect(owner.signal).toBe(fromCleanup);
	});

	it("keeps a cleanup registered during a release for the next generation", () => {
		const owner = new ReusableOwner();
		const log: string[] = [];
		owner.onCleanup(() => {
			log.push("first");
			owner.onCleanup(() => log.push("registered during release"));
		});
		owner.onCleanup(() => log.push("second"));

		owner.release();
		expect(log).toEqual(["first", "second"]);

		owner.release();
		expect(log).toEqual(["first", "second", "registered during release"]);
	});

	it("does not run a cleanup that an earlier cleanup unregistered, and does not disturb the next generation", () => {
		const owner = new ReusableOwner();
		const log: string[] = [];
		let unregisterMiddle: () => void = () => undefined;
		let unregisterLast: () => void = () => undefined;
		owner.onCleanup(() => {
			log.push("first");
			unregisterMiddle();
			unregisterLast();
			owner.onCleanup(() => log.push("next generation"));
		});
		unregisterMiddle = owner.onCleanup(() => log.push("middle"));
		unregisterLast = owner.onCleanup(() => log.push("last"));

		owner.release();
		expect(log).toEqual(["first"]);

		owner.dispose();
		expect(log).toEqual(["first", "next generation"]);
	});

	it("unlinks a next-generation cleanup normally during a release", () => {
		const owner = new ReusableOwner();
		const log: string[] = [];
		owner.onCleanup(() => {
			owner.onCleanup(() => log.push("kept 1"));
			const unregister = owner.onCleanup(() => log.push("removed"));
			owner.onCleanup(() => log.push("kept 2"));
			unregister();
		});

		owner.release();
		owner.release();
		expect(log).toEqual(["kept 1", "kept 2"]);
	});

	it("runs every cleanup when some throw, reporting each error instead of throwing", () => {
		const owner = new ReusableOwner();
		const log: string[] = [];
		owner.onCleanup(() => {
			throw new Error("first failure");
		});
		owner.onCleanup(() => {
			log.push("still ran");
			throw new Error("second failure");
		});

		const reported = captureReported();
		try {
			expect(() => owner.release()).not.toThrow();
			expect(reported.messages()).toEqual(["first failure", "second failure"]);
		} finally {
			reported.restore();
		}
		expect(log).toEqual(["still ran"]);

		owner.onCleanup(() => log.push("next generation"));
		owner.release();
		expect(log).toEqual(["still ran", "next generation"]);
	});

	it("still runs the rest once when a cleanup disposes the owner mid-release", () => {
		const owner = new ReusableOwner();
		const log: string[] = [];
		owner.onCleanup(() => {
			log.push("disposing");
			owner.dispose();
		});
		owner.onCleanup(() => log.push("rest"));

		owner.release();
		expect(log).toEqual(["disposing", "rest"]);
		expect(owner.disposed).toBe(true);
	});

	it("handles a nested release from a cleanup", () => {
		const owner = new ReusableOwner();
		const log: string[] = [];
		owner.onCleanup(() => {
			log.push("outer");
			owner.onCleanup(() => log.push("next generation"));
			owner.release();
		});
		owner.onCleanup(() => log.push("rest"));

		owner.release();
		expect(log).toEqual(["outer", "next generation", "rest"]);
	});

	it("is a no-op once disposed or while disposing", () => {
		const owner = new ReusableOwner();
		const log: string[] = [];
		owner.onCleanup(() => {
			owner.release();
			log.push("disposal cleanup");
		});
		owner.onCleanup(() => log.push("second"));
		owner.dispose();
		expect(log).toEqual(["disposal cleanup", "second"]);

		owner.release();
		expect(log).toEqual(["disposal cleanup", "second"]);
		expect(owner.signal.aborted).toBe(true);
	});

	it("disposes bound states and ends subscriptions and two-owner registrations, leaving the owner usable", () => {
		const owner = new ReusableOwner();
		const other = Owner();
		const bound = State(owner, 1);
		const source = State(other, 1);
		const seen: number[] = [];
		source.subscribeImmediate(owner, value => seen.push(value));
		let otherCleanupRan = false;
		other.onCleanup(owner, () => {
			otherCleanupRan = true;
		});
		let ownerSideRan = false;
		owner.onCleanup(other, () => {
			ownerSideRan = true;
		});

		owner.release();
		expect(bound.disposed).toBe(true);
		source.set(2);
		expect(seen).toEqual([]);
		expect(ownerSideRan).toBe(true);

		other.dispose();
		expect(otherCleanupRan).toBe(false);

		const rebound = State(owner, 5);
		expect(rebound.disposed).toBe(false);
		owner.dispose();
		expect(rebound.disposed).toBe(true);
	});
});

describe("State", () => {
	it("can be constructed with or without new and still supports instanceof", () => {
		const owner = mountedOwner();
		const withNew = new State(owner, 1);
		const withoutNew = State(owner, 1);

		expect(withNew).toBeInstanceOf(State);
		expect(withoutNew).toBeInstanceOf(State);
	});

	it("treats readonly states as State instances without reporting them mutable", () => {
		const owner = mountedOwner();
		const mutableState = State(owner, 1);
		const readonlyState = State.Readonly(1);

		expect(mutableState).toBeInstanceOf(State);
		expect(readonlyState).toBeInstanceOf(State);
		expect(mutableState.isMutable()).toBe(true);
		expect(readonlyState.isMutable()).toBe(false);
	});

	it("supports prototype extension through State.extend", () => {
		const StateClass = State.extend<number>();
		const previousExtension = StateClass.prototype.testStateExtension;
		const owner = mountedOwner();

		StateClass.prototype.testStateExtension = function testStateExtension () {
			return this.value;
		};

		expect(State(owner, 3).testStateExtension()).toBe(3);

		if (previousExtension) {
			StateClass.prototype.testStateExtension = previousExtension;
			return;
		}

		delete (StateClass.prototype as { testStateExtension?: () => number }).testStateExtension;
	});

	it("stores and updates values", () => {
		const state = State(mountedOwner(), 1);

		expect(state.value).toBe(1);

		state.update((currentValue) => currentValue + 1);
		expect(state.value).toBe(2);
	});

	it("notifies immediate and queued subscribers when update returns the current value", async () => {
		const state = State(mountedOwner(), "ready");
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		state.subscribeImmediateUnbound(immediateListener);
		state.subscribeUnbound(queuedListener);

		const returnedValue = state.update((currentValue) => currentValue);

		expect(returnedValue, "update should return the current value when the updater returns it unchanged").toBe("ready");
		expect(immediateListener, "update should still notify immediate subscribers even when the effective value is unchanged").toHaveBeenCalledOnce();
		expect(immediateListener, "immediate subscribers should receive equal current and previous values").toHaveBeenCalledWith("ready", "ready");

		await flushEffects();

		expect(queuedListener, "update should still notify queued subscribers even when the effective value is unchanged").toHaveBeenCalledOnce();
		expect(queuedListener, "queued subscribers should receive equal current and previous values").toHaveBeenCalledWith("ready", "ready");
		expect(state.value, "update(current => current) should leave the stored state value unchanged").toBe("ready");
	});

	it("applies fix when update returns the current value", async () => {
		const fix = vi.fn((value: string) => value === "ready" ? "READY" : value.trim());
		const state = State(mountedOwner(), " ready ", { fix });
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		state.subscribeImmediateUnbound(immediateListener);
		state.subscribeUnbound(queuedListener);

		expect(state.value).toBe("ready");

		expect(state.update((currentValue) => currentValue)).toBe("READY");
		await flushEffects();

		expect(state.value).toBe("READY");
		expect(immediateListener).toHaveBeenCalledTimes(1);
		expect(immediateListener).toHaveBeenCalledWith("READY", "ready");
		expect(queuedListener).toHaveBeenCalledTimes(1);
		expect(queuedListener).toHaveBeenCalledWith("READY", "ready");
		expect(fix).toHaveBeenCalledTimes(2);
		expect(fix).toHaveBeenNthCalledWith(1, " ready ");
		expect(fix).toHaveBeenNthCalledWith(2, "ready");
	});

	it("treats undefined from update as a keep-current sentinel", async () => {
		const state = State(mountedOwner(), "ready");
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		state.subscribeImmediateUnbound(immediateListener);
		state.subscribeUnbound(queuedListener);

		const returnedValue = state.update(() => undefined as never);

		expect(returnedValue, "update should return the current value when undefined means keep the current state").toBe("ready");
		expect(state.value, "update(() => undefined) should keep the stored state value unchanged").toBe("ready");
		expect(immediateListener, "update(() => undefined) should still notify immediate subscribers exactly once").toHaveBeenCalledOnce();
		expect(immediateListener, "immediate subscribers should receive the retained value as both current and previous values").toHaveBeenCalledWith("ready", "ready");

		await flushEffects();

		expect(queuedListener, "update(() => undefined) should still notify queued subscribers exactly once").toHaveBeenCalledOnce();
		expect(queuedListener, "queued subscribers should receive the retained value as both current and previous values").toHaveBeenCalledWith("ready", "ready");
	});

	/** Verifies clear updates the stored value without notifying immediate or queued listeners. */
	it("clears values without notifying listeners", async () => {
		const state = State(mountedOwner(), "idle");
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		state.subscribeImmediateUnbound(immediateListener);
		state.subscribeUnbound(queuedListener);

		state.clear("done");

		expect(state.value, "clear should replace the current value immediately").toBe("done");
		expect(immediateListener, "clear should not notify immediate listeners").not.toHaveBeenCalled();

		await flushEffects();

		expect(queuedListener, "clear should not notify queued listeners").not.toHaveBeenCalled();
	});

	it("batches queued subscribers with the original and final values", async () => {
		const state = State(mountedOwner(), "idle");
		const calls: Array<[string, string]> = [];
		const unsubscribe = state.subscribeUnbound((value, previousValue) => {
			calls.push([previousValue, value]);
		});

		state.set("running");
		state.set("done");
		await flushEffects();

		unsubscribe();
		state.set("complete");
		await flushEffects();

		expect(calls).toEqual([["idle", "done"]]);
	});

	it("settles every queued listener, reporting a throwing one, and does not starve later listeners", () => {
		const scheduled: VoidFunction[] = [];
		const queueMicrotaskSpy = vi.spyOn(globalThis, "queueMicrotask").mockImplementation(callback => scheduled.push(callback));
		const owner = mountedOwner();
		const state = State(owner, 0);
		const error = new Error("first queued listener failed");
		const calls: string[] = [];
		const releaseThrowing = state.subscribeUnbound(() => {
			calls.push("first");
			throw error;
		});
		state.subscribeUnbound(() => calls.push("later"));

		try {
			state.set(1);
			expect.soft(reportedBy(() => scheduled.shift()!())).toEqual([error]);
			expect.soft(calls).toEqual(["first", "later"]);

			releaseThrowing();
			state.set(2);
			expect.soft(scheduled).toHaveLength(1);
			scheduled.shift()?.();
			expect(calls).toEqual(["first", "later", "later"]);
		} finally {
			queueMicrotaskSpy.mockRestore();
			owner.remove();
		}
	});

	it("preserves the current queued batch when a listener schedules a reentrant update", () => {
		const scheduled: VoidFunction[] = [];
		const queueMicrotaskSpy = vi.spyOn(globalThis, "queueMicrotask").mockImplementation(callback => scheduled.push(callback));
		const owner = mountedOwner();
		const state = State(owner, 0);
		const laterCalls: Array<[number, number]> = [];
		state.subscribeUnbound(value => {
			if (value === 1) state.set(2);
		});
		state.subscribeUnbound((value, previousValue) => laterCalls.push([value, previousValue]));

		try {
			state.set(1);
			expect(scheduled).toHaveLength(1);
			scheduled.shift()!();
			expect.soft(laterCalls, "later listeners should receive the intact current batch").toEqual([[1, 0]]);
			expect.soft(scheduled, "the reentrant update should schedule a second flush").toHaveLength(1);
			scheduled.shift()?.();
			expect(laterCalls, "the second flush should deliver the reentrant update").toEqual([[1, 0], [2, 1]]);
		} finally {
			queueMicrotaskSpy.mockRestore();
			owner.remove();
		}
	});

	it("supports immediate subscribers for state derivation", () => {
		const state = State(mountedOwner(), "idle");
		const calls: Array<[string, string]> = [];
		const unsubscribe = state.subscribeImmediateUnbound((value, previousValue) => {
			calls.push([previousValue, value]);
		});

		state.set("running");
		state.set("done");
		unsubscribe();

		expect(calls).toEqual([
			["idle", "running"],
			["running", "done"],
		]);
	});

	it("preserves immediate listener order and queued coalescing across a reentrant set", async () => {
		const owner = mountedOwner();
		const state = State(owner, 0);
		const immediateCalls: Array<[number, number]> = [];
		const queuedCalls: Array<[number, number]> = [];
		state.subscribeImmediateUnbound(value => {
			if (value === 1) state.set(2);
		});
		state.subscribeImmediateUnbound((value, previousValue) => immediateCalls.push([value, previousValue]));
		state.subscribeUnbound((value, previousValue) => queuedCalls.push([value, previousValue]));

		state.set(1);
		expect.soft(immediateCalls).toEqual([[1, 0], [2, 1]]);
		await flushEffects();
		expect(queuedCalls).toEqual([[2, 0]]);
		owner.remove();
	});

	it("does not notify queued listeners for identical values", async () => {
		const state = State(mountedOwner(), "ready");
		const listener = vi.fn();

		state.subscribeUnbound(listener);
		state.set("ready");
		await flushEffects();

		expect(listener).not.toHaveBeenCalled();
	});

	it("binds queued subscriptions to an owner", async () => {
		const state = State(mountedOwner(), 0);
		const owner = mountedOwner();
		const calls: number[] = [];

		state.subscribe(owner, (value) => {
			calls.push(value);
		});

		state.set(1);
		await flushEffects();
		owner.remove();
		state.set(2);
		await flushEffects();

		expect(calls).toEqual([1]);
	});

	it("allows queued owner-bound subscriptions to be manually released", async () => {
		const state = State(mountedOwner(), 0);
		const owner = mountedOwner();
		const listener = vi.fn();
		const cleanup = state.subscribe(owner, listener);

		cleanup();
		state.set(1);
		await flushEffects();

		expect(listener).not.toHaveBeenCalled();
	});

	it("immediately tears down queued owner-bound subscriptions when the owner is already disposed", async () => {
		const state = State(mountedOwner(), 0);
		const owner = mountedOwner();
		const listener = vi.fn();

		owner.remove();
		state.subscribe(owner, listener);
		state.set(1);
		await flushEffects();

		expect(listener).not.toHaveBeenCalled();
	});

	it("maps values into a derived state until the owner is disposed", () => {
		const sourceOwner = mountedOwner();
		const source = State(sourceOwner, 2);
		const owner = mountedOwner();
		const mapped = source.$map(owner, (value) => `value:${value}`);

		expect(mapped.value).toBe("value:2");

		source.set(4);
		expect(mapped.value).toBe("value:4");

		owner.remove();
		expect(mapped.disposed).toBe(true);

		source.set(5);
		expect(mapped.value).toBe("value:4");
	});

	/** Verifies mapped states apply fix and equality options to initial and updated values. */
	it("applies fix and equality options to mapped states", async () => {
		const sourceOwner = mountedOwner();
		const source = State(sourceOwner, " ready ");
		const owner = mountedOwner();
		const fix = vi.fn((value: string) => value.trim());
		const equals = vi.fn((currentValue: string, nextValue: string) => currentValue === nextValue);
		const mapped = source.$map(owner, (value) => value, { fix, equals });
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		mapped.subscribeImmediateUnbound(immediateListener);
		mapped.subscribeUnbound(queuedListener);

		expect(mapped.value).toBe("ready");
		expect(fix).toHaveBeenCalledTimes(1);
		expect(fix).toHaveBeenNthCalledWith(1, " ready ");

		source.set("ready");
		await flushEffects();

		expect(mapped.value).toBe("ready");
		expect(immediateListener).not.toHaveBeenCalled();
		expect(queuedListener).not.toHaveBeenCalled();
		expect(fix).toHaveBeenCalledTimes(2);
		expect(fix).toHaveBeenNthCalledWith(2, "ready");
		expect(equals).toHaveBeenCalledTimes(1);
		expect(equals).toHaveBeenNthCalledWith(1, "ready", "ready");

		source.set(" next ");
		await flushEffects();

		expect(mapped.value).toBe("next");
		expect(immediateListener).toHaveBeenCalledTimes(1);
		expect(immediateListener).toHaveBeenCalledWith("next", "ready");
		expect(queuedListener).toHaveBeenCalledTimes(1);
		expect(queuedListener).toHaveBeenCalledWith("next", "ready");
		expect(fix).toHaveBeenCalledTimes(3);
		expect(fix).toHaveBeenNthCalledWith(3, " next ");
		expect(equals).toHaveBeenCalledTimes(3);
		expect(equals).toHaveBeenNthCalledWith(2, "ready", "next");
		expect(equals).toHaveBeenNthCalledWith(3, "ready", "next");

		owner.remove();
		sourceOwner.remove();
	});

	it("groups state values with both call and constructor forms", () => {
		const owner = mountedOwner();
		const count = State(owner, 1);
		const label = State(owner, "one");
		const groupedFromCall = State.Group(owner, {
			count,
			label,
		});
		const groupedFromNew = new State.Group(owner, {
			count,
			label,
		});

		expect(groupedFromCall.value).toEqual({
			count: 1,
			label: "one",
		});
		expect(groupedFromNew.value).toEqual({
			count: 1,
			label: "one",
		});
	});

	it("supports mapper overloads with both call and constructor forms", async () => {
		const owner = mountedOwner();
		const count = State(owner, 1);
		const label = State(owner, "one");
		const groupedFromCall = State.Group(owner, {
			count,
			label,
		}, ({ count: currentCount, label: currentLabel }) => `${currentLabel}:${currentCount}`);
		const groupedFromNew = new State.Group(owner, {
			count,
			label,
		}, ({ count: currentCount, label: currentLabel }) => ({
			summary: `${currentLabel}:${currentCount}`,
			ready: currentCount > 0,
		}));

		expect(groupedFromCall.value).toBe("one:1");
		expect(groupedFromNew.value).toEqual({
			summary: "one:1",
			ready: true,
		});

		count.set(2);
		label.set("two");

		expect(groupedFromCall.value).toBe("two:2");
		expect(groupedFromNew.value).toEqual({
			summary: "two:2",
			ready: true,
		});
	});

	/** Verifies State.Group applies fix and equality options to grouped snapshots. */
	it("applies fix and equality options to grouped state objects", async () => {
		const owner = mountedOwner();
		const count = State(owner, 1);
		const label = State(owner, " one ");
		const fix = vi.fn((value: { count: number; label: string }) => ({
			count: value.count,
			label: value.label.trim(),
		}));
		const equals = vi.fn((currentValue: { count: number; label: string }, nextValue: { count: number; label: string }) => {
			return currentValue.count === nextValue.count && currentValue.label === nextValue.label;
		});
		const grouped = State.Group(owner, { count, label }, { fix, equals });
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		grouped.subscribeImmediateUnbound(immediateListener);
		grouped.subscribeUnbound(queuedListener);

		expect(grouped.value).toEqual({
			count: 1,
			label: "one",
		});
		expect(fix).toHaveBeenCalledTimes(1);
		expect(fix).toHaveBeenNthCalledWith(1, {
			count: 1,
			label: " one ",
		});

		label.set("one");
		await flushEffects();

		expect(grouped.value).toEqual({
			count: 1,
			label: "one",
		});
		expect(immediateListener).not.toHaveBeenCalled();
		expect(queuedListener).not.toHaveBeenCalled();
		expect(fix).toHaveBeenCalledTimes(2);
		expect(fix).toHaveBeenNthCalledWith(2, {
			count: 1,
			label: "one",
		});
		expect(equals).toHaveBeenCalledTimes(1);
		expect(equals).toHaveBeenNthCalledWith(1, {
			count: 1,
			label: "one",
		}, {
			count: 1,
			label: "one",
		});

		count.set(2);
		await flushEffects();

		expect(grouped.value).toEqual({
			count: 2,
			label: "one",
		});
		expect(immediateListener).toHaveBeenCalledTimes(1);
		expect(immediateListener).toHaveBeenCalledWith({
			count: 2,
			label: "one",
		}, {
			count: 1,
			label: "one",
		});
		expect(queuedListener).toHaveBeenCalledTimes(1);
		expect(queuedListener).toHaveBeenCalledWith({
			count: 2,
			label: "one",
		}, {
			count: 1,
			label: "one",
		});
		expect(fix).toHaveBeenCalledTimes(3);
		expect(fix).toHaveBeenNthCalledWith(3, {
			count: 2,
			label: "one",
		});
		expect(equals).toHaveBeenCalledTimes(3);
		expect(equals).toHaveBeenNthCalledWith(2, {
			count: 1,
			label: "one",
		}, {
			count: 2,
			label: "one",
		});
		expect(equals).toHaveBeenNthCalledWith(3, {
			count: 1,
			label: "one",
		}, {
			count: 2,
			label: "one",
		});

		owner.remove();
	});

	/** Verifies State.Group mapper overloads also honor fix and equality options. */
	it("applies fix and equality options to grouped mapper overloads", async () => {
		const owner = mountedOwner();
		const count = State(owner, 1);
		const label = State(owner, "one");
		const fix = vi.fn((value: string) => value.trim().toUpperCase());
		const equals = vi.fn((currentValue: string, nextValue: string) => currentValue === nextValue);
		const grouped = State.Group(owner, { count, label }, ({ count: currentCount, label: currentLabel }) => ` ${currentLabel}:${currentCount} `, { fix, equals });
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		grouped.subscribeImmediateUnbound(immediateListener);
		grouped.subscribeUnbound(queuedListener);

		expect(grouped.value).toBe("ONE:1");
		expect(fix).toHaveBeenCalledTimes(1);
		expect(fix).toHaveBeenNthCalledWith(1, " one:1 ");

		label.set("One");
		await flushEffects();

		expect(grouped.value).toBe("ONE:1");
		expect(immediateListener).not.toHaveBeenCalled();
		expect(queuedListener).not.toHaveBeenCalled();
		expect(fix).toHaveBeenCalledTimes(2);
		expect(fix).toHaveBeenNthCalledWith(2, " One:1 ");
		expect(equals).toHaveBeenCalledTimes(1);
		expect(equals).toHaveBeenNthCalledWith(1, "ONE:1", "ONE:1");

		count.set(2);
		await flushEffects();

		expect(grouped.value).toBe("ONE:2");
		expect(immediateListener).toHaveBeenCalledTimes(1);
		expect(immediateListener).toHaveBeenCalledWith("ONE:2", "ONE:1");
		expect(queuedListener).toHaveBeenCalledTimes(1);
		expect(queuedListener).toHaveBeenCalledWith("ONE:2", "ONE:1");
		expect(fix).toHaveBeenCalledTimes(3);
		expect(fix).toHaveBeenNthCalledWith(3, " One:2 ");
		expect(equals).toHaveBeenCalledTimes(3);
		expect(equals).toHaveBeenNthCalledWith(2, "ONE:1", "ONE:2");
		expect(equals).toHaveBeenNthCalledWith(3, "ONE:1", "ONE:2");

		owner.remove();
	});

	it("passes the previous grouped snapshot to mapper overloads", async () => {
		const owner = mountedOwner();
		const count = State(owner, 1);
		const label = State(owner, "one");
		const mapper = vi.fn((values: { count: number; label: string }, old: { count: number; label: string } | undefined) => ({ values, old }));
		const grouped = State.Group(owner, {
			count,
			label,
		}, mapper);

		expect(mapper).toHaveBeenCalledTimes(1);
		expect(mapper).toHaveBeenNthCalledWith(1, {
			count: 1,
			label: "one",
		}, undefined);
		expect(grouped.value).toEqual({
			values: {
				count: 1,
				label: "one",
			},
			old: undefined,
		});

		count.set(2);
		label.set("two");
		expect(mapper).toHaveBeenCalledTimes(1);

		const next = grouped.value;
		expect(mapper).toHaveBeenCalledTimes(2);
		expect(mapper).toHaveBeenNthCalledWith(2, {
			count: 2,
			label: "two",
		}, {
			count: 1,
			label: "one",
		});
		expect(next).toEqual({
			values: {
				count: 2,
				label: "two",
			},
			old: {
				count: 1,
				label: "one",
			},
		});
	});

	it("reads grouped states synchronously, and notifies their listeners on the next tick", async () => {
		const owner = mountedOwner();
		const count = State(owner, 0);
		const grouped = State.Group(owner, { count });
		const listener = vi.fn();
		grouped.subscribeImmediate(owner, listener);

		count.set(1);
		expect(grouped.value.count).toBe(1);
		expect(listener).not.toHaveBeenCalled();

		await flushEffects();
		expect(listener).toHaveBeenCalledTimes(1);
	});

	it("coalesces multiple source updates into one grouped update per tick", async () => {
		const owner = mountedOwner();
		const count = State(owner, 0);
		const label = State(owner, "zero");
		const grouped = State.Group(owner, { count, label });
		const calls: Array<[{ count: number; label: string }, { count: number; label: string }]> = [];

		grouped.subscribeImmediateUnbound((value, previousValue) => {
			calls.push([previousValue, value]);
		});

		count.set(1);
		label.set("one");
		count.set(2);

		await flushEffects();

		expect(calls).toEqual([
			[
				{ count: 0, label: "zero" },
				{ count: 2, label: "one" },
			],
		]);
	});

	it("coalesces mapped grouped updates into one derived update per tick", async () => {
		const owner = mountedOwner();
		const count = State(owner, 0);
		const label = State(owner, "zero");
		const grouped = State.Group(owner, { count, label }, ({ count: currentCount, label: currentLabel }) => `${currentLabel}:${currentCount}`);
		const calls: Array<[string, string]> = [];

		grouped.subscribeImmediateUnbound((value, previousValue) => {
			calls.push([previousValue, value]);
		});

		count.set(1);
		label.set("one");
		count.set(2);

		await flushEffects();

		expect(calls).toEqual([
			["zero:0", "one:2"],
		]);
	});

	it("notifies an ImmediateGroup's immediate listeners inside the member's set", async () => {
		const owner = mountedOwner();
		const core = State(owner, 0);
		const bonuses = State(owner, new Map([["skill", 2]]));
		const value = State.ImmediateGroup(owner, { core, bonuses }, ({ core, bonuses }) => core + (bonuses.get("skill") ?? 0));
		const log: string[] = [];
		value.subscribeImmediateUnbound(next => log.push(`value ${next}`));
		core.subscribeImmediateUnbound(next => log.push(`core ${next}`));

		core.set(1);
		log.push("after set");
		await Promise.resolve();
		log.push("after microtask");

		expect(log).toEqual(["value 3", "core 1", "after set", "after microtask"]);
	});

	it("tells an ImmediateGroup's immediate listeners every change, and queued ones once per tick", async () => {
		const owner = mountedOwner();
		const count = State(owner, 0);
		const label = State(owner, "zero");
		const grouped = State.ImmediateGroup(owner, { count, label });
		const immediate: Array<[{ count: number; label: string }, { count: number; label: string }]> = [];
		const queued: Array<[{ count: number; label: string }, { count: number; label: string }]> = [];

		grouped.subscribeImmediateUnbound((value, previousValue) => immediate.push([previousValue, value]));
		grouped.subscribeUnbound((value, previousValue) => queued.push([previousValue, value]));

		count.set(1);
		label.set("one");
		count.set(2);

		expect(immediate).toEqual([
			[{ count: 0, label: "zero" }, { count: 1, label: "zero" }],
			[{ count: 1, label: "zero" }, { count: 1, label: "one" }],
			[{ count: 1, label: "one" }, { count: 2, label: "one" }],
		]);
		expect(queued).toEqual([]);

		await flushEffects();

		expect(queued).toEqual([
			[{ count: 0, label: "zero" }, { count: 2, label: "one" }],
		]);
	});

	it("tells a mapped ImmediateGroup's immediate listeners every change, and queued ones once per tick", async () => {
		const owner = mountedOwner();
		const count = State(owner, 0);
		const label = State(owner, "zero");
		const grouped = State.ImmediateGroup(owner, { count, label }, ({ count: currentCount, label: currentLabel }) => `${currentLabel}:${currentCount}`);
		const immediate: Array<[string, string]> = [];
		const queued: Array<[string, string]> = [];

		grouped.subscribeImmediateUnbound((value, previousValue) => immediate.push([previousValue, value]));
		grouped.subscribeUnbound((value, previousValue) => queued.push([previousValue, value]));

		count.set(1);
		label.set("one");
		count.set(2);

		expect(immediate).toEqual([
			["zero:0", "zero:1"],
			["zero:1", "one:1"],
			["one:1", "one:2"],
		]);
		expect(queued).toEqual([]);

		await flushEffects();

		expect(queued).toEqual([
			["zero:0", "one:2"],
		]);
	});

	it("supports empty grouped state objects", async () => {
		const owner = mountedOwner();
		const grouped = State.Group(owner, {});

		expect(grouped.value).toEqual({});

		await flushEffects();
		expect(grouped.value).toEqual({});
	});

	it("supports mapper overloads with empty grouped state objects", async () => {
		const owner = mountedOwner();
		const grouped = State.Group(owner, {}, () => "ready");

		expect(grouped.value).toBe("ready");

		await flushEffects();
		expect(grouped.value).toBe("ready");
	});

	it("disposes grouped states when their owner is disposed", () => {
		const owner = mountedOwner();
		const count = State(owner, 1);
		const grouped = State.Group(owner, { count });

		owner.remove();

		expect(grouped.disposed).toBe(true);
	});

	it("stops responding to source changes after grouped state disposal", async () => {
		const owner = mountedOwner();
		const count = State(owner, 1);
		const grouped = State.Group(owner, { count });

		grouped.dispose();
		count.set(2);
		await flushEffects();

		expect(grouped.value.count).toBe(1);
	});

	it("exposes memoized truthy and falsy derived states", () => {
		const source = State<string | null>(mountedOwner(), null);

		expect(source.$truthy).toBe(source.$truthy);
		expect(source.$falsy).toBe(source.$falsy);
		expect(source.$truthy.value).toBe(false);
		expect(source.$falsy.value).toBe(true);

		source.set("ready");

		expect(source.$truthy.value).toBe(true);
		expect(source.$falsy.value).toBe(false);
	});

	it("compares against plain values with equals", async () => {
		const owner = mountedOwner();
		const source = State(owner, "idle");
		const equals = source.$equals("idle");

		try {
			expect(equals.value).toBe(true);

			source.set("running");
			await flushEffects();

			expect(equals.value).toBe(false);
		}
		finally {
			owner.remove();
		}
	});

	it("compares against plain values with notEquals", async () => {
		const owner = mountedOwner();
		const source = State(owner, "idle");
		const notEquals = source.$notEquals("idle");

		try {
			expect(notEquals.value).toBe(false);

			source.set("running");
			await flushEffects();

			expect(notEquals.value).toBe(true);
		}
		finally {
			owner.remove();
		}
	});

	it("keeps equals true when comparing a state to itself", async () => {
		const owner = mountedOwner();
		const source = State(owner, "idle");
		const equals = source.$equals(owner, source);

		try {
			expect(equals.value).toBe(true);

			source.set("running");
			await flushEffects();

			expect(equals.value).toBe(true);
		}
		finally {
			owner.remove();
		}
	});

	it("keeps notEquals false when comparing a state to itself", async () => {
		const owner = mountedOwner();
		const source = State(owner, "idle");
		const notEquals = source.$notEquals(owner, source);

		try {
			expect(notEquals.value).toBe(false);

			source.set("running");
			await flushEffects();

			expect(notEquals.value).toBe(false);
		}
		finally {
			owner.remove();
		}
	});

	/** Verifies equals can compare against another state, react to both inputs, and keep its explicit owner. */
	it("compares against a reactive state comparator", async () => {
		const sourceOwner = mountedOwner();
		const comparatorOwner = mountedOwner();
		const source = State(sourceOwner, "idle");
		const comparator = State(comparatorOwner, "idle");
		const equals = source.$equals(sourceOwner, comparator);

		try {
			expect(equals.value, "state comparators should compare their current values").toBe(true);

			source.set("running");
			await flushEffects();

			expect(equals.value, "the derived boolean state should react to source changes").toBe(false);

			comparator.set("running");
			await flushEffects();

			expect(equals.value, "the derived boolean state should react to comparator changes").toBe(true);
			expect(equals.owner.get(), "the derived equality state should stay owned by its explicit owner").toBe(sourceOwner);

			comparatorOwner.remove();
			expect(equals.disposed, "disposing the comparator owner should not dispose the derived equality state").toBe(false);

			source.set("idle");
			await flushEffects();

			expect(equals.value, "the derived boolean state should keep reacting to source changes after comparator disposal").toBe(false);

			sourceOwner.remove();
			expect(equals.disposed, "disposing the source owner should dispose the derived equality state").toBe(true);
		}
		finally {
			comparatorOwner.remove();
			sourceOwner.remove();
		}
	});

	/** Verifies notEquals can compare against another state, react to both inputs, and keep its explicit owner. */
	it("compares against a reactive state comparator with notEquals", async () => {
		const sourceOwner = mountedOwner();
		const comparatorOwner = mountedOwner();
		const source = State(sourceOwner, "idle");
		const comparator = State(comparatorOwner, "idle");
		const notEquals = source.$notEquals(sourceOwner, comparator);

		try {
			expect(notEquals.value, "state comparators should compare their current values").toBe(false);

			source.set("running");
			await flushEffects();

			expect(notEquals.value, "the derived boolean state should react to source changes").toBe(true);

			comparator.set("running");
			await flushEffects();

			expect(notEquals.value, "the derived boolean state should react to comparator changes").toBe(false);
			expect(notEquals.owner.get(), "the derived inequality state should stay owned by its explicit owner").toBe(sourceOwner);

			comparatorOwner.remove();
			expect(notEquals.disposed, "disposing the comparator owner should not dispose the derived inequality state").toBe(false);

			source.set("idle");
			await flushEffects();

			expect(notEquals.value, "the derived boolean state should keep reacting to source changes after comparator disposal").toBe(true);

			sourceOwner.remove();
			expect(notEquals.disposed, "disposing the source owner should dispose the derived inequality state").toBe(true);
		}
		finally {
			comparatorOwner.remove();
			sourceOwner.remove();
		}
	});

	it("creates nullish fallback states with else", () => {
		const owner = mountedOwner();
		const source = State<string | null>(owner, null);
		let fallbackCalls = 0;
		const resolved = source.$else(owner, () => {
			fallbackCalls += 1;
			return "fallback";
		});

		expect(resolved.value).toBe("fallback");
		expect(fallbackCalls).toBe(1);

		source.set("value");
		expect(resolved.value).toBe("value");

		source.set(null);
		expect(resolved.value).toBe("fallback");
		expect(fallbackCalls).toBe(2);
	});

	/** Verifies else-derived states apply fix and equality options across fallback and source updates. */
	it("applies fix and equality options to else-derived states", async () => {
		const owner = mountedOwner();
		const source = State<string | null>(owner, null);
		const getValue = vi.fn(() => " fallback ");
		const fix = vi.fn((value: string) => value.trim());
		const equals = vi.fn((currentValue: string, nextValue: string) => currentValue === nextValue);
		const resolved = source.$else(owner, getValue, { fix, equals });
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		resolved.subscribeImmediateUnbound(immediateListener);
		resolved.subscribeUnbound(queuedListener);

		expect(resolved.value).toBe("fallback");
		expect(getValue).toHaveBeenCalledTimes(1);
		expect(fix).toHaveBeenCalledTimes(1);
		expect(fix).toHaveBeenNthCalledWith(1, " fallback ");

		source.set(" fallback ");
		await flushEffects();

		expect(resolved.value).toBe("fallback");
		expect(immediateListener).not.toHaveBeenCalled();
		expect(queuedListener).not.toHaveBeenCalled();
		expect(getValue).toHaveBeenCalledTimes(1);
		expect(fix).toHaveBeenCalledTimes(2);
		expect(fix).toHaveBeenNthCalledWith(2, " fallback ");
		expect(equals).toHaveBeenCalledTimes(1);
		expect(equals).toHaveBeenNthCalledWith(1, "fallback", "fallback");

		source.set("value");
		await flushEffects();

		expect(resolved.value).toBe("value");
		expect(immediateListener).toHaveBeenCalledTimes(1);
		expect(immediateListener).toHaveBeenCalledWith("value", "fallback");
		expect(queuedListener).toHaveBeenCalledTimes(1);
		expect(queuedListener).toHaveBeenCalledWith("value", "fallback");
		expect(fix).toHaveBeenCalledTimes(3);
		expect(fix).toHaveBeenNthCalledWith(3, "value");
		expect(equals).toHaveBeenCalledTimes(3);
		expect(equals).toHaveBeenNthCalledWith(2, "fallback", "value");
		expect(equals).toHaveBeenNthCalledWith(3, "fallback", "value");

		owner.remove();
	});

	it("disposes derived mapping states when the source is disposed", () => {
		const source = State(mountedOwner(), 1);
		const owner = mountedOwner();
		const mapped = source.$map(owner, (value) => value + 1);

		source.dispose();

		expect(mapped.disposed).toBe(true);
	});

	it("disposes else-derived states when the source is disposed", () => {
		const owner = mountedOwner();
		const source = State<string | null>(owner, null);
		const resolved = source.$else(owner, () => "fallback");

		expect(resolved.value, "the derived else-state should start with the fallback value").toBe("fallback");

		source.dispose();

		expect(resolved.disposed, "disposing the source should dispose the derived else-state").toBe(true);
		const reported = captureReported();
		try {
			expect(() => (resolved as unknown as { recompute (): void }).recompute(), "a disposed else-state should ignore recompute calls").not.toThrow();
			expect(reported.messages()).toEqual(["Disposed states cannot be modified."]);
		} finally {
			reported.restore();
		}

		owner.remove();
	});

	it("disposes a state when its creation owner is disposed", () => {
		const owner = mountedOwner();
		const state = State(owner, 1);

		owner.remove();

		expect(state.disposed).toBe(true);
	});

	/** Verifies clear can run from a state cleanup handler during disposal after disposed becomes true. */
	it("allows clear during cleanup while disposing", () => {
		const state = State(mountedOwner(), 1);
		const clearDuringCleanup = vi.fn(() => {
			expect(state.disposed, "the state should already be marked disposed inside cleanup").toBe(true);
			state.clear(2);
		});

		state.onCleanup(clearDuringCleanup);

		expect(() => state.dispose(), "clear should be allowed during state cleanup").not.toThrow();
		expect(clearDuringCleanup, "state cleanup should run during disposal").toHaveBeenCalledOnce();
		expect(state.value, "clear during cleanup should update the internal value").toBe(2);
	});

	/** Verifies readonly states ignore clear to preserve immutability. */
	it("ignores clear on readonly states", () => {
		const readonlyState = State.Readonly(1);
		const internalReadonlyState = readonlyState as State<number>;

		expect(internalReadonlyState.clear(2), "clear should return the retained readonly value").toBe(1);

		expect(readonlyState.value, "clear should not mutate readonly states").toBe(1);
	});

	it("does not apply fix when clearing state values", () => {
		const fix = vi.fn((value: string) => value.trim());
		const state = State(mountedOwner(), " ready ", { fix });

		expect(state.value).toBe("ready");
		expect(fix).toHaveBeenCalledTimes(1);

		expect(state.clear("  next  ")).toBe("  next  ");
		expect(state.value).toBe("  next  ");
		expect(fix).toHaveBeenCalledTimes(1);
	});

	it("rejects undefined values at runtime", () => {
		const owner = mountedOwner();
		const state = State(owner, "ready");

		try {
			let created!: State<unknown>;
			let readonly!: State.Readonly<unknown>;
			expect(reportedBy(() => created = State(owner, undefined as never))).toEqual([expect.any(TypeError)]);
			expect(created.value, "State(owner, undefined) should hold null").toBeNull();
			expect(reportedBy(() => readonly = State.Readonly(undefined as never))).toEqual([expect.any(TypeError)]);
			expect(readonly.value, "State.Readonly(undefined) should hold null").toBeNull();
			expect(reportedBy(() => state.set(undefined as never))).toEqual([expect.any(TypeError)]);
			expect(reportedBy(() => state.clear(undefined as never))).toEqual([expect.any(TypeError)]);
			expect(state.value, "set/clear(undefined) should keep the stored value unchanged").toBe("ready");

			const returnedValue = state.update(() => undefined as never);

			expect(returnedValue, "update(() => undefined) should return the retained current value").toBe("ready");
			expect(state.value, "update(() => undefined) should keep the stored value unchanged").toBe("ready");
		}
		finally {
			owner.remove();
		}
	});

	it("fixes initial values and applies set normalization before equality checks", async () => {
		const owner = mountedOwner();
		const fix = vi.fn((value: string) => value.trim());
		const equals = vi.fn((currentValue: string, nextValue: string) => currentValue === nextValue);
		const state = State(owner, "  ready  ", { fix, equals });
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		state.subscribeImmediateUnbound(immediateListener);
		state.subscribeUnbound(queuedListener);

		expect(state.value).toBe("ready");
		expect(fix).toHaveBeenCalledTimes(1);
		expect(fix).toHaveBeenNthCalledWith(1, "  ready  ");

		expect(state.set(" ready ")).toBe("ready");
		await flushEffects();

		expect(state.value).toBe("ready");
		expect(immediateListener).not.toHaveBeenCalled();
		expect(queuedListener).not.toHaveBeenCalled();
		expect(fix).toHaveBeenCalledTimes(2);
		expect(fix).toHaveBeenNthCalledWith(2, " ready ");
		expect(equals).toHaveBeenCalledTimes(1);
		expect(equals).toHaveBeenNthCalledWith(1, "ready", "ready");

		expect(state.set("  next  ")).toBe("next");
		await flushEffects();

		expect(state.value).toBe("next");
		expect(immediateListener).toHaveBeenCalledTimes(1);
		expect(immediateListener).toHaveBeenCalledWith("next", "ready");
		expect(queuedListener).toHaveBeenCalledTimes(1);
		expect(queuedListener).toHaveBeenCalledWith("next", "ready");
		expect(fix).toHaveBeenCalledTimes(3);
		expect(fix).toHaveBeenNthCalledWith(3, "  next  ");
		expect(equals).toHaveBeenCalledTimes(3);
		expect(equals).toHaveBeenNthCalledWith(2, "ready", "next");
		expect(equals).toHaveBeenNthCalledWith(3, "ready", "next");
	});

	it("fixes updated values before storing and emitting them", async () => {
		const owner = mountedOwner();
		const fix = vi.fn((value: string) => value.trim());
		const state = State(owner, " ready ", { fix });
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		state.subscribeImmediateUnbound(immediateListener);
		state.subscribeUnbound(queuedListener);

		expect(state.update(() => "  next  ")).toBe("next");
		await flushEffects();

		expect(state.value).toBe("next");
		expect(immediateListener).toHaveBeenCalledTimes(1);
		expect(immediateListener).toHaveBeenCalledWith("next", "ready");
		expect(queuedListener).toHaveBeenCalledTimes(1);
		expect(queuedListener).toHaveBeenCalledWith("next", "ready");
		expect(fix).toHaveBeenCalledTimes(2);
		expect(fix).toHaveBeenNthCalledWith(1, " ready ");
		expect(fix).toHaveBeenNthCalledWith(2, "  next  ");
	});

	it("supports updater-style fix functions and keeps the candidate value when they return undefined", async () => {
		const owner = mountedOwner();
		const fix = vi.fn((value: string) => value.startsWith("=") ? value.slice(1).trim() : undefined);
		const state = State<string>(owner, "  ready  ", { fix });
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		state.subscribeImmediateUnbound(immediateListener);
		state.subscribeUnbound(queuedListener);

		expect(state.value).toBe("  ready  ");
		expect(fix).toHaveBeenCalledTimes(1);
		expect(fix).toHaveBeenNthCalledWith(1, "  ready  ");

		expect(state.set("= next ")).toBe("next");
		await flushEffects();

		expect(state.value).toBe("next");
		expect(immediateListener).toHaveBeenCalledTimes(1);
		expect(immediateListener).toHaveBeenCalledWith("next", "  ready  ");
		expect(queuedListener).toHaveBeenCalledTimes(1);
		expect(queuedListener).toHaveBeenCalledWith("next", "  ready  ");
		expect(fix).toHaveBeenCalledTimes(2);
		expect(fix).toHaveBeenNthCalledWith(2, "= next ");

		immediateListener.mockClear();
		queuedListener.mockClear();

		expect(state.update(() => "  final  ")).toBe("  final  ");
		await flushEffects();

		expect(state.value).toBe("  final  ");
		expect(immediateListener).toHaveBeenCalledTimes(1);
		expect(immediateListener).toHaveBeenCalledWith("  final  ", "next");
		expect(queuedListener).toHaveBeenCalledTimes(1);
		expect(queuedListener).toHaveBeenCalledWith("  final  ", "next");
		expect(fix).toHaveBeenCalledTimes(3);
		expect(fix).toHaveBeenNthCalledWith(3, "  final  ");
	});

	it("reruns fix when update keeps the current value with undefined", async () => {
		const owner = mountedOwner();
		const fix = vi.fn((value: string) => value === "ready" ? "READY" : value.trim());
		const state = State(owner, "  ready  ", { fix });
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		state.subscribeImmediateUnbound(immediateListener);
		state.subscribeUnbound(queuedListener);

		expect(state.value).toBe("ready");

		expect(state.update(() => undefined)).toBe("READY");
		await flushEffects();

		expect(state.value).toBe("READY");
		expect(immediateListener).toHaveBeenCalledTimes(1);
		expect(immediateListener).toHaveBeenCalledWith("READY", "ready");
		expect(queuedListener).toHaveBeenCalledTimes(1);
		expect(queuedListener).toHaveBeenCalledWith("READY", "ready");
		expect(fix).toHaveBeenCalledTimes(2);
		expect(fix).toHaveBeenNthCalledWith(1, "  ready  ");
		expect(fix).toHaveBeenNthCalledWith(2, "ready");
	});

	it("reruns fix on undefined updates even when fix keeps the candidate value", async () => {
		const owner = mountedOwner();
		const fix = vi.fn((value: string) => value.startsWith("=") ? value.slice(1) : undefined);
		const state = State<string>(owner, " ready ", { fix });
		const immediateListener = vi.fn();
		const queuedListener = vi.fn();

		state.subscribeImmediateUnbound(immediateListener);
		state.subscribeUnbound(queuedListener);

		expect(state.value).toBe(" ready ");

		expect(state.update(() => undefined)).toBe(" ready ");
		await flushEffects();

		expect(state.value).toBe(" ready ");
		expect(immediateListener).toHaveBeenCalledTimes(1);
		expect(immediateListener).toHaveBeenCalledWith(" ready ", " ready ");
		expect(queuedListener).toHaveBeenCalledTimes(1);
		expect(queuedListener).toHaveBeenCalledWith(" ready ", " ready ");
		expect(fix).toHaveBeenCalledTimes(2);
		expect(fix).toHaveBeenNthCalledWith(1, " ready ");
		expect(fix).toHaveBeenNthCalledWith(2, " ready ");
	});

	it("supports custom equality functions", async () => {
		const owner = mountedOwner();
		const state = State(owner, { id: 1 }, {
			equals: (currentValue, nextValue) => currentValue.id === nextValue.id,
		});
		const listener = vi.fn();

		state.subscribeUnbound(listener);
		state.set({ id: 1 });
		state.set({ id: 2 });
		await flushEffects();

		expect(listener).toHaveBeenCalledTimes(1);
		expect(listener).toHaveBeenCalledWith({ id: 2 }, { id: 1 });

		state.setEquality(() => true);
		state.set({ id: 3 });
		await flushEffects();

		expect(listener).toHaveBeenCalledTimes(1);
	});

	/** Verifies ownerless construction preserves the value, reports no owner, and schedules orphan validation through Promise.then. */
	it("can be constructed without an owner with State.Group", () => {
		const orphanCheckSpy = captureOrphanCheck();
		let state: State<number> | null = null;

		try {
			state = State(5);

			expect(state.value, "ownerless state should preserve its initial value").toBe(5);
			expect(state.owner.get(), "ownerless state should report a null owner").toBeNull();
			expect(orphanCheckSpy.orphanCheck, "ownerless state should schedule the orphan check through Promise.then").not.toBeNull();
		}
		finally {
			state?.dispose();
			orphanCheckSpy.restore();
		}
	});

	/** Verifies an ownerless state throws if it still has no owner on the next tick. */
	it("throws when ownerless state has no owner by next tick", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			State(1);

			expect(orphanCheckSpy.orphanCheck, "ownerless state should register the orphan check through Promise.then").not.toBeNull();
			expect(() => orphanCheckSpy.orphanCheck!(), "ownerless state should defer its uncaught rethrow").not.toThrow();
			expect(orphanCheckSpy.queuedError, "ownerless state should queue an uncaught rethrow").toBeTypeOf("function");
			expect(() => orphanCheckSpy.queuedError?.(), "the queued rethrow should surface the orphan error").toThrowError("States must have an owner before the next tick.");
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	it("identifies the orphaned state in its error, with a trace while tracing is on", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			traceOrphans(true);
			const state = State(1);
			const error = orphanCheckSpy.orphanError() as OrphanError;

			expect(error).toBeInstanceOf(OrphanError);
			expect(error.orphan).toBe(state);
			expect((error.cause as Error).stack).toContain("State.test.ts");
		}
		finally {
			traceOrphans(false);
			orphanCheckSpy.restore();
		}
	});

	/** Verifies an implicit owner prevents the orphan check from throwing. */
	it("does not throw when ownerless state gains an implicit owner before next tick", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const state = State(1);
			expect(orphanCheckSpy.orphanCheck, "ownerless state should schedule an orphan check before gaining an owner").not.toBeNull();

			const owner = mountedOwner();
			state.subscribe(owner, () => undefined);

			expect(() => orphanCheckSpy.orphanCheck?.(), "the orphan check should not throw after an implicit owner is assigned").not.toThrow();
			expect(orphanCheckSpy.queuedError, "the orphan check should not queue an error after ownership is assigned").toBeNull();

			owner.remove();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies ownerless State.Group preserves grouped values, reports no owner, and schedules an orphan check. */
	it("can be constructed without an owner", () => {
		const orphanCheckSpy = captureOrphanCheck();
		const sourceOwner = mountedOwner();

		try {
			const count = State(sourceOwner, 1);
			const label = State(sourceOwner, "one");
			const ownerlessGroup = State.Group as any;
			const grouped = ownerlessGroup({ count, label });

			expect(grouped.value, "ownerless State.Group should preserve the grouped snapshot").toEqual({
				count: 1,
				label: "one",
			});
			expect(grouped.owner.get(), "ownerless State.Group should report a null owner").toBeNull();
			expect(orphanCheckSpy.orphanCheck, "ownerless State.Group should schedule the orphan check through Promise.then").not.toBeNull();
		}
		finally {
			sourceOwner.remove();
			orphanCheckSpy.restore();
		}
	});

	/** Verifies ownerless State.Group throws if it still has no owner on the next tick. */
	it("throws when ownerless State.Group has no owner by next tick", () => {
		const orphanCheckSpy = captureOrphanCheck();
		const sourceOwner = mountedOwner();

		try {
			const count = State(sourceOwner, 1);
			const label = State(sourceOwner, "one");
			const ownerlessGroup = State.Group as any;

			ownerlessGroup({ count, label });

			expect(orphanCheckSpy.orphanCheck, "ownerless State.Group should register the orphan check through Promise.then").not.toBeNull();
			expect(() => orphanCheckSpy.orphanCheck!(), "ownerless State.Group should defer its uncaught rethrow").not.toThrow();
			expect(orphanCheckSpy.queuedError, "ownerless State.Group should queue an uncaught rethrow").toBeTypeOf("function");
			expect(() => orphanCheckSpy.queuedError?.(), "the queued rethrow should surface the orphan error").toThrowError("States must have an owner before the next tick.");
		}
		finally {
			sourceOwner.remove();
			orphanCheckSpy.restore();
		}
	});

	/** Verifies ownerless State.Group mapper overload throws the same orphan error if it still has no owner on the next tick. */
	it("throws the same orphan error when ownerless State.Group mapper overload has no owner by next tick", () => {
		const orphanCheckSpy = captureOrphanCheck();
		const sourceOwner = mountedOwner();

		try {
			const count = State(sourceOwner, 1);
			const label = State(sourceOwner, "one");
			const ownerlessGroup = State.Group as any;

			ownerlessGroup(
				{ count, label },
				({ count: currentCount, label: currentLabel }: { count: number; label: string }) => `${currentLabel}:${currentCount}`,
			);

			expect(orphanCheckSpy.orphanCheck, "ownerless State.Group mapper overload should register the orphan check through Promise.then").not.toBeNull();
			expect(() => orphanCheckSpy.orphanCheck!(), "ownerless State.Group mapper overload should defer its uncaught rethrow").not.toThrow();
			expect(orphanCheckSpy.queuedError, "ownerless State.Group mapper overload should queue an uncaught rethrow").toBeTypeOf("function");
			expect(() => orphanCheckSpy.queuedError?.(), "the queued rethrow should surface the same orphan error as the non-mapper overload").toThrowError("States must have an owner before the next tick.");
		}
		finally {
			sourceOwner.remove();
			orphanCheckSpy.restore();
		}
	});

	/** Verifies ownerless State.Group mapper overload can gain an implicit owner before the next tick. */
	it("does not throw when ownerless State.Group gains an implicit owner before next tick", () => {
		const orphanCheckSpy = captureOrphanCheck();
		const sourceOwner = mountedOwner();
		const owner = mountedOwner();

		try {
			const count = State(sourceOwner, 1);
			const label = State(sourceOwner, "one");
			const ownerlessGroup = State.Group as any;
			const grouped = ownerlessGroup(
				{ count, label },
				({ count: currentCount, label: currentLabel }: { count: number; label: string }) => `${currentLabel}:${currentCount}`,
			);

			expect(grouped.value, "ownerless State.Group mapper overload should derive the grouped value").toBe("one:1");
			expect(grouped.owner.get(), "ownerless State.Group should start without an owner").toBeNull();
			expect(orphanCheckSpy.orphanCheck, "ownerless State.Group should schedule an orphan check before gaining an owner").not.toBeNull();

			grouped.subscribe(owner, () => undefined);

			expect(grouped.owner.get(), "a subscribing Component should become the grouped state's implicit owner").toBe(owner);
			expect(() => orphanCheckSpy.orphanCheck?.(), "the orphan check should not throw after an implicit owner is assigned").not.toThrow();
			expect(orphanCheckSpy.queuedError, "the orphan check should not queue an error after ownership is assigned").toBeNull();
		}
		finally {
			owner.remove();
			sourceOwner.remove();
			orphanCheckSpy.restore();
		}
	});

	/** Verifies Component subscriptions assign the component as the implicit owner. */
	it("sets implicit owner when subscribed by a Component", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const state = State(1);
			const owner = mountedOwner();

			state.subscribe(owner, () => undefined);

			expect(state.owner.get(), "a subscribing Component should become the implicit owner").toBe(owner);

			owner.remove();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies immediate subscriptions also assign the component as the implicit owner. */
	it("sets implicit owner from subscribeImmediate", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const state = State(1);
			const owner = mountedOwner();

			state.subscribeImmediate(owner, () => undefined);

			expect(state.owner.get(), "subscribeImmediate should also make the subscribing Component the implicit owner").toBe(owner);

			owner.remove();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies State owners do not become implicit owners for other states. */
	it("does not set implicit owner when subscribed by a State", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const state = State(1);
			const subscriber = State(0);

			state.subscribeImmediate(subscriber, () => undefined);

			expect(state.owner.get(), "a State subscriber should not become an implicit owner").toBeNull();

			subscriber.dispose();
			state.dispose();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies a different Component clears the implicit owner and requires an explicit owner. */
	it("clears implicit owner when a different non-State owner subscribes", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const state = State(1);
			const firstOwner = mountedOwner();
			const secondOwner = mountedOwner();

			state.subscribe(firstOwner, () => undefined);
			state.subscribe(secondOwner, () => undefined);

			expect(state.owner.get(), "a conflicting Component subscription should clear the implicit owner").toBeNull();

			firstOwner.remove();
			secondOwner.remove();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies the orphan check still throws after an implicit owner conflict. */
	it("throws orphan error when implicit owner is conflicted", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const state = State(1);
			const firstOwner = mountedOwner();
			const secondOwner = mountedOwner();

			state.subscribe(firstOwner, () => undefined);
			state.subscribe(secondOwner, () => undefined);

			expect(orphanCheckSpy.orphanCheck, "a conflicted ownerless state should reschedule its orphan check").not.toBeNull();
			expect(() => orphanCheckSpy.orphanCheck!(), "a conflicted ownerless state should defer its uncaught rethrow").not.toThrow();
			expect(orphanCheckSpy.queuedError, "a conflicted ownerless state should queue an uncaught rethrow").toBeTypeOf("function");
			expect(() => orphanCheckSpy.queuedError?.(), "the queued rethrow should surface the orphan error").toThrowError("States must have an owner before the next tick.");

			firstOwner.remove();
			secondOwner.remove();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies later Components cannot recover ownership after the conflict path has started. */
	it("does not allow a third owner to become implicit after conflict", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const state = State(1);
			const firstOwner = mountedOwner();
			const secondOwner = mountedOwner();
			const thirdOwner = mountedOwner();

			state.subscribe(firstOwner, () => undefined);
			state.subscribe(secondOwner, () => undefined);
			state.subscribe(thirdOwner, () => undefined);

			expect(state.owner.get(), "a third Component should not be able to restore implicit ownership after a conflict").toBeNull();
			expect(orphanCheckSpy.orphanCheck, "the conflicted state should still have an orphan check scheduled").not.toBeNull();
			expect(() => orphanCheckSpy.orphanCheck!(), "the conflicted state should defer its uncaught rethrow").not.toThrow();
			expect(orphanCheckSpy.queuedError, "the conflicted state should queue an uncaught rethrow").toBeTypeOf("function");
			expect(() => orphanCheckSpy.queuedError?.(), "the queued rethrow should surface the orphan error").toThrowError("States must have an owner before the next tick.");

			firstOwner.remove();
			secondOwner.remove();
			thirdOwner.remove();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies an explicit owner is never replaced by a later implicit owner candidate. */
	it("does not override explicit owner with implicit", () => {
		const explicitOwner = mountedOwner();
		const state = State(explicitOwner, 1);
		const implicitOwner = mountedOwner();

		state.subscribe(implicitOwner, () => undefined);

		expect(state.owner.get(), "an explicit owner should stay in place when a Component subscribes later").toBe(explicitOwner);

		implicitOwner.remove();
		explicitOwner.remove();
	});

	/** Verifies the same implicit owner can subscribe more than once without conflict. */
	it("same implicit owner subscribing twice is fine", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const state = State(1);
			const owner = mountedOwner();

			state.subscribe(owner, () => undefined);
			state.subscribe(owner, () => undefined);

			expect(state.owner.get(), "repeating the same implicit owner should not clear ownership").toBe(owner);

			owner.remove();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies disposing the implicit owner disposes the state as well. */
	it("disposes state when implicit owner is disposed", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const state = State(1);
			const owner = mountedOwner();

			state.subscribe(owner, () => undefined);
			owner.remove();

			expect(state.disposed, "disposing the implicit owner should dispose the state").toBe(true);
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies ownerless map returns an ownerless derived state. */
	it("ownerless map creates an ownerless mapped state", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const sourceOwner = mountedOwner();
			const mapped = State(sourceOwner, 5).$map((value) => value * 2);

			expect(mapped.value, "ownerless mapped state should derive the source value").toBe(10);
			expect(mapped.owner.get(), "ownerless mapped state should not start with an owner").toBeNull();
			expect(orphanCheckSpy.orphanCheck, "ownerless mapped state should schedule an orphan check").not.toBeNull();

			sourceOwner.remove();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies ownerless map(mapper, options) applies fix and equality while remaining ownerless. */
	it("applies fix and equality options to ownerless mapped states", () => {
		const orphanCheckSpy = captureOrphanCheck();
		const sourceOwner = mountedOwner();

		try {
			const source = State(sourceOwner, " ready ");
			const fix = vi.fn((value: string) => value.trim());
			const equals = vi.fn((currentValue: string, nextValue: string) => currentValue === nextValue);
			const mapped = source.$map((value) => value, { fix, equals });
			const immediateListener = vi.fn();

			mapped.subscribeImmediateUnbound(immediateListener);

			expect(mapped.value, "ownerless map should apply fix to the initial value").toBe("ready");
			expect(mapped.owner.get(), "ownerless map should start without an owner").toBeNull();
			expect(orphanCheckSpy.orphanCheck, "ownerless map should schedule an orphan check before cleanup").not.toBeNull();
			expect(fix).toHaveBeenCalledTimes(1);
			expect(fix).toHaveBeenNthCalledWith(1, " ready ");

			source.set("ready");

			expect(mapped.value, "ownerless map should keep the normalized value when equality returns true").toBe("ready");
			expect(immediateListener, "ownerless map should suppress immediate listeners when the normalized value is unchanged").not.toHaveBeenCalled();
			expect(fix).toHaveBeenCalledTimes(2);
			expect(fix).toHaveBeenNthCalledWith(2, "ready");
			expect(equals).toHaveBeenCalledTimes(1);
			expect(equals).toHaveBeenNthCalledWith(1, "ready", "ready");

			source.set(" next ");

			expect(mapped.value, "ownerless map should still update when the normalized value changes").toBe("next");
			expect(immediateListener).toHaveBeenCalledTimes(1);
			expect(immediateListener).toHaveBeenCalledWith("next", "ready");
			expect(fix).toHaveBeenCalledTimes(3);
			expect(fix).toHaveBeenNthCalledWith(3, " next ");
			expect(equals).toHaveBeenCalledTimes(2);
			expect(equals).toHaveBeenNthCalledWith(2, "ready", "next");

			sourceOwner.remove();

			expect(mapped.disposed, "disposing the source should clean up the ownerless mapped state").toBe(true);
		}
		finally {
			sourceOwner.remove();
			orphanCheckSpy.restore();
		}
	});

	/** Verifies ownerless mapped states can gain an implicit owner through subscription. */
	it("ownerless mapped state gains implicit owner when subscribed", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const sourceOwner = mountedOwner();
			const mapped = State(sourceOwner, 5).$map((value) => value * 2);
			const owner = mountedOwner();

			mapped.subscribe(owner, () => undefined);

			expect(mapped.owner.get(), "a subscribing Component should become the mapped state's implicit owner").toBe(owner);

			owner.remove();
			sourceOwner.remove();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies ownerless source states inherit implicit ownership from mapped children. */
	it("ownerless source state gains implicit owner from a mapped child", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const source = State(5);
			const mapped = source.$map((value) => value * 2);
			const owner = mountedOwner();

			mapped.subscribe(owner, () => undefined);

			expect(mapped.owner.get(), "the mapped child should gain the implicit owner directly").toBe(owner);
			expect(source.owner.get(), "the source state should inherit the mapped child's implicit owner").toBe(owner);

			owner.remove();

			expect(source.disposed, "disposing the inherited implicit owner should dispose the source state").toBe(true);
			expect(mapped.disposed, "disposing the inherited implicit owner should also dispose the mapped child").toBe(true);
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies implicit ownership propagates through chains of mapped states. */
	it("propagates implicit owners through chained mapped states", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const source = State(2);
			const mapped = source.$map((value) => value + 1);
			const mappedAgain = mapped.$map((value) => value * 3);
			const owner = mountedOwner();

			mappedAgain.subscribe(owner, () => undefined);

			expect(source.owner.get(), "the root source should inherit the descendant's implicit owner").toBe(owner);
			expect(mapped.owner.get(), "the intermediate mapped state should inherit the descendant's implicit owner").toBe(owner);
			expect(mappedAgain.owner.get(), "the subscribed descendant should keep the implicit owner").toBe(owner);

			owner.remove();

			expect(source.disposed, "disposing the implicit owner should dispose the root source state").toBe(true);
			expect(mapped.disposed, "disposing the implicit owner should dispose the intermediate mapped state").toBe(true);
			expect(mappedAgain.disposed, "disposing the implicit owner should dispose the descendant mapped state").toBe(true);
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	/** Verifies explicit ownership does not propagate back from mapped children. */
	it("does not propagate explicit owners from mapped children", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const source = State(3);
			const owner = mountedOwner();
			const mapped = source.$map(owner, (value) => value * 2);

			expect(mapped.owner.get(), "the mapped child should keep its explicit owner").toBe(owner);
			expect(source.owner.get(), "explicit ownership should not propagate to the source state").toBeNull();

			owner.remove();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});
});

describe("State shared owners", () => {
	it("stays alive until its last owner disposes", () => {
		const first = Owner();
		const second = Owner();
		const state = State(first, 0);

		expect(state.owner.add(second)).toBe(state);
		first.dispose();

		expect(state.disposed, "one remaining owner should keep the state alive").toBe(false);
		expect(state.owner.getAll()).toEqual([second]);

		second.dispose();

		expect(state.disposed, "the last owner disposing should dispose the state").toBe(true);
		expect(state.owner.getAll()).toEqual([]);
	});

	it("counts an owner added twice once", () => {
		const first = Owner();
		const second = Owner();
		const state = State(first, 0);

		state.owner.add(first).owner.add(second).owner.add(second);

		expect(state.owner.getAll()).toHaveLength(2);

		second.dispose();
		expect(state.disposed, "a duplicate add should not leave a second claim that disposes alone").toBe(false);

		first.dispose();
		expect(state.disposed).toBe(true);
	});

	it("releases a removed owner without disposing, and requires a new owner by the next tick", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const first = Owner();
			const second = Owner();
			const state = State(first, 0).owner.add(second);

			state.owner.remove(first);
			first.dispose();
			expect(state.disposed, "a removed owner should no longer dispose the state").toBe(false);

			state.owner.remove(second);
			expect(state.disposed, "removing the last owner should not dispose the state").toBe(false);
			expect(state.owner.get()).toBeNull();
			expect(orphanCheckSpy.orphanError(), "a state left without owners should fail its orphan check").toBeInstanceOf(OrphanError);

			second.dispose();
			expect(state.disposed).toBe(false);
			state.dispose();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	it("passes the orphan check when re-owned before the next tick", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const first = Owner();
			const next = Owner();
			const state = State(first, 0);

			state.owner.remove(first);
			state.owner.add(next);

			expect(() => orphanCheckSpy.orphanCheck?.()).not.toThrow();
			expect(orphanCheckSpy.queuedError).toBeNull();

			next.dispose();
			expect(state.disposed).toBe(true);
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	it("reports a disposed owner, disposing only a state with no other owner", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const dead = Owner();
			dead.dispose();
			const alsoDead = Owner();
			alsoDead.dispose();
			const alone = State(0);
			const owner = Owner();
			const shared = State(owner, 0);

			expect(reportedBy(() => alone.owner.add(dead))).toHaveLength(1);
			expect(alone.disposed, "a state whose only owner is already disposed should dispose").toBe(true);

			expect(reportedBy(() => shared.owner.add(alsoDead))).toHaveLength(1);
			expect(shared.disposed, "a disposed extra owner should not dispose an owned state").toBe(false);
			expect(shared.owner.getAll()).toEqual([owner]);

			owner.dispose();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	it("reports owner changes on a disposed state once and ignores them", () => {
		const state = State(Owner(), 0);
		state.dispose();
		const owner = Owner();

		const reported = reportedBy(() => state.owner.add(owner).owner.remove(owner).owner.add(owner));

		expect(reported).toHaveLength(1);
		expect(state.owner.getAll()).toEqual([]);
		expect(() => owner.dispose()).not.toThrow();
	});

	it("reports and skips a state added as its own owner", () => {
		const owner = Owner();
		const state = State(owner, 0);

		expect(reportedBy(() => state.owner.add(state))).toEqual([expect.any(Error)]);
		expect(state.owner.getAll()).toEqual([owner]);

		owner.dispose();
		expect(state.disposed).toBe(true);
	});

	it("replaces an implicit owner with explicit ones for good", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const implicit = Owner();
			const explicit = Owner();
			const laterSubscriber = Owner();
			const state = State(0);

			state.subscribe(implicit, () => undefined);
			state.owner.add(explicit);
			state.subscribe(laterSubscriber, () => undefined);

			expect(state.owner.getAll()).toEqual([explicit]);

			implicit.dispose();
			expect(state.disposed, "the replaced implicit owner should no longer dispose the state").toBe(false);

			explicit.dispose();
			expect(state.disposed).toBe(true);
			laterSubscriber.dispose();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	it("keeps sources borrowing the implicit owner when that owner is added explicitly", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const owner = Owner();
			const source = State(5);
			const mapped = source.$map((value) => value * 2);

			mapped.subscribe(owner, () => undefined);
			mapped.owner.add(owner);

			expect(source.owner.get()).toBe(owner);
			expect(() => orphanCheckSpy.orphanCheck?.()).not.toThrow();
			expect(orphanCheckSpy.queuedError).toBeNull();

			owner.dispose();
			expect(source.disposed).toBe(true);
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	it("makes sources borrowing the implicit owner find their own when another owner is added", () => {
		const orphanCheckSpy = captureOrphanCheck();

		try {
			const implicit = Owner();
			const explicit = Owner();
			const source = State(5);
			const mapped = source.$map((value) => value * 2);

			mapped.subscribe(implicit, () => undefined);
			mapped.owner.add(explicit);

			expect(source.owner.get(), "the source should not keep an owner the derived state dropped").toBeNull();
			expect(orphanCheckSpy.orphanError()).toBeInstanceOf(OrphanError);

			implicit.dispose();
			explicit.dispose();
			source.dispose();
		}
		finally {
			orphanCheckSpy.restore();
		}
	});

	it("ignores owners on constant states", () => {
		const owner = Owner();
		const constant = State.Readonly(1);

		expect(reportedBy(() => constant.owner.add(owner))).toEqual([]);
		expect(constant.owner.getAll()).toEqual([]);

		owner.dispose();
		expect(constant.disposed).toBe(false);
	});
});

describe("derived states link only while watched", () => {
	const linksOf = (state: State.Readonly<unknown>) => (state as unknown as { immediateLinks: unknown[] | null }).immediateLinks?.filter(link => link !== null) ?? null;

	it("an unwatched map links nothing, maps only when read, and reads exact", () => {
		const owner = Owner();
		const source = State(owner, 1);
		let maps = 0;
		const doubled = source.$map(owner, value => (maps++, value * 2));
		expect(linksOf(source)).toBeNull();

		source.set(2);
		source.set(3);
		expect(maps).toBe(1);
		expect(doubled.value).toBe(6);
		expect(doubled.value).toBe(6);
		expect(maps).toBe(2);
	});

	it("an unwatched map sees an in-place update() of its source", () => {
		const owner = Owner();
		const bonuses = State(owner, new Map<string, number>());
		const archery = bonuses.$map(owner, map => map.get("archery") ?? 0);
		expect(archery.value).toBe(0);

		bonuses.update(map => void map.set("archery", 4));
		expect(archery.value).toBe(4);
	});

	it("a watched map links its source, and unlinks when the last listener leaves", () => {
		const owner = Owner();
		const source = State(owner, 1);
		const doubled = source.$map(owner, value => value * 2);
		const heard: number[] = [];
		const stop = doubled.subscribeImmediate(owner, value => heard.push(value));
		source.set(2);
		expect(heard).toEqual([4]);

		stop();
		expect(linksOf(source)).toBeNull();
		source.set(5);
		expect(doubled.value).toBe(10);
	});

	it("an unwatched Group links nothing and reads exact in the same tick", () => {
		const owner = Owner();
		const core = State(owner, 1);
		const bonus = State(owner, 2);
		const total = State.Group(owner, { bonus, core }, ({ bonus, core }) => core + bonus);
		expect(linksOf(core)).toBeNull();

		core.set(5);
		expect(total.value).toBe(7);
	});

	it("a watched Group reads exact in the same tick, and its listeners still hear once next tick", async () => {
		const owner = Owner();
		const core = State(owner, 1);
		const bonus = State(owner, 2);
		const total = State.Group(owner, { bonus, core }, ({ bonus, core }) => core + bonus);
		const heard: Array<[number, number]> = [];
		total.subscribeImmediate(owner, (value, previous) => heard.push([value, previous]));

		core.set(5);
		bonus.set(3);
		expect(total.value).toBe(8);
		expect(heard).toEqual([]);
		await flushEffects();
		expect(heard).toEqual([[8, 3]]);
	});

	it("a watched ImmediateGroup reads exact in the same tick, immediate listeners hear each change, queued ones once next tick", async () => {
		const owner = Owner();
		const core = State(owner, 1);
		const bonus = State(owner, 2);
		const total = State.ImmediateGroup(owner, { bonus, core }, ({ bonus, core }) => core + bonus);
		const heard: Array<[number, number]> = [];
		const queued: Array<[number, number]> = [];
		total.subscribeImmediate(owner, (value, previous) => heard.push([value, previous]));
		total.subscribe(owner, (value, previous) => queued.push([value, previous]));

		core.set(5);
		bonus.set(3);
		expect(total.value).toBe(8);
		expect(heard).toEqual([[7, 3], [8, 7]]);
		expect(queued).toEqual([]);
		await flushEffects();
		expect(queued).toEqual([[8, 3]]);
	});

	it("a comparison against a state links neither side while unwatched", () => {
		const owner = Owner();
		const left = State(owner, 1);
		const right = State(owner, 2);
		const same = left.$equals(owner, right);
		expect(linksOf(right)).toBeNull();
		right.set(1);
		expect(same.value).toBe(true);
	});
});

describe("comparison and fallback ownership", () => {
	it("shares one source-owned comparison per primitive value", () => {
		const owner = Owner();
		const status = State<string | number | null>(owner, "none");

		const none = status.$equals("none");
		expect(status.$equals("none")).toBe(none);
		expect(status.$equals("heavy")).not.toBe(none);
		expect(status.$equals(1)).not.toBe(status.$equals("1"));
		expect(status.$equals(null)).toBe(status.$equals(null));
		expect(status.$notEquals("none")).not.toBe(none);
		expect(status.$notEquals("none")).toBe(status.$notEquals("none"));
		expect(State(owner, "none").$equals("none")).not.toBe(none);
		expect(none.owner.get()).toBe(status);

		status.set("heavy");
		expect([none.value, status.$notEquals("none").value]).toEqual([false, true]);

		owner.dispose();
		expect(none.disposed).toBe(true);
	});

	it("owns explicit-owner comparisons by that owner, for primitives too", () => {
		const sourceOwner = Owner();
		const reader = Owner();
		const status = State(sourceOwner, "none");
		const owned = status.$equals(reader, "none");
		const ownedNot = status.$notEquals(reader, "none");

		expect(owned).not.toBe(status.$equals("none"));
		expect(owned.owner.get()).toBe(reader);
		reader.dispose();
		expect([owned.disposed, ownedNot.disposed, status.disposed]).toEqual([true, true, false]);
		sourceOwner.dispose();
	});

	it("gives object and State comparisons to their first subscriber's owner", () => {
		const sourceOwner = Owner();
		const subscriber = Owner();
		const item = { id: 1 };
		const selected = State<{ id: number } | null>(sourceOwner, item);
		const other = State<{ id: number } | null>(sourceOwner, null);
		const byObject = selected.$equals(item);
		const byState = selected.$notEquals(other);

		expect(selected.$equals(item)).not.toBe(byObject);
		byObject.subscribe(subscriber, () => undefined);
		byState.subscribe(subscriber, () => undefined);
		expect([byObject.owner.get(), byState.owner.get()]).toEqual([subscriber, subscriber]);
		expect([byObject.value, byState.value]).toEqual([true, true]);

		subscriber.dispose();
		expect([byObject.disposed, byState.disposed, selected.disposed]).toEqual([true, true, false]);
		sourceOwner.dispose();
	});

	it("reports an object comparison nobody adopts", () => {
		const capture = captureOrphanCheck();
		try {
			const owner = Owner();
			State(owner, { id: 1 }).$equals({ id: 2 });
			expect(capture.orphanError()).toBeInstanceOf(OrphanError);
			owner.dispose();
		} finally {
			capture.restore();
		}
	});

	it("reports a non-Owner first argument in the owner form, and compares without an owner", () => {
		const owner = Owner();
		const status = State(owner, "none");
		let compared!: State.Readonly<boolean>;
		expect(reportedBy(() => compared = (status.$equals as (...args: unknown[]) => State.Readonly<boolean>)("not an owner", "none"))).toEqual([expect.any(TypeError)]);
		expect(compared.value).toBe(true);
		status.set("some");
		expect(compared.value).toBe(false);
		owner.dispose();
	});

	it("owns else by an explicit owner, or by its first subscriber", () => {
		const sourceOwner = Owner();
		const reader = Owner();
		const name = State<string | null>(sourceOwner, null);
		const owned = name.$else(reader, () => "anonymous");
		const ownerless = name.$else(() => "nobody");
		ownerless.subscribe(reader, () => undefined);

		expect([owned.value, ownerless.value]).toEqual(["anonymous", "nobody"]);
		expect([owned.owner.get(), ownerless.owner.get()]).toEqual([reader, reader]);
		name.set("lily");
		expect([owned.value, ownerless.value]).toEqual(["lily", "lily"]);

		reader.dispose();
		expect([owned.disposed, ownerless.disposed, name.disposed]).toEqual([true, true, false]);
		sourceOwner.dispose();
	});
});

describe("constant readonly states", () => {
	const storedLinks = (state: State.Readonly<unknown>) => {
		const slots = state as unknown as { immediateLinks: unknown[] | null; queuedLinks: unknown[] | null };
		return [...slots.immediateLinks ?? [], ...slots.queuedLinks ?? []].filter(link => link !== null).length;
	};

	it("outlive watched readers that go away, and keep nothing of them", () => {
		const constant = State.Readonly(3);
		const owners = Array.from({ length: 4 }, () => Owner());
		for (const owner of owners) {
			const source = State(owner, 1);
			const total = State.Group(owner, { constant, source }, ({ constant, source }) => constant + source);
			total.subscribeImmediate(owner, () => undefined);
			constant.$map(owner, value => value * 2).subscribe(owner, () => undefined);
			constant.subscribe(owner, () => undefined);
			constant.subscribeImmediate(owner, () => undefined);
			source.set(2);
			expect(total.value).toBe(5);
		}

		for (const owner of owners) {
			owner.dispose();
		}
		expect(storedLinks(constant)).toBe(0);
		expect(constant.disposed).toBe(false);
		expect(constant.value).toBe(3);
	});

	it("never takes a subscriber's owner as its own, so it outlives subscribers and needs no owner", () => {
		const capture = captureOrphanCheck();
		try {
			const constant = State.Readonly("fixed");
			const first = Owner();
			const second = Owner();
			constant.subscribe(first, () => undefined);
			constant.subscribe(second, () => undefined);
			first.dispose();

			expect(constant.disposed).toBe(false);
			expect(constant.owner.get()).toBeNull();
			expect(capture.orphanError()).toBeUndefined();
		} finally {
			capture.restore();
		}
	});
});

describe("cleanup and notification ordering", () => {
	it("runs cleanups in registration order and skips ones unregistered by an earlier cleanup", () => {
		const owner = Owner();
		const calls: string[] = [];
		let releaseThird = (): void => undefined;

		owner.onCleanup(() => calls.push("first"));
		owner.onCleanup(() => {
			calls.push("second");
			releaseThird();
		});
		releaseThird = owner.onCleanup(() => calls.push("third"));
		owner.onCleanup(() => calls.push("fourth"));

		owner.dispose();

		expect(calls).toEqual(["first", "second", "fourth"]);
		expect(cleanupRegistrationCount(owner)).toBe(0);
	});

	it("runs a cleanup registered while the owner disposes immediately", () => {
		const owner = Owner();
		const calls: string[] = [];

		owner.onCleanup(() => {
			calls.push("outer");
			owner.onCleanup(() => calls.push("late"));
			calls.push("after late");
		});
		owner.dispose();

		expect(calls).toEqual(["outer", "late", "after late"]);
	});

	it("does not deliver the current change to an immediate listener added while it is delivered", () => {
		const owner = Owner();
		const state = State(owner, 0);
		const late = vi.fn();

		state.subscribeImmediate(owner, () => {
			state.subscribeImmediate(owner, late);
		});
		state.set(1);

		expect(late).not.toHaveBeenCalled();

		state.set(2);
		expect(late).toHaveBeenCalledWith(2, 1);
		owner.dispose();
	});

	it("does not call an immediate listener removed earlier in the same delivery", () => {
		const owner = Owner();
		const state = State(owner, 0);
		const removed = vi.fn();
		let unsubscribe = (): void => undefined;

		state.subscribeImmediate(owner, () => unsubscribe());
		unsubscribe = state.subscribeImmediate(owner, removed);
		state.set(1);

		expect(removed).not.toHaveBeenCalled();
		owner.dispose();
	});

	it("delivers a change made by a listener after the current change finishes, to every listener in order", () => {
		const owner = Owner();
		const state = State(owner, 0);
		const seen: string[] = [];

		state.subscribeImmediate(owner, (value) => {
			seen.push(`a${value}`);
			if (value === 1) state.set(2);
		});
		state.subscribeImmediate(owner, (value) => seen.push(`b${value}`));
		state.set(1);

		expect(seen).toEqual(["a1", "b1", "a2", "b2"]);
		owner.dispose();
	});

	it("maps onto an already-disposed owner by returning a disposed state", () => {
		const sourceOwner = Owner();
		const source = State(sourceOwner, 2);
		const disposedOwner = Owner();
		disposedOwner.dispose();

		const mapped = source.$map(disposedOwner, value => value * 2);

		expect(mapped.disposed).toBe(true);
		source.set(3);
		expect(mapped.value).toBe(4);
		sourceOwner.dispose();
	});

	it("releases a subscription's owner registration when the state disposes first", () => {
		const subscriber = Owner();
		const stateOwner = Owner();
		const state = State(stateOwner, 0);

		state.subscribe(subscriber, () => undefined);
		state.subscribeImmediate(subscriber, () => undefined);
		expect(cleanupRegistrationCount(subscriber)).toBe(2);

		stateOwner.dispose();

		expect(cleanupRegistrationCount(subscriber)).toBe(0);
		subscriber.dispose();
	});
});

describe("State failure isolation", () => {
	it("keeps telling later immediate listeners and finishes the set when one throws", () => {
		const owner = Owner();
		const state = State(owner, 0);
		const failure = new Error("immediate listener failed");
		const heard: number[] = [];
		state.subscribeImmediate(owner, () => {
			throw failure;
		});
		state.subscribeImmediate(owner, value => void heard.push(value));
		const reported = captureReported();

		try {
			expect(state.set(1)).toBe(1);
			expect(state.update(value => value + 1)).toBe(2);
			expect(heard).toEqual([1, 2]);
			expect(reported.errors).toEqual([failure, failure]);
		} finally {
			reported.restore();
			owner.dispose();
		}
	});

	it("ignores writes to a disposed state, reporting it once", () => {
		const owner = Owner();
		const state = State(owner, 1);
		let updated = false;
		owner.dispose();
		const reported = captureReported();

		try {
			expect(() => state.set(2)).not.toThrow();
			expect(() => state.update(() => {
				updated = true;
				return 3;
			})).not.toThrow();
			expect(updated).toBe(false);
			expect(reported.messages()).toEqual(["Disposed states cannot be modified."]);
		} finally {
			reported.restore();
		}
	});
});

describe("links detached one by one", () => {
	const slotsOf = (state: State<number>) => (state as unknown as { immediateLinks: unknown[] | null }).immediateLinks;

	/** Immediate listeners on one state, each with its own owner, logging their index. */
	const listeners = (count: number) => {
		const root = Owner();
		const state = State(root, 0);
		const heard: number[] = [];
		const owners = Array.from({ length: count }, (_, index) => {
			const owner = Owner();
			state.subscribeImmediate(owner, () => { heard.push(index); });
			return owner;
		});
		const notify = () => {
			heard.length = 0;
			state.set(state.value + 1);
			return [...heard];
		};
		return { heard, notify, owners, root, state };
	};

	it("keeps attach order through removals and compaction", () => {
		const { notify, owners, root, state } = listeners(10);
		for (const index of [1, 3, 5]) owners[index].dispose();
		expect(notify()).toEqual([0, 2, 4, 6, 7, 8, 9]);

		for (const index of [7, 8, 0]) owners[index].dispose();
		expect(notify()).toEqual([2, 4, 6, 9]);

		state.subscribeImmediate(root, () => undefined);
		owners[2].dispose();
		expect(notify()).toEqual([4, 6, 9]);
		root.dispose();
	});

	it("skips a listener detached mid-notification, and leaves one attached mid-notification for the next", () => {
		const root = Owner();
		const state = State(root, 0);
		const heard: string[] = [];
		const later = Owner();
		const early = Owner();
		let added = false;
		state.subscribeImmediate(early, () => { heard.push("early"); });
		state.subscribeImmediate(root, () => {
			heard.push("detacher");
			later.dispose();
			early.dispose();
			if (!added) {
				added = true;
				state.subscribeImmediate(root, () => { heard.push("added"); });
			}
		});
		state.subscribeImmediate(later, () => { heard.push("later"); });

		state.set(1);
		expect(heard).toEqual(["early", "detacher"]);
		heard.length = 0;
		state.set(2);
		expect(heard).toEqual(["detacher", "added"]);
		root.dispose();
	});

	it("doesn't grow while listeners come and go", () => {
		const { notify, root, state } = listeners(1);
		for (let round = 0; round < 1000; round++) {
			const owner = Owner();
			state.subscribeImmediate(owner, () => undefined);
			owner.dispose();
		}
		expect(notify()).toEqual([0]);
		expect(slotsOf(state)!.length).toBeLessThanOrEqual(3);
		root.dispose();
	});

	it("drops the slots once the last listener goes", () => {
		const { owners, root, state } = listeners(4);
		for (const owner of owners) owner.dispose();
		expect(slotsOf(state)).toBeNull();
		root.dispose();
	});

	it("keeps a derived state linked eagerly until its last listener goes, whatever order they leave in", () => {
		const root = Owner();
		const source = State(root, 1);
		const doubled = source.$map(root, value => value * 2);
		const heard: number[] = [];
		const owners = Array.from({ length: 4 }, () => Owner());
		for (const owner of owners) doubled.subscribeImmediate(owner, value => { heard.push(value); });

		for (const index of [2, 0, 3]) owners[index].dispose();
		source.set(2);
		expect(heard).toEqual([4]);

		owners[1].dispose();
		expect(slotsOf(source)).toBeNull();
		source.set(3);
		expect(doubled.value).toBe(6);
		root.dispose();
	});
});

import { parseStacktrace } from "@vitest/utils/source-map";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it, type TestError } from "vitest";
import { Component } from "../src";

type LeakScenarioResult = {
	finalized: string[];
	missing: string[];
	name: string;
	trackStacks: Record<string, string>;
};

type LeakProbeReport = {
	failures: LeakScenarioResult[];
	scenarios: LeakScenarioResult[];
};

const reportPrefix = "__KITSUI_LEAK_REPORT__";

async function leakProbe (
	_: {
		componentUrl: string;
		compositionExtensionUrl: string;
		draggableUrl: string;
		dropTargetUrl: string;
		emitterUrl: string;
		fieldsUrl: string;
		lazyStateUrl: string;
		lineageExtensionUrl: string;
		mappingExtensionUrl: string;
		placeExtensionUrl: string;
		sortableUrl: string;
		stateUrl: string;
		styleUrl: string;
		tagUrl: string;
		temporalExtensionUrl: string;
	},
	dependencies: {
		Component: typeof import("../src/component/Component").Component;
		Draggable: typeof import("../src/component/Draggable").Draggable;
		DropTarget: typeof import("../src/component/DropTarget").DropTarget;
		Emitter: typeof import("../src/event/Emitter").Emitter;
		Fields: typeof import("../src/state/Fields").Fields;
		Owner: typeof import("../src/state/State").Owner;
		Sortable: typeof import("../src/component/Sortable").Sortable;
		State: typeof import("../src/state/State").State;
		Style: typeof import("../src/component/Style").Style;
		Tag: typeof import("../src/component/Tag").default;
		Window: typeof import("happy-dom").Window;
	},
): Promise<LeakProbeReport> {
	const {
		Component,
		Draggable,
		DropTarget,
		Emitter,
		Fields,
		Owner,
		Sortable,
		State,
		Style,
		Tag,
		Window,
	} = dependencies;

	if (typeof globalThis.gc !== "function") {
		throw new Error("Leak probe requires global gc().");
	}

	const runGc = globalThis.gc;

	const windowRef = new Window({
		url: "https://kitsui.test/",
	});
	Object.assign(globalThis, {
		Comment: windowRef.Comment,
		CustomEvent: windowRef.CustomEvent,
		Document: windowRef.Document,
		Element: windowRef.Element,
		Event: windowRef.Event,
		EventTarget: windowRef.EventTarget,
		HTMLElement: windowRef.HTMLElement,
		HTMLStyleElement: windowRef.HTMLStyleElement,
		MouseEvent: windowRef.MouseEvent,
		MutationObserver: windowRef.MutationObserver,
		Node: windowRef.Node,
		Text: windowRef.Text,
		document: windowRef.document,
		window: windowRef,
		getComputedStyle: windowRef.getComputedStyle.bind(windowRef),
	});
	Object.defineProperty(globalThis, "navigator", {
		configurable: true,
		value: windowRef.navigator,
		writable: true,
	});

	const body = windowRef.document.body as unknown as HTMLElement;

	class TestOwner extends Owner {
		// Uses Owner's default cleanup behavior.
	}

	function flushEffects (): Promise<void> {
		const schedulerRef = globalThis as typeof globalThis & {
			scheduler?: {
				yield?: () => Promise<unknown>;
			};
		};

		if (typeof schedulerRef.scheduler?.yield === "function") {
			return schedulerRef.scheduler.yield().then(() => undefined);
		}

		return Promise.resolve();
	}

	async function settle (): Promise<void> {
		await flushEffects();
		await new Promise((resolve) => setTimeout(resolve, 0));
		await flushEffects();
	}

	async function waitForFinalization (expected: string[], finalized: Set<string>): Promise<string[]> {
		const deadline = Date.now() + 2_500;

		while (Date.now() < deadline) {
			for (let index = 0; index < 6; index += 1) {
				runGc();
			}

			await settle();

			if (expected.every((label) => finalized.has(label))) {
				break;
			}
		}

		return expected.filter((label) => !finalized.has(label));
	}

	type ScenarioSetup = {
		expected: string[];
		release?: () => void | Promise<void>;
	};

	type ScenarioBuilder = (helpers: {
		hold: <T>(value: T) => T;
		track: <T extends object>(label: string, value: T) => T;
	}) => Promise<ScenarioSetup>;

	async function runScenario (name: string, build: ScenarioBuilder): Promise<LeakScenarioResult> {
		windowRef.document.body.replaceChildren();
		const finalized = new Set<string>();
		const trackStacks: Record<string, string> = {};
		const registry = new FinalizationRegistry<string>((label) => {
			finalized.add(label);
		});
		const heldRoots: unknown[] = [];

		function captureTrackStack (label: string, limit: Function): string {
			const trackError = new Error(`Tracked object: ${label}`);

			if (typeof Error.captureStackTrace === "function") {
				Error.captureStackTrace(trackError, limit);
			}

			return trackError.stack ?? `Error: Tracked object: ${label}`;
		}

		function trackValue<T extends object> (label: string, value: T): T {
			trackStacks[label] = captureTrackStack(label, trackValue);
			registry.register(value, label);
			return value;
		}

		const setup = await build({
			hold: <T> (value: T): T => {
				heldRoots.push(value);
				return value;
			},
			track: trackValue,
		});

		await settle();
		const missing = await waitForFinalization(setup.expected, finalized);

		await setup.release?.();
		heldRoots.length = 0;
		windowRef.document.body.replaceChildren();
		await settle();

		return {
			finalized: [...finalized].sort(),
			missing,
			name,
			trackStacks,
		};
	}

	const highlightStyle = Style.Class("memory-leak-highlight", {
		color: "red",
	});

	type RegisteredScenario = {
		build: ScenarioBuilder;
		name: string;
	};

	const registeredScenarios: RegisteredScenario[] = [];
	const suiteStack: string[] = [];

	function describe (name: string, define: () => void): void {
		suiteStack.push(name);
		define();
		suiteStack.pop();
	}

	function it (name: string, build: ScenarioBuilder): void {
		registeredScenarios.push({
			build,
			name: [...suiteStack, name].join(" > "),
		});
	}

	////////////////////////////////////
	//#region Tests Start
	
	describe("components", () => {
		it("mounted component cleanup", async ({ track }) => {
			let component = track("mounted component", Component("div").appendTo(body));
			track("mounted element", component.element);

			component.remove();
			component = null as never;

			return {
				expected: ["mounted component", "mounted element"],
			};
		});

		it("an unreferenced placed component still runs its cleanups when its tree is removed", async ({ hold, track }) => {
			const source = hold(State(Owner(), 0));
			const root = Component("section").appendTo(body);
			let cleanups = 0;
			for (let index = 0; index < 8; index++) {
				const text = Component("span");
				const drawn = Owner();
				text.onCleanup(() => {
					cleanups++;
					drawn.dispose();
				});
				const bindings = track(`subscribed descendant ${index}`, Component("span"));
				bindings.owner.add(drawn);
				source.subscribe(bindings, () => { });
				const raw = document.createElement("span");
				raw.append(bindings.element);
				text.append(raw);
				Component("span").append(text).appendTo(root);
			}
			track("gc pulse", {});

			return {
				expected: ["gc pulse"],
				release () {
					root.remove();
					if (cleanups !== 8) {
						throw new Error(`Only ${cleanups}/8 unreferenced placed components ran their cleanups.`);
					}
				},
			};
		});

		it("late child placement under an unreferenced live wrapper", async () => {
			const root = Component("section").appendTo(body);
			const target = Component("div").appendTo(Component("div").appendTo(root));

			return {
				expected: [],
				release () {
					const lateChild = Component("span").appendTo(target);
					if (lateChild.element.parentNode !== target.element || !lateChild.element.isConnected) {
						throw new Error("A live Component wrapper's connected DOM subtree rejected a late child.");
					}

					root.remove();
				},
			};
		});

		it("removed component after its ancestor watcher's owner disposes", async ({ track }) => {
			const Root = Tag("LeakLineageRoot");
			const root = Component("section").and(Root).appendTo(body);
			let watched = track("ancestor-watched removed component", Component("span").appendTo(Component("div").appendTo(root)));
			const owner = Owner();
			watched.$ancestor(owner, Root);
			owner.dispose();
			watched = null as never;
			root.remove();

			return {
				expected: ["ancestor-watched removed component"],
			};
		});

		it("component with a descendants query dropped without disposal", async ({ track }) => {
			const Marked = Tag("LeakLineageMarked");
			let owner = track("descendants query owner", Owner());
			let root = track("descendants query root", Component("section"));
			root.owner.add(owner);
			Component("span").and(Marked).appendTo(root);
			const members = root.$descendants(owner, Marked);
			if (members.length !== 1) throw new Error("The descendants query did not find its member.");
			owner = null as never;
			root = null as never;

			return {
				expected: ["descendants query owner", "descendants query root"],
			};
		});

		it("owned component subtree cleanup", async ({ track }) => {
			let owner = track("subtree owner", Component("section").appendTo(body));
			const child = track("subtree child", Component("div"));
			const grandchild = track("subtree grandchild", Component("span"));

			track("subtree owner element", owner.element);
			track("subtree child element", child.element);
			track("subtree grandchild element", grandchild.element);

			child.append(grandchild);
			owner.append(child);
			owner.remove();

			owner = null as never;

			return {
				expected: [
					"subtree owner",
					"subtree owner element",
					"subtree child",
					"subtree child element",
					"subtree grandchild",
					"subtree grandchild element",
				],
			};
		});

		it("wrapped element cleanup", async ({ track }) => {
			const host = windowRef.document.createElement("div");
			windowRef.document.body.append(host);
			let wrappedElement = track("wrapped element", windowRef.document.createElement("div"));
			host.append(wrappedElement);
			let component = track("wrapped component", Component(wrappedElement as unknown as HTMLElement));

			component.remove();
			host.remove();

			component = null as never;
			wrappedElement = null as never;

			return {
				expected: ["wrapped component", "wrapped element"],
			};
		});

		it("conditional parked-node cleanup", async ({ hold, track }) => {
			const stateOwner = hold(new TestOwner());
			const visible = hold(State(stateOwner, false));
			let host = track("conditional host", Component("div").appendTo(body));
			let child = track("conditional child", Component("span").text.set("child"));

			track("conditional host element", host.element);
			track("conditional child element", child.element);

			host.appendWhen(visible, child);
			visible.set(true);
			await settle();
			visible.set(false);
			await settle();
			host.remove();

			host = null as never;
			child = null as never;

			return {
				expected: [
					"conditional host",
					"conditional host element",
					"conditional child",
					"conditional child element",
				],
				release: () => {
					stateOwner.dispose();
				},
			};
		});

		it("placement controller cleanup", async ({ hold, track }) => {
			const placementOwner = hold(new TestOwner());
			const stateOwner = hold(new TestOwner());
			const currentPlace = hold(State<object | null>(stateOwner, null));
			const left = Component("div").appendTo(body);
			const right = Component("div").appendTo(body);
			let child = track("placed child", Component("span").text.set("child"));
			let leftPlace: any = null;
			let rightPlace: any = null;

			track("placed child element", child.element);

			const placed = child.place(placementOwner, (Place: any) => {
				leftPlace = track("left place", Place().appendTo(left));
				track("left marker", leftPlace.marker);
				rightPlace = track("right place", Place().appendTo(right));
				track("right marker", rightPlace.marker);
				currentPlace.set(leftPlace);
				return currentPlace as any;
			});

			if (placed !== child) {
				throw new Error("place should return the component instance for chaining");
			}

			currentPlace.set(rightPlace);
			await settle();
			currentPlace.set(null);
			await settle();
			placementOwner.dispose();
			left.remove();
			right.remove();

			child = null as never;
			leftPlace = null;
			rightPlace = null;

			return {
				expected: [
					"placed child",
					"placed child element",
					"left place",
					"left marker",
					"right place",
					"right marker",
				],
				release: () => {
					placementOwner.dispose();
					stateOwner.dispose();
				},
			};
		});
	});

	describe("state", () => {
		it("base state disposal", async ({ track }) => {
			let owner = track("base state owner", new TestOwner());
			let state = track("base state", State(owner, 1));
			const signal = owner.signal;

			owner.dispose();
			if (!signal.aborted) throw new Error("Owner signal did not abort.");

			owner = null as never;
			state = null as never;

			return {
				expected: ["base state owner", "base state"],
			};
		});

		it("owner-bound state callback cleanup", async ({ hold, track }) => {
			const sourceOwner = hold(new TestOwner());
			const state = hold(State(sourceOwner, 0));
			let listenerOwner = track("state listener owner", new TestOwner());
			const queuedListener = track("queued state listener", () => {
				// Intentionally empty.
			});
			const immediateListener = track("immediate state listener", () => {
				// Intentionally empty.
			});

			state.subscribe(listenerOwner, queuedListener);
			state.subscribeImmediate(listenerOwner, immediateListener);
			state.set(1);
			await settle();
			listenerOwner.dispose();

			listenerOwner = null as never;

			return {
				expected: [
					"state listener owner",
					"queued state listener",
					"immediate state listener",
				],
				release: () => {
					sourceOwner.dispose();
				},
			};
		});

		it("derived state cleanup while source survives", async ({ hold, track }) => {
			const sourceOwner = hold(new TestOwner());
			const source = hold(State(sourceOwner, 1));
			let mappedOwner = track("derived owner", new TestOwner());
			const mapValue = track("mapped callback", (value: number) => {
				return value + 1;
			});
			let mapped = track("mapped state", source.$map(mappedOwner, mapValue));
			const temporalListener = track("temporal listener", () => undefined);
			let debounced = track("debounced state", source.$debounce(1_000));
			let throttled = track("throttled state", source.$throttle(1_000));
			const operationSignals: AbortSignal[] = [];
			const asyncMapper = track("async mapper", (_value: number, signal: AbortSignal) => {
				operationSignals.push(track("async signal", signal));
				return new Promise<number>((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
			});
			let asyncState = track("async state", source.$mapAsync(mappedOwner, asyncMapper));
			let lastSettled = track("last settled", asyncState.$lastSettled);

			debounced.subscribe(mappedOwner, temporalListener);
			throttled.subscribe(mappedOwner, temporalListener);
			source.set(2);
			await flushEffects();

			mappedOwner.dispose();
			await settle();
			if (!operationSignals[0]?.aborted) throw new Error("Async signal did not abort.");

			mappedOwner = null as never;
			mapped = null as never;
			debounced = null as never;
			throttled = null as never;
			operationSignals.length = 0;
			asyncState = null as never;
			lastSettled = null as never;

			return {
				expected: [
					"derived owner", "mapped callback", "mapped state",
					"temporal listener", "debounced state", "throttled state",
					"async mapper", "async signal", "async state", "last settled",
				],
				release: () => {
					sourceOwner.dispose();
				},
			};
		});

		it("self-owned derived state cleanup", async ({ track }) => {
			let owner = track("derived owner", new TestOwner());
			let source = track("derived source", State(owner, null as string | null));
			let truthy = track("truthy derived", source.$truthy);
			let falsy = track("falsy derived", source.$falsy);
			const fallbackToken = track("fallback callback token", {});
			const fallback = track("fallback callback", () => {
				void fallbackToken;
				return "fallback";
			});
			let elseState = track("else derived", source.$else(owner, fallback));

			source.set("value");
			await settle();
			owner.dispose();

			owner = null as never;
			source = null as never;
			truthy = null as never;
			falsy = null as never;
			elseState = null as never;

			return {
				expected: [
					"derived owner",
					"derived source",
					"truthy derived",
					"falsy derived",
					"fallback callback token",
					"fallback callback",
					"else derived",
				],
			};
		});

		it("model host with a watched volatile derived", async ({ track }) => {
			const Human = Fields.define(Owner, "LeakHuman", {
				derived: { bonuses: { get: (self: { base: number }) => new Map([["strength", self.base]]), volatile: true } },
				state: { base: 1 },
			}) as unknown as new () => InstanceType<typeof Owner> & { base: number; $bonuses: import("../src/state/State").State.Readonly<Map<string, number>> };
			const owner = new TestOwner();
			let human: InstanceType<typeof Human> | null = track("model host", new Human());
			human.$bonuses.subscribe(owner, () => undefined);
			await settle();
			human.base = 2;
			await settle();
			owner.dispose();
			await settle();
			human = null;

			return { expected: ["model host"] };
		});

		it("model hosts watching their own fields dropped without disposal", async ({ track }) => {
			type Slots = Record<string, any>;
			const Item = Fields.define(Owner, "LeakSelfWatchingItem", {
				derived: { bonus: { get: (self: Slots) => ({ value: self.type }), volatile: true } },
				state: { type: 1 },
			}) as any;
			let immediate = track("immediate self-watch host", new Item());
			immediate.$type.subscribeImmediate(immediate, () => undefined);
			let queued = track("queued self-watch host", new Item());
			queued.$type.subscribe(queued, () => undefined);
			let polled = track("polled self-watch host", new Item());
			polled.$bonus.subscribe(polled, () => undefined);
			await settle();
			immediate.type = 2;
			queued.type = 2;
			polled.type = 2;
			await settle();
			immediate = null;
			queued = null;
			polled = null;

			return { expected: ["immediate self-watch host", "queued self-watch host", "polled self-watch host"] };
		});

		it("model host with a pull link dropped without disposal", async ({ hold, track }) => {
			type Slots = Record<string, any>;
			const Item = Fields.define(Owner, "LeakPulledItem", {
				derived: {
					base: {
						checks: { "this.description.attack": (self: Slots) => self.description.attack },
						get: (self: Slots) => self.description.attack,
					},
				},
			}) as any;
			const Reader = Fields.define(Owner, "LeakPullingReader", { derived: { total: { get: () => 0 } } }) as any;
			const mod = hold(new TestOwner());
			Reader.compose.total(mod, (reader: Slots) => reader.item.$base, (_reader: Slots, total: number, base: number) => total + base);
			let item = track("pulled host", new Item());
			item.description = { attack: 3 };
			let reader = track("pulling host", new Reader());
			reader.item = item;
			if (reader.total !== 3) throw new Error("Reader did not compose over the item.");
			await settle();
			item = null;
			reader = null;

			return {
				expected: ["pulled host", "pulling host"],
				release: () => {
					mod.dispose();
				},
			};
		});

		it("model host with a forward contributor's pick dropped without disposal", async ({ hold, track }) => {
			type Slots = Record<string, any>;
			const Item = Fields.define(Owner, "LeakForwardedItem", { state: { base: 3 } }) as any;
			const Reader = Fields.define(Owner, "LeakForwardingReader", { state: { picked: 0 } }) as any;
			const mod = hold(new TestOwner());
			Reader.forward.picked(mod, (reader: Slots) => reader.item.$base);
			let item = track("forwarded host", new Item());
			let reader = track("forwarding host", new Reader());
			reader.item = item;
			if (reader.picked !== 3) throw new Error("Reader did not forward to the item.");
			await settle();
			item = null;
			reader = null;

			return {
				expected: ["forwarded host", "forwarding host"],
				release: () => {
					mod.dispose();
				},
			};
		});

		it("disposed host with a pull link whose source was disposed first", async ({ hold, track }) => {
			type Slots = Record<string, any>;
			const Item = Fields.define(Owner, "LeakDisposedPulledItem", {
				derived: {
					base: {
						checks: { "this.description.attack": (self: Slots) => self.description.attack },
						get: (self: Slots) => self.description.attack,
					},
				},
			}) as any;
			const Reader = Fields.define(Owner, "LeakDisposedPullingReader", { derived: { total: { get: () => 0 } } }) as any;
			const mod = hold(new TestOwner());
			Reader.compose.total(mod, (reader: Slots) => reader.item.$base, (_reader: Slots, total: number, base: number) => total + base);
			let item = track("disposed pulled host", new Item());
			item.description = { attack: 3 };
			let reader = track("disposed pulling host", new Reader());
			reader.item = item;
			if (reader.total !== 3) throw new Error("Reader did not compose over the item.");
			await settle();
			item.dispose();
			reader.dispose();
			item = null;
			reader = null;

			return {
				expected: ["disposed pulled host", "disposed pulling host"],
				release: () => {
					mod.dispose();
				},
			};
		});
	});

	describe("integration", () => {
		it("use render callback cleanup", async ({ hold, track }) => {
			const stateOwner = hold(new TestOwner());
			const state = hold(State(stateOwner, 0));
			let component = track("use component", Component("div").appendTo(body));
			const render = track("use render callback", (value: number, target: Component) => {
				target.text.set(String(value));
			});

			track("use component element", component.element);
			component.use(state, render);
			state.set(1);
			await settle();
			component.remove();

			component = null as never;

			return {
				expected: ["use component", "use component element", "use render callback"],
				release: () => {
					stateOwner.dispose();
				},
			};
		});

		it("manipulator binding cleanup", async ({ hold, track }) => {
			const sourceOwner = hold(new TestOwner());
			const visible = hold(State(sourceOwner, true));
			const textValue = hold(State(sourceOwner, "alpha"));
			const attributeName = hold(State(sourceOwner, "data-bound"));
			const attributeValue = hold(State(sourceOwner, "ready"));
			const ariaLabel = hold(State(sourceOwner, "aria ready"));
			const classSelection = hold(State(sourceOwner, highlightStyle as typeof highlightStyle | null));
			let component = track("binding component", Component("div").appendTo(body));

			track("binding component element", component.element);
			component.class.add(classSelection);
			component.class.bind(visible, highlightStyle);
			component.attribute.set(attributeName, attributeValue);
			component.attribute.bind(visible, { name: "hidden", value: "" });
			component.text.bind(visible, textValue);
			component.aria.label(ariaLabel);

			visible.set(false);
			textValue.set("beta");
			attributeValue.set("done");
			ariaLabel.set("aria done");
			classSelection.set(null);
			await settle();
			component.remove();

			component = null as never;

			return {
				expected: ["binding component", "binding component element"],
				release: () => {
					sourceOwner.dispose();
				},
			};
		});

		it("replaced class binding cleanup", async ({ hold, track }) => {
			const component = hold(Component("div").appendTo(body));
			let visibleOwner = track("replaced binding state owner", new TestOwner());
			let visible = track("replaced binding state", State(visibleOwner, true));

			component.class.bind(visible, highlightStyle);
			component.class.add(highlightStyle);

			visibleOwner = null as never;
			visible = null as never;

			return {
				expected: ["replaced binding state owner", "replaced binding state"],
				release: () => {
					component.remove();
				},
			};
		});

		it("replaced attribute value cleanup", async ({ hold, track }) => {
			const component = hold(Component("div").appendTo(body));
			let titleOwner = track("replaced attribute state owner", new TestOwner());
			let title = track("replaced attribute state", State(titleOwner, "first"));

			component.attribute.set("title", title);
			component.attribute.set("title", "plain");

			titleOwner = null as never;
			title = null as never;

			return {
				expected: ["replaced attribute state owner", "replaced attribute state"],
				release: () => {
					component.remove();
				},
			};
		});

		it("replaced external class owner cleanup", async ({ hold, track }) => {
			const externalOwner = hold(new TestOwner());
			let component = track("replaced addFrom component", Component("div").appendTo(body));

			track("replaced addFrom component element", component.element);
			component.class.addFrom(externalOwner, highlightStyle);
			component.class.add(highlightStyle);
			component.remove();

			component = null as never;

			return {
				expected: ["replaced addFrom component", "replaced addFrom component element"],
				release: () => {
					externalOwner.dispose();
				},
			};
		});
	});

	describe("events", () => {
		it("event listener cleanup", async ({ hold, track }) => {
			const explicitOwner = hold(new TestOwner());
			const sourceOwner = hold(new TestOwner());
			const listenerState = hold(State(sourceOwner, null as (() => void) | null));
			let component = track("event component", Component("button").appendTo(body));
			const explicitListener = track("explicit event listener", () => {
				// Intentionally empty.
			});
			const ownedListener = track("owned event listener", () => {
				// Intentionally empty.
			});
			const reactiveListener = track("reactive event listener", () => {
				// Intentionally empty.
			});

			track("event component element", component.element);
			component.event.on.click(explicitOwner, explicitListener);
			component.event.owned.on.click(ownedListener);
			listenerState.set(reactiveListener);
			await settle();
			component.event.owned.on.click(listenerState);
			await settle();
			component.element.dispatchEvent(new windowRef.MouseEvent("click", { bubbles: true }) as unknown as Event);
			listenerState.set(null);
			await settle();
			component.remove();

			component = null as never;

			return {
				expected: [
					"event component",
					"event component element",
					"explicit event listener",
					"owned event listener",
					"reactive event listener",
				],
				release: () => {
					explicitOwner.dispose();
					sourceOwner.dispose();
				},
			};
		});

		interface DialogEvents {
			Ping (): void;
		}

		class Dialog extends Owner {
			readonly event = new Emitter<Dialog, DialogEvents>(this);
			readonly $open = State(this, true);

			handlePing (): void {
				// Intentionally empty.
			}
		}

		it("class subscription's owner after another instance with its own subscription emitted", async ({ hold, track }) => {
			const idle = hold(new Dialog());
			idle.event.on.Ping(idle, () => undefined);
			let closed: Dialog | null = track("closed dialog", new Dialog());
			Emitter.of(Dialog).on.Ping(closed, closed.handlePing.bind(closed));
			idle.event.emit.Ping();
			closed.dispose();
			closed = null;

			return { expected: ["closed dialog"], release: () => idle.dispose() };
		});

		it("where class subscription's owner after another instance emitted", async ({ hold, track }) => {
			const idle = hold(new Dialog());
			let closed: Dialog | null = track("closed dialog", new Dialog());
			Emitter.of(Dialog).where(dialog => dialog.$open).on.Ping(closed, closed.handlePing.bind(closed));
			idle.event.emit.Ping();
			closed.dispose();
			closed = null;

			return { expected: ["closed dialog"], release: () => idle.dispose() };
		});
	});

	describe("drag and sort", () => {
		const applySortable = <T,>(
			component: Component,
			input: readonly T[],
			options: import("../src/component/Sortable").SortableOptions<T, Component>,
		): Component & import("../src/component/Sortable").SortableExtensions<T, Component> => {
			return (Sortable as any).call(component, input, options) as Component & import("../src/component/Sortable").SortableExtensions<T, Component>;
		};

		it("draggable external adapter cleanup", async ({ track }) => {
			let component = track("draggable component", Component("div").appendTo(body));
			const adapterCleanup = track("draggable adapter cleanup", () => {
				// Intentionally empty.
			});

			track("draggable element", component.element);
			Draggable.call(component, {
				input: () => adapterCleanup,
			});
			component.remove();

			component = null as never;

			return {
				expected: [
					"draggable component",
					"draggable element",
					"draggable adapter cleanup",
				],
			};
		});

		it("draggable pointer listener cleanup", async ({ track }) => {
			let component = track("draggable pointer component", Component("div").appendTo(body));

			track("draggable pointer element", component.element);
			Draggable.call(component, { threshold: 10 });
			component.element.dispatchEvent(new windowRef.MouseEvent("pointerdown", {
				bubbles: true,
				clientX: 0,
				clientY: 0,
			}) as unknown as Event);
			component.remove();
			windowRef.document.dispatchEvent(new windowRef.MouseEvent("pointermove", {
				bubbles: true,
				clientX: 10,
				clientY: 10,
			}) as unknown as InstanceType<typeof windowRef.Event>);

			component = null as never;

			return {
				expected: [
					"draggable pointer component",
					"draggable pointer element",
				],
			};
		});

		it("drop target registry cleanup", async ({ track }) => {
			let target = track("drop target component", Component("div").appendTo(body));

			track("drop target element", target.element);
			DropTarget.call(target, {
				accepts: () => true,
				drop: () => {},
			});
			target.remove();

			target = null as never;

			return {
				expected: [
					"drop target component",
					"drop target element",
				],
			};
		});

		it("sortable item cleanup after removal from its list", async ({ track }) => {
			let host = track("sortable host", Component("div").appendTo(body));
			let itemComponent: Component | null = null;

			track("sortable host element", host.element);
			applySortable(host, [{ id: "one", label: "One" }], {
				placeholder: () => Component("i"),
				render: (item) => {
					itemComponent = track("sortable item", Component("div").text.set(item.value.label));
					track("sortable item element", itemComponent.element);
					return itemComponent;
				},
			}).sortable.items.removeAt(0);
			await settle();
			host.remove();

			host = null as never;
			itemComponent = null;

			return {
				expected: [
					"sortable host",
					"sortable host element",
					"sortable item",
					"sortable item element",
				],
			};
		});

		it("sortable placeholder cleanup after cancel", async ({ track }) => {
			let host = track("sortable cancel host", Component("div").appendTo(body));
			let itemComponent: import("../src/component/Draggable").DraggableComponent | null = null;
			let placeholderComponent: Component | null = null;

			track("sortable cancel host element", host.element);
			applySortable(host, [{ id: "one", label: "One" }], {
				placeholder: () => {
					placeholderComponent = track("sortable placeholder", Component("i"));
					track("sortable placeholder element", placeholderComponent.element);
					return placeholderComponent;
				},
				render: (item) => {
					itemComponent = track("sortable cancel item", Component("div").text.set(item.value.label)) as unknown as import("../src/component/Draggable").DraggableComponent;
					track("sortable cancel item element", itemComponent.element);
					return itemComponent;
				},
			});

			itemComponent!.element.dispatchEvent(new windowRef.CustomEvent("DragStart", {
				bubbles: true,
				detail: {
					component: itemComponent,
					position: {
						current: { x: 0, y: 0 },
						delta: { x: 0, y: 0 },
						initial: { x: 0, y: 0 },
						offset: { x: 0, y: 0 },
						previous: null,
						source: { type: "external" },
					},
				},
			}) as unknown as Event);
			(host as unknown as Component & import("../src/component/Sortable").SortableExtensions<{ id: string; label: string }>).sortable.cancel();
			host.remove();

			host = null as never;
			itemComponent = null;
			placeholderComponent = null;

			return {
				expected: [
					"sortable cancel host",
					"sortable cancel host element",
					"sortable cancel item",
					"sortable cancel item element",
					"sortable placeholder",
					"sortable placeholder element",
				],
			};
		});

		it("sortable placeholder cleanup after commit", async ({ track }) => {
			let host = track("sortable commit host", Component("div").appendTo(body));
			let itemComponent: import("../src/component/Draggable").DraggableComponent | null = null;
			let placeholderComponent: Component | null = null;

			track("sortable commit host element", host.element);
			applySortable(host, [{ id: "one", label: "One" }], {
				placeholder: () => {
					placeholderComponent = track("sortable commit placeholder", Component("i"));
					track("sortable commit placeholder element", placeholderComponent.element);
					return placeholderComponent;
				},
				render: (item) => {
					itemComponent = track("sortable commit item", Component("div").text.set(item.value.label)) as unknown as import("../src/component/Draggable").DraggableComponent;
					track("sortable commit item element", itemComponent.element);
					return itemComponent;
				},
			});

			const detail = {
				component: itemComponent,
				position: {
					current: { x: 0, y: 0 },
					delta: { x: 0, y: 0 },
					initial: { x: 0, y: 0 },
					offset: { x: 0, y: 0 },
					previous: null,
					source: { type: "external" },
				},
			};
			itemComponent!.element.dispatchEvent(new windowRef.CustomEvent("DragStart", {
				bubbles: true,
				detail,
			}) as unknown as Event);
			itemComponent!.element.dispatchEvent(new windowRef.CustomEvent("DragEnd", {
				bubbles: true,
				detail,
			}) as unknown as Event);
			host.remove();

			host = null as never;
			itemComponent = null;
			placeholderComponent = null;

			return {
				expected: [
					"sortable commit host",
					"sortable commit host element",
					"sortable commit item",
					"sortable commit item element",
					"sortable commit placeholder",
					"sortable commit placeholder element",
				],
			};
		});

		it("sortable placeholder cleanup after dispose", async ({ track }) => {
			let host = track("sortable dispose host", Component("div").appendTo(body));
			let itemComponent: import("../src/component/Draggable").DraggableComponent | null = null;
			let placeholderComponent: Component | null = null;

			track("sortable dispose host element", host.element);
			applySortable(host, [{ id: "one", label: "One" }], {
				placeholder: () => {
					placeholderComponent = track("sortable dispose placeholder", Component("i"));
					track("sortable dispose placeholder element", placeholderComponent.element);
					return placeholderComponent;
				},
				render: (item) => {
					itemComponent = track("sortable dispose item", Component("div").text.set(item.value.label)) as unknown as import("../src/component/Draggable").DraggableComponent;
					track("sortable dispose item element", itemComponent.element);
					return itemComponent;
				},
			});

			itemComponent!.element.dispatchEvent(new windowRef.CustomEvent("DragStart", {
				bubbles: true,
				detail: {
					component: itemComponent,
					position: {
						current: { x: 0, y: 0 },
						delta: { x: 0, y: 0 },
						initial: { x: 0, y: 0 },
						offset: { x: 0, y: 0 },
						previous: null,
						source: { type: "external" },
					},
				},
			}) as unknown as Event);
			host.remove();

			host = null as never;
			itemComponent = null;
			placeholderComponent = null;

			return {
				expected: [
					"sortable dispose host",
					"sortable dispose host element",
					"sortable dispose item",
					"sortable dispose item element",
					"sortable dispose placeholder",
					"sortable dispose placeholder element",
				],
			};
		});

		it("sortable transfer hosts cleanup after removal", async ({ track }) => {
			const transfer = Sortable.Transfer<{ id: string; label: string }>("memory");
			let source = track("sortable transfer source", Component("div").appendTo(body));
			let target = track("sortable transfer target", Component("div").appendTo(body));
			let itemComponent: import("../src/component/Draggable").DraggableComponent | null = null;

			track("sortable transfer source element", source.element);
			track("sortable transfer target element", target.element);
			applySortable(source, [{ id: "one", label: "One" }], {
				placeholder: () => Component("i"),
				render: item => {
					itemComponent = Component("div").text.set(item.value.label) as unknown as import("../src/component/Draggable").DraggableComponent;
					return itemComponent;
				},
				transfer,
			});
			applySortable(target, [] as Array<{ id: string; label: string }>, {
				placeholder: () => Component("i"),
				render: item => Component("div").text.set(item.value.label),
				transfer,
			});
			Object.defineProperty(target.element, "getBoundingClientRect", {
				configurable: true,
				value: () => ({
					bottom: 20,
					height: 20,
					left: 0,
					right: 100,
					toJSON: () => ({}),
					top: 0,
					width: 100,
					x: 0,
					y: 0,
				}),
			});
			const detail = {
				component: itemComponent,
				position: {
					current: { x: 1, y: 1 },
					delta: { x: 0, y: 0 },
					initial: { x: 1, y: 1 },
					offset: { x: 0, y: 0 },
					previous: null,
					source: { type: "external" },
				},
			};
			itemComponent!.element.dispatchEvent(new windowRef.CustomEvent("DragStart", {
				bubbles: true,
				detail,
			}) as unknown as Event);
			itemComponent!.element.dispatchEvent(new windowRef.CustomEvent("DragMove", {
				bubbles: true,
				detail,
			}) as unknown as Event);
			itemComponent!.element.dispatchEvent(new windowRef.CustomEvent("DragEnd", {
				bubbles: true,
				detail,
			}) as unknown as Event);
			source.remove();
			target.remove();

			source = null as never;
			target = null as never;
			itemComponent = null;

			return {
				expected: [
					"sortable transfer source",
					"sortable transfer source element",
					"sortable transfer target",
					"sortable transfer target element",
				],
			};
		});
	});

	//#endregion 
	////////////////////////////////////

	const scenarios: LeakScenarioResult[] = [];

	for (const scenario of registeredScenarios) {
		scenarios.push(await runScenario(scenario.name, scenario.build));
	}

	return {
		failures: scenarios.filter((scenario) => scenario.missing.length > 0),
		scenarios,
	};
}

async function runLeakProbe (): Promise<LeakProbeReport> {
	const cwd = process.cwd();
	const sourceFilePath = resolve(cwd, "test", "memory-leaks.test.ts");
	const trackLocations = createLeakTrackLocationMap(sourceFilePath);
	const payload = JSON.stringify({
		componentUrl: pathToFileURL(resolve(cwd, "src", "component", "Component.ts")).href,
		compositionExtensionUrl: pathToFileURL(resolve(cwd, "src", "component", "extensions", "compositionExtension.ts")).href,
		draggableUrl: pathToFileURL(resolve(cwd, "src", "component", "Draggable.ts")).href,
		dropTargetUrl: pathToFileURL(resolve(cwd, "src", "component", "DropTarget.ts")).href,
		emitterUrl: pathToFileURL(resolve(cwd, "src", "event", "Emitter.ts")).href,
		fieldsUrl: pathToFileURL(resolve(cwd, "src", "state", "Fields.ts")).href,
		lazyStateUrl: pathToFileURL(resolve(cwd, "src", "state", "LazyState.ts")).href,
		lineageExtensionUrl: pathToFileURL(resolve(cwd, "src", "component", "extensions", "lineageExtension.ts")).href,
		mappingExtensionUrl: pathToFileURL(resolve(cwd, "src", "state", "extensions", "mappingExtension.ts")).href,
		placeExtensionUrl: pathToFileURL(resolve(cwd, "src", "component", "extensions", "placeExtension.ts")).href,
		sortableUrl: pathToFileURL(resolve(cwd, "src", "component", "Sortable.ts")).href,
		stateUrl: pathToFileURL(resolve(cwd, "src", "state", "State.ts")).href,
		styleUrl: pathToFileURL(resolve(cwd, "src", "component", "Style.ts")).href,
		tagUrl: pathToFileURL(resolve(cwd, "src", "component", "Tag.ts")).href,
		temporalExtensionUrl: pathToFileURL(resolve(cwd, "src", "state", "extensions", "temporalExtension.ts")).href,
	});
	const probeCodeLines = [
		`const args = JSON.parse(${JSON.stringify(payload)});`,
		"try {",
		"\tconst { Window } = await import(\"happy-dom\");",
		"\tconst componentModule = await import(args.componentUrl);",
		"\tconst draggableModule = await import(args.draggableUrl);",
		"\tconst dropTargetModule = await import(args.dropTargetUrl);",
		"\tconst stateModule = await import(args.stateUrl);",
		"\tconst styleModule = await import(args.styleUrl);",
		"\tconst temporalExtensionModule = await import(args.temporalExtensionUrl);",
		"\tconst sortableModule = await import(args.sortableUrl);",
		"\tconst placeExtensionModule = await import(args.placeExtensionUrl);",
		"\tconst mappingExtensionModule = await import(args.mappingExtensionUrl);",
		"\tconst fieldsModule = await import(args.fieldsUrl);",
		"\tconst emitterModule = await import(args.emitterUrl);",
		"\tconst compositionExtensionModule = await import(args.compositionExtensionUrl);",
		"\tconst lineageExtensionModule = await import(args.lineageExtensionUrl);",
		"\tconst tagModule = await import(args.tagUrl);",
		"\tconst Tag = tagModule.default?.default ?? tagModule.default;",
		"\tif (typeof Tag !== \"function\") throw new Error(`Tag export was not callable: ${Object.keys(tagModule).join(\",\")}`);",
		"\tconst Emitter = emitterModule.Emitter ?? emitterModule.default?.Emitter;",
		"\tif (typeof Emitter?.of !== \"function\") throw new Error(`Emitter export was not usable: ${Object.keys(emitterModule).join(\",\")}`);",
		"\tawait import(args.lazyStateUrl);",
		"\tconst Fields = fieldsModule.Fields ?? fieldsModule.default?.Fields;",
		"\tif (typeof Fields?.define !== \"function\") throw new Error(`Fields export was not usable: ${Object.keys(fieldsModule).join(\",\")}`);",
		"\tconst Component = componentModule.Component ?? componentModule.default?.Component;",
		"\tconst Draggable = draggableModule.Draggable ?? draggableModule.default?.Draggable;",
		"\tconst DropTarget = dropTargetModule.DropTarget ?? dropTargetModule.default?.DropTarget;",
		"\tconst Owner = stateModule.Owner ?? stateModule.default?.Owner;",
		"\tconst Sortable = sortableModule.Sortable ?? sortableModule.default?.Sortable;",
		"\tconst State = stateModule.State ?? stateModule.default?.State;",
		"\tconst Style = styleModule.Style ?? styleModule.default?.Style;",
		"\tconst resolveExtension = (moduleValue) => moduleValue?.default?.default ?? moduleValue?.default ?? moduleValue;",
		"\tconst placeExtension = resolveExtension(placeExtensionModule);",
		"\tconst mappingExtension = resolveExtension(mappingExtensionModule);",
		"\tconst temporalExtension = resolveExtension(temporalExtensionModule);",
		"\tif (typeof Component !== \"function\") throw new Error(`Component export was not callable: ${Object.keys(componentModule).join(\",\")}`);",
		"\tif (typeof Draggable !== \"function\") throw new Error(`Draggable export was not callable: ${Object.keys(draggableModule).join(\",\")}`);",
		"\tif (typeof DropTarget !== \"function\") throw new Error(`DropTarget export was not callable: ${Object.keys(dropTargetModule).join(\",\")}`);",
		"\tif (typeof Owner !== \"function\") throw new Error(`Owner export was not callable: ${Object.keys(stateModule).join(\",\")}`);",
		"\tif (typeof Sortable !== \"function\") throw new Error(`Sortable export was not callable: ${Object.keys(sortableModule).join(\",\")}`);",
		"\tif (typeof State !== \"function\") throw new Error(`State export was not callable: ${Object.keys(stateModule).join(\",\")}`);",
		"\tif (typeof Style !== \"function\" || typeof Style.Class !== \"function\") throw new Error(`Style export was not callable: ${Object.keys(styleModule).join(\",\")}`);",
		"\tif (typeof placeExtension !== \"function\") throw new Error(`placeExtension export was not callable: ${Object.keys(placeExtensionModule).join(\",\")}`);",
		"\tif (typeof mappingExtension !== \"function\") throw new Error(`mappingExtension export was not callable: ${Object.keys(mappingExtensionModule).join(\",\")}`);",
		"\tif (typeof temporalExtension !== \"function\") throw new Error(`temporalExtension export was not callable: ${Object.keys(temporalExtensionModule).join(\",\")}`);",
		"\tresolveExtension(compositionExtensionModule)();",
		"\tresolveExtension(lineageExtensionModule)();",
		"\tplaceExtension();",
		"\tmappingExtension();",
		"\ttemporalExtension();",
		`	const report = await (${leakProbe.toString()})(args, { Component, Draggable, DropTarget, Emitter, Fields, Owner, Sortable, State, Style, Tag, Window });`,
		`	console.log(${JSON.stringify(reportPrefix)} + JSON.stringify(report));`,
		"} catch (error) {",
		"\tconsole.error(error instanceof Error ? error.stack ?? error.message : String(error));",
		"\tprocess.exitCode = 1;",
		"}",
	];
	const probeCode = probeCodeLines.join("\n");

	const child = spawn(process.execPath, [
		"--expose-gc",
		"--input-type=module",
		"--import",
		"tsx",
	], {
		cwd,
		env: process.env,
		stdio: ["pipe", "pipe", "pipe"],
	});
	child.stdin.end(probeCode);

	let stdout = "";
	let stderr = "";

	child.stdout.setEncoding("utf8");
	child.stderr.setEncoding("utf8");
	child.stdout.on("data", (chunk) => {
		stdout += chunk;
	});
	child.stderr.on("data", (chunk) => {
		stderr += chunk;
	});

	const exitCode = await new Promise<number>((resolve, reject) => {
		child.once("error", reject);
		child.once("close", resolve);
	});

	const reportLine = stdout
		.split(/\r?\n/u)
		.reverse()
		.find((line) => line.startsWith(reportPrefix));

	if (exitCode !== 0) {
		throw new Error(`Leak probe failed with exit code ${exitCode}.\nSTDERR:\n${stderr}\nSTDOUT:\n${stdout}`);
	}

	if (!reportLine) {
		throw new Error(`Leak probe did not emit a report.\nSTDERR:\n${stderr}\nSTDOUT:\n${stdout}`);
	}

	return remapLeakProbeReportStacks(JSON.parse(reportLine.slice(reportPrefix.length)) as LeakProbeReport, sourceFilePath, trackLocations);
}

type LeakProbeOutcome =
	| {
		error: unknown;
		report?: never;
	}
	| {
		error?: never;
		report: LeakProbeReport;
	};

type LeakScenarioTree = {
	scenarios: Array<{
		name: string;
		result: LeakScenarioResult;
	}>;
	children: Map<string, LeakScenarioTree>;
};

type LeakTrackLocation = {
	column: number;
	line: number;
};

function createLeakTrackLocationMap (sourceFilePath: string): Record<string, LeakTrackLocation> {
	const sourceText = readFileSync(sourceFilePath, "utf8");
	const trackPattern = /track\(\s*["']([^"']+)["']/gu;
	const trackLocations: Record<string, LeakTrackLocation> = {};
	let match: RegExpExecArray | null = null;

	while ((match = trackPattern.exec(sourceText))) {
		const matchedText = match[0];
		const label = match[1];
		const trackIndex = match.index + matchedText.indexOf("track(");
		const beforeMatch = sourceText.slice(0, trackIndex);
		const line = beforeMatch.split(/\r?\n/u).length;
		const lastNewlineIndex = beforeMatch.lastIndexOf("\n");
		const column = trackIndex - lastNewlineIndex;

		trackLocations[label] = { column, line };
	}

	return trackLocations;
}

function remapLeakProbeStack (
	stack: string,
	label: string,
	sourceFilePath: string,
	trackLocations: Record<string, LeakTrackLocation>,
): string {
	const location = trackLocations[label];

	if (!location) {
		return stack;
	}

	const lines = stack.split(/\r?\n/u);
	const firstFrameIndex = lines.findIndex((line) => /\[stdin\]:\d+:\d+/u.test(line));

	if (firstFrameIndex < 0) {
		return stack;
	}

	lines[firstFrameIndex] = `    at ${sourceFilePath.replace(/\\/gu, "/")}:${location.line}:${location.column}`;
	return lines.join("\n");
}

function remapLeakProbeReportStacks (
	report: LeakProbeReport,
	sourceFilePath: string,
	trackLocations: Record<string, LeakTrackLocation>,
): LeakProbeReport {
	const remapScenario = (scenario: LeakScenarioResult): LeakScenarioResult => ({
		...scenario,
		trackStacks: Object.fromEntries(Object.entries(scenario.trackStacks).map(([label, stack]) => [
			label,
			remapLeakProbeStack(stack, label, sourceFilePath, trackLocations),
		])),
	});

	return {
		failures: report.failures.map(remapScenario),
		scenarios: report.scenarios.map(remapScenario),
	};
}

function createLeakScenarioTree (): LeakScenarioTree {
	return {
		children: new Map(),
		scenarios: [],
	};
}

function addLeakScenario (
	tree: LeakScenarioTree,
	path: string[],
	result: LeakScenarioResult,
): void {
	const [head, ...tail] = path;

	if (!head) {
		return;
	}

	if (tail.length === 0) {
		tree.scenarios.push({
			name: head,
			result,
		});
		return;
	}

	let child = tree.children.get(head);

	if (!child) {
		child = createLeakScenarioTree();
		tree.children.set(head, child);
	}

	addLeakScenario(child, tail, result);
}

function reportLeakFailure (message: string, stack: string): void {
	type Task = NonNullable<ReturnType<typeof expect.getState>["task"]>;

	const task = (globalThis as {
		__vitest_worker__?: {
			current?: Task;
		};
	}).__vitest_worker__?.current;
	const error: TestError = {
		message,
		name: "LeakAssertionError",
		stack,
	};
	
	error.stacks = parseStacktrace(stack);

	if (!task) {
		const fallbackError = new Error(message);
		fallbackError.stack = stack;
		throw fallbackError;
	}

	const mutableTask = task as {
		-readonly [Key in keyof typeof task]: (typeof task)[Key];
	};

	mutableTask.result ??= { state: "fail" };
	mutableTask.result.state = "fail";
	mutableTask.result.errors ??= [];
	mutableTask.result.errors.push(error);
}

function registerLeakScenarioTree (tree: LeakScenarioTree): void {
	for (const [suiteName, childTree] of tree.children) {
		describe(suiteName, () => {
			registerLeakScenarioTree(childTree);
		});
	}

	for (const scenario of tree.scenarios) {
		it(scenario.name, () => {
			for (const missing of scenario.result.missing) {
				reportLeakFailure(
					`Tracked label '${missing}' was not finalized in scenario '${scenario.result.name}'.`,
					scenario.result.trackStacks[missing] ?? `Error: Tracked label '${missing}' was not finalized in scenario '${scenario.result.name}'.`,
				);
			}
		});
	}
}

const leakProbeOutcome: LeakProbeOutcome = await runLeakProbe()
	.then((report) => ({ report }))
	.catch((error: unknown) => ({ error }));

describe("memory leaks", () => {
	if ("error" in leakProbeOutcome) {
		it("runs the leak probe", () => {
			throw leakProbeOutcome.error;
		});
		return;
	}

	const scenarioTree = createLeakScenarioTree();

	for (const scenario of leakProbeOutcome.report.scenarios) {
		addLeakScenario(scenarioTree, scenario.name.split(" > "), scenario);
	}

	registerLeakScenarioTree(scenarioTree);
});

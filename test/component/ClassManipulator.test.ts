import { describe, expect, it, vi } from "vitest";
import { ClassManipulator } from "../../src/component/ClassManipulator";
import { Component } from "../../src/component/Component";
import placeExtension from "../../src/component/extensions/placeExtension";
import { Style, StyleAnimation } from "../../src/component/Style";
import triggerExtension from "../../src/state/extensions/triggerExtension";
import { Owner, State } from "../../src/state/State";
import { reportedBy } from "../utility/captureReported";

placeExtension();
triggerExtension();

function mountedComponent<NAME extends keyof HTMLElementTagNameMap = "div">(tagName: NAME = "div" as NAME): Component<HTMLElementTagNameMap[NAME]> {
	return Component(tagName).appendTo(document.body);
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

describe("ClassManipulator", () => {
	it("adds and removes style classes", () => {
		const component = mountedComponent("div");
		const card = Style.Class("class-manipulator-card", { color: "red" });

		expect(component.class).toBeInstanceOf(ClassManipulator);

		component.class.add(card);
		expect(component.element.classList.contains(card.className)).toBe(true);

		component.class.remove(card);
		expect(component.element.classList.contains(card.className)).toBe(false);
	});

	it("ignores all falsy static inputs", () => {
		const component = mountedComponent("div");
		const card = Style.Class("class-manipulator-falsy-card", { color: "red" });

		component.class.add(false, null, undefined, 0, 0n, "", card);
		expect(component.element.classList.contains(card.className)).toBe(true);

		component.class.remove(false, null, undefined, 0, 0n, "", card);
		expect(component.element.classList.contains(card.className)).toBe(false);
	});

	it("binds classes to boolean state", async () => {
		const component = mountedComponent("div");
		const active = Style.Class("class-manipulator-active", { color: "green" });
		const state = State(component, false);
		component.class.bind(state, active);

		expect(component.element.classList.contains(active.className)).toBe(false);

		state.set(true);
		await flushEffects();
		expect(component.element.classList.contains(active.className)).toBe(true);

		component.class.remove(active);
		expect(component.element.classList.contains(active.className)).toBe(false);
	});

	it("adds styles from a style-selection state", async () => {
		const component = mountedComponent("div");
		const primary = Style.Class("class-manipulator-state-add-primary", { color: "red" });
		const secondary = Style.Class("class-manipulator-state-add-secondary", { color: "blue" });
		const selection = State<Style.Class | Array<Style.Class | null> | null>(component, null);

		component.class.add(selection);
		expect(component.element.className).toBe("");

		selection.set(primary);
		await flushEffects();
		expect(component.element.classList.contains(primary.className)).toBe(true);

		selection.set([secondary, null, primary]);
		await flushEffects();
		expect(component.element.classList.contains(primary.className)).toBe(true);
		expect(component.element.classList.contains(secondary.className)).toBe(true);

		selection.set(null);
		await flushEffects();
		expect(component.element.className).toBe("");
	});

	it("removes styles from a style-selection state", async () => {
		const component = mountedComponent("div");
		const primary = Style.Class("class-manipulator-state-remove-primary", { color: "red" });
		const secondary = Style.Class("class-manipulator-state-remove-secondary", { color: "blue" });
		const selection = State<Style.Class | Array<Style.Class | null> | null>(component, primary);
		const errorSpy = vi.spyOn(console, "error").mockImplementation(() => { });

		component.class.add(primary, secondary);
		component.class.remove(selection);

		expect(component.element.classList.contains(primary.className)).toBe(false);
		expect(component.element.classList.contains(secondary.className)).toBe(true);

		selection.set([secondary, null]);
		await flushEffects();
		expect(component.element.classList.contains(primary.className)).toBe(false);
		expect(component.element.classList.contains(secondary.className)).toBe(false);
		expect(errorSpy).toHaveBeenCalledTimes(2);

		errorSpy.mockRestore();
	});

	it("binds boolean presence for styles from a style-selection state", async () => {
		const component = mountedComponent("div");
		const primary = Style.Class("class-manipulator-state-bind-primary", { color: "red" });
		const secondary = Style.Class("class-manipulator-state-bind-secondary", { color: "blue" });
		const visible = State(component, false);
		const selection = State<Style.Class | Array<Style.Class | null> | null>(component, primary);
		component.class.bind(visible, selection, false, null);

		expect(component.element.className).toBe("");

		visible.set(true);
		await flushEffects();
		expect(component.element.classList.contains(primary.className)).toBe(true);

		selection.set([secondary, null]);
		await flushEffects();
		expect(component.element.classList.contains(primary.className)).toBe(false);
		expect(component.element.classList.contains(secondary.className)).toBe(true);

		visible.set(false);
		await flushEffects();
		expect(component.element.className).toBe("");

		component.class.remove(primary, secondary);
	});

	it("replaces a binding when add is called for the same style", async () => {
		const component = mountedComponent("div");
		const style = Style.Class("class-manipulator-bind-then-add", { color: "purple" });
		const state = State(component, false);

		component.class.bind(state, style);
		state.set(true);
		await flushEffects();
		expect(component.element.classList.contains(style.className)).toBe(true);

		component.class.add(style);
		state.set(false);
		await flushEffects();

		expect(component.element.classList.contains(style.className)).toBe(true);
	});

	it("replaces a binding when remove is called for the same style", async () => {
		const component = mountedComponent("div");
		const style = Style.Class("class-manipulator-bind-then-remove", { color: "orange" });
		const state = State(component, true);

		component.class.bind(state, style);
		expect(component.element.classList.contains(style.className)).toBe(true);

		component.class.remove(style);
		state.set(true);
		await flushEffects();

		expect(component.element.classList.contains(style.className)).toBe(false);
	});

	it("replaces a static add when a binding is applied for the same style", async () => {
		const component = mountedComponent("div");
		const style = Style.Class("class-manipulator-add-then-bind", { color: "brown" });
		const state = State(component, false);

		component.class.add(style);
		expect(component.element.classList.contains(style.className)).toBe(true);

		component.class.bind(state, style);
		expect(component.element.classList.contains(style.className)).toBe(false);

		state.set(true);
		await flushEffects();
		expect(component.element.classList.contains(style.className)).toBe(true);
	});

	it("adds classes from another owner until that owner is disposed", () => {
		const component = mountedComponent("div");
		const owner = mountedComponent("section");
		const elevated = Style.Class("class-manipulator-elevated", { boxShadow: "0 0 1px black" });

		component.class.addFrom(owner, elevated);
		expect(component.element.classList.contains(elevated.className)).toBe(true);

		owner.remove();
		expect(component.element.classList.contains(elevated.className)).toBe(false);
	});

	it("adds styles from a style-selection state until the external owner is disposed", async () => {
		const component = mountedComponent("div");
		const owner = mountedComponent("section");
		const primary = Style.Class("class-manipulator-state-add-from-primary", { color: "red" });
		const secondary = Style.Class("class-manipulator-state-add-from-secondary", { color: "blue" });
		const selection = State<Style.Class | Array<Style.Class | null> | null>(component, primary);

		component.class.addFrom(owner, selection);
		expect(component.element.classList.contains(primary.className)).toBe(true);

		selection.set([secondary, null]);
		await flushEffects();
		expect(component.element.classList.contains(primary.className)).toBe(false);
		expect(component.element.classList.contains(secondary.className)).toBe(true);

		owner.remove();
		expect(component.element.className).toBe("");
	});

	it("replaces addFrom ownership when add is called for the same style", () => {
		const component = mountedComponent("div");
		const owner = mountedComponent("section");
		const style = Style.Class("class-manipulator-add-from-then-add", { position: "sticky" });

		component.class.addFrom(owner, style);
		component.class.add(style);
		owner.remove();

		expect(component.element.classList.contains(style.className)).toBe(true);
	});

	it("logs an error and replaces an existing determiner when a style-selection state takes control", async () => {
		const component = mountedComponent("div");
		const style = Style.Class("class-manipulator-state-replaces-bind", { color: "red" });
		const visible = State(component, true);
		const selection = State<Style.Class | null>(component, style);
		const errorSpy = vi.spyOn(console, "error").mockImplementation(() => { });

		component.class.bind(visible, style);
		component.class.add(selection);

		visible.set(false);
		await flushEffects();

		expect(errorSpy).toHaveBeenCalledTimes(1);
		expect(component.element.classList.contains(style.className)).toBe(true);

		errorSpy.mockRestore();
	});

	it("lets a style-selection state replace bind ownership for the same style", async () => {
		const component = mountedComponent("div");
		const primary = Style.Class("class-manipulator-state-owns-primary", { color: "red" });
		const secondary = Style.Class("class-manipulator-state-owns-secondary", { color: "blue" });
		const visible = State(component, true);
		const selection = State<Style.Class | null>(component, primary);
		const errorSpy = vi.spyOn(console, "error").mockImplementation(() => { });

		component.class.bind(visible, primary);
		component.class.add(selection);

		visible.set(false);
		selection.set(secondary);
		await flushEffects();

		expect(component.element.classList.contains(primary.className)).toBe(false);
		expect(component.element.classList.contains(secondary.className)).toBe(true);

		errorSpy.mockRestore();
	});
});

/** A CSS animation as the Web Animations API reports it, running while its host element has the class that plays it. */
class FakeAnimation {
	playState: AnimationPlayState = "running";
	currentTime: number | null = 120;
	readonly play = vi.fn(() => {
		this.playState = "running";
	});
	readonly effect: { readonly target: Element };

	constructor (readonly animationName: string, readonly host: Element, readonly className: string, target: Element = host) {
		this.effect = { target };
	}

	finish (): void {
		this.playState = "finished";
		this.effect.target.dispatchEvent(new AnimationEvent("animationend", { animationName: this.animationName, bubbles: true }));
		if (!this.host.classList.contains(this.className)) {
			this.playState = "running";
			this.currentTime = 120;
		}
	}
}

/** happy-dom has no Web Animations API: serves `getAnimations` from fakes that run while their host has their class. */
function fakeAnimations (element: HTMLElement, ...animations: FakeAnimation[]): void {
	element.getAnimations = () => animations
		.filter(animation => animation.host.classList.contains(animation.className) && animation.playState !== "finished") as unknown as Animation[];
}

function shakeStyle (name: string): { readonly style: Style.Class; readonly animation: string } {
	const keyframes = StyleAnimation(`${name}-keyframes`, { to: { opacity: 0 } });
	return { style: Style.Class(name, { animationName: keyframes }), animation: keyframes.name };
}

describe("ClassManipulator.animate", () => {
	it("adds the class when a trigger fires and removes it when its animation ends", () => {
		const component = mountedComponent();
		const { style, animation } = shakeStyle("class-animate-basic");
		const shake = new FakeAnimation(animation, component.element, style.className);
		fakeAnimations(component.element, shake);
		const health = State(component, 10);
		const animating = component.class.animating(style);

		component.class.animate(style, health.when((next, previous) => next < previous));
		expect(component.element.classList.contains(style.className)).toBe(false);

		health.set(5);
		expect(component.element.classList.contains(style.className)).toBe(true);
		expect(animating.value).toBe(true);

		shake.finish();
		expect(component.element.classList.contains(style.className)).toBe(false);
		expect(animating.value).toBe(false);
	});

	it("replays a playing animation from the start without removing the class", () => {
		const component = mountedComponent();
		const { style, animation } = shakeStyle("class-animate-replay");
		const shake = new FakeAnimation(animation, component.element, style.className);
		fakeAnimations(component.element, shake);
		const hit = State(component, 0);
		const animatingValues: boolean[] = [];
		component.class.animating(style).subscribeImmediate(component, value => animatingValues.push(value));
		const remove = vi.spyOn(component.element.classList, "remove");

		component.class.animate(style, hit);
		hit.set(1);
		hit.set(2);

		expect(shake.currentTime).toBe(0);
		expect(shake.play).toHaveBeenCalledTimes(1);
		expect(component.element.classList.contains(style.className)).toBe(true);
		expect(remove).not.toHaveBeenCalledWith(style.className);
		expect(animatingValues).toEqual([true]);
	});

	it("waits for every animation of the style and ignores other animations", () => {
		const component = mountedComponent();
		const child = Component("span").appendTo(component);
		const nested = Component("div").appendTo(component);
		const first = StyleAnimation("class-animate-multi-first", { to: { opacity: 0 } });
		const second = StyleAnimation("class-animate-multi-second", { to: { opacity: 1 } });
		const style = Style.Class("class-animate-multi", { animationName: first, "{& > span}": { animationName: second } });
		const own = new FakeAnimation(first.name, component.element, style.className);
		const childRule = new FakeAnimation(second.name, component.element, style.className, child.element);
		const unrelated = new FakeAnimation("class-animate-unrelated", component.element, style.className);
		nested.element.classList.add(style.className);
		const nestedInstance = new FakeAnimation(first.name, nested.element, style.className);
		fakeAnimations(component.element, own, childRule, unrelated, nestedInstance);

		component.class.animate(style);
		own.finish();
		nestedInstance.finish();
		expect(component.element.classList.contains(style.className)).toBe(true);

		childRule.finish();
		expect(component.element.classList.contains(style.className)).toBe(false);
	});

	it("removes the class at once when nothing plays", () => {
		const component = mountedComponent();
		const { style } = shakeStyle("class-animate-nothing");

		component.class.animate(style);

		expect(component.element.classList.contains(style.className)).toBe(false);
		expect(component.class.animating(style).value).toBe(false);
	});

	it("keeps its triggers when animate is called again to play now", () => {
		const component = mountedComponent();
		const { style, animation } = shakeStyle("class-animate-reuse");
		const shake = new FakeAnimation(animation, component.element, style.className);
		fakeAnimations(component.element, shake);
		const critical = State(component, false);

		component.class.animate(style, critical.whenTruthy);
		component.class.animate(style);
		expect(component.element.classList.contains(style.className)).toBe(true);
		shake.finish();

		critical.set(true);
		expect(component.element.classList.contains(style.className)).toBe(true);
	});

	it("detaches its triggers when a later add replaces it", () => {
		const component = mountedComponent();
		const { style, animation } = shakeStyle("class-animate-replaced");
		const shake = new FakeAnimation(animation, component.element, style.className);
		fakeAnimations(component.element, shake);
		const hit = State(component, 0);

		component.class.animate(style, hit);
		hit.set(1);
		component.class.add(style);
		hit.set(2);
		shake.finish();

		expect(shake.play).not.toHaveBeenCalled();
		expect(component.element.classList.contains(style.className)).toBe(true);
		expect(component.class.animating(style).value).toBe(false);
	});

	it("starts with the class off when it replaces an add or a bind", () => {
		const component = mountedComponent();
		const added = shakeStyle("class-animate-after-add");
		const bound = shakeStyle("class-animate-after-bind");
		const addedShake = new FakeAnimation(added.animation, component.element, added.style.className);
		fakeAnimations(component.element, addedShake);
		const hit = State(component, 0);

		component.class.add(added.style);
		component.class.bind(State(component, true), bound.style);
		component.class.animate(added.style, hit);
		component.class.animate(bound.style, hit);

		expect(component.element.classList.contains(added.style.className)).toBe(false);
		expect(component.element.classList.contains(bound.style.className)).toBe(false);

		hit.set(1);
		expect(addedShake.play).not.toHaveBeenCalled();
		expect(component.class.animating(added.style).value).toBe(true);
	});

	it("stops firing once its component is removed", () => {
		const component = mountedComponent();
		const { style, animation } = shakeStyle("class-animate-removed");
		fakeAnimations(component.element, new FakeAnimation(animation, component.element, style.className));
		const hitOwner = Owner();
		const hit = State(hitOwner, 0);

		component.class.animate(style, hit);
		component.remove();

		expect(reportedBy(() => hit.set(1))).toEqual([]);
		expect(component.element.classList.contains(style.className)).toBe(false);
		hitOwner.dispose();
	});

	it("rejects a style without animations and reports use after removal", () => {
		const component = mountedComponent();
		const still = Style.Class("class-animate-still", { color: "red" });
		const { style } = shakeStyle("class-animate-late");

		expect(() => component.class.animate(still)).toThrow(TypeError);

		component.remove();
		expect(reportedBy(() => component.class.animate(style))).toHaveLength(1);
	});

	it("follows any animating style through one shared state", () => {
		const component = mountedComponent();
		const shake = shakeStyle("class-animate-any-shake");
		const flash = shakeStyle("class-animate-any-flash");
		const shakeAnimation = new FakeAnimation(shake.animation, component.element, shake.style.className);
		const flashAnimation = new FakeAnimation(flash.animation, component.element, flash.style.className);
		fakeAnimations(component.element, shakeAnimation, flashAnimation);
		const any = component.class.animating();

		expect(component.class.animating()).toBe(any);
		expect(component.class.animating(shake.style)).toBe(component.class.animating(shake.style));

		component.class.animate(shake.style);
		component.class.animate(flash.style);
		shakeAnimation.finish();
		expect(any.value).toBe(true);

		flashAnimation.finish();
		expect(any.value).toBe(false);
	});
});
import { afterEach, describe, expect, it } from "vitest";
import { Component } from "../../src/component/Component";
import interactionExtension from "../../src/component/extensions/interactionExtension";
import placeExtension from "../../src/component/extensions/placeExtension";

interactionExtension();
placeExtension();

const cleanups: (() => void)[] = [];

afterEach(() => {
	leaveWindow();
	release(document.body);
	focusOut(document.body, null);
	for (const cleanup of cleanups.splice(0)) cleanup();
});

function root (): Component {
	const created = Component("div").appendTo(document.body);
	cleanups.push(() => created.remove());
	return created;
}

/** A root holding two children, the first holding a grandchild. */
function tree () {
	const outer = root();
	const first = Component("div");
	const second = Component("div");
	const inner = Component("span");
	outer.append(first.append(inner), second);
	const outside = root();
	return { first, inner, outer, outside, second };
}

function move (target: Component | Element): void {
	const element = target instanceof Component ? target.element : target;
	element.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }));
}

function leaveWindow (): void {
	document.body.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: null }));
}

function press (target: Component, button = 0): void {
	target.element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button }));
}

function release (target: Component | Element, type = "pointerup"): void {
	const element = target instanceof Component ? target.element : target;
	element.dispatchEvent(new PointerEvent(type, { bubbles: true }));
}

function focusIn (target: Component): void {
	target.element.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
}

function focusOut (target: Component | Element, relatedTarget: Element | null): void {
	const element = target instanceof Component ? target.element : target;
	element.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget }));
}

describe("hovered", () => {
	it("holds for the element and every ancestor while the pointer is over a descendant", () => {
		const { first, inner, outer, outside, second } = tree();
		const states = [outer.$hovered, first.$hovered, inner.$hovered, second.$hovered];

		move(inner);
		expect(states.map(state => state.value)).toEqual([true, true, true, false]);

		move(second);
		expect(states.map(state => state.value)).toEqual([true, false, false, true]);

		move(outside);
		expect(states.map(state => state.value)).toEqual([false, false, false, false]);
	});

	it("stays true moving between children, telling listeners nothing", () => {
		const { first, outer, second } = tree();
		const heard: boolean[] = [];
		move(first);
		outer.$hovered.subscribeImmediate(outer, value => heard.push(value));

		move(second);
		move(first);
		expect(outer.$hovered.value).toBe(true);
		expect(heard).toEqual([]);
	});

	it("starts from where the pointer is when first read", () => {
		const { inner, outer, second } = tree();
		move(inner);
		expect(outer.$hovered.value).toBe(true);
		expect(second.$hovered.value).toBe(false);

		move(second);
		expect(inner.$hovered.value).toBe(false);
	});

	it("ends for an element moved away while hovered on the next move", () => {
		const { first, inner, outside } = tree();
		move(inner);
		expect(inner.$hovered.value).toBe(true);

		outside.append(inner);
		move(outside);
		expect([inner.$hovered.value, first.$hovered.value, outside.$hovered.value]).toEqual([false, false, true]);
	});

	it("ends when the pointer leaves the window", () => {
		const { inner, outer } = tree();
		move(inner);
		leaveWindow();
		expect(outer.$hovered.value).toBe(false);
		expect(inner.$hovered.value).toBe(false);
	});

	it("never makes a state for components nobody read", () => {
		const { inner, outer } = tree();
		void inner.$hovered;
		move(inner);
		expect(Object.hasOwn(outer, "$hovered")).toBe(false);
	});

	it("leaves a component disposed while hovered alone", () => {
		const { first, inner, outside } = tree();
		const state = inner.$hovered;
		void first.$hovered;
		move(inner);

		inner.remove();
		expect(() => move(outside)).not.toThrow();
		expect(state.disposed).toBe(true);
		expect(first.$hovered.value).toBe(false);
	});
});

describe("own members", () => {
	it("an extension of the same name shadows the state", () => {
		const button = root().extend(() => ({ $active: 1 }));
		expect(button.$active).toBe(1);
	});

	it("assigning after a read replaces the state", () => {
		const created = root();
		void created.$hovered;
		const component = created as unknown as { hovered: unknown };
		component.hovered = "mine";
		expect(component.hovered).toBe("mine");
	});
});

describe("active", () => {
	it("holds from a primary press inside until release anywhere", () => {
		const { inner, outer, second } = tree();
		press(inner);
		expect([outer.$active.value, inner.$active.value, second.$active.value]).toEqual([true, true, false]);

		release(document.body);
		expect([outer.$active.value, inner.$active.value]).toEqual([false, false]);
	});

	it("ends on cancel", () => {
		const { inner } = tree();
		press(inner);
		release(inner, "pointercancel");
		expect(inner.$active.value).toBe(false);
	});

	it("ignores other buttons", () => {
		const { inner } = tree();
		press(inner, 2);
		expect(inner.$active.value).toBe(false);
	});
});

describe("focused", () => {
	it("holds while focus is inside, through moves between children", () => {
		const { first, inner, outer, outside, second } = tree();
		focusIn(inner);
		expect([outer.$focused.value, first.$focused.value, second.$focused.value]).toEqual([true, true, false]);

		focusOut(inner, second.element);
		focusIn(second);
		expect([outer.$focused.value, first.$focused.value, second.$focused.value]).toEqual([true, false, true]);

		focusIn(outside);
		expect(outer.$focused.value).toBe(false);
	});

	it("ends when focus goes nowhere", () => {
		const { inner, outer } = tree();
		focusIn(inner);
		focusOut(inner, null);
		expect(outer.$focused.value).toBe(false);
	});
});

describe("focusVisible", () => {
	it("holds only while the focused element shows its focus", () => {
		const { first, inner, outer, second } = tree();
		Object.defineProperty(inner.element, "matches", { value: (selector: string): boolean => selector === ":focus-visible" });
		focusIn(inner);
		expect([outer.$focusVisible.value, first.$focusVisible.value, outer.$focused.value]).toEqual([true, true, true]);

		focusIn(second);
		expect([outer.$focusVisible.value, outer.$focused.value]).toEqual([false, true]);
	});
});

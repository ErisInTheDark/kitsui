import { describe, expect, it } from "vitest";
import { Component } from "../../src/component/Component";
import breakdownExtension from "../../src/component/extensions/breakdownExtension";
import placeExtension, { type Place } from "../../src/component/extensions/placeExtension";
import { darkScheme, mediaQuery, Style, StyleAnimation, whenHover } from "../../src/component/Style";
import { Owner, State } from "../../src/state/State";
import { reportedBy } from "../utility/captureReported";
import { FakeAnimation, fakeAnimations } from "../utility/fakeAnimations";

placeExtension();
breakdownExtension();

let styleId = 0;

/** A component declaring a fake-animated exit, and the animation its exit plays. */
function exiting (): { readonly component: Component; readonly animation: FakeAnimation; readonly style: Style.Animated } {
	const keyframes = StyleAnimation(`exit-test-${++styleId}-keyframes`, { to: { opacity: 0 } });
	const style = Style.Class(`exit-test-${styleId}`, { animationName: keyframes });
	const component = Component("div");
	const animation = new FakeAnimation(keyframes.name, component.element, style.className);
	fakeAnimations(component.element, animation);
	component.class.exit(style);
	return { component, animation, style };
}

function host (): Component {
	return Component("section").appendTo(document.body);
}

async function settle (): Promise<void> {
	await Promise.resolve();
	await Promise.resolve();
}

function placedIn (target: Component, owner: Owner): { readonly placeState: State<Place | null>; readonly place: (component: Component) => void } {
	let placeState!: State<Place | null>;
	return {
		get placeState () {
			return placeState;
		},
		place (component) {
			component.place(owner, Place => placeState = State<Place | null>(owner, Place().appendTo(target)));
		},
	};
}

describe("class.exit", () => {
	describe("place", () => {
		it("fades where it sits, then parks in storage alive once its animation ends", async () => {
			const target = host();
			const owner = Owner();
			const { component, animation, style } = exiting();
			const placement = placedIn(target, owner);
			placement.place(component);
			const place = placement.placeState.value;

			placement.placeState.set(null);
			await settle();
			expect(component.element.parentNode).toBe(target.element);
			expect(component.element.classList.contains(style.className)).toBe(true);

			animation.finish();
			expect(component.element.parentNode).not.toBe(target.element);
			expect(component.element.isConnected).toBe(false);
			expect(component.element.classList.contains(style.className)).toBe(false);
			expect(component.disposed).toBe(false);

			placement.placeState.set(place);
			await settle();
			expect(component.element.parentNode).toBe(target.element);
			owner.dispose();
		});

		it("cancels the exit when its place comes back mid-fade", async () => {
			const target = host();
			const owner = Owner();
			const { component, animation, style } = exiting();
			const placement = placedIn(target, owner);
			placement.place(component);
			const place = placement.placeState.value;

			placement.placeState.set(null);
			await settle();
			placement.placeState.set(place);
			await settle();
			expect(component.element.classList.contains(style.className)).toBe(false);

			animation.finish();
			expect(component.element.parentNode).toBe(target.element);
			owner.dispose();
		});

		it("finishes at once when another placement takes over mid-fade", async () => {
			const target = host();
			const other = host();
			const owner = Owner();
			const { component, style } = exiting();
			const placement = placedIn(target, owner);
			placement.place(component);

			placement.placeState.set(null);
			await settle();
			component.appendTo(other);

			expect(component.element.parentNode).toBe(other.element);
			expect(component.element.classList.contains(style.className)).toBe(false);
			owner.dispose();
			other.remove();
		});

		it("stops without parking when the component is removed mid-fade", async () => {
			const target = host();
			const owner = Owner();
			const { component, animation, style } = exiting();
			const placement = placedIn(target, owner);
			placement.place(component);

			placement.placeState.set(null);
			await settle();
			expect(reportedBy(() => component.remove())).toEqual([]);
			expect(component.disposed).toBe(true);
			expect(component.element.classList.contains(style.className)).toBe(false);
			expect(reportedBy(() => animation.finish())).toEqual([]);
			owner.dispose();
		});
	});

	it("waits for the last of the style's animations", async () => {
		const target = host();
		const keyframes = StyleAnimation("exit-test-pair-keyframes", { to: { opacity: 0 } });
		const style = Style.Class("exit-test-pair", { animationName: keyframes });
		const component = Component("div");
		const first = new FakeAnimation(keyframes.name, component.element, style.className);
		const second = new FakeAnimation(keyframes.name, component.element, style.className);
		fakeAnimations(component.element, first, second);
		const visible = State(target, true);
		component.class.exit(style).appendToWhen(visible, target);

		visible.set(false);
		await settle();
		first.finish();
		expect(component.element.parentNode).toBe(target.element);

		second.finish();
		expect(component.element.parentNode).not.toBe(target.element);
		target.remove();
	});

	it("takes the component out at once when nothing plays, it is detached, or its exit was cleared", async () => {
		const target = host();

		const still = Component("div").class.exit(Style.Class("exit-test-still", { animationName: StyleAnimation("exit-test-still-keyframes", { to: { opacity: 0 } }) }));
		fakeAnimations(still.element);
		const stillVisible = State(target, true);
		still.appendToWhen(stillVisible, target);

		const cleared = exiting().component.class.exit(null);
		const clearedVisible = State(target, true);
		cleared.appendToWhen(clearedVisible, target);

		const detachedParent = Component("div");
		const detached = exiting().component;
		const detachedVisible = State(detachedParent, true);
		detached.appendToWhen(detachedVisible, detachedParent);

		stillVisible.set(false);
		clearedVisible.set(false);
		detachedVisible.set(false);
		await settle();

		expect(still.element.parentNode).not.toBe(target.element);
		expect(cleared.element.parentNode).not.toBe(target.element);
		expect(detached.element.parentNode).not.toBe(detachedParent.element);
		target.remove();
		detachedParent.remove();
	});

	it("keeps remove immediate", () => {
		const target = host();
		const { component } = exiting();
		component.appendTo(target);

		component.remove();
		expect(component.disposed).toBe(true);
		expect(component.element.parentNode).toBeNull();
		target.remove();
	});

	it("plays before a conditional child is hidden, and cancels when shown again", async () => {
		const parent = host();
		const visible = State(parent, true);
		const { component, animation, style } = exiting();
		parent.appendWhen(visible, component);

		visible.set(false);
		await settle();
		expect(component.element.parentNode).toBe(parent.element);

		visible.set(true);
		await settle();
		expect(component.element.classList.contains(style.className)).toBe(false);

		visible.set(false);
		await settle();
		animation.finish();
		expect(component.element.parentNode).not.toBe(parent.element);
		expect(component.disposed).toBe(false);
		parent.remove();
	});

	it("disposes a deselected child once its exit ends, and keeps it when reselected meanwhile", async () => {
		const parent = host();
		const first = exiting();
		const second = exiting();
		const selected = State<Component | null>(parent, first.component);
		parent.append(selected);

		selected.set(second.component);
		await settle();
		expect(first.component.element.parentNode).toBe(parent.element);
		expect(first.component.disposed).toBe(false);

		first.animation.finish();
		expect(first.component.disposed).toBe(true);

		selected.set(null);
		await settle();
		selected.set(second.component);
		await settle();
		second.animation.finish();
		expect(second.component.disposed).toBe(false);
		expect(second.component.element.parentNode).toBe(parent.element);
		parent.remove();
	});

	it("releases exiting children at once when their selection binding goes", async () => {
		const parent = host();
		const { component } = exiting();
		const selected = State<Component | null>(parent, component);
		parent.append(selected);

		selected.set(null);
		await settle();
		parent.clear();

		expect(component.disposed).toBe(true);
		parent.remove();
	});

	it("disposes an omitted breakdown part once its exit ends, and keeps it when registered again meanwhile", async () => {
		const parent = host();
		const keys = State<readonly string[]>(parent, ["a", "b"]);
		const built = new Map<string, ReturnType<typeof exiting>>();
		parent.breakdown(keys, (parent, Part, keys) => {
			for (const key of keys) {
				Part(key, () => {
					const part = exiting();
					built.set(key, part);
					return part.component;
				}).appendTo(parent);
			}
		});
		const a = built.get("a")!;
		const b = built.get("b")!;

		keys.set(["b"]);
		await settle();
		expect(a.component.element.parentNode).toBe(parent.element);
		a.animation.finish();
		expect(a.component.disposed).toBe(true);

		keys.set([]);
		await settle();
		keys.set(["b"]);
		await settle();
		b.animation.finish();
		expect(b.component.disposed).toBe(false);
		expect(built.get("b")).toBe(b);
		parent.remove();
	});

	it("accepts only animated styles", () => {
		const component = Component("div");
		// @ts-expect-error A style playing no StyleAnimation has no exit to play.
		component.class.exit(Style.Class("exit-test-plain", { color: "red" }));
		component.remove();
	});

	it("stays animated when nested-only fragments are spread after the animation", () => {
		const fade = StyleAnimation("exit-test-spread-fade", { to: { opacity: 0 } });
		const animated = { animationName: fade, animationDuration: "1s" };
		const base = Style.Class("exit-test-spread-base", { color: "red" });
		const component = Component("div")
			.class.exit(Style.Class("exit-test-spread-media", { ...animated, ...mediaQuery("(prefers-reduced-motion: reduce)", { animationName: "none" }) }))
			.class.exit(Style.after(base).Class("exit-test-spread-after", { ...animated, ...darkScheme({ color: "blue" }), ...whenHover({ color: "green" }) }));
		// @ts-expect-error A top-level animationName of "none" spread after it can switch the animation off.
		component.class.exit(Style.Class("exit-test-spread-top", { ...animated, ...Style({ animationName: "none" }) }));
		component.remove();
	});
});

import { beforeEach, describe, expect, it } from "vitest";
import { Style, StyleAnimation, StyleSelector, elements, mountStylesheet, unmountStylesheet, whenHover, type StyleDefinition } from "../../src/component/Style";
import placeExtension from "../../src/component/extensions/placeExtension";
import { Owner } from "../../src/state/State";

placeExtension();

describe("StyleAnimation", () => {
	beforeEach(() => {
		document.head.innerHTML = "";
	});

	it("creates unique suffixed animation names", () => {
		const first = StyleAnimation("fade-in", {
			from: { opacity: 0 },
			to: { opacity: 1 },
		});
		const second = StyleAnimation("fade-in", {
			from: { opacity: 0 },
			to: { opacity: 1 },
		});

		expect(first.name).toMatch(/^fade-in-\d+$/u);
		expect(second.name).toMatch(/^fade-in-\d+$/u);
		expect(first.name).not.toBe(second.name);
	});

	it("mounts keyframes automatically when used in a style definition", () => {
		const fade = StyleAnimation("style-animation-basic", {
			from: { opacity: 0 },
			to: { opacity: 1 },
		});

		Style.Class("style-animation-class", {
			animationDuration: "1s",
			animationName: [fade],
		});

		const styleText = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";

		expect(styleText).toContain(`@keyframes ${fade.name} {`);
		expect(styleText).toContain("from { opacity: 0 }");
		expect(styleText).toContain("to { opacity: 1 }");
		expect(styleText).toContain(`.style-animation-class { animation-duration: 1s; animation-name: ${fade.name} }`);
	});

	/** Verifies keyframe bodies use the shared declaration serializer without reordering properties. */
	it("preserves keyframe declaration order in serialized bodies", () => {
		const fade = StyleAnimation("style-animation-order", {
			from: {
				borderRadius: "8px",
				backgroundColor: "#fff",
			},
		});

		Style.Class("style-animation-order-class", {
			animationDuration: "1s",
			animationName: [fade],
		});

		const styleText = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";

		expect(styleText, "keyframe declaration bodies should preserve the original property order").toContain(`from { border-radius: 8px; background-color: #fff }`);
	});

	it("serializes multiple animation markers in animationName", () => {
		const fadeIn = StyleAnimation("multi-fade-in", {
			"0%": { opacity: 0 },
			"100%": { opacity: 1 },
		});
		const fadeOut = StyleAnimation("multi-fade-out", {
			from: { opacity: 1 },
			to: { opacity: 0 },
		});

		Style.Class("style-animation-multi", {
			animationDuration: "1s, 2s",
			animationName: [fadeIn, fadeOut],
		});

		const styleText = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";

		expect(styleText).toContain(`animation-name: ${fadeIn.name}, ${fadeOut.name}`);
	});

	it("auto-mounts animations used in nested selectors", () => {
		const pulse = StyleAnimation("nested-pulse", {
			from: { opacity: 0.5 },
			to: { opacity: 1 },
		});

		Style.Class("style-animation-hover", {
			...whenHover({
				animationDuration: "150ms",
				animationName: [pulse],
			}),
		});

		const styleText = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";

		expect(styleText).toContain(`@keyframes ${pulse.name} {`);
		expect(styleText).toContain(`.style-animation-hover:hover { animation-duration: 150ms; animation-name: ${pulse.name} }`);
	});

	it("auto-mounts animations used in descendant selectors", () => {
		const fade = StyleAnimation("nested-descendant-fade", {
			from: { opacity: 0 },
			to: { opacity: 1 },
		});

		Style.Class("style-animation-descendant", {
			...elements("section", {
				animationDuration: "200ms",
				animationName: [fade],
			}),
		});

		const styleText = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";

		expect(styleText).toContain(`@keyframes ${fade.name} {`);
		expect(styleText).toContain(`.style-animation-descendant section { animation-duration: 200ms; animation-name: ${fade.name} }`);
	});

	it("removes animation keyframes on stylesheet teardown", () => {
		const fade = StyleAnimation("teardown-fade", {
			from: { opacity: 0 },
			to: { opacity: 1 },
		});

		Style.Class("style-animation-teardown", {
			animationDuration: "1s",
			animationName: [fade],
		});

		const styleTextBeforeUnmount = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";
		expect(styleTextBeforeUnmount).toContain(`@keyframes ${fade.name} {`);

		unmountStylesheet();
		mountStylesheet();

		const styleTextAfterRemount = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";
		expect(styleTextAfterRemount).not.toContain(`@keyframes ${fade.name} {`);
	});

	it("auto-mounts animations used in a mounted StyleSelector with a single animation", () => {
		const fade = StyleAnimation("selector-fade", {
			from: { opacity: 0 },
			to: { opacity: 1 },
		});

		StyleSelector("::view-transition-new(docs-main)", {
			animationName: fade,
			animationDuration: "200ms",
		}).appendTo(document.head);

		const styleText = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";

		expect(styleText).toContain(`@keyframes ${fade.name} {`);
		expect(styleText).toContain(`animation-name: ${fade.name}`);
	});

	it("drops a disposed registration context's keyframes unless a surviving style still plays them", () => {
		const shared = StyleAnimation("context-shared-fade", { to: { opacity: 0 } });
		const captured = StyleAnimation("context-captured-fade", { to: { opacity: 1 } });
		const styleText = () => document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";
		Style.Class("style-animation-context-survivor", { animationName: shared });

		const context = Owner();
		Style.context(context);
		Style.Class("style-animation-context-shared", { animationName: shared });
		Style.Class("style-animation-context-captured", { animation: `${captured} 1s` });
		expect(styleText()).toContain(`@keyframes ${captured.name} {`);
		context.dispose();

		expect(styleText()).toContain(`@keyframes ${shared.name} {`);
		expect(styleText()).not.toContain(`@keyframes ${captured.name} {`);
	});

	it("drops keyframes once the last mounted rule using them is removed", () => {
		const fade = StyleAnimation("selector-shared-fade", { to: { opacity: 0 } });
		const styleText = () => document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";

		const outgoing = StyleSelector("::view-transition-old(shared)", { animationName: fade }).appendTo(document.head);
		const incoming = StyleSelector("::view-transition-new(shared)", { animationName: fade }).appendTo(document.head);

		outgoing.remove();
		expect(styleText()).toContain(`@keyframes ${fade.name} {`);

		incoming.remove();
		expect(styleText()).not.toContain(`@keyframes ${fade.name} {`);
	});

	it("does not carry over StyleSelector rules or animation keyframes from a previous unmount cycle", () => {
		const fadeFirst = StyleAnimation("cross-build-fade", {
			from: { opacity: 0 },
			to: { opacity: 1 },
		});
		StyleSelector("::view-transition-old(docs-main)", {
			animationName: fadeFirst,
		}).appendTo(document.head);

		const styleTextFirst = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";
		expect(styleTextFirst).toContain(`::view-transition-old(docs-main) { animation-name: ${fadeFirst.name} }`);
		expect(styleTextFirst).toContain(`@keyframes ${fadeFirst.name} {`);

		unmountStylesheet();
		document.head.innerHTML = "";
		mountStylesheet();

		const styleTextSecond = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";
		expect(styleTextSecond).not.toContain(`::view-transition-old(docs-main)`);
		expect(styleTextSecond).not.toContain(`@keyframes ${fadeFirst.name} {`);
	});

	it("re-registers keyframes for a module-level animation reused after an unmount cycle", () => {
		const moduleFade = StyleAnimation("module-level-fade", {
			from: { opacity: 0 },
			to: { opacity: 1 },
		});

		StyleSelector("::view-transition-new(docs-content)", {
			animationName: moduleFade,
		}).appendTo(document.head);
		expect(document.querySelector("style[data-kitsui-styles='true']")?.textContent).toContain(`@keyframes ${moduleFade.name} {`);

		unmountStylesheet();
		document.head.innerHTML = "";
		mountStylesheet();

		StyleSelector("::view-transition-new(docs-content)", {
			animationName: moduleFade,
		}).appendTo(document.head);

		const styleTextSecond = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";
		expect(styleTextSecond).toContain(`@keyframes ${moduleFade.name} {`);
		expect(styleTextSecond).toContain(`animation-name: ${moduleFade.name}`);
	});

	it("accepts \"none\" as animationName and rejects other raw strings", () => {
		Style.Class("style-animation-name-none", { animationName: "none" });
		const styleText = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";
		expect(styleText).toContain(".style-animation-name-none { animation-name: none }");

		const validNone: StyleDefinition = { animationName: "none" };
		// @ts-expect-error raw string animationName other than "none" should not be assignable
		const invalidAnimationName: StyleDefinition = { animationName: "fade-in" };

		expect(Boolean(validNone) || Boolean(invalidAnimationName)).toBe(true);
	});

	it("registers keyframes for animations interpolated into shorthand", () => {
		const fade = StyleAnimation("shorthand-fade", { to: { opacity: 0 } });

		const toast = Style.Class("style-animation-shorthand", { animation: `${fade} .1s ease-in-out` });

		const styleText = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";
		expect(styleText).toContain(`.style-animation-shorthand { animation: ${fade.name} .1s ease-in-out }`);
		expect(styleText).toContain(`@keyframes ${fade.name} {`);
		expect(toast.animationNames).toEqual(new Set([fade.name]));
	});

	it("keeps keyframes for an animation interpolated into a custom property", () => {
		const fade = StyleAnimation("custom-property-fade", { to: { opacity: 0 } });

		Style.Class("style-animation-custom-property", { $toastAnimation: `${fade}` });

		const styleText = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";
		expect(styleText).toContain(`--toast-animation: ${fade.name}`);
		expect(styleText).toContain(`@keyframes ${fade.name} {`);
	});

	it("drops keyframes of an interpolated animation once its mounted rule is removed", () => {
		const fade = StyleAnimation("selector-shorthand-fade", { to: { opacity: 0 } });

		const selector = StyleSelector("::view-transition-new(shorthand)", { animation: `${fade} 200ms` }).appendTo(document.head);
		expect(document.querySelector("style[data-kitsui-styles='true']")?.textContent).toContain(`@keyframes ${fade.name} {`);

		selector.remove();
		expect(document.querySelector("style[data-kitsui-styles='true']")?.textContent).not.toContain(`@keyframes ${fade.name} {`);
	});

	it("rejects animation shorthand that names keyframes directly", () => {
		expect(() => Style.Class("style-animation-raw-shorthand", { animation: "fade-in 1s ease" })).toThrow(TypeError);

		Style.Class("style-animation-shorthand-none", { animation: "none" });
		Style.Class("style-animation-shorthand-variable", { animation: "$toastAnimation 1s" });
		const styleText = document.querySelector("style[data-kitsui-styles='true']")?.textContent ?? "";
		expect(styleText).toContain(".style-animation-shorthand-none { animation: none }");
		expect(styleText).toContain(".style-animation-shorthand-variable { animation: var(--toast-animation) 1s }");
	});

	it("rejects animation names that cannot be interpolated", () => {
		expect(() => StyleAnimation("fade.in", { to: { opacity: 0 } })).toThrow(TypeError);
	});

	it("lists every animation a style plays, nested definitions included", () => {
		const pulse = StyleAnimation("style-animation-names-pulse", { to: { opacity: 0 } });
		const glow = StyleAnimation("style-animation-names-glow", { to: { opacity: 1 } });
		const spin = StyleAnimation("style-animation-names-spin", { to: { opacity: 0.5 } });

		const animated = Style.Class("style-animation-names-class", {
			animationName: pulse,
			...whenHover({ animationName: [glow, pulse] }),
			"{& > span}": { animationName: [spin] },
		});
		const still = Style.Class("style-animation-names-still", { color: "red", animationName: "none" });

		expect(animated.animationNames).toEqual(new Set([pulse.name, glow.name, spin.name]));
		expect(still.animationNames.size).toBe(0);
	});
});

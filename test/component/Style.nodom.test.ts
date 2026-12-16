// @vitest-environment node
import { expect, it } from "vitest";
import { Style, StyleAnimation, StyleTokens, whenHover } from "../../src/index";

const fade = StyleAnimation("nodom-fade", { from: { opacity: 0 }, to: { opacity: 1 } });
const Spacing = StyleTokens({ $nodomGap: "4px" });
const faded = Style.Class("nodom-faded", {
	...Spacing,
	gap: Spacing.$nodomGap,
	animationName: fade,
	...whenHover({ animationName: [fade] }),
});

it("defines styles, tokens and animations at module scope with no DOM", () => {
	expect(typeof document).toBe("undefined");
	expect(faded.animationNames).toEqual(new Set([fade.name]));
	expect(faded.cssText).toContain(`animation-name: ${fade.name}`);
	expect(faded.cssText).toContain("gap: var(--nodom-gap)");
});

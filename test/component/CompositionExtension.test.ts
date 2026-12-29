import { describe, expect, it, vi } from "vitest";
import { Component, type ComponentBuilderFunction } from "../../src/component/Component";
import compositionExtension from "../../src/component/extensions/compositionExtension";
import placeExtension from "../../src/component/extensions/placeExtension";
import { State } from "../../src/state/State";
import { reportedBy, reportedMessages } from "../utility/captureReported";

compositionExtension();
placeExtension();

interface ButtonExtensions {
	press (): void;
}

interface ButtonComponent extends Component<HTMLButtonElement>, ButtonExtensions { }

function Button (this: Component<HTMLButtonElement> | void, label: string): ButtonComponent {
	const component = Component(this ?? "button", Button);

	component.text.set(label);

	return component.extend<ButtonExtensions>(button => ({
		press (): void {
			button.element.toggleAttribute("data-pressed");
		},
	}));
}

interface ToggleExtensions {
	toggle (): void;
}

interface ToggleComponent extends Component, ToggleExtensions { }

function Toggle (this: Component | void): ToggleComponent {
	return Component(this ?? "span", Toggle).extend<ToggleExtensions>(toggle => ({
		toggle (): void {
			toggle.element.toggleAttribute("data-active");
		},
	}));
}

interface RowExtensions {
	readonly value: number;
}

interface Row extends Component, RowExtensions { }

function Row (this: Component | void, value: number): Row {
	return Component(this ?? "div", Row).extend<RowExtensions>(() => ({ value }));
}

interface BarExtensions {
	fill (): this;
}

interface Bar extends Row, BarExtensions { }

function Bar (this: Row): Bar {
	return this.extend<BarExtensions>(bar => ({
		fill () {
			bar.element.dataset.fill = String(bar.value);
			return bar;
		},
	}));
}

interface HeatBarExtensions {
	readonly heat: number;
}

interface HeatBar extends Bar, HeatBarExtensions { }

function HeatBar (this: Row, heat: number): HeatBar {
	return this.and(Bar).extend<HeatBarExtensions>(() => ({ heat }));
}

describe("compositionExtension", () => {
	it("marks standalone builders through Component(source, builder)", () => {
		const button = Button("Save");

		try {
			expect(button.is(Button)).toBe(true);
			expect(button.as(Button)).toBe(button);
			expect(button.element.tagName).toBe("BUTTON");
			expect(button.element.textContent).toBe("Save");
		} finally {
			button.remove();
		}
	});

	it("composes the current component with builder params through and", () => {
		const host = Component("button");
		const composed = host.and(Button, "Save");

		try {
			expect(composed).toBe(host);
			expect(composed.is(Button)).toBe(true);
			expect(composed.as(Button)).toBe(composed);
			expect(composed.element.textContent).toBe("Save");
		} finally {
			composed.remove();
		}
	});

	it("chains composed builders and preserves their APIs", () => {
		const composed = Component("button")
			.and(Button, "Save")
			.and(Toggle);

		try {
			composed.press();
			composed.toggle();

			expect(composed.element.hasAttribute("data-pressed")).toBe(true);
			expect(composed.element.hasAttribute("data-active")).toBe(true);
			expect(composed.is(Button)).toBe(true);
			expect(composed.is(Toggle)).toBe(true);
		} finally {
			composed.remove();
		}
	});

	it("types use callbacks as the current composed component", () => {
		const setup = Component("button")
			.and(Button, "Save")
			.use((target) => {
				target.press();
			});
		const render = Component("button")
			.and(Button, "Send");
		const active = State(render, true);

		try {
			render.use(active, (value, target) => {
				if (value) {
					target.press();
				}
			});

			expect(setup.element.hasAttribute("data-pressed")).toBe(true);
			expect(render.element.hasAttribute("data-pressed")).toBe(true);
		} finally {
			setup.remove();
			render.remove();
		}
	});

	it("composes host-only builders onto their host and marks nested compositions", () => {
		const row = Component("div").and(Row, 7);
		const composed = row.and(HeatBar, 3);

		try {
			expect(composed).toBe(row);
			expect(composed.fill().heat).toBe(3);
			expect(composed.element.dataset.fill).toBe("7");
			expect(row.is(Row)).toBe(true);
			expect(row.is(Bar)).toBe(true);
			expect(row.is(HeatBar)).toBe(true);
			expect(row.as(HeatBar)?.heat).toBe(3);
		} finally {
			row.remove();
		}
	});

	it("narrows plain components with host-only builder identities", () => {
		const component: Component = Row(2);

		try {
			expect(component.as(Bar)).toBeUndefined();
			component.as(Row)?.and(Bar);

			if (!component.is(Bar)) {
				throw new Error("expected Bar to be applied");
			}

			expect(component.fill().value).toBe(2);
		} finally {
			component.remove();
		}
	});

	it("types builder params from the builder, so tuple rest params take array literals", () => {
		type Member = readonly [name: string, count: number];

		function Group (this: Row, ...members: readonly Member[]): Row {
			this.element.dataset.members = members.map(([name, count]) => `${name}${count}`).join(",");
			return this;
		}

		const row = Row(0).and(Group, ["a", 1], ["b", 2]);

		try {
			expect(row.element.dataset.members).toBe("a1,b2");
			// @ts-expect-error tuple members are still checked
			expect(() => row.and(Group, ["a", "b"])).not.toThrow();
		} finally {
			row.remove();
		}
	});

	it("skips host-only builders already applied", () => {
		const row = Row(1).and(HeatBar, 4);
		const fill = row.fill;

		try {
			row.and(Bar).and(HeatBar, 5);

			expect(row.heat).toBe(4);
			expect(row.fill).toBe(fill);
		} finally {
			row.remove();
		}
	});

	it("types host-only builders as composable only onto their host", () => {
		const misuse = (plain: Component, row: Row): void => {
			// @ts-expect-error a host-only builder needs its host
			plain.and(HeatBar, 1);
			// @ts-expect-error a host-only builder has no standalone form
			HeatBar(1);
			// @ts-expect-error builder params are still checked
			row.and(HeatBar);
		};

		expect(misuse).toBeTypeOf("function");
	});

	it("skips duplicate builder applications", () => {
		const builder = vi.fn(function Counted (this: Component | void, label: string) {
			const component = Component(this ?? "button", builder);

			component.text.set(label);
			return component as Component<HTMLButtonElement>;
		}) as unknown as ComponentBuilderFunction<[string], Component<HTMLButtonElement>>;
		const component = Component("button")
			.and(builder, "first")
			.and(builder, "second");

		try {
			expect(builder).toHaveBeenCalledTimes(1);
			expect(component.element.textContent).toBe("first");
		} finally {
			component.remove();
		}
	});

	it("does not mark standalone builders unless they pass their identity to Component", () => {
		function Unmarked (this: Component | void): Component {
			return this ?? Component("div");
		}

		const component = Unmarked();

		try {
			expect(component.is(Unmarked)).toBe(false);
		} finally {
			component.remove();
		}
	});

	it("reports non-function builders and returns the component", () => {
		const component = Component("div");
		let returned: unknown;

		expect(reportedMessages(() => {
			returned = component.and(null as unknown as ComponentBuilderFunction);
		})).toEqual(["Component.and requires a builder function."]);
		expect(returned).toBe(component);

		component.remove();
	});

	it("reports builders that do not return components and returns the component", () => {
		const component = Component("div");
		let returned: unknown;

		expect(reportedMessages(() => {
			returned = component.and((function Invalid () {
				return undefined as unknown as Component;
			}) as ComponentBuilderFunction);
		})).toEqual(["Component builders must return a Component."]);
		expect(returned).toBe(component);

		component.remove();
	});

	it("reports builders that replace the composed component and returns the original", () => {
		const component = Component("div");
		const replacement = Component("span");

		try {
			let returned: unknown;
			expect(reportedMessages(() => {
				returned = component.and(function Replacement () {
					return replacement;
				});
			})).toEqual(["Component.and builders must return the component they were called on."]);
			expect(returned).toBe(component);
		} finally {
			component.remove();
			replacement.remove();
		}
	});

	it("reports composition after disposal but still builds, so the composed members exist", () => {
		const component = Component("div");

		component.remove();

		expect(reportedBy(() => component.and(Toggle))).toHaveLength(1);
		expect(component.is(Toggle)).toBe(true);
	});
});

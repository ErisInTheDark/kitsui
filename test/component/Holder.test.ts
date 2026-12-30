import { afterEach, describe, expect, it } from "vitest";
import { Component } from "../../src/component/Component";
import compositionExtension from "../../src/component/extensions/compositionExtension";
import lineageExtension from "../../src/component/extensions/lineageExtension";
import placeExtension from "../../src/component/extensions/placeExtension";
import Holder from "../../src/component/Holder";
import forwardExtension from "../../src/state/extensions/forwardExtension";
import { Owner, State } from "../../src/state/State";

compositionExtension();
forwardExtension();
lineageExtension();
placeExtension();

const Level = Holder<number>("Level");

const cleanups: (() => void)[] = [];

afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
});

function placed (): Component {
	const component = Component("div").appendTo(document.body);
	cleanups.push(() => component.remove());
	return component;
}

describe("Holder", () => {
	it("holds a plain value as a State owned by the component", () => {
		const component = placed().and(Level, 3);
		const held = Level.$of(component);

		expect(component.is(Level)).toBe(true);
		expect(held.value).toBe(3);

		component.remove();
		expect(held.disposed).toBe(true);
	});

	it("holds a given State as-is", () => {
		const owner = Owner();
		cleanups.push(() => owner.dispose());
		const level = State(owner, 1);
		const component = placed().and(Level, level);

		expect(Level.$of(component)).toBe(level);
	});

	it("holds a readonly State as-is", () => {
		const owner = Owner();
		cleanups.push(() => owner.dispose());
		const level = State(owner, 1);
		const doubled = level.$map(owner, value => value * 2);
		const component = placed().and(Level, doubled);

		expect(Level.$of(component)).toBe(doubled);
		level.set(3);
		expect(Level.$of(component).value).toBe(6);
	});

	it("skips a second application, so data changes through the caller's State", () => {
		const owner = Owner();
		cleanups.push(() => owner.dispose());
		const level = State(owner, 1);
		const component = placed().and(Level, level).and(Level, 2);

		expect(Level.$of(component).value).toBe(1);

		level.set(2);
		expect(Level.$of(component).value).toBe(2);
	});

	it("returns undefined for components it never marked, even ones another holder marked", () => {
		const Other = Holder<string>("Other");
		const component = placed().and(Other, "x");

		expect(Level.$of(component)).toBeUndefined();
	});

	it("types lineage results so held States read without undefined", () => {
		const host = placed();
		const owner = Owner();
		cleanups.push(() => owner.dispose());
		const $levels = host.$descendants(owner, Level).$map(owner, parts => parts.map(part => Level.$of(part).value));

		Component("span").and(Level, 4).appendTo(host);
		Component("span").and(Level, 7).appendTo(host);

		expect($levels.value).toEqual([4, 7]);
	});

	it("follows held values changing under an unchanged lineage list, through a list forward", () => {
		const host = placed();
		const owner = Owner();
		cleanups.push(() => owner.dispose());
		const level = State(owner, 1);
		Component("span").and(Level, level).appendTo(host);
		const $levels = host.$descendants(owner, Level).$forward(owner, parts => parts.map(part => Level.$of(part)));
		const heard: (readonly number[])[] = [];
		$levels.subscribeImmediate(owner, value => heard.push(value));

		level.set(5);
		expect($levels.value).toEqual([5]);
		expect(heard).toEqual([[5]]);
	});
});

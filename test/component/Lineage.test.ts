import { afterEach, describe, expect, it } from "vitest";
import { Component } from "../../src/component/Component";
import { beginDOMTreeTransaction } from "../../src/component/DOMTree";
import compositionExtension from "../../src/component/extensions/compositionExtension";
import lineageExtension from "../../src/component/extensions/lineageExtension";
import placeExtension from "../../src/component/extensions/placeExtension";
import Tag from "../../src/component/Tag";
import { Owner } from "../../src/state/State";

compositionExtension();
lineageExtension();
placeExtension();

const Part = Tag("Part");
const Tooltip = Tag("Tooltip");

const cleanups: (() => void)[] = [];

afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
});

function owner (): Owner {
	const created = Owner();
	cleanups.push(() => created.dispose());
	return created;
}

function root (): Component {
	const created = Component("div").appendTo(document.body);
	cleanups.push(() => created.remove());
	return created;
}

function part (): Component {
	return Component("span").and(Part);
}

describe("descendants", () => {
	it("lists marked descendants as they are appended and removed, at any depth", () => {
		const host = root();
		const $parts = host.$descendants(owner(), Part);
		const first = part().appendTo(host);
		const wrapper = Component("div").appendTo(host);
		const deep = part().appendTo(wrapper);

		expect($parts.toArray()).toEqual([first, deep]);

		deep.remove();
		expect($parts.toArray()).toEqual([first]);

		wrapper.append(part());
		wrapper.remove();
		expect($parts.toArray()).toEqual([first]);
	});

	it("finds descendants already present when the query starts", () => {
		const host = root();
		const existing = part().appendTo(Component("div").appendTo(host));

		expect(host.$descendants(owner(), Part).toArray()).toEqual([existing]);
	});

	it("follows an intermediate wrapper moving between roots", () => {
		const left = root();
		const right = root();
		const $left = left.$descendants(owner(), Part);
		const $right = right.$descendants(owner(), Part);
		const wrapper = Component("div").appendTo(left);
		const inner = part().appendTo(Component("div").appendTo(wrapper));

		expect($left.toArray()).toEqual([inner]);

		wrapper.appendTo(right);
		expect($left.toArray()).toEqual([]);
		expect($right.toArray()).toEqual([inner]);
	});

	it("counts a tree built detached once it lands under the root", () => {
		const host = root();
		const $parts = host.$descendants(owner(), Part);
		const card = Component("div");
		const inner = part().appendTo(card);

		expect($parts.toArray()).toEqual([]);

		card.appendTo(host);
		expect($parts.toArray()).toEqual([inner]);
	});

	it("watches a detached root", () => {
		const detached = Component("div");
		cleanups.push(() => detached.remove());
		const $parts = detached.$descendants(owner(), Part);
		const inner = part().appendTo(detached);

		expect($parts.toArray()).toEqual([inner]);
	});

	it("counts a mark added after placement on the next microtask", async () => {
		const host = root();
		const $parts = host.$descendants(owner(), Part);
		const span = Component("span").appendTo(host);

		span.and(Part);
		expect($parts.toArray()).toEqual([]);

		await Promise.resolve();
		expect($parts.toArray()).toEqual([span]);
	});

	it("keeps tree order", () => {
		const host = root();
		const $parts = host.$descendants(owner(), Part);
		const later = part().appendTo(host);
		const earlier = part();
		host.prepend(earlier);

		expect($parts.toArray()).toEqual([earlier, later]);
	});

	it("applies transaction moves when the transaction commits", () => {
		const left = root();
		const right = root();
		const $right = right.$descendants(owner(), Part);
		const moved = part().appendTo(left);

		const transaction = beginDOMTreeTransaction();
		moved.appendTo(right);
		expect($right.toArray()).toEqual([]);

		transaction.commit();
		expect($right.toArray()).toEqual([moved]);
	});

	it("leaves out parts inside a nested until-marked descendant, but keeps that descendant", () => {
		const host = root();
		const nested = Component("div").and(Tooltip).and(Part).appendTo(host);
		const outer = part().appendTo(host);
		const inner = part().appendTo(nested);
		const $all = host.$descendants(owner(), Part);
		const $scoped = host.$descendants(owner(), Part, { until: Tooltip });

		expect($all.toArray()).toEqual([nested, inner, outer]);
		expect($scoped.toArray()).toEqual([nested, outer]);

		inner.appendTo(host);
		expect($scoped.toArray()).toEqual([nested, outer, inner]);

		inner.appendTo(nested);
		expect($scoped.toArray()).toEqual([nested, outer]);
	});

	it("drops parts inside a wrapper that gains the until mark", async () => {
		const host = root();
		const wrapper = Component("div").appendTo(host);
		const inner = part().appendTo(wrapper);
		const $scoped = host.$descendants(owner(), Part, { until: Tooltip });

		expect($scoped.toArray()).toEqual([inner]);

		wrapper.and(Tooltip);
		await Promise.resolve();
		expect($scoped.toArray()).toEqual([]);
	});

	it("publishes moves made by a listener during an update in the same pass", () => {
		const host = root();
		const queryOwner = owner();
		const $parts = host.$descendants(queryOwner, Part);
		$parts.$length.subscribeImmediate(queryOwner, length => {
			if (length === 1) part().appendTo(host);
		});

		part().appendTo(host);
		expect($parts.toArray()).toHaveLength(2);
	});

	it("publishes only the stretch that changed, so reads of untouched indexes stay quiet", () => {
		const host = root();
		const queryOwner = owner();
		const $parts = host.$descendants(queryOwner, Part);
		const first = part().appendTo(host);
		const heard: (Component | null)[] = [];
		$parts.$at(0).subscribeImmediate(queryOwner, component => heard.push(component));

		part().appendTo(host);
		part().appendTo(host).remove();
		expect(heard).toEqual([]);

		const earlier = part();
		host.prepend(earlier);
		expect(heard).toEqual([earlier]);
		expect($parts.at(1)).toBe(first);
	});

	it("reorders when a part, or a wrapper around one, moves within the root", () => {
		const host = root();
		const queryOwner = owner();
		const first = part().appendTo(host);
		const wrapper = Component("div").appendTo(host);
		const wrapped = part().appendTo(wrapper);
		const $parts = host.$descendants(queryOwner, Part);
		const heard: (Component | null)[] = [];
		$parts.$at(0).subscribeImmediate(queryOwner, component => heard.push(component));

		first.appendTo(host);
		expect($parts.toArray()).toEqual([wrapped, first]);

		host.append(wrapper);
		expect($parts.toArray()).toEqual([first, wrapped]);
		expect(heard).toEqual([wrapped, first]);
	});

	it("feeds collection views that follow it change by change", () => {
		const host = root();
		const queryOwner = owner();
		const [a, b, c] = [part().appendTo(host), part().appendTo(host), part().appendTo(host)];
		const $lastTwo = host.$descendants(queryOwner, Part).$reverse().$slice(0, 2);
		const heard: (Component | null)[] = [];
		$lastTwo.$at(0).subscribeImmediate(queryOwner, component => heard.push(component));

		expect($lastTwo.toArray()).toEqual([c, b]);

		a.appendTo(host);
		expect($lastTwo.toArray()).toEqual([a, c]);

		a.remove();
		expect($lastTwo.toArray()).toEqual([c, b]);
		expect(heard).toEqual([a, c]);
	});

	it("empties when the root disposes and stops when its owner cleans up", () => {
		const host = root();
		const queryOwner = owner();
		const $parts = host.$descendants(queryOwner, Part);
		part().appendTo(host);

		host.remove();
		expect($parts.toArray()).toEqual([]);

		const other = root();
		const $other = other.$descendants(queryOwner, Part);
		queryOwner.dispose();
		expect($other.disposed).toBe(true);
		expect(() => part().appendTo(other)).not.toThrow();
	});
});

describe("ancestor and ancestors", () => {
	it("returns the nearest marked ancestor and the full chain, nearest first", () => {
		const outer = root().and(Tooltip);
		const inner = Component("div").and(Tooltip).appendTo(Component("div").appendTo(outer));
		const span = Component("span").appendTo(inner);
		const queryOwner = owner();

		expect(span.$ancestor(queryOwner, Tooltip).value).toBe(inner);
		expect(span.$ancestors(queryOwner, Tooltip).toArray()).toEqual([inner, outer]);
	});

	it("follows an ancestor subtree moving under a different marked ancestor", () => {
		const left = root().and(Tooltip);
		const right = root().and(Tooltip);
		const wrapper = Component("div").appendTo(left);
		const span = Component("span").appendTo(wrapper);
		const $tooltip = span.$ancestor(owner(), Tooltip);

		expect($tooltip.value).toBe(left);

		wrapper.appendTo(right);
		expect($tooltip.value).toBe(right);
	});

	it("hears moves of ancestors it gained by moving", () => {
		const left = root().and(Tooltip);
		const right = Component("div").appendTo(root());
		const outer = root().and(Tooltip);
		const wrapper = Component("div").appendTo(left);
		const span = Component("span").appendTo(wrapper);
		const $ancestors = span.$ancestors(owner(), Tooltip);

		wrapper.appendTo(right);
		expect($ancestors.toArray()).toEqual([]);

		right.appendTo(outer);
		expect($ancestors.toArray()).toEqual([outer]);
	});

	it("counts an ancestor marked after the query starts", async () => {
		const host = root();
		const span = Component("span").appendTo(host);
		const $tooltip = span.$ancestor(owner(), Tooltip);

		expect($tooltip.value).toBeNull();

		host.and(Tooltip);
		await Promise.resolve();
		expect($tooltip.value).toBe(host);
	});

	it("empties when the watched component disposes", () => {
		const host = root().and(Tooltip);
		const span = Component("span").appendTo(host);
		const $ancestors = span.$ancestors(owner(), Tooltip);

		span.remove();
		expect($ancestors.toArray()).toEqual([]);
	});
});

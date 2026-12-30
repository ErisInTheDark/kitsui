import { describe, expect, it, vi } from "vitest";
import { Component, Draggable, DropTarget, Sortable, State, type DragEventDetail, type DraggableComponent } from "../../src";
import { reportedMessages } from "../utility/captureReported";

interface Item {
	readonly id: string;
	readonly label: string;
}

function mountedComponent<NAME extends keyof HTMLElementTagNameMap = "div"> (tagName: NAME = "div" as NAME): Component<HTMLElementTagNameMap[NAME]> {
	return Component(tagName).appendTo(document.body);
}

function pointerEvent (type: string, init: {
	button?: number;
	clientX: number;
	clientY: number;
	pointerId?: number;
	pointerType?: string;
}): PointerEvent {
	const event = new MouseEvent(type, {
		bubbles: true,
		button: init.button ?? 0,
		clientX: init.clientX,
		clientY: init.clientY,
	}) as PointerEvent;

	Object.defineProperties(event, {
		pointerId: { value: init.pointerId ?? 1 },
		pointerType: { value: init.pointerType ?? "mouse" },
	});

	return event;
}

function mockRect (element: HTMLElement, rect: Partial<DOMRectReadOnly>): void {
	const fullRect = {
		bottom: rect.bottom ?? ((rect.top ?? 0) + (rect.height ?? 0)),
		height: rect.height ?? 0,
		left: rect.left ?? 0,
		right: rect.right ?? ((rect.left ?? 0) + (rect.width ?? 0)),
		toJSON: () => ({}),
		top: rect.top ?? 0,
		width: rect.width ?? 0,
		x: rect.x ?? rect.left ?? 0,
		y: rect.y ?? rect.top ?? 0,
	} satisfies DOMRectReadOnly;

	Object.defineProperty(element, "getBoundingClientRect", {
		configurable: true,
		value: () => fullRect,
	});
}

function sortableOptions (rendered: Component[] = []) {
	return {
		placeholder: () => Component("i").text.set("placeholder"),
		render: (item: State.Readonly<Item>) => {
			const component = Component("div").text.set(item.$map(value => value.label));
			rendered.push(component);
			return component;
		},
	};
}

/** Mocks a column of 10px-high cards from the top of the host. */
function column (host: Component, rendered: readonly Component[], height = 40, top = 0): void {
	mockRect(host.element, { height, top, width: 100 });
	rendered.forEach((component, index) => mockRect(component.element, { height: 10, top: top + index * 10, width: 100 }));
}

function dragDetail (
	component: DraggableComponent,
	position: { readonly x: number; readonly y: number },
	target?: Component,
): DragEventDetail {
	return {
		component,
		position: {
			current: position,
			delta: { x: 0, y: 0 },
			initial: position,
			offset: { x: 0, y: 0 },
			previous: null,
			source: { type: "external" },
		},
		target,
	};
}

function floatingPreview (label: string, host: Component): HTMLElement | undefined {
	return Array.from(document.body.children).find((element): element is HTMLElement => {
		return element instanceof HTMLElement
			&& element !== host.element
			&& element.textContent === label;
	});
}

const ids = (items: Iterable<Item>) => [...items].map(item => item.id);
const childTexts = (host: Component) => Array.from(host.element.children).map(element => element.textContent);
const alpha: Item = { id: "a", label: "Alpha" };
const beta: Item = { id: "b", label: "Beta" };
const gamma: Item = { id: "c", label: "Gamma" };

describe("Sortable", () => {
	it("adds a sortable namespace, renders an array as its own list, and is idempotent", () => {
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, [alpha, beta], sortableOptions(rendered));
		const first = host.sortable;
		const composed = host.and(Sortable, [], sortableOptions());

		try {
			expect(composed.sortable).toBe(first);
			expect(host.element.textContent).toBe("AlphaBeta");
			expect(rendered).toHaveLength(2);
			expect(ids(host.sortable.items)).toEqual(["a", "b"]);
			expect(ids(host.sortable.$preview)).toEqual(["a", "b"]);
		}
		finally {
			host.remove();
		}
	});

	it("uses a list it's given as its items, following each change with only the cards it touches", async () => {
		const owner = mountedComponent();
		const list = State.List(owner, [alpha, beta]);
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, list, sortableOptions(rendered));

		try {
			expect(host.sortable.items).toBe(list);
			const [first, second] = rendered;

			list.insert(1, gamma);
			expect([childTexts(host), rendered.length]).toEqual([["Alpha", "Gamma", "Beta"], 3]);

			list.move(0, 2);
			expect(childTexts(host)).toEqual(["Gamma", "Beta", "Alpha"]);
			expect(host.element.lastElementChild).toBe(first.element);

			list.set(1, { id: "b", label: "Beta updated" });
			await Promise.resolve();
			expect([childTexts(host), rendered.length]).toEqual([["Gamma", "Beta updated", "Alpha"], 3]);
			expect(host.element.children[1]).toBe(second.element);

			list.removeAt(0);
			expect([childTexts(host), rendered[2].disposed]).toEqual([["Beta updated", "Alpha"], true]);
		}
		finally {
			host.remove();
			owner.remove();
		}
	});

	it("keeps each card when its item comes back in a reset", () => {
		const list = State.List(mountedComponent(), [alpha, beta]);
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, list, sortableOptions(rendered));

		try {
			list.replace([beta, gamma, alpha]);
			expect([childTexts(host), rendered.length, rendered[0].disposed]).toEqual([["Beta", "Gamma", "Alpha"], 3, false]);
		}
		finally {
			host.remove();
		}
	});

	it("renders the same item twice as two cards", () => {
		const host = mountedComponent().and(Sortable, [alpha, alpha], sortableOptions());

		try {
			expect(childTexts(host)).toEqual(["Alpha", "Alpha"]);
		}
		finally {
			host.remove();
		}
	});

	it("does not change its preview when a replace keeps the same items", () => {
		const owner = mountedComponent();
		const list = State.List(owner, [alpha, beta]);
		const host = mountedComponent().and(Sortable, list, sortableOptions());
		const previewChanges = vi.fn();
		host.sortable.$preview._changed.subscribeImmediate(owner, previewChanges);

		try {
			list.replace([alpha, beta]);
			expect(previewChanges).not.toHaveBeenCalled();
		}
		finally {
			host.remove();
			owner.remove();
		}
	});

	it("reports an input that is neither a list nor an array, and renders nothing", () => {
		let host!: Component;
		expect(reportedMessages(() => host = mountedComponent().and(Sortable, State(mountedComponent(), [alpha]) as never, sortableOptions())))
			.toEqual(["Sortable requires a StateList or an array of items."]);
		expect(host.element.childElementCount).toBe(0);
		host.remove();
	});

	it("auto-applies Draggable and preserves pre-applied Draggable options", () => {
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, [alpha], {
			placeholder: () => Component("i"),
			render: (item: State.Readonly<Item>) => {
				const component = Component("div").and(Draggable, { threshold: 100 }).text.set(item.value.label);
				rendered.push(component);
				return component;
			},
		});

		try {
			const item = rendered[0] as DraggableComponent;
			expect(item.draggable).toBeDefined();

			item.element.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 0 }));

			expect(item.draggable.$phase.value, "pre-applied threshold should still win").toBe("pending");
		}
		finally {
			host.remove();
		}
	});

	it("ignores bubbled drag events from nested draggables", () => {
		const child = Component("button").and(Draggable);
		const host = mountedComponent().and(Sortable, [alpha], {
			placeholder: () => Component("i"),
			render: () => Component("div").append(child),
		});

		try {
			child.element.dispatchEvent(new CustomEvent("DragStart", {
				bubbles: true,
				detail: dragDetail(child, { x: 0, y: 0 }),
			}));

			expect(host.sortable.$phase.value).toBe("idle");
			expect(host.sortable.$dragging.value).toBeNull();
		}
		finally {
			host.remove();
		}
	});

	it("reports already owned or placed render and placeholder components, and uses stand-ins", () => {
		const owner = mountedComponent();
		const ownedRender = Component("div").appendTo(owner);
		const placedPlaceholder = Component("i").appendTo(owner);

		try {
			let first!: Component;
			expect(reportedMessages(() => first = mountedComponent().and(Sortable, [alpha], {
				placeholder: () => Component("i"),
				render: () => ownedRender,
			}))).toEqual([expect.stringContaining("ownerless, unplaced")]);
			expect(ownedRender.element.parentNode).toBe(owner.element);
			expect(first.element.childElementCount).toBe(1);
			first.remove();

			const rendered: Component[] = [];
			const host = mountedComponent().and(Sortable, [alpha], {
				placeholder: () => placedPlaceholder,
				render: (item: State.Readonly<Item>) => {
					const component = Component("div").text.set(item.value.label);
					rendered.push(component);
					return component;
				},
			});

			try {
				expect(reportedMessages(() => {
					rendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 0 }));
				})).toEqual([expect.stringContaining("ownerless, unplaced")]);
				expect(placedPlaceholder.element.parentNode).toBe(owner.element);
			}
			finally {
				host.remove();
			}
		}
		finally {
			owner.remove();
		}
	});

	it("commits a pointer reorder as one move of the list, keeping every card", () => {
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, [alpha, beta], sortableOptions(rendered));
		const move = vi.spyOn(host.sortable.items, "move");

		try {
			column(host, rendered);

			rendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 30 }));

			expect(host.sortable.$phase.value).toBe("sorting");
			expect(ids(host.sortable.$preview)).toEqual(["b", "a"]);
			expect(ids(host.sortable.items)).toEqual(["a", "b"]);
			expect(host.element.textContent).toContain("placeholder");
			expect(floatingPreview("Alpha", host)).toBeDefined();

			document.dispatchEvent(pointerEvent("pointerup", { clientX: 1, clientY: 30 }));

			expect(move.mock.calls).toEqual([[0, 1]]);
			expect(ids(host.sortable.items)).toEqual(["b", "a"]);
			expect(host.sortable.$phase.value).toBe("idle");
			expect(host.element.textContent).not.toContain("placeholder");
			expect(floatingPreview("Alpha", host)).toBeUndefined();
			expect(rendered).toHaveLength(2);
			expect(host.element.firstElementChild).toBe(rendered[1].element);
			expect(host.element.lastElementChild).toBe(rendered[0].element);
		}
		finally {
			host.remove();
		}
	});

	it("reorders plain strings", () => {
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, ["Alpha", "Beta"], {
			placeholder: () => Component("i").text.set("placeholder"),
			render: (item: State.Readonly<string>) => {
				const component = Component("div").text.set(item);
				rendered.push(component);
				return component;
			},
		});

		try {
			column(host, rendered);
			rendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 30 }));
			document.dispatchEvent(pointerEvent("pointerup", { clientX: 1, clientY: 30 }));

			expect([...host.sortable.items]).toEqual(["Beta", "Alpha"]);
		}
		finally {
			host.remove();
		}
	});

	it("places the placeholder at the preview slot in DOM order, and the preview follows the pointer", () => {
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, [alpha, beta, gamma], sortableOptions(rendered));
		const previews: string[][] = [];

		try {
			column(host, rendered, 60);
			host.sortable.$preview._changed.subscribeImmediate(host, () => void previews.push(ids(host.sortable.$preview)));

			rendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 16 }));

			expect(ids(host.sortable.$preview)).toEqual(["b", "a", "c"]);
			expect(childTexts(host)).toEqual(["Beta", "placeholder", "Gamma"]);
			expect(floatingPreview("Alpha", host)).toBeDefined();

			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 30 }));
			expect(previews.at(-1)).toEqual(["b", "c", "a"]);
		}
		finally {
			host.remove();
		}
	});

	it("removes the placeholder while an accepting DropTarget is hovered", () => {
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, [alpha, beta], sortableOptions(rendered));
		const dropTarget = mountedComponent().and(DropTarget, {
			accepts: () => true,
			drop: () => { },
		});

		try {
			rendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			expect(host.element.textContent).toContain("placeholder");

			rendered[0].element.dispatchEvent(new CustomEvent("DragMove", {
				bubbles: true,
				detail: dragDetail(rendered[0] as DraggableComponent, { x: 20, y: 20 }, dropTarget),
			}));

			expect(host.element.textContent).not.toContain("placeholder");
			expect(ids(host.sortable.$preview)).toEqual(["a", "b"]);
		}
		finally {
			host.remove();
			dropTarget.remove();
		}
	});

	it("keeps an active sort preview when the list changes and the dragged entry remains", () => {
		const list = State.List(mountedComponent(), [alpha, beta]);
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, list, sortableOptions(rendered));

		try {
			column(host, rendered, 60);
			rendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 16 }));
			list.push(gamma);

			expect(host.sortable.$phase.value).toBe("sorting");
			expect(ids(host.sortable.$preview)).toEqual(["b", "a", "c"]);
			expect(host.element.textContent).toContain("placeholder");
		}
		finally {
			host.remove();
		}
	});

	it("keeps the drop slot between the same neighbours when entries come and go during a drag", () => {
		const delta: Item = { id: "d", label: "Delta" };
		const list = State.List(mountedComponent(), [alpha, beta, gamma]);
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, list, sortableOptions(rendered));

		try {
			column(host, rendered, 60);
			rendered[2].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 21 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 11 }));
			expect(ids(host.sortable.$preview)).toEqual(["a", "c", "b"]);

			list.insert(0, delta);
			expect(ids(host.sortable.$preview)).toEqual(["d", "a", "c", "b"]);
			list.remove(alpha);
			expect(ids(host.sortable.$preview)).toEqual(["d", "c", "b"]);
		}
		finally {
			host.remove();
		}
	});

	it("uses the dragged entry's new item when the list replaces it during a drag", () => {
		const list = State.List(mountedComponent(), [alpha, beta]);
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, list, sortableOptions(rendered));

		try {
			column(host, rendered);
			rendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 30 }));
			list.set(0, { id: "a", label: "Alpha updated" });

			expect([...host.sortable.$preview].map(item => item.label)).toEqual(["Beta", "Alpha updated"]);

			document.dispatchEvent(pointerEvent("pointerup", { clientX: 1, clientY: 30 }));

			expect([...list].map(item => item.label)).toEqual(["Beta", "Alpha updated"]);
		}
		finally {
			host.remove();
		}
	});

	it("cancels an active sort when the dragged entry leaves the list", () => {
		const list = State.List(mountedComponent(), [alpha, beta]);
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, list, sortableOptions(rendered));

		try {
			rendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			list.removeAt(0);

			expect(host.sortable.$phase.value).toBe("idle");
			expect(ids(list)).toEqual(["b"]);
			expect(host.element.textContent).not.toContain("placeholder");
		}
		finally {
			host.remove();
		}
	});

	it("cancel leaves the list unchanged and removes the placeholder", () => {
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, [alpha, beta], sortableOptions(rendered));

		try {
			column(host, rendered);
			rendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 30 }));
			host.sortable.cancel();

			expect(ids(host.sortable.items)).toEqual(["a", "b"]);
			expect(ids(host.sortable.$preview)).toEqual(["a", "b"]);
			expect(host.sortable.$phase.value).toBe("idle");
			expect(childTexts(host)).toEqual(["Alpha", "Beta"]);
			expect(floatingPreview("Alpha", host)).toBeUndefined();
		}
		finally {
			host.remove();
		}
	});

	it("lets any accepting DropTarget suppress Sortable fallback", () => {
		const rendered: Component[] = [];
		const trueReturningDrop = vi.fn(() => true);
		const falseReturningDrop = vi.fn(() => false);
		const host = mountedComponent().and(Sortable, [alpha, beta], sortableOptions(rendered));
		const trueReturningTarget = mountedComponent().and(DropTarget, {
			accepts: () => true,
			drop: trueReturningDrop,
		});
		const falseReturningTarget = mountedComponent().and(DropTarget, {
			accepts: () => true,
			drop: falseReturningDrop,
		});

		try {
			column(host, rendered);

			rendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			rendered[0].element.dispatchEvent(new CustomEvent("DragEnd", {
				bubbles: true,
				detail: dragDetail(rendered[0] as DraggableComponent, { x: 20, y: 20 }, trueReturningTarget),
			}));

			expect(trueReturningDrop).toHaveBeenCalledOnce();
			expect(ids(host.sortable.items)).toEqual(["a", "b"]);
			(rendered[0] as DraggableComponent).draggable.cancel();

			rendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 30 }));
			rendered[0].element.dispatchEvent(new CustomEvent("DragEnd", {
				bubbles: true,
				detail: dragDetail(rendered[0] as DraggableComponent, { x: 1, y: 30 }, falseReturningTarget),
			}));

			expect(falseReturningDrop).toHaveBeenCalledOnce();
			expect(ids(host.sortable.items)).toEqual(["a", "b"]);
		}
		finally {
			host.remove();
			trueReturningTarget.remove();
			falseReturningTarget.remove();
		}
	});

	it("does not commit a stale sortable target after a claiming DropTarget hover", () => {
		const transfer = Sortable.Transfer<Item>("items");
		const sourceRendered: Component[] = [];
		const source = mountedComponent().and(Sortable, [alpha], { ...sortableOptions(sourceRendered), transfer });
		const target = mountedComponent().and(Sortable, [] as Item[], { ...sortableOptions(), transfer });
		const claimingDropTarget = mountedComponent().and(DropTarget, {
			accepts: () => true,
			drop: () => false,
		});

		try {
			mockRect(source.element, { height: 20, top: 0, width: 100 });
			mockRect(target.element, { height: 20, top: 30, width: 100 });
			mockRect(sourceRendered[0].element, { height: 10, top: 0, width: 100 });

			sourceRendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 35 }));
			sourceRendered[0].element.dispatchEvent(new CustomEvent("DragMove", {
				bubbles: true,
				detail: dragDetail(sourceRendered[0] as DraggableComponent, { x: 1, y: 60 }, claimingDropTarget),
			}));
			sourceRendered[0].element.dispatchEvent(new CustomEvent("DragEnd", {
				bubbles: true,
				detail: dragDetail(sourceRendered[0] as DraggableComponent, { x: 1, y: 60 }, claimingDropTarget),
			}));

			expect(ids(source.sortable.items)).toEqual(["a"]);
			expect(ids(target.sortable.items)).toEqual([]);
		}
		finally {
			source.remove();
			target.remove();
			claimingDropTarget.remove();
		}
	});

	it("transfers between sortables sharing a transfer as one removal and one insert, and rejects others", () => {
		const compatible = Sortable.Transfer<Item>("items");
		const sourceRendered: Component[] = [];
		const targetRendered: Component[] = [];
		const source = mountedComponent().and(Sortable, [alpha], { ...sortableOptions(sourceRendered), transfer: compatible });
		const target = mountedComponent().and(Sortable, [beta], { ...sortableOptions(targetRendered), transfer: compatible });
		const rejected = mountedComponent().and(Sortable, [] as Item[], {
			...sortableOptions(),
			transfer: Sortable.Transfer<Item>("other"),
		});
		const removeAt = vi.spyOn(source.sortable.items, "removeAt");
		const insert = vi.spyOn(target.sortable.items, "insert");

		try {
			mockRect(source.element, { height: 20, top: 0, width: 100 });
			mockRect(target.element, { height: 20, top: 30, width: 100 });
			mockRect(rejected.element, { height: 20, top: 60, width: 100 });
			mockRect(sourceRendered[0].element, { height: 10, top: 0, width: 100 });
			mockRect(targetRendered[0].element, { height: 10, top: 30, width: 100 });

			sourceRendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 31 }));

			expect(target.sortable.$phase.value).toBe("sorting");
			expect(target.sortable.$dragging.value).toBe(sourceRendered[0]);
			expect(ids(target.sortable.$preview)).toEqual(["a", "b"]);
			expect(ids(source.sortable.$preview)).toEqual(["a"]);

			document.dispatchEvent(pointerEvent("pointerup", { clientX: 1, clientY: 31 }));

			expect([removeAt.mock.calls, insert.mock.calls]).toEqual([[[0]], [[0, alpha]]]);
			expect(ids(source.sortable.items)).toEqual([]);
			expect(ids(target.sortable.items)).toEqual(["a", "b"]);
			expect(target.sortable.$phase.value).toBe("idle");
			expect(target.sortable.$dragging.value).toBeNull();

			const moved = targetRendered[1];
			mockRect(moved.element, { height: 10, top: 30, width: 100 });
			moved.element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 31 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 65 }));
			document.dispatchEvent(pointerEvent("pointerup", { clientX: 1, clientY: 65 }));

			expect(ids(rejected.sortable.items)).toEqual([]);
			expect(ids(target.sortable.items).sort()).toEqual(["a", "b"]);
		}
		finally {
			source.remove();
			target.remove();
			rejected.remove();
		}
	});

	it("respects canTransferOut and canTransferIn policy hooks, handing them the item and its index", () => {
		const transfer = Sortable.Transfer<Item>("items");
		const blockedOutRendered: Component[] = [];
		const blockedInRendered: Component[] = [];
		const contexts: Array<readonly [string, number]> = [];
		const blockedOutSource = mountedComponent().and(Sortable, [alpha], {
			...sortableOptions(blockedOutRendered),
			canTransferOut: context => (contexts.push([context.item.id, context.index]), false),
			transfer,
		});
		const blockedOutTarget = mountedComponent().and(Sortable, [] as Item[], { ...sortableOptions(), transfer });
		const blockedInSource = mountedComponent().and(Sortable, [beta], { ...sortableOptions(blockedInRendered), transfer });
		const blockedInTarget = mountedComponent().and(Sortable, [] as Item[], {
			...sortableOptions(),
			canTransferIn: () => false,
			transfer,
		});

		try {
			mockRect(blockedOutSource.element, { height: 20, top: 0, width: 100 });
			mockRect(blockedOutTarget.element, { height: 20, top: 30, width: 100 });
			mockRect(blockedOutRendered[0].element, { height: 10, top: 0, width: 100 });

			blockedOutRendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 35 }));
			document.dispatchEvent(pointerEvent("pointerup", { clientX: 1, clientY: 35 }));

			expect(ids(blockedOutSource.sortable.items)).toEqual(["a"]);
			expect(ids(blockedOutTarget.sortable.items)).toEqual([]);
			expect(contexts[0]).toEqual(["a", 0]);

			mockRect(blockedInSource.element, { height: 20, top: 60, width: 100 });
			mockRect(blockedInTarget.element, { height: 20, top: 90, width: 100 });
			mockRect(blockedInRendered[0].element, { height: 10, top: 60, width: 100 });

			blockedInRendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 61 }));
			document.dispatchEvent(pointerEvent("pointermove", { clientX: 1, clientY: 95 }));
			document.dispatchEvent(pointerEvent("pointerup", { clientX: 1, clientY: 95 }));

			expect(ids(blockedInSource.sortable.items)).toEqual(["b"]);
			expect(ids(blockedInTarget.sortable.items)).toEqual([]);
		}
		finally {
			blockedOutSource.remove();
			blockedOutTarget.remove();
			blockedInSource.remove();
			blockedInTarget.remove();
		}
	});

	it("allows active sorts in separate documents", () => {
		const otherDocument = document.implementation.createHTMLDocument("other");
		const firstRendered: Component[] = [];
		const secondRendered: Component[] = [];
		const first = mountedComponent().and(Sortable, [alpha], sortableOptions(firstRendered));
		const secondHost = Component(otherDocument.createElement("div"));
		otherDocument.body.append(secondHost.element);
		const second = secondHost.and(Sortable, [beta], {
			placeholder: () => Component(otherDocument.createElement("i")).text.set("placeholder"),
			render: (item: State.Readonly<Item>) => {
				const component = Component(otherDocument.createElement("div")).text.set(item.$map(value => value.label));
				secondRendered.push(component);
				return component;
			},
		});

		try {
			firstRendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));
			secondRendered[0].element.dispatchEvent(pointerEvent("pointerdown", { clientX: 1, clientY: 1 }));

			expect(first.sortable.$phase.value).toBe("sorting");
			expect(second.sortable.$phase.value).toBe("sorting");
			expect(first.sortable.$dragging.value).toBe(firstRendered[0]);
			expect(second.sortable.$dragging.value).toBe(secondRendered[0]);
		}
		finally {
			first.remove();
			second.remove();
		}
	});

	it("disposes every card with its component", () => {
		const rendered: Component[] = [];
		const host = mountedComponent().and(Sortable, [alpha, beta], sortableOptions(rendered));
		host.remove();
		expect(rendered.map(component => component.disposed)).toEqual([true, true]);
	});
});

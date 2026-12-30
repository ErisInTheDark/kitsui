import type { Collection } from "../state/collections/Collection";
import { StateList } from "../state/collections/StateList";
import { State, type CleanupFunction, type Owner } from "../state/State";
import { reportUncaught } from "../utility/reportUncaught";
import { Component } from "./Component";
import { DOMTree } from "./DOMTree";
import { Draggable, type DragEventDetail, type DraggableComponent } from "./Draggable";
import { handleDropTargetDrop, resolveDropTarget } from "./DropTarget";
import { SortablePreview } from "./SortablePreview";

type SortableDraggableItem<TItem extends Component> = TItem & DraggableComponent<TItem>;

export interface SortableExtensions<T, TItem extends Component = Component> {
	readonly sortable: Sortable<T, TItem>;
}

export interface Sortable<T, TItem extends Component = Component> {
	readonly $dragging: State.Readonly<SortableDraggableItem<TItem> | null>;
	/** The sortable's list: the one passed in, or one made from the array passed in. A drop moves, removes or inserts in it. */
	readonly items: StateList<T>;
	readonly $phase: State.Readonly<"idle" | "sorting">;
	/** The items, or, while a drag targets this sortable, the items with the dragged one at the hovered slot. */
	readonly $preview: Collection<T>;
	cancel (): void;
	dispose (): void;
}

export interface SortableTransfer<T> {
	readonly label: string | undefined;
	readonly type?: (value: T) => T;
}

export interface SortableTransferContext<T, TItem extends Component = Component> {
	/** The dragged item. */
	readonly item: T;
	/** Where the dragged item is in its source sortable's list. */
	readonly index: number;
	readonly sortable: Component & SortableExtensions<T, TItem>;
}

export interface SortableOptions<T, TItem extends Component = Component> {
	readonly canTransferIn?: (context: SortableTransferContext<T, TItem>) => boolean;
	readonly canTransferOut?: (context: SortableTransferContext<T, TItem>) => boolean;
	placeholder (component: SortableDraggableItem<TItem>): Component;
	/** Renders one card. Each list entry keeps its card while it moves; replacing the entry hands `item` the new value. */
	render (item: State.Readonly<T>, index: number): TItem;
	readonly transfer?: SortableTransfer<T>;
}

/** A sortable's list, or an array it makes its own list from. */
export type SortableInput<T> = StateList<T> | readonly T[];

interface SortableCard<T, TItem extends Component> {
	readonly cleanup: CleanupFunction;
	readonly component: SortableDraggableItem<TItem>;
	readonly state: State<T>;
}

// The controllers of a session can hold any item type; a session only moves one item between controllers sharing a transfer.
type AnyController = SortableController<unknown, Component>;
type AnyCard = SortableCard<unknown, Component>;

interface ActiveSortSession {
	readonly card: AnyCard;
	readonly dragging: SortableDraggableItem<Component>;
	item: unknown;
	placeholder: Component | null;
	readonly source: AnyController;
	target: AnyController;
	/** Where the item goes in the target's list once dropped, counting only the target's other cards. */
	targetIndex: number;
}

const createOwnedState = State as unknown as <T>(owner: Owner, initialValue: T) => State<T>;
const sortablesByDocument = new WeakMap<Document, Set<AnyController>>();
const activeSessionsByDocument = new WeakMap<Document, ActiveSortSession>();

function isComponent (value: unknown): value is Component {
	return value instanceof Component.extend();
}

function isUnplacedOwnerlessComponent (component: Component): boolean {
	return component.owner.get() === null && DOMTree.parentOf(component.element) === null;
}

/** @returns The rendered component, or an empty stand-in, reported, when the renderer returned something unusable. */
function validateRenderedComponent (component: unknown, message: string): Component {
	if (!isComponent(component)) {
		reportUncaught(new TypeError(`${message} must return a Component.`));
		return Component();
	}

	if (!isUnplacedOwnerlessComponent(component)) {
		reportUncaught(new Error(`${message} must return an ownerless, unplaced Component.`));
		return Component();
	}

	return component;
}

function getSortableController (component: Component | null | undefined): AnyController | null {
	return ((component as Partial<SortableExtensions<unknown>> | null | undefined)?.sortable as AnyController | undefined) ?? null;
}

function closestSortableController (component: Component | undefined): AnyController | null {
	let current: Node | null = component?.element ?? null;

	while (current) {
		if (current instanceof HTMLElement) {
			const controller = getSortableController(current.component);
			if (controller) {
				return controller;
			}
		}

		current = DOMTree.physical.parentOf(current);
	}

	return null;
}

function pointInRect (point: { readonly x: number; readonly y: number }, rect: DOMRectReadOnly): boolean {
	return point.x >= rect.left
		&& point.x <= rect.right
		&& point.y >= rect.top
		&& point.y <= rect.bottom;
}

function sortableRegistryFor (documentRef: Document): Set<AnyController> {
	let registry = sortablesByDocument.get(documentRef);

	if (!registry) {
		registry = new Set();
		sortablesByDocument.set(documentRef, registry);
	}

	return registry;
}

function activeSessionFor (documentRef: Document): ActiveSortSession | null {
	return activeSessionsByDocument.get(documentRef) ?? null;
}

function activeSessionForSortable (sortable: AnyController): ActiveSortSession | null {
	return activeSessionFor(sortable.component.element.ownerDocument);
}

function clearActiveSession (session: ActiveSortSession): void {
	const documentRef = session.source.component.element.ownerDocument;
	if (activeSessionsByDocument.get(documentRef) === session) {
		activeSessionsByDocument.delete(documentRef);
	}
}

/** Points the drag at `target`'s slot `index`, telling the sortable it leaves. */
function retarget (session: ActiveSortSession, target: AnyController, index: number): void {
	const previous = session.target;
	session.target = target;
	session.targetIndex = index;
	if (previous !== target) {
		previous.leaveSession(session);
	}
}

function resolveSortableTarget (session: ActiveSortSession, detail: DragEventDetail): AnyController {
	const explicit = closestSortableController(detail.target);

	if (explicit?.canAcceptSession(session)) {
		return explicit;
	}

	const registry = [...sortableRegistryFor(detail.component.element.ownerDocument)].reverse();

	for (const sortable of registry) {
		if (!pointInRect(detail.position.current, sortable.component.element.getBoundingClientRect())) {
			continue;
		}

		if (sortable.canAcceptSession(session)) {
			return sortable;
		}
	}

	return session.source;
}

export class SortableController<T, TItem extends Component = Component> implements Sortable<T, TItem> {
	readonly $dragging: State<SortableDraggableItem<TItem> | null>;
	readonly items: StateList<T>;
	readonly $phase: State<"idle" | "sorting">;
	private readonly previewView: SortablePreview<T>;

	/** One per list entry, in list order; null until the entry's card is rendered. */
	private cards: Array<SortableCard<T, TItem> | null> = [];
	/** Cards whose entries left the list in the change being heard; a move puts the same item back, and keeps its card. */
	private parked: SortableCard<T, TItem>[] = [];
	private cleanupDisposeEvent: CleanupFunction = noop;
	private disposedValue = false;
	private stopWatching: CleanupFunction = noop;

	constructor (
		readonly component: Component & SortableExtensions<T, TItem>,
		input: SortableInput<T>,
		private readonly options: SortableOptions<T, TItem>,
	) {
		this.items = input instanceof StateList ? input : new StateList(component, Array.isArray(input) ? input : []);
		this.$phase = createOwnedState<"idle" | "sorting">(component, "idle");
		this.$dragging = createOwnedState<SortableDraggableItem<TItem> | null>(component, null);
		this.previewView = new SortablePreview(this.items, () => this.previewItems());

		sortableRegistryFor(component.element.ownerDocument).add(this as unknown as AnyController);
		const handleDispose = () => {
			this.dispose();
		};
		component.element.addEventListener("Dispose", handleDispose);
		this.cleanupDisposeEvent = () => {
			component.element.removeEventListener("Dispose", handleDispose);
		};
		component.onCleanup(() => {
			this.dispose();
		});

		this.cards = Array.from({ length: this.items.length }, () => null);
		const stopRecords = this.items._watch({ collectionChanged: change => this.listChanged(change) });
		const stopSettling = this.items._changed.subscribeImmediate(component, () => this.settle());
		this.stopWatching = () => {
			stopRecords();
			stopSettling();
		};
		this.settle();
	}

	get $preview (): Collection<T> {
		return this.previewView;
	}

	cancel (): void {
		const session = activeSessionForSortable(this.any);
		if (session?.source === this.any || session?.target === this.any) {
			this.cancelDragSession(session);
		}
	}

	canAcceptSession (session: ActiveSortSession): boolean {
		if (session.source === this.any) {
			return true;
		}

		if (!this.options.transfer || this.options.transfer !== session.source.options.transfer) {
			return false;
		}

		if (session.source.options.canTransferOut?.(session.source.transferContextFor(session)) === false) {
			return false;
		}

		return this.options.canTransferIn?.(this.transferContextFor(session)) !== false;
	}

	dispose (): void {
		if (this.disposedValue) {
			return;
		}

		this.disposedValue = true;
		const session = activeSessionForSortable(this.any);
		if (session?.source === this.any || session?.target === this.any) {
			this.cancelDragSession(session);
		}

		this.cleanupDisposeEvent();
		this.cleanupDisposeEvent = noop;
		this.stopWatching();
		this.stopWatching = noop;
		sortableRegistryFor(this.component.element.ownerDocument).delete(this.any);

		for (const card of [...this.cards, ...this.parked]) {
			card?.cleanup();
		}
		this.cards = [];
		this.parked = [];
	}

	handleDragStart (card: SortableCard<T, TItem>, detail: DragEventDetail): void {
		if (activeSessionForSortable(this.any) || this.disposedValue || !this.cards.includes(card)) {
			return;
		}

		const placeholder = validateRenderedComponent(this.options.placeholder(card.component), "Sortable placeholder");
		placeholder.owner.add(this.component, "sortable-placeholder");

		const session: ActiveSortSession = {
			card: card as unknown as AnyCard,
			dragging: card.component,
			item: card.state.value,
			placeholder,
			source: this.any,
			target: this.any,
			targetIndex: this.cards.indexOf(card),
		};
		activeSessionsByDocument.set(this.component.element.ownerDocument, session);

		this.$phase.set("sorting");
		this.$dragging.set(card.component);
		this.previewView.refresh();
		this.placePlaceholder(session.targetIndex);
		this.handleDragMove(detail);
		DOMTree.physical.remove(card.component.element);
	}

	handleDragMove (detail: DragEventDetail): void {
		const session = activeSessionForSortable(this.any);

		if (!session || session.source !== this.any) {
			return;
		}

		const dropTarget = resolveDropTarget(detail.component, detail.position.current, detail.position.source, detail.target);
		if (dropTarget) {
			// A drop target claims the drag: back to the card's own slot, with no placeholder.
			retarget(session, this.any, this.draggedIndex(session));
			this.previewView.refresh();
			this.suspendPlaceholder(session);
			return;
		}

		resolveSortableTarget(session, detail).previewSession(session, detail.position.current);
	}

	handleDragEnd (event: Event, detail: DragEventDetail): void {
		const session = activeSessionForSortable(this.any);

		if (!session || session.source !== this.any) {
			return;
		}

		if (handleDropTargetDrop(event, detail.component, detail.position.current, detail.position.source, detail.target)) {
			this.endSession(session);
			return;
		}

		session.target.commitSession(session);
	}

	handleDragCancel (): void {
		const session = activeSessionForSortable(this.any);
		if (session?.source === this.any) {
			this.endSession(session);
		}
	}

	previewSession (session: ActiveSortSession, point: { readonly x: number; readonly y: number }): void {
		if (!this.canAcceptSession(session)) {
			session.source.previewSession(session, point);
			return;
		}

		retarget(session, this.any, this.resolveInsertionIndex(session, point));
		this.placePlaceholder(session.targetIndex);
		this.previewView.refresh();
		this.$phase.set("sorting");
		this.$dragging.set(session.dragging as SortableDraggableItem<TItem>);
	}

	transferContextFor (session: ActiveSortSession): SortableTransferContext<T, TItem> {
		return {
			index: session.source.draggedIndex(session),
			item: session.item as T,
			sortable: this.component,
		};
	}

	/** The drag stopped targeting this sortable. */
	leaveSession (session: ActiveSortSession): void {
		if (session.source !== this.any) {
			this.$phase.set("idle");
			this.$dragging.set(null);
		}
		this.previewView.refresh();
	}

	/** Drops the session's item at its slot: a move within this list, or a removal from the source's and an insert into this one. */
	commitSession (session: ActiveSortSession): void {
		if (session.target !== this.any) {
			return;
		}

		const from = session.source.draggedIndex(session);
		const to = session.targetIndex;
		const item = session.item as T;
		session.source.endSession(session);

		if (session.source === this.any) {
			this.items.move(from, to);
			return;
		}

		session.source.items.removeAt(from);
		this.items.insert(to, item);
	}

	private get any (): AnyController {
		return this as unknown as AnyController;
	}

	private listChanged (change: Collection.Change<T>): void {
		const session = activeSessionForSortable(this.any);
		const targeted = session?.target === this.any ? session : null;
		switch (change.kind) {
			case "insert":
				this.cards.splice(change.index, 0, this.unpark(change.item));
				this.shiftTarget(targeted, change.index, 1);
				break;
			case "remove": {
				this.shiftTarget(targeted, change.index, -1);
				const [card] = this.cards.splice(change.index, 1);
				if (card) {
					this.parked.push(card);
				}
				break;
			}
			case "replace":
				// The entry keeps its card; `settle` hands it the new item.
				break;
			case "reset":
				for (const card of this.cards) {
					if (card) {
						this.parked.push(card);
					}
				}
				this.cards = Array.from(this.items, item => this.unpark(item));
				break;
		}
	}

	/** Keeps the drop slot between the same neighbours: an entry coming or going before it moves it along. */
	private shiftTarget (session: ActiveSortSession | null, index: number, delta: 1 | -1): void {
		if (session === null) {
			return;
		}

		const dragged = this.draggedIndex(session);
		if (dragged === index && delta < 0) {
			return;
		}

		const baseIndex = dragged !== -1 && dragged < index ? index - 1 : index;
		if (baseIndex < session.targetIndex) {
			session.targetIndex += delta;
		}
	}

	/** Where the dragged card is in this list, or -1 when the drag came from elsewhere. */
	private draggedIndex (session: ActiveSortSession): number {
		return session.source === this.any ? this.cards.indexOf(session.card as unknown as SortableCard<T, TItem>) : -1;
	}

	private unpark (item: T): SortableCard<T, TItem> | null {
		const index = this.parked.findIndex(card => Object.is(card.state.value, item));
		return index === -1 ? null : this.parked.splice(index, 1)[0];
	}

	/** After each change to the list: renders new entries' cards, disposes cards that left, and places them all in order. */
	private settle (): void {
		if (this.disposedValue) {
			return;
		}

		for (const card of this.parked.splice(0)) {
			card.cleanup();
		}

		let index = 0;
		for (const item of this.items) {
			const card = this.cards[index] ??= this.createCard(item, index);
			card.state.set(item);
			index++;
		}

		const session = activeSessionForSortable(this.any);
		if (session?.source === this.any && this.draggedIndex(session) === -1) {
			// The dragged entry left the list.
			this.endSession(session);
			return;
		}

		if (session?.source === this.any) {
			session.item = session.card.state.value;
		}

		if (session?.target === this.any) {
			session.targetIndex = Math.min(session.targetIndex, this.baseCards(session).length);
			this.placeCards();
			this.placePlaceholder(session.targetIndex);
			this.previewView.refresh();
			return;
		}

		this.placeCards();
	}

	/** Ends a drag: removes the placeholder, settles both sortables' states, and places their cards. */
	private endSession (session: ActiveSortSession): void {
		if (activeSessionForSortable(session.source) !== session) {
			return;
		}

		session.placeholder?.remove();
		session.placeholder = null;
		clearActiveSession(session);

		for (const controller of new Set([session.source, session.target])) {
			controller.$phase.set("idle");
			controller.$dragging.set(null);
			controller.previewView.refresh();
			if (!controller.disposedValue && !controller.component.disposed) {
				controller.placeCards();
			}
		}
	}

	private cancelDragSession (session: ActiveSortSession): void {
		if (session.dragging.draggable.$phase.value !== "idle") {
			session.dragging.draggable.cancel();
			return;
		}

		this.endSession(session);
	}

	private suspendPlaceholder (session: ActiveSortSession): void {
		if (session.placeholder) {
			DOMTree.physical.remove(session.placeholder.element);
		}
	}

	/** The items while a drag targets this sortable: the other entries, with the dragged item at its slot. */
	private previewItems (): readonly T[] | null {
		const session = activeSessionForSortable(this.any);
		if (session?.target !== this.any) {
			return null;
		}

		const items = [...this.items];
		const dragged = this.draggedIndex(session);
		if (dragged !== -1) {
			items.splice(dragged, 1);
		}
		items.splice(Math.min(session.targetIndex, items.length), 0, session.item as T);
		return items;
	}

	/** This sortable's cards a drag can drop between: all of them, less the dragged one when it's from here. */
	private baseCards (session: ActiveSortSession): Array<SortableCard<T, TItem>> {
		return this.cards.filter((card): card is SortableCard<T, TItem> => card !== null && card !== (session.card as unknown));
	}

	private createCard (item: T, index: number): SortableCard<T, TItem> {
		const state = createOwnedState<T>(this.component, item);
		const rendered = validateRenderedComponent(this.options.render(state, index), "Sortable render") as TItem;
		const draggable = Draggable.call(rendered) as SortableDraggableItem<TItem>;

		draggable.owner.add(this.component, "sortable-item");

		const isCardDragDetail = (detail: DragEventDetail | undefined): detail is DragEventDetail => {
			return detail?.component === draggable;
		};
		const handleDragStart = (event: Event) => {
			const detail = (event as CustomEvent<DragEventDetail>).detail;
			if (isCardDragDetail(detail)) {
				this.handleDragStart(card, detail);
			}
		};
		const handleDragMove = (event: Event) => {
			const detail = (event as CustomEvent<DragEventDetail>).detail;
			if (isCardDragDetail(detail)) {
				this.handleDragMove(detail);
			}
		};
		const handleDragEnd = (event: Event) => {
			const detail = (event as CustomEvent<DragEventDetail>).detail;
			if (isCardDragDetail(detail)) {
				this.handleDragEnd(event, detail);
			}
		};
		const handleDragCancel = (event: Event) => {
			const detail = (event as CustomEvent<DragEventDetail>).detail;
			if (isCardDragDetail(detail)) {
				this.handleDragCancel();
			}
		};
		const card: SortableCard<T, TItem> = {
			cleanup: () => {
				draggable.element.removeEventListener("DragStart", handleDragStart);
				draggable.element.removeEventListener("DragMove", handleDragMove);
				draggable.element.removeEventListener("DragEnd", handleDragEnd);
				draggable.element.removeEventListener("DragCancel", handleDragCancel);
				state.dispose();
				draggable.remove();
			},
			component: draggable,
			state,
		};

		draggable.element.addEventListener("DragStart", handleDragStart);
		draggable.element.addEventListener("DragMove", handleDragMove);
		draggable.element.addEventListener("DragEnd", handleDragEnd);
		draggable.element.addEventListener("DragCancel", handleDragCancel);

		return card;
	}

	private placeCards (): void {
		const session = activeSessionForSortable(this.any);
		const hidden = session?.source === this.any ? session.card : null;

		for (const card of this.cards) {
			if (card !== null && card !== (hidden as unknown)) {
				this.component.append(card.component);
			}
		}
	}

	private placePlaceholder (index: number): void {
		const session = activeSessionForSortable(this.any);
		const placeholder = session?.placeholder;

		if (!session || !placeholder) {
			return;
		}

		const reference = this.baseCards(session)[index]?.component.element ?? null;
		DOMTree.physical.place(
			[placeholder.element],
			reference
				? { type: "before", reference }
				: { type: "append", parent: this.component.element },
			() => { },
		);
	}

	private resolveInsertionIndex (session: ActiveSortSession, point: { readonly x: number; readonly y: number }): number {
		const slots = this.insertionSlotsForSession(session);

		let nearest = slots[0] ?? { index: 0, x: point.x, y: point.y };
		let nearestDistance = Number.POSITIVE_INFINITY;

		for (const slot of slots) {
			const distanceX = point.x - slot.x;
			const distanceY = point.y - slot.y;
			const distance = distanceX * distanceX + distanceY * distanceY;

			if (distance < nearestDistance) {
				nearest = slot;
				nearestDistance = distance;
			}
		}

		return nearest.index;
	}

	private insertionSlotsForSession (session: ActiveSortSession): Array<{ readonly index: number; readonly x: number; readonly y: number; }> {
		const cards = this.baseCards(session);
		const hostRect = this.component.element.getBoundingClientRect();
		const slots: Array<{ readonly index: number; readonly x: number; readonly y: number; }> = [];

		if (cards.length === 0) {
			return [{
				index: 0,
				x: hostRect.left + hostRect.width / 2,
				y: hostRect.top + hostRect.height / 2,
			}];
		}

		for (let index = 0; index <= cards.length; index += 1) {
			const beforeRect = index > 0 ? cards[index - 1].component.element.getBoundingClientRect() : undefined;
			const afterRect = index < cards.length ? cards[index].component.element.getBoundingClientRect() : undefined;

			if (beforeRect && afterRect) {
				slots.push({
					index,
					x: (beforeRect.left + beforeRect.width / 2 + afterRect.left + afterRect.width / 2) / 2,
					y: (beforeRect.bottom + afterRect.top) / 2,
				});
				continue;
			}

			if (afterRect) {
				slots.push({ index, x: afterRect.left + afterRect.width / 2, y: afterRect.top });
				continue;
			}

			if (beforeRect) {
				slots.push({ index, x: beforeRect.left + beforeRect.width / 2, y: beforeRect.bottom });
			}
		}

		return slots;
	}
}

const noop: CleanupFunction = () => {
	// Intentionally empty.
};

type SortableConstructor = {
	<T, TItem extends Component = Component>(
		this: Component | void,
		input: SortableInput<T>,
		options: SortableOptions<T, TItem>,
	): Component & SortableExtensions<T, TItem>;
	Transfer<T> (label?: string): SortableTransfer<T>;
};

/**
 * Makes a component a sortable list of cards, one per entry of a {@link StateList}. Dragging a card to a new slot moves its
 * entry in the list; dragging it to another sortable sharing a {@link Sortable.Transfer} removes it from this list and inserts it
 * into that one. Cards follow the list: an insert renders one card, a removal disposes one, a move moves one, and replacing an
 * entry hands its card's item State the new value.
 */
export const Sortable = function Sortable<T, TItem extends Component = Component> (
	this: Component | void,
	input: SortableInput<T>,
	options: SortableOptions<T, TItem>,
): Component & SortableExtensions<T, TItem> {
	if (!options || typeof options.render !== "function") {
		reportUncaught(new TypeError("Sortable requires a render function."));
		options = { ...options, render: () => Component() as TItem };
	}

	if (typeof options.placeholder !== "function") {
		reportUncaught(new TypeError("Sortable requires a placeholder function."));
		options = { ...options, placeholder: () => Component() };
	}

	if (!(input instanceof StateList) && !Array.isArray(input)) {
		reportUncaught(new TypeError("Sortable requires a StateList or an array of items."));
		input = [];
	}

	const component = Component(this ?? "div", Sortable) as Component & Partial<SortableExtensions<T, TItem>>;

	if (component.sortable) {
		return component as Component & SortableExtensions<T, TItem>;
	}

	return component.extend<SortableExtensions<T, TItem>>((root) => ({
		sortable: new SortableController(root, input, options),
	}));
} as SortableConstructor;

Sortable.Transfer = function Transfer<T> (label?: string): SortableTransfer<T> {
	return { label };
};

declare module "./Component" {
	interface ComponentExtensions {
		and<T, TItem extends Component = Component> (
			builder: typeof Sortable,
			input: SortableInput<T>,
			options: SortableOptions<T, TItem>,
		): this & Component & SortableExtensions<T, TItem>;
	}
}

import { State, type Owner } from "../state/State";

/** A pointer or focus condition a component can read as a State, named for the CSS pseudo-class it follows. */
export type Interaction = "hovered" | "active" | "focused" | "focusVisible";

type Tracked = Partial<Record<Interaction, State<boolean>>>;

/** What one interaction currently reaches: the element it starts from, and the tracked elements from there up. */
class Reach {
	target: Element | null = null;
	/** Whether an event or the focus model set `target`; until then a new state asks CSS. */
	known = false;
	elements: Element[] = [];
}

/** The CSS each interaction follows, asked only before the tracker has seen it change. */
const CSS: Record<Interaction, string> = { active: ":active", focused: ":focus-within", focusVisible: ":focus-visible, :has(:focus-visible)", hovered: ":hover" };

function matches (element: Element, selector: string): boolean {
	try {
		return element.matches(selector);
	} catch {
		// Some DOM implementations don't support every pseudo-class.
		return false;
	}
}

function elementOf (target: EventTarget | null): Element | null {
	return target instanceof Element ? target : null;
}

/**
 * Follows hover, press and focus for one document with a single set of capture listeners, installed on the first state read.
 * Each change walks up from the new target and diffs the tracked elements it reaches against the last walk, so only elements whose
 * state was read are touched, and an element removed from the tree drops out on the next event.
 */
export default class InteractionTracker {
	private static readonly trackers = new WeakMap<Document, InteractionTracker>();

	/** The tracker of `document`, listening from now on. */
	static of (document: Document): InteractionTracker {
		let tracker = InteractionTracker.trackers.get(document);
		if (tracker === undefined) {
			tracker = new InteractionTracker(document);
			InteractionTracker.trackers.set(document, tracker);
		}
		return tracker;
	}

	private readonly tracked = new WeakMap<Element, Tracked>();
	private readonly reach: Record<Interaction, Reach> = { active: new Reach(), focused: new Reach(), focusVisible: new Reach(), hovered: new Reach() };

	private constructor (document: Document) {
		const options: AddEventListenerOptions = { capture: true, passive: true };
		document.addEventListener("pointermove", this.onPointerMove, options);
		document.addEventListener("pointerout", this.onPointerOut, options);
		document.addEventListener("pointerdown", this.onPointerDown, options);
		document.addEventListener("pointerup", this.onPointerUp, options);
		document.addEventListener("pointercancel", this.onPointerUp, options);
		document.addEventListener("focusin", this.onFocusIn, options);
		document.addEventListener("focusout", this.onFocusOut, options);
		const focused = document.activeElement;
		this.focus(focused === document.body ? null : focused);
	}

	/** The state of `interaction` on `element`, owned by `owner`, made on the first call. */
	state (element: Element, interaction: Interaction, owner: Owner): State<boolean> {
		let tracked = this.tracked.get(element);
		if (tracked === undefined) {
			tracked = {};
			this.tracked.set(element, tracked);
		}

		const existing = tracked[interaction];
		if (existing !== undefined && !existing.disposed) {
			return existing;
		}

		const reach = this.reach[interaction];
		const on = reach.known
			? reach.target !== null && element.contains(reach.target)
			: matches(element, CSS[interaction]);
		const state = State(owner, on);
		tracked[interaction] = state;
		if (on) {
			reach.elements.push(element);
		}
		return state;
	}

	private readonly onPointerMove = (event: PointerEvent): void => {
		const target = elementOf(event.target);
		if (target !== this.reach.hovered.target) {
			this.move("hovered", target);
		}
	};

	private readonly onPointerOut = (event: PointerEvent): void => {
		if (event.relatedTarget === null) {
			this.move("hovered", null);
		}
	};

	private readonly onPointerDown = (event: PointerEvent): void => {
		if (event.button === 0) {
			this.move("active", elementOf(event.target));
		}
	};

	private readonly onPointerUp = (): void => {
		this.move("active", null);
	};

	private readonly onFocusIn = (event: FocusEvent): void => {
		this.focus(elementOf(event.target));
	};

	private readonly onFocusOut = (event: FocusEvent): void => {
		if (event.relatedTarget === null) {
			this.focus(null);
		}
	};

	private focus (target: Element | null): void {
		this.move("focused", target);
		this.move("focusVisible", target !== null && matches(target, ":focus-visible") ? target : null);
	}

	/** Moves `interaction` to start from `target`: tracked elements no longer reached turn false, newly reached ones true. */
	private move (interaction: Interaction, target: Element | null): void {
		const reach = this.reach[interaction];
		reach.known = true;
		if (target === reach.target) {
			return;
		}

		reach.target = target;
		const previous = reach.elements;
		const next: Element[] = [];
		for (let element = target; element !== null; element = element.parentElement) {
			const state = this.tracked.get(element)?.[interaction];
			if (state !== undefined && !state.disposed) {
				next.push(element);
			}
		}
		reach.elements = next;

		for (let index = 0; index < previous.length; index++) {
			if (!next.includes(previous[index])) {
				this.set(previous[index], interaction, false);
			}
		}
		for (let index = 0; index < next.length; index++) {
			if (!previous.includes(next[index])) {
				this.set(next[index], interaction, true);
			}
		}
	}

	private set (element: Element, interaction: Interaction, on: boolean): void {
		const state = this.tracked.get(element)?.[interaction];
		if (state !== undefined && !state.disposed) {
			state.set(on);
		}
	}
}

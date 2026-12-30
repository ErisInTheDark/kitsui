import type { Emitter } from "../event/Emitter";
import { Owner, State, type CleanupFunction } from "../state/State";
import { rejectDisposed } from "../utility/rejectDisposed";
import { reportUncaught } from "../utility/reportUncaught";
import ClassAnimation from "./ClassAnimation";
import DeterminerMap from "./DeterminerMap";
import { declareExit } from "./Exit";
import { Style } from "./Style";

/**
 * Falsy values that are ignored when used as style inputs.
 * Used to allow convenient conditional style application.
 */
export type Falsy = false | 0 | 0n | "" | null | undefined;

/**
 * A single style, falsy value, or iterable collection of styles and falsy values.
 * Falsy values in iterables are filtered out during resolution.
 */
export type StyleSelection = Style.Class | Falsy | Iterable<Style.Class | Falsy>;

/**
 * A style input: a static style, falsy value, reactive style source, or any combination.
 */
export type StyleInput = Style.Class | Falsy | State.Readonly<StyleSelection>;

interface ClassDeterminerData {
	/** Set when a static add/remove decides the class: whether it is present. */
	readonly staticPresence?: boolean;
	/** Set when `animate` decides the class. */
	readonly animation?: ClassAnimation;
}

const STATICALLY_PRESENT: ClassDeterminerData = { staticPresence: true };
const STATICALLY_ABSENT: ClassDeterminerData = { staticPresence: false };

const noop: CleanupFunction = () => {
	// Intentionally empty.
};

function isStyleInputState (value: StyleInput): value is State.Readonly<StyleSelection> {
	return value instanceof State;
}

function isIterableStyleSelection (value: StyleSelection): value is Iterable<Style.Class | Falsy> {
	return value !== null
		&& value !== undefined
		&& typeof value === "object"
		&& Symbol.iterator in value
		&& !(value instanceof Style.Class);
}

function resolveStyleSelection (selection: StyleSelection): Map<string, Style.Class> {
	const styles = new Map<string, Style.Class>();

	if (!selection) {
		return styles;
	}

	if (selection instanceof Style.Class) {
		styles.set(selection.className, selection);
		return styles;
	}

	if (!isIterableStyleSelection(selection)) {
		reportUncaught(new TypeError("Unsupported style selection."));
		return styles;
	}

	for (const item of selection) {
		if (!item) {
			continue;
		}

		if (!(item instanceof Style.Class)) {
			reportUncaught(new TypeError("Unsupported style selection item."));
			continue;
		}

		styles.set(item.className, item);
	}

	return styles;
}

/**
 * Manages CSS class application to an HTML element with support for static values,
 * reactive state, and multiple overlapping style determiners.
 *
 * Each class has a single "determiner" — the most recent operation (add/remove/bind)
 * takes precedence. When a determiner is replaced, it is properly cleaned up.
 *
 * @example
 * const component = Component("div");
 * const primaryStyle = Style.Class("primary", { color: "blue" });
 * const accentStyle = Style.Class("accent", { fontWeight: "bold" });
 *
 * // Static invocations
 * component.class.add(primaryStyle);
 * component.class.remove(accentStyle);
 *
 * // Reactive binding
 * const isActive = State(component, false);
 * component.class.bind(isActive, accentStyle);
 *
 * // Multiple styles or iterables
 * component.class.add([primaryStyle, accentStyle]);
 */
export class ClassManipulator<OWNER extends Owner> {
	private readonly determiners: DeterminerMap<boolean, ClassDeterminerData>;
	private animatingClassNames: Set<string> | null = null;
	private animatingStates: Map<string, State<boolean>> | null = null;
	private anyAnimatingState: State<boolean> | null = null;

	/**
	 * @param owner The owner managing this manipulator's lifecycle.
	 * @param element The HTML element to manipulate.
	 */
	constructor (
		private readonly owner: OWNER,
		private readonly element: HTMLElement,
	) {
		this.determiners = new DeterminerMap("style", (className, present) => {
			element.classList.toggle(className, present);
		}, className => {
			element.classList.remove(className);
		});
	}

	/**
	 * Adds one or more styles to the element. Each style replaces any prior determiner
	 * for that class. Falsy values and values in iterables are ignored.
	 *
	 * @param classes Static or reactive styles to add. Accepts individual styles,
	 * falsy values for conditional logic, or reactive style sources (States).
	 * @returns The owner of this manipulator.
	 *
	 * @example
	 * // Static
	 * component.class.add(primaryStyle);
	 *
	 * // Conditional
	 * component.class.add(isPrimary ? primaryStyle : null);
	 *
	 * // Reactive
	 * const selection = State(component, null);
	 * component.class.add(selection);
	 */
	add (...classes: StyleInput[]): OWNER {
		if (this.rejectDisposed()) {
			return this.owner;
		}

		for (const style of classes) {
			this.installAddInput(style);
		}

		return this.owner;
	}

	/**
	 * Removes one or more styles from the element. Each style replaces any prior determiner
	 * for that class. Falsy values and values in iterables are ignored.
	 *
	 * @param classes Static or reactive styles to remove. Accepts individual styles,
	 * falsy values for conditional logic, or reactive style sources (States).
	 * @returns The owner of this manipulator.
	 */
	remove (...classes: StyleInput[]): OWNER {
		if (this.rejectDisposed()) {
			return this.owner;
		}

		for (const style of classes) {
			this.installRemoveInput(style);
		}

		return this.owner;
	}

	/**
	 * Binds one or more styles to a boolean State. The classes are added when the
	 * state value is true, and removed when false. Each style replaces any prior
	 * determiner for that class. Falsy values are ignored.
	 *
	 * @param state A boolean State controlling the visibility of the classes.
	 * @param classes Styles to bind to the state. Accepts individual styles, falsy
	 * values, or reactive style sources.
	 * @returns The owner of this manipulator.
	 *
	 * @example
	 * const isActive = State(component, false);
	 * component.class.bind(isActive, activeStyle);
	 * // activeStyle is present iff isActive.value is true
	 */
	bind (state: State.Readonly<boolean>, ...classes: StyleInput[]): OWNER {
		if (this.rejectDisposed()) {
			return this.owner;
		}

		for (const style of classes) {
			if (!style) {
				continue;
			}
			if (isStyleInputState(style)) {
				this.installStateDrivenStyles(style, () => state.value, {
					logStateReplacement: true,
					subscribePresenceChanges: (listener) => state.subscribe(this.owner, () => {
						listener();
					}),
				});
				continue;
			}

			this.determiners.replace(style.className, (applyIfCurrent) => {
				applyIfCurrent(state.value);

				const cleanup = state.subscribe(this.owner, (value) => {
					applyIfCurrent(value);
				});

				return () => {
					cleanup();
					this.element.classList.remove(style.className);
				};
			});
		}

		return this.owner;
	}

	/**
	 * Adds one or more styles under the ownership of another Owner. The styles are
	 * automatically removed when that owner is cleaned up. Falsy values and values
	 * in iterables are ignored.
	 *
	 * @param owner The external owner managing the lifetime of these class additions.
	 * @param classes Static or reactive styles to add.
	 * @returns The owner of this manipulator.
	 *
	 * @example
	 * const externalOwner = ComponentOwner(); // some lifecycle manager
	 * component.class.addFrom(externalOwner, externalStyle);
	 * // externalStyle is removed when externalOwner is cleaned up
	 */
	addFrom (owner: Owner, ...classes: StyleInput[]): OWNER {
		if (this.rejectDisposed()) {
			return this.owner;
		}

		for (const style of classes.filter((value): value is Exclude<StyleInput, Falsy> => Boolean(value))) {
			if (isStyleInputState(style)) {
				const cleanup = this.installStateDrivenStyles(style, () => true, {
					logStateReplacement: true,
				});
				owner.onCleanup(cleanup);
				continue;
			}

			this.determiners.replace(style.className, (applyIfCurrent) => {
				applyIfCurrent(true);

				const releaseOwner = owner.onCleanup(() => {
					applyIfCurrent(false);
				});

				return () => {
					releaseOwner();
					this.element.classList.remove(style.className);
				};
			});
		}

		return this.owner;
	}

	/**
	 * Plays a style's CSS animations each time a trigger fires, or once now when no triggers are given. The class is added to start them,
	 * and removed once none of them still play, so their length comes from the CSS. Firing again mid-animation replays them from the start
	 * without removing the class. When nothing plays after adding it, such as on a hidden element or under `animation: none`, the class is
	 * removed again at once.
	 *
	 * Like `add`, `remove` and `bind`, this becomes the class's determiner, and a later one replaces it, detaching its triggers.
	 * Calling `animate` again while it is the class's determiner keeps it: given triggers are added, and without triggers it plays now.
	 *
	 * @param style A style whose definition plays at least one {@link StyleAnimation}.
	 * @param triggers What plays it: an event from `when`, a state change from `state.when(filter)`, `state.whenTruthy` or
	 * `state.whenFalsy`, a state on any change, an owner disposing or a promise settling.
	 * @returns The owner of this manipulator.
	 *
	 * @example
	 * bar.class.animate(shakeStyle, health.when((next, previous) => next < previous));
	 * bar.class.animate(shakeStyle); // play once now, keeping the trigger above
	 */
	animate (style: Style.Animated, ...triggers: Emitter.Trigger[]): OWNER {
		if (this.rejectDisposed()) {
			return this.owner;
		}

		const animation = this.determiners.get(style.className)?.animation ?? this.installAnimation(style);
		if (triggers.length === 0) {
			animation.play();
			return this.owner;
		}

		for (const trigger of triggers) {
			animation.attach(trigger);
		}

		return this.owner;
	}

	/**
	 * Declares the style this element plays as it leaves: when a state takes the component out (a `place` or `*When` placement
	 * turning empty or false, a selection state moving off it, a breakdown omitting it), the style's animations play where it sits,
	 * and the removal follows once they end. The state bringing it back meanwhile cancels the exit. Commands such as `remove`, owner
	 * disposal and `clear` stay immediate, as does any removal while detached or with nothing playing.
	 * @param style The exit style, or null to clear the declaration. A running exit keeps its style; the next one uses this.
	 * @returns The owner of this manipulator.
	 *
	 * @example
	 * box.class.exit(fadeOutStyle).place(owner, Place => shownPlace);
	 */
	exit (style: Style.Animated | null): OWNER {
		if (this.rejectDisposed()) {
			return this.owner;
		}

		declareExit(this.element, this.owner, style);
		return this.owner;
	}

	/**
	 * Whether `animate` is playing a style on this element, or any style when none is given: true from the class going on with an
	 * animation playing until it comes off, and through replays. Classes applied by `add` or `bind` do not count.
	 * @param style The animated style to follow, or nothing to follow every `animate` on this element.
	 * @returns The same readonly state on every call for the same style.
	 */
	$animating (style?: Style.Class): State.Readonly<boolean> {
		if (style === undefined) {
			return this.anyAnimatingState ??= State(this.owner, (this.animatingClassNames?.size ?? 0) > 0);
		}

		return this.animatingState(style.className);
	}

	private rejectDisposed (): boolean {
		return rejectDisposed(this.owner, "Modifications are not allowed after owner disposal.");
	}

	private installAnimation (style: Style.Class): ClassAnimation {
		const animation = new ClassAnimation(this.element, style.className, style.animationNames, this.owner, playing => this.setAnimating(style.className, playing));
		this.determiners.replace(style.className, () => animation.dispose, { data: { animation } });
		return animation;
	}

	private animatingState (className: string): State<boolean> {
		const states = this.animatingStates ??= new Map();
		let state = states.get(className);
		if (state === undefined) {
			state = State(this.owner, this.animatingClassNames?.has(className) ?? false);
			states.set(className, state);
		}

		return state;
	}

	private setAnimating (className: string, playing: boolean): void {
		const classNames = this.animatingClassNames ??= new Set();
		if (playing) {
			classNames.add(className);
		} else {
			classNames.delete(className);
		}

		const state = this.animatingStates?.get(className);
		if (state !== undefined && !state.disposed) {
			state.set(playing);
		}

		if (this.anyAnimatingState !== null && !this.anyAnimatingState.disposed) {
			this.anyAnimatingState.set(classNames.size > 0);
		}
	}

	private installAddInput (style: StyleInput): void {
		if (!style) {
			return;
		}

		if (isStyleInputState(style)) {
			this.installStateDrivenStyles(style, () => true, {
				logStateReplacement: true,
			});
			return;
		}

		this.installStaticPresence(style, true);
	}

	/** Statically adds or removes a class, reusing the existing determiner when it already statically decides the same thing. */
	private installStaticPresence (style: Style.Class, present: boolean): void {
		if (this.determiners.get(style.className)?.staticPresence === present) {
			this.element.classList.toggle(style.className, present);
			return;
		}

		this.determiners.setStatic(style.className, present, present ? STATICALLY_PRESENT : STATICALLY_ABSENT);
	}

	private installRemoveInput (style: StyleInput): void {
		if (!style) {
			return;
		}

		if (isStyleInputState(style)) {
			this.installStateDrivenStyles(style, () => false, {
				logStateReplacement: true,
			});
			return;
		}

		this.installStaticPresence(style, false);
	}

	private installStateDrivenStyles (
		selectionState: State.Readonly<StyleSelection>,
		getPresent: () => boolean,
		options: {
			logStateReplacement?: boolean;
			subscribePresenceChanges?: (listener: CleanupFunction) => CleanupFunction;
		} = {},
	): CleanupFunction {
		let active = true;
		const entries = new Map<string, {
			apply: CleanupFunction;
			cleanup: CleanupFunction;
		}>();

		const removeEntry = (className: string): void => {
			const entry = entries.get(className);

			if (!entry) {
				return;
			}

			entries.delete(className);
			entry.cleanup();
		};

		const syncSelection = (selection: StyleSelection): void => {
			if (!active) {
				return;
			}

			const nextStyles = resolveStyleSelection(selection);

			for (const className of [...entries.keys()]) {
				if (!nextStyles.has(className)) {
					removeEntry(className);
				}
			}

			for (const [className, style] of nextStyles) {
				const existingEntry = entries.get(className);

				if (existingEntry) {
					existingEntry.apply();
					continue;
				}

				const entry = {
					apply: noop,
					cleanup: noop,
				};

				const determinerCleanup = this.determiners.replace(style.className, (applyIfCurrent) => {
					entry.apply = () => {
						applyIfCurrent(getPresent());
					};

					entry.apply();

					return () => {
						this.element.classList.remove(style.className);
					};
				}, {
					logStateReplacement: options.logStateReplacement,
					onCleanup: () => {
						entries.delete(className);
					},
				});

				entry.cleanup = () => {
					entries.delete(className);
					determinerCleanup();
				};

				entries.set(className, entry);
			}
		};

		const selectionCleanup = selectionState.subscribe(this.owner, (selection) => {
			syncSelection(selection);
		});
		const presenceCleanup = options.subscribePresenceChanges?.(() => {
			for (const entry of entries.values()) {
				entry.apply();
			}
		}) ?? noop;

		syncSelection(selectionState.value);

		return () => {
			if (!active) {
				return;
			}

			active = false;
			presenceCleanup();
			selectionCleanup();

			for (const entry of [...entries.values()]) {
				entry.cleanup();
			}
		};
	}
}

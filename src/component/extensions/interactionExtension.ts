import { State } from "../../state/State";
import { rejectDisposed } from "../../utility/rejectDisposed";
import type { Component } from "../Component";
import { Component as ComponentFactory } from "../Component";
import InteractionTracker, { type Interaction } from "../InteractionTracker";

declare module "../Component" {
	interface ComponentExtensions {
		/**
		 * Whether the pointer is over this element or anything inside it, as CSS `:hover`. Bind classes from it instead of styling
		 * through `:hover` on an ancestor. Made on first read and owned by this component; components never read pay nothing.
		 * A touch hover ends when the finger lifts. Assigning or extending a member of the same name shadows it, as for each of these states.
		 */
		readonly hovered: State.Readonly<boolean>;
		/** Whether a primary-button press began on this element or inside it and hasn't been released or cancelled, as CSS `:active`. */
		readonly active: State.Readonly<boolean>;
		/** Whether focus is on this element or inside it, as CSS `:focus-within`. */
		readonly focused: State.Readonly<boolean>;
		/** Whether the focused element, this one or one inside it, shows its focus, as CSS `:focus-visible` or `:has(:focus-visible)`. */
		readonly focusVisible: State.Readonly<boolean>;
	}
}

const INTERACTIONS: readonly Interaction[] = ["hovered", "active", "focused", "focusVisible"];

let patched = false;

/**
 * Registers hover, press and focus states on components.
 * Safe to call multiple times; subsequent calls are no-ops.
 */
export default function interactionExtension (): void {
	if (patched) {
		return;
	}

	patched = true;
	const prototype = ComponentFactory.extend().prototype as Component;
	for (const interaction of INTERACTIONS) {
		Object.defineProperty(prototype, interaction, {
			configurable: true,
			get (this: Component): State.Readonly<boolean> {
				const state = rejectDisposed(this, "Disposed components have no interaction states.")
					? State.Readonly(false)
					: InteractionTracker.of(this.element.ownerDocument).state(this.element, interaction, this);
				own(this, interaction, state);
				return state;
			},
			// A component's own member of the same name, as from `extend`, shadows the state.
			set (this: Component, value: unknown): void {
				own(this, interaction, value);
			},
		});
	}
}

function own (component: Component, interaction: Interaction, value: unknown): void {
	Object.defineProperty(component, interaction, { configurable: true, enumerable: true, value, writable: true });
}

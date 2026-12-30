import { State, type Owner } from "../state/State";
import type { Component } from "./Component";

declare const heldBy: unique symbol;

/** Kitsui States can't hold `undefined`; `T` excludes it, so plain values always fit. */
const createHeldState = State as unknown as <T>(owner: Owner, initialValue: T) => State<T>;

function isState<T> (value: T | State.Readonly<T>): value is State.Readonly<T> {
	return value instanceof State;
}

/** A builder that marks a component and holds one typed State for it. */
interface Holder<T extends {} | null> {
	/** Holds `value`: a State as-is, or a plain value as a new State owned by the component. To change held data, hold your own State. */
	(this: Component, value: T | State.Readonly<T>): Holder.Marked<Holder<T>>;
	/** The State held for a component this holder marked. */
	$of (component: Holder.Marked<Holder<T>>): State.Readonly<T>;
	/** The State held for a component, or undefined when this holder never marked it. */
	$of (component: Component): State.Readonly<T> | undefined;
}

namespace Holder {
	/** A component marked by holder `H`, whose held State `H.of` returns without `undefined`. */
	export type Marked<H> = Component & { readonly [heldBy]: H };
}

/**
 * Creates a composition builder that holds one typed State per component it marks.
 * A second `.and` with the same holder is skipped, so data that changes belongs in a State the caller holds.
 * @param name Names the builder function, for debugging.
 * @example
 * const LevelBand = Holder<DisplayLevel>("LevelBand");
 * part.and(LevelBand, $shownAt);
 * LevelBand.of(part).value; // $shownAt's value
 */
function Holder<T extends {} | null> (name = "Holder"): Holder<T> {
	const held = new WeakMap<Component, State.Readonly<T>>();
	const holder = {
		[name] (this: Component, value: T | State.Readonly<T>): Holder.Marked<Holder<T>> {
			held.set(this, isState(value) ? value : createHeldState(this, value));
			return this as Holder.Marked<Holder<T>>;
		},
	}[name];

	return Object.assign(holder, {
		$of: (component: Component) => held.get(component),
	}) as Holder<T>;
}

export default Holder;

import type { Component } from "./Component";

const componentBuilders = new WeakMap<object, Set<Function>>();

type MarkObserver = (component: Component, builder: Function) => void;

let markObserver: MarkObserver | null = null;

/** @internal Installs the single mark observer; kitsui's lineage tracking owns it. */
export function observeComponentMarks (observer: MarkObserver): void {
	markObserver = observer;
}

export function markComponentBuilder (component: Component, builder: Function): void {
	let builders = componentBuilders.get(component);

	if (!builders) {
		builders = new Set();
		componentBuilders.set(component, builders);
	}

	if (builders.has(builder)) {
		return;
	}

	builders.add(builder);
	markObserver?.(component, builder);
}

export function hasComponentBuilder (component: object, builder: Function): boolean {
	return componentBuilders.get(component)?.has(builder) ?? false;
}

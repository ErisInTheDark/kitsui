import { State, type Owner } from "../state/State";
import { reportUncaught } from "../utility/reportUncaught";
import type { Component } from "./Component";
import { hasComponentBuilder, observeComponentMarks } from "./ComponentComposition";
import { DOMTree, observeDOMTree } from "./DOMTree";
import type { ComponentBuilderIdentity } from "./extensions/compositionExtension";

/** Watches which components marked by `builder` sit below `root`; raw DOM moves outside kitsui are not seen. */
interface DescendantWatcher<C extends Component = Component> {
	readonly kind: "descendants";
	readonly root: Component;
	readonly builder: ComponentBuilderIdentity<C>;
	readonly until: ComponentBuilderIdentity | null;
	readonly members: Set<C>;
	readonly state: State<readonly C[]>;
}

interface AncestorWatcher<C extends Component = Component> {
	readonly kind: "ancestors";
	readonly component: Component;
	readonly builder: ComponentBuilderIdentity<C>;
	readonly state: State<readonly C[]>;
}

type Watcher = DescendantWatcher | AncestorWatcher;

const descendantWatchers = new Set<DescendantWatcher>();
const ancestorWatchers = new Set<AncestorWatcher>();
const watchersByBuilder = new Map<Function, Set<Watcher>>();
const pending = new Set<Watcher>();
let flushing = false;
let installed = false;

function install (): void {
	if (installed) {
		return;
	}

	installed = true;
	observeDOMTree({ moved, settled: flush });
	observeComponentMarks(marked);
}

function parentOf (node: Node): Node | null {
	return DOMTree.physical.composedParentOf(node);
}

/** Whether `node` is `ancestor` or sits anywhere below it, across shadow hosts. */
function containsInclusive (ancestor: Node, node: Node): boolean {
	for (let current: Node | null = node; current; current = parentOf(current)) {
		if (current === ancestor) {
			return true;
		}
	}

	return false;
}

function isMarked (node: Node, builder: Function): boolean {
	const component = node.component;
	return component !== undefined && !component.disposed && hasComponentBuilder(component, builder);
}

/** The node's live component when `builder` marked it, typed as that builder's result. */
function markedBy<C extends Component> (node: Node, builder: ComponentBuilderIdentity<C>): C | undefined {
	return isMarked(node, builder) ? node.component as C : undefined;
}

/** Whether a node whose parent is `parent` counts as a descendant of the watcher's root. */
function isEligible (watcher: DescendantWatcher, parent: Node | null): boolean {
	const root = watcher.root.element;
	for (let current = parent; current; current = parentOf(current)) {
		if (current === root) {
			return true;
		}

		if (watcher.until && isMarked(current, watcher.until)) {
			return false;
		}
	}

	return false;
}

/** Adds every marked component from `start` downwards, not descending past `until` marks. */
function addWithin (watcher: DescendantWatcher, start: Node, includeStart: boolean): void {
	const stack: Node[] = [];
	const pushChildren = (node: Node): void => {
		for (let child = node.lastChild; child; child = child.previousSibling) {
			stack.push(child);
		}

		const shadowRoot = node instanceof Element ? node.shadowRoot : null;
		if (shadowRoot) {
			stack.push(shadowRoot);
		}
	};

	if (includeStart) {
		stack.push(start);
	} else {
		pushChildren(start);
	}

	while (stack.length > 0) {
		const node = stack.pop()!;
		const member = markedBy(node, watcher.builder);
		if (member) {
			watcher.members.add(member);
		}

		if (!watcher.until || !isMarked(node, watcher.until)) {
			pushChildren(node);
		}
	}
}

function removeWithin (watcher: DescendantWatcher, node: Node): void {
	for (const member of watcher.members) {
		if (containsInclusive(node, member.element)) {
			watcher.members.delete(member);
		}
	}
}

function rebuild (watcher: DescendantWatcher): void {
	watcher.members.clear();
	addWithin(watcher, watcher.root.element, false);
}

function moved (node: Node, oldParent: Node | null): void {
	for (const watcher of descendantWatchers) {
		if (node === watcher.root.element) {
			continue;
		}

		const was = oldParent !== null && isEligible(watcher, oldParent);
		const now = isEligible(watcher, parentOf(node));
		if (was === now) {
			continue;
		}

		if (was) {
			removeWithin(watcher, node);
		} else {
			addWithin(watcher, node, true);
		}

		pending.add(watcher);
	}

	for (const watcher of ancestorWatchers) {
		if (containsInclusive(node, watcher.component.element)) {
			pending.add(watcher);
		}
	}
}

function marked (component: Component, builder: Function): void {
	const watchers = watchersByBuilder.get(builder);
	if (!watchers) {
		return;
	}

	const element = component.element;
	for (const watcher of watchers) {
		if (watcher.kind === "ancestors") {
			if (element !== watcher.component.element && containsInclusive(element, watcher.component.element)) {
				pending.add(watcher);
			}
			continue;
		}

		if (element === watcher.root.element || !isEligible(watcher, parentOf(element))) {
			continue;
		}

		if (watcher.until === builder) {
			rebuild(watcher);
			pending.add(watcher);
		}

		const member = watcher.builder === builder ? markedBy(element, watcher.builder) : undefined;
		if (member && !watcher.members.has(member)) {
			watcher.members.add(member);
			pending.add(watcher);
		}
	}

	scheduleFlush();
}

let flushScheduled = false;

/** Marks land mid-build (`Component(this, B)` marks before B adds its members), so they publish next microtask, or sooner when a DOM operation settles. */
function scheduleFlush (): void {
	if (flushScheduled || pending.size === 0) {
		return;
	}

	flushScheduled = true;
	queueMicrotask(() => {
		flushScheduled = false;
		flush();
	});
}

/** Orders components as they appear in the composed tree, shadow content before light children. */
function compareTreeOrder (left: Component, right: Component): number {
	const position = left.element.compareDocumentPosition(right.element);
	if ((position & Node.DOCUMENT_POSITION_DISCONNECTED) === 0) {
		return (position & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 ? -1 : 1;
	}

	const leftPath = composedPath(left.element);
	const rightPath = composedPath(right.element);
	let index = 0;
	while (index < leftPath.length && index < rightPath.length && leftPath[index] === rightPath[index]) {
		index++;
	}

	if (index === leftPath.length || index === rightPath.length) {
		return leftPath.length - rightPath.length;
	}

	const leftNode = leftPath[index];
	const rightNode = rightPath[index];
	if (leftNode instanceof ShadowRoot) return -1;
	if (rightNode instanceof ShadowRoot) return 1;
	return (leftNode.compareDocumentPosition(rightNode) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 ? -1 : 1;
}

function composedPath (node: Node): Node[] {
	const path: Node[] = [];
	for (let current: Node | null = node; current; current = parentOf(current)) {
		path.push(current);
	}

	return path.reverse();
}

function sameList (left: readonly Component[], right: readonly Component[]): boolean {
	return left.length === right.length && left.every((component, index) => component === right[index]);
}

function compute<C extends Component> (watcher: DescendantWatcher<C> | AncestorWatcher<C>): readonly C[] {
	if (watcher.kind === "descendants") {
		for (const member of watcher.members) {
			if (member.disposed) {
				watcher.members.delete(member);
			}
		}

		return [...watcher.members].sort(compareTreeOrder);
	}

	const ancestors: C[] = [];
	for (let current = parentOf(watcher.component.element); current; current = parentOf(current)) {
		const ancestor = markedBy(current, watcher.builder);
		if (ancestor) {
			ancestors.push(ancestor);
		}
	}

	return ancestors;
}

function publish<C extends Component> (watcher: DescendantWatcher<C> | AncestorWatcher<C>): void {
	if (watcher.state.disposed) {
		return;
	}

	const next = compute(watcher);
	if (!sameList(next, watcher.state.value)) {
		watcher.state.set(next);
	}
}

/** Publishes queued watchers; listeners that move nodes queue more, which the same loop picks up. */
function flush (): void {
	if (flushing) {
		return;
	}

	flushing = true;
	try {
		for (const watcher of pending) {
			pending.delete(watcher);
			try {
				publish(watcher);
			} catch (error) {
				reportUncaught(error);
			}
		}
	} finally {
		flushing = false;
	}
}

function index (watcher: Watcher, builder: Function): void {
	let watchers = watchersByBuilder.get(builder);
	if (!watchers) {
		watchers = new Set();
		watchersByBuilder.set(builder, watchers);
	}

	watchers.add(watcher);
}

function unindex (watcher: Watcher, builder: Function): void {
	const watchers = watchersByBuilder.get(builder);
	if (!watchers) {
		return;
	}

	watchers.delete(watcher);
	if (watchers.size === 0) {
		watchersByBuilder.delete(builder);
	}
}

/** Stops a watcher when its state's owner cleans up, and empties it when the watched component disposes first. */
function track<C extends Component> (
	watcher: DescendantWatcher<C> | AncestorWatcher<C>,
	subject: Component,
	builders: readonly Function[],
): State<readonly C[]> {
	if (watcher.kind === "descendants") descendantWatchers.add(watcher);
	else ancestorWatchers.add(watcher);
	for (const builder of builders) {
		index(watcher, builder);
	}

	const stop = (): void => {
		if (watcher.kind === "descendants") descendantWatchers.delete(watcher);
		else ancestorWatchers.delete(watcher);
		pending.delete(watcher);
		for (const builder of builders) {
			unindex(watcher, builder);
		}
	};

	watcher.state.onCleanup(stop);
	subject.onCleanup(watcher.state, () => {
		stop();
		if (!watcher.state.disposed) {
			watcher.state.set([]);
		}
	});
	return watcher.state;
}

/** A State of every component marked by `builder` below `root`, in tree order, owned by `owner`. */
export function watchDescendants<C extends Component> (
	owner: Owner,
	root: Component,
	builder: ComponentBuilderIdentity<C>,
	until: ComponentBuilderIdentity | null,
): State<readonly C[]> {
	install();
	const watcher: DescendantWatcher<C> = {
		kind: "descendants",
		root,
		builder,
		until,
		members: new Set(),
		state: State<readonly C[]>(owner, []),
	};

	rebuild(watcher);
	publish(watcher);
	return track(watcher, root, until ? [builder, until] : [builder]);
}

/** A State of every component marked by `builder` above `component`, nearest first, owned by `owner`. */
export function watchAncestors<C extends Component> (
	owner: Owner,
	component: Component,
	builder: ComponentBuilderIdentity<C>,
): State<readonly C[]> {
	install();
	const watcher: AncestorWatcher<C> = {
		kind: "ancestors",
		component,
		builder,
		state: State<readonly C[]>(owner, []),
	};

	publish(watcher);
	return track(watcher, component, [builder]);
}

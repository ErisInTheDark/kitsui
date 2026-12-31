import { Collection } from "../state/collections/Collection";
import type { Owner } from "../state/State";
import { reportUncaught } from "../utility/reportUncaught";
import WeakIndex from "../utility/WeakIndex";
import type { Component } from "./Component";
import { hasComponentBuilder, observeComponentMarks } from "./ComponentComposition";
import { DOMTree, observeDOMTree } from "./DOMTree";
import { existingRecord, recordOf } from "./NodeRecord";
import type { ComponentBuilderIdentity } from "./extensions/compositionExtension";

/** Watches which components marked by `builder` sit below `root`; raw DOM moves outside kitsui are not seen. */
interface DescendantWatcher<C extends Component = Component> {
	readonly kind: "descendants";
	readonly root: Component;
	readonly builder: ComponentBuilderIdentity<C>;
	readonly until: ComponentBuilderIdentity | null;
	readonly members: Set<C>;
	readonly list: LineageList<C>;
	/** This watcher's entry in `descendantsByBuilder`, under its builder and its until, made when first indexed. */
	ref: WeakRef<DescendantWatcher> | null;
}

interface AncestorWatcher<C extends Component = Component> {
	readonly kind: "ancestors";
	readonly component: Component;
	readonly builder: ComponentBuilderIdentity<C>;
	readonly list: LineageList<C>;
	/** The watched element, then each composed parent, as of the last publish; each listed node's record holds this watcher. */
	readonly chain: Node[];
}

type Watcher = DescendantWatcher | AncestorWatcher;

/** The read-only list a watcher publishes to: each publish changes only the stretch that differs. */
class LineageList<C extends Component> extends Collection<C> {
	private readonly items: C[] = [];

	get length (): number {
		return this.items.length;
	}

	at (index: number): C | undefined {
		return this.items.at(index);
	}

	indexOf (item: C): number {
		return this.items.indexOf(item);
	}

	includes (item: C): boolean {
		return this.items.includes(item);
	}

	[Symbol.iterator] (): Iterator<C> {
		return this.items.values();
	}

	/** @internal */
	_publish (next: readonly C[]): void {
		if (this.disposed) {
			return;
		}

		this.syncItems(this.items, next);
	}
}

/** @internal */
export type LineageWatcher = Watcher;

/** Descendant watchers by the builders whose marks they hear. Weak: an index, so an undisposed root nothing reaches still collects. */
const descendantsByBuilder = new Map<Function, WeakIndex<DescendantWatcher>>();
const pending = new Set<Watcher>();
/** Reused by `moved` to gather descendant watchers rooted above the old or new parent. */
const candidates = new Set<DescendantWatcher>();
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

function attach (node: Node, watcher: Watcher): void {
	(recordOf(node).lineage ??= new Set()).add(watcher);
}

function detach (node: Node, watcher: Watcher): void {
	const record = existingRecord(node);
	const watchers = record?.lineage;
	if (!record || !watchers) {
		return;
	}

	watchers.delete(watcher);
	if (watchers.size === 0) {
		record.lineage = null;
	}
}

function detachChain (watcher: AncestorWatcher, from: number): void {
	const chain = watcher.chain;
	for (let index = from; index < chain.length; index++) {
		detach(chain[index], watcher);
	}

	chain.length = from;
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

/** Gathers descendant watchers rooted at `from` or any composed parent of it. */
function collectRoots (from: Node | null): void {
	for (let current = from; current; current = parentOf(current)) {
		const watchers = existingRecord(current)?.lineage;
		if (!watchers) {
			continue;
		}

		for (const watcher of watchers) {
			if (watcher.kind === "descendants") {
				candidates.add(watcher);
			}
		}
	}
}

/** Only watchers rooted above the old or new parent can see `node` enter or leave. */
function movedForDescendants (node: Node, oldParent: Node | null): void {
	collectRoots(oldParent);
	collectRoots(parentOf(node));
	try {
		for (const watcher of candidates) {
			const was = oldParent !== null && isEligible(watcher, oldParent);
			const now = isEligible(watcher, parentOf(node));
			if (was === now) {
				// A move within the root can only reorder members.
				if (was && watcher.members.size > 1) {
					pending.add(watcher);
				}
				continue;
			}

			if (was) {
				removeWithin(watcher, node);
			} else {
				addWithin(watcher, node, true);
			}

			pending.add(watcher);
		}
	} finally {
		candidates.clear();
	}
}

function moved (node: Node, oldParent: Node | null): void {
	if (descendantsByBuilder.size !== 0) {
		movedForDescendants(node, oldParent);
	}

	const watchers = existingRecord(node)?.lineage;
	if (!watchers) {
		return;
	}

	for (const watcher of watchers) {
		if (watcher.kind === "ancestors") {
			pending.add(watcher);
		}
	}
}

function marked (component: Component, builder: Function): void {
	const element = component.element;
	const onChain = existingRecord(element)?.lineage;
	if (onChain) {
		for (const watcher of onChain) {
			if (watcher.kind === "ancestors" && watcher.builder === builder && watcher.component.element !== element) {
				pending.add(watcher);
			}
		}
	}

	const descendants = descendantsByBuilder.get(builder);
	if (descendants) {
		for (const watcher of descendants) {
			markedForDescendants(watcher, element, builder);
		}
		// Iterating dropped the collected ones.
		if (descendants.size === 0) {
			descendantsByBuilder.delete(builder);
		}
	}

	scheduleFlush();
}

function markedForDescendants (watcher: DescendantWatcher, element: Node, builder: Function): void {
	if (element === watcher.root.element || !isEligible(watcher, parentOf(element))) {
		return;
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

function compute<C extends Component> (watcher: DescendantWatcher<C> | AncestorWatcher<C>): readonly C[] {
	if (watcher.kind === "descendants") {
		for (const member of watcher.members) {
			if (member.disposed) {
				watcher.members.delete(member);
			}
		}

		return [...watcher.members].sort(compareTreeOrder);
	}

	return computeAncestors(watcher);
}

/** Walks the current chain, re-registering only from the first node that differs from the last publish. */
function computeAncestors<C extends Component> (watcher: AncestorWatcher<C>): C[] {
	const chain = watcher.chain;
	const ancestors: C[] = [];
	let index = 0;
	for (let current: Node | null = watcher.component.element; current; current = parentOf(current), index++) {
		if (index < chain.length && chain[index] !== current) {
			detachChain(watcher, index);
		}

		if (index === chain.length) {
			chain.push(current);
			attach(current, watcher);
		}

		const ancestor = index > 0 ? markedBy(current, watcher.builder) : undefined;
		if (ancestor) {
			ancestors.push(ancestor);
		}
	}

	detachChain(watcher, index);
	return ancestors;
}

function publish<C extends Component> (watcher: DescendantWatcher<C> | AncestorWatcher<C>): void {
	if (!watcher.list.disposed) {
		watcher.list._publish(compute(watcher));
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

function index (watcher: DescendantWatcher, builder: Function): void {
	let watchers = descendantsByBuilder.get(builder);
	if (!watchers) {
		watchers = new WeakIndex();
		descendantsByBuilder.set(builder, watchers);
	}

	watchers.add(watcher.ref ??= new WeakRef<DescendantWatcher>(watcher));
}

function unindex (watcher: DescendantWatcher, builder: Function): void {
	const watchers = descendantsByBuilder.get(builder);
	if (!watchers || watcher.ref === null) {
		return;
	}

	watchers.delete(watcher.ref);
	if (watchers.size === 0) {
		descendantsByBuilder.delete(builder);
	}
}

function start (watcher: Watcher): void {
	if (watcher.kind === "ancestors") {
		return;
	}

	attach(watcher.root.element, watcher);
	index(watcher, watcher.builder);
	if (watcher.until) {
		index(watcher, watcher.until);
	}
}

function stop (watcher: Watcher): void {
	pending.delete(watcher);
	if (watcher.kind === "ancestors") {
		detachChain(watcher, 0);
		return;
	}

	detach(watcher.root.element, watcher);
	unindex(watcher, watcher.builder);
	if (watcher.until) {
		unindex(watcher, watcher.until);
	}
}

/** Stops a watcher when its list's owner cleans up, and empties the list when the watched component disposes first. */
function track<C extends Component> (watcher: DescendantWatcher<C> | AncestorWatcher<C>, subject: Component): Collection<C> {
	const list = watcher.list;
	if (list.disposed) {
		return list;
	}

	start(watcher);
	publish(watcher);
	let stopped = false;
	const end = (): void => {
		if (!stopped) {
			stopped = true;
			stop(watcher);
		}
	};

	list.onCleanup(end);
	subject.onCleanup(list, () => {
		end();
		list._publish([]);
	});
	return list;
}

/** A read-only list of every component marked by `builder` below `root`, in tree order, owned by `owner`. */
export function watchDescendants<C extends Component> (
	owner: Owner,
	root: Component,
	builder: ComponentBuilderIdentity<C>,
	until: ComponentBuilderIdentity | null,
): Collection<C> {
	install();
	const watcher: DescendantWatcher<C> = {
		kind: "descendants",
		root,
		builder,
		until,
		members: new Set(),
		list: new LineageList<C>(owner),
		ref: null,
	};

	rebuild(watcher);
	return track(watcher, root);
}

/** A read-only list of every component marked by `builder` above `component`, nearest first, owned by `owner`. */
export function watchAncestors<C extends Component> (
	owner: Owner,
	component: Component,
	builder: ComponentBuilderIdentity<C>,
): Collection<C> {
	install();
	return track({
		kind: "ancestors",
		component,
		builder,
		list: new LineageList<C>(owner),
		chain: [],
	}, component);
}

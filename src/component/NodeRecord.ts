import type { Component } from "./Component";
import type { DOMTreeNodeRegistration } from "./DOMTree";
import type { LineageWatcher } from "./Lineage";
import type { Marker } from "./Marker";
import type { AuthorityRecord } from "./PlacementAuthority";

/**
 * kitsui's bookkeeping for one DOM node, held on the node itself. Each field has one owner that sets and clears it, so nothing here
 * outlives the component, marker or placement that put it there.
 * @internal
 */
export interface NodeRecord {
	/**
	 * The component wrapping this element; set by its constructor, cleared when it disposes. Strong, so a live wrapper nothing else
	 * references keeps its cleanups until it disposes; it goes with its element when the tree is dropped.
	 */
	component: Component | null;
	/** The marker wrapping this comment, strong for the same reason; set by its constructor, cleared when it disposes. */
	marker: Marker | null;
	/** The latest DOM tree registration, kept as an inactive tombstone after its owner disposes until a rewrap replaces it. */
	registration: DOMTreeNodeRegistration | null;
	/** Who may place this node now; set by each claim, cleared when released. */
	authority: AuthorityRecord | null;
	/** The placement authoring generation that last claimed this node; later authors win over earlier ones. */
	generation: number;
	/**
	 * Lineage watchers this node's moves can affect: ancestor watchers whose chain runs through it, descendant watchers rooted at it.
	 * Lineage adds each when it publishes or starts and removes it on republish or stop; null while none.
	 */
	lineage: Set<LineageWatcher> | null;
}

const nodeRecord = Symbol("kitsui.node");

type RecordedNode = Node & { [nodeRecord]?: NodeRecord };

/** The node's record, if kitsui ever kept anything for it. */
export function existingRecord (node: Node): NodeRecord | undefined {
	return (node as RecordedNode)[nodeRecord];
}

/** The node's record, made the first time kitsui keeps something for it. */
export function recordOf (node: Node): NodeRecord {
	return (node as RecordedNode)[nodeRecord] ??= {
		authority: null,
		component: null,
		generation: 0,
		lineage: null,
		marker: null,
		registration: null,
	};
}

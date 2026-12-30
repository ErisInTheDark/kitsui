import type { Component } from "./Component";

/** A builder that only marks: compose it with `.and(tag)` and find it with `is`, `as` or lineage queries. */
interface Tag {
	(this: Component): Component;
}

/**
 * Creates an identity-only composition builder.
 * @param name Names the builder function, for debugging.
 * @example
 * const NestedTooltipText = Tag("NestedTooltipText");
 * span.and(NestedTooltipText);
 * tooltip.$descendants(owner, NestedTooltipText);
 */
function Tag (name = "Tag"): Tag {
	return {
		[name] (this: Component): Component {
			return this;
		},
	}[name];
}

export default Tag;

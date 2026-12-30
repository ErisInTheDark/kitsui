import type { Collection } from "../../state/collections/Collection";
import collectionExtension from "../../state/extensions/collectionExtension";
import type { Owner, State } from "../../state/State";
import { rejectDisposed } from "../../utility/rejectDisposed";
import type { Component } from "../Component";
import { Component as ComponentFactory } from "../Component";
import { watchAncestors, watchDescendants } from "../Lineage";
import type { ComponentBuilderIdentity } from "./compositionExtension";

/** Options for {@link ComponentExtensions.$descendants}. */
export interface DescendantsOptions {
	/** Leaves out components inside a descendant marked by this builder; that descendant itself still counts. */
	readonly until?: ComponentBuilderIdentity;
}

declare module "../Component" {
	interface ComponentExtensions {
		/**
		 * A live, read-only list of every component below this one that `builder` marked, in tree order, with every collection
		 * view and `$` read. Follows marks, appends, removals, moves of any subtree and disposal, through kitsui's own tree
		 * changes, as only the stretch that changed. Detached trees count. Updates land when the DOM operation finishes, before
		 * its Mount callbacks; a mark alone publishes on the next microtask.
		 *
		 * @param owner Owns the returned list; tracking stops when it cleans up.
		 * @param builder The builder identity to look for.
		 * @param options `until` stops at nested components marked by another builder.
		 */
		$descendants<RESULT extends Component> (
			owner: Owner,
			builder: ComponentBuilderIdentity<RESULT>,
			options?: DescendantsOptions,
		): Collection<RESULT>;

		/**
		 * A live State of the nearest component above this one that `builder` marked, or null.
		 * Follows the same changes as {@link ComponentExtensions.$descendants}.
		 */
		$ancestor<RESULT extends Component> (owner: Owner, builder: ComponentBuilderIdentity<RESULT>): State.Readonly<RESULT | null>;

		/**
		 * A live, read-only list of every component above this one that `builder` marked, nearest first.
		 * Follows the same changes as {@link ComponentExtensions.$descendants}.
		 */
		$ancestors<RESULT extends Component> (owner: Owner, builder: ComponentBuilderIdentity<RESULT>): Collection<RESULT>;
	}
}

let patched = false;

/**
 * Registers lineage queries on components.
 * Safe to call multiple times; subsequent calls are no-ops.
 */
export default function lineageExtension (): void {
	if (patched) {
		return;
	}

	patched = true;
	// Lineage lists come with their views.
	collectionExtension();
	const prototype = ComponentFactory.extend().prototype as Component;

	prototype.$descendants = function descendants<RESULT extends Component> (
		this: Component,
		owner: Owner,
		builder: ComponentBuilderIdentity<RESULT>,
		options?: DescendantsOptions,
	): Collection<RESULT> {
		rejectDisposed(this, "Disposed components cannot be queried.");
		return watchDescendants(owner, this, builder, options?.until ?? null);
	};

	prototype.$ancestors = function ancestors<RESULT extends Component> (
		this: Component,
		owner: Owner,
		builder: ComponentBuilderIdentity<RESULT>,
	): Collection<RESULT> {
		rejectDisposed(this, "Disposed components cannot be queried.");
		return watchAncestors(owner, this, builder);
	};

	prototype.$ancestor = function ancestor<RESULT extends Component> (
		this: Component,
		owner: Owner,
		builder: ComponentBuilderIdentity<RESULT>,
	): State.Readonly<RESULT | null> {
		return this.$ancestors(owner, builder).$at(0);
	};
}

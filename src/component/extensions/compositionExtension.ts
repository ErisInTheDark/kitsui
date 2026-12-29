import type { Component, ComponentBuilderFunction } from "../Component";
import { Component as ComponentFactory } from "../Component";
import { hasComponentBuilder, markComponentBuilder } from "../ComponentComposition";
import { rejectDisposed } from "../../utility/rejectDisposed";
import { reportUncaught } from "../../utility/reportUncaught";

/** Any builder, whatever host and params it takes, as an identity for `is` and `as`. */
export type ComponentBuilderIdentity<RESULT extends Component = Component> = (this: never, ...params: never) => RESULT;

declare module "../Component" {
	interface ComponentExtensions {
		/**
		 * Composes this component with a builder function.
		 *
		 * The builder receives this component as its `this` context and must return the same component instance.
		 * A builder that declares a specific host, such as `this: StatRow`, only composes onto that host.
		 * Builders that have already been applied are skipped.
		 *
		 * @param builder The component builder function to apply.
		 * @param params Parameters forwarded to the builder.
		 * @returns This component narrowed with the builder's result type.
		 */
		and<SELF extends Component, PARAMS extends readonly unknown[], RESULT extends Component> (
			this: SELF,
			builder: ComponentBuilderFunction<PARAMS, RESULT, SELF>,
			...params: NoInfer<PARAMS>
		): SELF & RESULT;

		/**
		 * Checks whether this component has been marked with a builder identity.
		 *
		 * @param builder The builder identity to check.
		 * @returns True when the builder has been applied to this component.
		 */
		is<RESULT extends Component> (builder: ComponentBuilderIdentity<RESULT>): this is this & RESULT;

		/**
		 * Returns this component narrowed to the builder result type when the builder has been applied.
		 *
		 * @param builder The builder identity to check.
		 * @returns This component when marked with the builder, otherwise undefined.
		 */
		as<RESULT extends Component> (builder: ComponentBuilderIdentity<RESULT>): (this & RESULT) | undefined;
	}
}

let patched = false;

function isComponent (value: unknown): value is Component {
	return value instanceof ComponentFactory.extend();
}

/**
 * Registers component composition extensions.
 * Safe to call multiple times; subsequent calls are no-ops.
 */
export default function compositionExtension (): void {
	if (patched) {
		return;
	}

	patched = true;
	const ComponentClass = ComponentFactory.extend();
	const prototype = ComponentClass.prototype as Component;

	prototype.and = function and<SELF extends Component, PARAMS extends readonly unknown[], RESULT extends Component> (
		this: SELF,
		builder: ComponentBuilderFunction<PARAMS, RESULT, SELF>,
		...params: NoInfer<PARAMS>
	): SELF & RESULT {
		// Still builds on a disposed component, so the members its callers expect exist; the builder's own changes do nothing.
		rejectDisposed(this, "Disposed components cannot be modified.");

		if (typeof builder !== "function") {
			reportUncaught(new TypeError("Component.and requires a builder function."));
			return this as SELF & RESULT;
		}

		if (hasComponentBuilder(this, builder)) {
			return this as SELF & RESULT;
		}

		const result: Component = builder.call(this, ...params);

		if (!isComponent(result)) {
			reportUncaught(new TypeError("Component builders must return a Component."));
			return this as SELF & RESULT;
		}

		if (result !== this) {
			reportUncaught(new Error("Component.and builders must return the component they were called on."));
			return this as SELF & RESULT;
		}

		markComponentBuilder(this, builder);
		return this as SELF & RESULT;
	};

	prototype.is = function is<RESULT extends Component> (
		this: Component,
		builder: ComponentBuilderIdentity<RESULT>,
	): this is Component & RESULT {
		return typeof builder === "function" && hasComponentBuilder(this, builder);
	};

	prototype.as = function as<RESULT extends Component> (
		this: Component,
		builder: ComponentBuilderIdentity<RESULT>,
	): (Component & RESULT) | undefined {
		return this.is(builder) ? this as Component & RESULT : undefined;
	};
}

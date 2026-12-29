import { Marker } from "../component/Marker";
import type { Owner } from "../state/State";
import Arrays from "../utility/Arrays";
import { rejectDisposed } from "../utility/rejectDisposed";
import { reportUncaught } from "../utility/reportUncaught";
import { compileStyleValue, toCssPropertyName } from "./styleValue";
import { resolveStyleTokenReference, type StyleTokens } from "./StyleTokens";

/**
 * A CSS property value that can be a string or number.
 * Numbers are serialized as plain numbers without any unit suffix.
 */
export type StyleValue = string | number;

/** A CSS query expression enclosed in parentheses. */
export type QueryExpression = `(${string})`;

/** Keyframe definitions keyed by percentage selectors such as `from`, `to`, or `50%`. */
export type KeyframesDefinition = Record<string, StyleDefinition | null | undefined>;

/** @group StyleAnimation */
class StyleAnimationClass {
	/** The `@keyframes` rule for this animation. */
	readonly cssText: string;

	constructor (
		/** The generated, unique `@keyframes` name. */
		readonly name: string,
		keyframes: KeyframesDefinition,
	) {
		this.cssText = serializeKeyframesRule(name, keyframes);
	}

	/** A reference to this animation for interpolating into style values, such as `` animation: `${fade} 1s` ``. */
	toString (): string {
		return `$${animationReferencePrefix}${this.name}`;
	}
}

/**
 * A named `@keyframes` animation, used as an `animationName` value or interpolated into a value such as `` animation: `${fade} 1s` ``.
 * Its keyframes are in the stylesheet while a style or mounted rule using it exists.
 * @group StyleAnimation
 */
export type StyleAnimation = StyleAnimationClass;

const animationReferencePrefix = "kitsui-animation-";
const animationsByName = new Map<string, WeakRef<StyleAnimation>>();
const forgetAnimation = new FinalizationRegistry<string>(name => {
	if (animationsByName.get(name)?.deref() === undefined) {
		animationsByName.delete(name);
	}
});
const animationKeywords: ReadonlySet<string> = new Set(["none", "inherit", "initial", "unset", "revert", "revert-layer"]);

function resolveAnimationReference (reference: string): StyleAnimation | undefined {
	return reference.startsWith(animationReferencePrefix)
		? animationsByName.get(reference.slice(animationReferencePrefix.length))?.deref()
		: undefined;
}

/**
 * CSS style property definition. Supports:
 * - Standard CSS properties (camelCase, e.g., `backgroundColor`)
 * - Custom CSS variables (prefixed with `$`, e.g., `$cardGap` becomes `--card-gap` and `$cardGap2` becomes `--card-gap-2`)
 * - Spread {@link StyleTokens} sets, which declare their tokens' base values
 * - Variable shorthand in values (e.g., `gap: "$cardGap"`, `` gap: `$(varName: ${fallback})` `` or `gap: "${varName: fallback}"`)
 * - Interpolated {@link StyleAnimation}s, which the rule depends on (e.g., `` animation: `${fade} 200ms ease` ``)
 * - Calculation shorthand in values (e.g., `width: "[100% - $cardGap]"`)
 * - Literal square brackets escaped by doubling them (e.g., `gridTemplateColumns: "[[content]] 1fr"`)
 * 
 * Properties with `null` or `undefined` values are filtered during serialization.
 */
export type StyleDefinition = (
	& { [KEY in keyof CSSStyleDeclaration as CSSStyleDeclaration[KEY] extends string ? KEY extends "animationName" ? never : KEY : never]?: StyleValue | null | undefined }
	& { [KEY in `$${string}`]?: StyleValue | null | undefined }
	& StyleNestedDefinition
	& { animationName?: readonly StyleAnimation[] | StyleAnimation | "none" | null | undefined }
);

/**
 * The nested blocks of a {@link StyleDefinition}, keyed `{selector}` or `{@query}`, and nothing at the top level. Fragment helpers such
 * as {@link mediaQuery} and {@link whenHover} return this, so spreading one keeps the definition before it intact, an animated one
 * included.
 */
export type StyleNestedDefinition = { [KEY in `{${string}}`]?: StyleDefinition | null | undefined };

type StyleContainerSize = "inline-size" | "size";

interface StyleContainerCapabilities {
	size?: StyleContainerSize;
	style?: true;
	scrollState?: true;
}

type StyleContainerOptions = (
	| { size: StyleContainerSize; style?: true; scrollState?: true }
	| { size?: never; style: true; scrollState?: true }
	| { size?: never; style?: true; scrollState: true }
);

type StyleContainerFactory<CAPABILITIES extends StyleContainerCapabilities = object> = (
	& {
		readonly inlineSize: StyleContainerFactory<Omit<CAPABILITIES, "size"> & { size: "inline-size" }>;
		readonly scrollState: StyleContainerFactory<Omit<CAPABILITIES, "scrollState"> & { scrollState: true }>;
		readonly size: StyleContainerFactory<Omit<CAPABILITIES, "size"> & { size: "size" }>;
		readonly style: StyleContainerFactory<Omit<CAPABILITIES, "style"> & { style: true }>;
	}
	& (CAPABILITIES extends StyleContainerOptions ? {
		name (name: string): StyleContainer<CAPABILITIES>;
	} : object)
);

type StyleContainerStuckSide = "block-end" | "block-start" | "bottom" | "inline-end" | "inline-start" | "left" | "none" | "right" | "top";
type StyleContainerSnappedAxis = "block" | "both" | "inline" | "none" | "x" | "y";
type StyleContainerScrollDirection = Exclude<StyleContainerStuckSide, "none"> | "block" | "inline" | "none" | "x" | "y";
type StyleContainerPropertyName = `$${string}` | `--${string}`;

type StyleContainerDefinition = {
	readonly containerName: string;
	readonly containerType?: string;
};

interface StyleContainerSizeQueries {
	query (expression: QueryExpression, definition: StyleDefinition): StyleNestedDefinition;
}

interface StyleContainerStyleQueries {
	style (expression: QueryExpression, definition: StyleDefinition): StyleNestedDefinition;
	styleProperty (propertyName: StyleContainerPropertyName, value: StyleValue, definition: StyleDefinition): StyleNestedDefinition;
}

interface StyleContainerScrollStateQueries {
	scrollState (expression: QueryExpression, definition: StyleDefinition): StyleNestedDefinition;
	scrolled (direction: StyleContainerScrollDirection, definition: StyleDefinition): StyleNestedDefinition;
	scrollable (direction: StyleContainerScrollDirection, definition: StyleDefinition): StyleNestedDefinition;
	snapped (axis: StyleContainerSnappedAxis, definition: StyleDefinition): StyleNestedDefinition;
	stuck (definition: StyleDefinition): StyleNestedDefinition;
	stuck (side: StyleContainerStuckSide, definition: StyleDefinition): StyleNestedDefinition;
}

type StyleContainer<OPTIONS extends StyleContainerOptions> = (
	& StyleContainerDefinition
	& (OPTIONS extends { size: StyleContainerSize } ? StyleContainerSizeQueries : object)
	& (OPTIONS extends { style: true } ? StyleContainerStyleQueries : object)
	& (OPTIONS extends { scrollState: true } ? StyleContainerScrollStateQueries : object)
);

/**
 * A style definition that plays at least one {@link StyleAnimation} through `animationName`, so the style made from it is a
 * {@link Style.Animated}. Helpers returning animation longhands can declare this to keep their styles animated.
 */
export type AnimatedStyleDefinition = StyleDefinition & { animationName: StyleAnimation | readonly StyleAnimation[] };

type StyleClassFactory = {
	(className: string, definition: AnimatedStyleDefinition): Style.Animated;
	(className: string, definition: StyleDefinition): Style.Class<false>;
};

type StyleClassConstructor = {
	(className: string, definition: AnimatedStyleDefinition): Style.Animated;
	(className: string, definition: StyleDefinition): Style.Class<false>;
	new(className: string, definition: AnimatedStyleDefinition): Style.Animated;
	new(className: string, definition: StyleDefinition): Style.Class<false>;
	prototype: Style.Class;
};

/** Type-only brand: whether a style class's definition plays a StyleAnimation through `animationName`. */
declare const animatedBrand: unique symbol;

const styleRegistry = new Map<string, Style.Class>();
const styleOrder: Style.Class[] = [];

interface RegisteredStyleRule {
	readonly cssText: string;
}

const importRules: RegisteredStyleRule[] = [];
const fontFaceRules: RegisteredStyleRule[] = [];
/** The styles and mounted rules using each animation; its keyframes render while any remain. */
const animationUsers = new Map<StyleAnimation, Set<object>>();

const resetRules: RegisteredStyleRule[] = [];
const rootRules: RegisteredStyleRule[] = [];
let styleElement: HTMLStyleElement | null = null;

function isNestedDefinition (key: string, value: unknown): value is StyleDefinition {
	return typeof value === "object" && value !== null && key.startsWith("{");
}

function isAnimations (value: unknown): value is readonly StyleAnimation[] {
	return Array.isArray(value) && value.length > 0 && value.every(item => item instanceof StyleAnimationClass);
}

function toAnimations (value: unknown): readonly StyleAnimation[] | null {
	if (value instanceof StyleAnimationClass) return [value];
	if (isAnimations(value)) return value;
	return null;
}

/**
 * @param dependencies Collects the animations the value uses, which its rule keeps in the stylesheet.
 * @throws TypeError when an `animation` shorthand names keyframes directly instead of interpolating a {@link StyleAnimation}.
 */
function serializeStylePropertyValue (propertyName: string, value: StyleValue | readonly StyleAnimation[], dependencies?: Set<StyleAnimation>): string {
	if (propertyName === "animationName") {
		const animations = toAnimations(value);
		if (animations) {
			for (const animation of animations) {
				dependencies?.add(animation);
			}

			return animations.map(animation => animation.name).join(", ");
		}
	}

	let referencesAnimation = false;
	const compiled = compileStyleValue(value as StyleValue, reference => {
		const animation = resolveAnimationReference(reference);
		if (animation === undefined) {
			return undefined;
		}

		referencesAnimation = true;
		dependencies?.add(animation);
		return animation.name;
	});

	if (propertyName === "animation" && !referencesAnimation && !compiled.includes("var(") && !animationKeywords.has(compiled.trim())) {
		throw new TypeError(`Animation shorthand '${compiled}' must interpolate a StyleAnimation, such as \`\${fade} 1s\`, so its keyframes are registered.`);
	}

	return compiled;
}

function serializeDeclarationBody (definition: StyleDefinition): string {
	return Object.entries(definition)
		.filter((entry): entry is [string, StyleValue | readonly StyleAnimation[]] => entry[1] !== undefined && entry[1] !== null && !isNestedDefinition(entry[0], entry[1]))
		.map(([propertyName, value]) => `${toCssPropertyName(propertyName)}: ${serializeStylePropertyValue(propertyName, value)}`)
		.join("; ");
}

function serializeKeyframesRule (name: string, definition: KeyframesDefinition): string {
	const keyframes = Object.entries(definition)
		.filter((entry): entry is [string, StyleDefinition] => entry[1] !== undefined && entry[1] !== null)
		.map(([keyframeName, keyframeDefinition]) => `${keyframeName} { ${serializeDeclarationBody(keyframeDefinition)} }`)
		.join("\n");

	return `@keyframes ${name} {\n${keyframes}\n}`;
}

/** Marks `user` as using the animations, so their keyframes render. */
function retainAnimations (user: object, animations: Iterable<StyleAnimation>): void {
	for (const animation of animations) {
		let users = animationUsers.get(animation);
		if (users === undefined) {
			animationUsers.set(animation, users = new Set());
		}

		users.add(user);
	}
}

/** Ends `user`'s use of the animations, dropping keyframes nothing uses anymore. */
function releaseAnimations (user: object, animations: Iterable<StyleAnimation>): void {
	for (const animation of animations) {
		const users = animationUsers.get(animation);
		if (users?.delete(user) && users.size === 0) {
			animationUsers.delete(animation);
		}
	}
}

/** @param dependencies Collects the animations the rules use, nested definitions included. */
function serializeRules (selector: string, definition: StyleDefinition, dependencies: Set<StyleAnimation>): string[] {
	const rules: string[] = [];
	const ownProperties: [string, StyleValue | readonly StyleAnimation[]][] = [];

	for (const [key, value] of Object.entries(definition)) {
		if (value === undefined || value === null) {
			continue;
		}

		if (isNestedDefinition(key, value)) {
			const parts = key
				.slice(1, -1)
				.replaceAll("&", selector)
				.split("} {")
				.reverse();
			let innerRules = serializeRules(parts.shift()!, value, dependencies).join("\n");
			for (const part of parts) {
				innerRules = `${part} {\n${innerRules}\n}`;
			}
			rules.push(innerRules!);
			continue;
		}

		ownProperties.push([key, value === key ? resolveStyleTokenReference(definition, key) ?? value : value as StyleValue | readonly StyleAnimation[]]);
	}

	if (ownProperties.length > 0) {
		const body = ownProperties
			.map(([propertyName, value]) => `${toCssPropertyName(propertyName)}: ${serializeStylePropertyValue(propertyName, value, dependencies)}`)
			.join("; ");
		rules.unshift(`${selector} { ${body} }`);
	}

	return rules;
}

function registerStyleRules (cssTexts: readonly string[]): RegisteredStyleRule[] {
	return cssTexts.map(cssText => ({ cssText }));
}

function serializeRegisteredRules (rules: readonly RegisteredStyleRule[]): string {
	return rules.map(rule => rule.cssText).join("\n");
}

function getStyleElement (): HTMLStyleElement | null {
	if (typeof document === "undefined") {
		return null;
	}

	if (styleElement?.isConnected) {
		return styleElement;
	}

	styleElement = null;

	styleElement = document.querySelector("style[data-kitsui-styles='true']");

	if (styleElement instanceof HTMLStyleElement) {
		return styleElement;
	}

	styleElement = document.createElement("style");
	styleElement.setAttribute("data-kitsui-styles", "true");
	(document.head ?? document.documentElement).append(styleElement);
	return styleElement;
}

/** @group Style.Class */
class StyleClass<ANIMATED extends boolean = boolean> {
	declare readonly [animatedBrand]: ANIMATED;
	readonly className: string;
	readonly afterClassNames: readonly string[];
	readonly definition: Readonly<StyleDefinition>;
	readonly cssText: string;
	/** The generated names of every `StyleAnimation` this style plays, nested definitions included. */
	readonly animationNames: ReadonlySet<string>;

	constructor (className: string, definition: StyleDefinition, cssText: string, afterClassNames: readonly string[], animations: Iterable<StyleAnimation>) {
		this.afterClassNames = [...afterClassNames];
		this.className = className;
		this.definition = Object.freeze({ ...definition });
		this.cssText = cssText;
		this.animationNames = new Set([...animations].map(animation => animation.name));
	}

	toString (): string {
		return this.className;
	}
}

function renderStyleSheet (): void {
	const styleElement = getStyleElement();

	if (!styleElement) {
		return;
	}

	const parts: string[] = [];

	if (importRules.length > 0)
		parts.push(serializeRegisteredRules(importRules));

	if (resetRules.length > 0)
		parts.push(serializeRegisteredRules(resetRules));

	if (fontFaceRules.length > 0)
		parts.push(serializeRegisteredRules(fontFaceRules));

	if (animationUsers.size > 0)
		parts.push([...animationUsers.keys()].map(animation => animation.cssText).join("\n"));

	if (rootRules.length > 0)
		parts.push(serializeRegisteredRules(rootRules));

	for (const style of styleOrder)
		parts.push(style.cssText);

	styleElement.textContent = parts.join("\n");

	if (parts.length > 0)
		styleElement.append(document.createTextNode("\n"));
}

/** @hidden */
export function mountStylesheet (): void {
	renderStyleSheet();
}

function clearStylesheetRules (): void {
	animationUsers.clear();
	importRules.length = 0;
	resetRules.length = 0;
	rootRules.length = 0;
	fontFaceRules.length = 0;
}

/** @hidden */
export function unmountStylesheet (): void {
	styleElement = null;
	clearStylesheetRules();
}

interface StyleRegistrationContext {
	readonly owner: Owner;
	readonly styles: StyleClass[];
}

/** Live registration contexts, innermost last; new styles join the innermost. */
const registrationContexts: StyleRegistrationContext[] = [];

function disposeRegistrationContext (context: StyleRegistrationContext): void {
	Arrays.spliceOut(registrationContexts, context);
	Arrays.spliceBy(styleOrder, context.styles);
	const animations = [...animationUsers.keys()];
	for (const style of context.styles) {
		styleRegistry.delete(style.className);
		releaseAnimations(style, animations);
	}

	renderStyleSheet();
}

function insertStyleInOrder (style: StyleClass): void {
	if (style.afterClassNames.length === 0) {
		styleOrder.push(style);
		return;
	}

	let insertionIndex = -1;

	for (const afterClassName of style.afterClassNames) {
		const styleIndex = styleOrder.findIndex((entry) => entry.className === afterClassName);

		if (styleIndex === -1) {
			throw new Error(`Style '${style.className}' cannot be ordered after unknown style '${afterClassName}'.`);
		}

		insertionIndex = Math.max(insertionIndex, styleIndex);
	}

	styleOrder.splice(insertionIndex + 1, 0, style);
}

function createStyle (
	className: string,
	definition: StyleDefinition,
	afterStyles: readonly Style.Class[] = [],
): Style.Class {
	const animations = new Set<StyleAnimation>();
	const cssText = serializeRules(`.${className}`, definition, animations).join("\n");
	const afterClassNames = afterStyles.map((style) => style.className);
	const existingStyle = styleRegistry.get(className);

	if (existingStyle) {
		const sameAfterStyles = existingStyle.afterClassNames.length === afterClassNames.length
			&& existingStyle.afterClassNames.every((value, index) => value === afterClassNames[index]);

		if (existingStyle.cssText !== cssText || !sameAfterStyles) {
			throw new Error(`Style '${className}' is already registered with different rules.`);
		}

		retainAnimations(existingStyle, animations);
		return existingStyle;
	}

	const style = new StyleClass(className, definition, cssText, afterClassNames, animations);
	insertStyleInOrder(style);
	styleRegistry.set(className, style);
	registrationContexts.at(-1)?.styles.push(style);
	retainAnimations(style, animations);
	renderStyleSheet();
	return style;
}

/**
 * Creates a reusable style definition fragment that can be spread into other definitions.
 * Use this to reduce duplicate properties between multiple CSS class rules.
 *
 * @param definition - CSS property definitions to reuse.
 * @returns The same definition, typed as a `StyleDefinition`.
 *
 * @example
 * const flexColumn = Style({ display: "flex", flexDirection: "column" });
 * const card = Style.Class("card", { ...flexColumn, padding: "12px" });
 * const sidebar = Style.Class("sidebar", { ...flexColumn, width: "200px" });
 */
export function Style (definition: AnimatedStyleDefinition): AnimatedStyleDefinition;
export function Style (definition: StyleDefinition): StyleDefinition;
export function Style (definition: StyleDefinition): StyleDefinition {
	return definition;
}

export namespace Style {
	/**
	 * A registered CSS class. `ANIMATED` is whether its definition plays a {@link StyleAnimation} through `animationName`,
	 * which `class.animate` and `class.exit` require.
	 * @group Style.Class
	 */
	export type Class<ANIMATED extends boolean = boolean> = StyleClass<ANIMATED>;

	/**
	 * A style class whose definition plays at least one {@link StyleAnimation} through `animationName`. Interpolated shorthands
	 * such as `` animation: `${fade} 1s` `` are strings to the type system, so animated styles use `animationName` and longhands.
	 * @group Style.Class
	 */
	export type Animated = StyleClass<true>;

	/** A spreadable named CSS query container with methods gated by its configured capabilities. */
	export type Container<CAPABILITIES extends StyleContainerOptions = StyleContainerOptions> = StyleContainer<CAPABILITIES>;
	/**
	 * Creates or retrieves a CSS stylesheet entry with the given class name and style definition.
	 * Can be called with or without the `new` keyword.
	 *
	 * The style is immediately registered in a `<style>` element and available for use.
	 * CSS property names are converted from camelCase to kebab-case.
	 * Custom variables are prefixed with `$` in the definition and become `--` in CSS.
	 *
	 * @param className - Unique identifier for the style class. Must be unique or identical rules.
	 * @param definition - CSS property definitions to register.
	 * @returns The registered Style instance with a `.className` property.
	 * @throws If `className` is already registered with different rules.
	 *
	 * @example
	 * const cardStyle = Style.Class("card", { backgroundColor: "#fff", borderRadius: "8px" });
	 * // className: "card", renders: .card { background-color: #fff; border-radius: 8px }
	 * @group Style.Class
	 */
	export const Class = Object.assign(
		function Class (className: string, definition: StyleDefinition): Style.Class {
			return createStyle(className, definition);
		} as StyleClassConstructor,
		{ prototype: StyleClass.prototype },
	)

	/**
	 * Immutable factory for named CSS query containers with capability-gated query helpers.
	 * Select one or more capabilities, then finish with `.name(...)`. The `.size` and
	 * `.inlineSize` getters replace one another, so the last selected size capability wins.
	 *
	 * The finalized object can be spread into a `StyleDefinition`; only `containerName` and
	 * the configured CSS `containerType` value are enumerable.
	 *
	 * @example
	 * const cardContainer = Style.Container
	 *   .inlineSize
	 *   .style
	 *   .scrollState
	 *   .name("card");
	 * const containerStyle = Style.Class("card-container", { ...cardContainer });
	 * const cardStyle = Style.Class("card", {
	 *   ...cardContainer.query("(inline-size > 30rem)", { display: "grid" }),
	 * });
	 */
	export const Container: StyleContainerFactory = createStyleContainerFactory({});

	/**
	 * Creates styles that will be rendered after the given dependency styles.
	 * Useful for ensuring CSS specificity or cascading order when styles depend on others.
	 *
	 * @param classes - One or more Style instances that this style should be ordered after.
	 * @returns An object with a `Class` method for defining the dependent style.
	 *
	 * @example
	 * const base = Style.Class("base", { color: "black" });
	 * const accent = Style.after(base).Class("accent", { color: "red" });
	 * // In the stylesheet, .base appears before .accent
	 */
	export function after (...classes: Style.Class[]): { readonly Class: StyleClassFactory } {
		return {
			Class: ((className: string, definition: StyleDefinition): Style.Class => createStyle(className, definition, classes)) as StyleClassFactory,
		};
	}

	/**
	 * Makes `owner` the style registration context: every style class first registered from now until `owner` disposes
	 * belongs to it, across async work too. Disposing `owner` removes exactly those styles, so their class names can be
	 * registered again with new rules, such as when hot reload re-runs the modules defining them.
	 *
	 * Styles registered outside any context stay registered for good. Contexts nest: new styles join the innermost live one.
	 * An identical re-registration of a live style keeps its original context. Markers such as {@link StyleRoot} are not
	 * captured; their rules follow the markers' own lifecycle.
	 *
	 * @param owner - The lifetime of the registrations. A disposed owner is reported and captures nothing.
	 *
	 * @example
	 * let reloadStyles: Owner | undefined;
	 * async function loadReloadableModules () {
	 *   reloadStyles?.dispose();
	 *   reloadStyles = Owner();
	 *   Style.context(reloadStyles);
	 *   await import("./ui");
	 * }
	 */
	export function context (owner: Owner): void {
		if (rejectDisposed(owner, "Cannot start a style registration context on a disposed owner.")) {
			return;
		}

		if (registrationContexts.some(registration => registration.owner === owner)) {
			return;
		}

		const registration: StyleRegistrationContext = { owner, styles: [] };
		registrationContexts.push(registration);
		owner.onCleanup(() => disposeRegistrationContext(registration));
	}
}

let markerIdCounter = 0;
let animationIdCounter = 0;

/**
 * Defines a named keyframes animation to use as an `animationName` value, or interpolated into a value such as
 * `` animation: `${fade} 200ms ease` ``. Needs no DOM, so it is safe at module scope anywhere.
 * Its keyframes join the stylesheet once a style or mounted rule uses it, and leave once no mounted rule or style uses it anymore.
 * @param name The base name to use when generating a unique animation identifier: letters, digits, `-` and `_`.
 * @param keyframes The keyframe steps of the animation.
 * @returns An animation whose `.name` property contains the generated animation name.
 * @throws TypeError when `name` has other characters.
 * @group StyleAnimation
 */
export function StyleAnimation (name: string, keyframes: KeyframesDefinition): StyleAnimation {
	if (!/^[\w-]+$/u.test(name)) {
		throw new TypeError(`StyleAnimation name '${name}' may only contain letters, digits, '-' and '_'.`);
	}

	const animation = new StyleAnimationClass(`${name}-${++animationIdCounter}`, keyframes);
	animationsByName.set(animation.name, new WeakRef(animation));
	forgetAnimation.register(animation, animation.name);
	return animation;
}
/**
 * Registers global CSS reset rules that, when mounted, are are placed before all other styles 
 * in the generated stylesheet. The definition uses the `*` (universal) selector.
 * Supports nested selectors such as `pseudoBefore` and `pseudoAfter`
 * for targeting `*::before` and `*::after`.
 *
 * @param definition - CSS properties and nested selectors for the universal reset.
 *
 * @example
 * StyleReset({
 *   boxSizing: "border-box",
 *   margin: "0",
 *   padding: "0",
 *   ...pseudoBefore({ boxSizing: "border-box" }),
 *   ...pseudoAfter({ boxSizing: "border-box" }),
 * }).appendTo(document.head);
 * // When mounted, generates (at start of stylesheet):
 * // * { box-sizing: border-box; margin: 0; padding: 0 }
 * // *::before { box-sizing: border-box }
 * // *::after { box-sizing: border-box }
 */
export const StyleReset = Marker.builder<[definition: StyleDefinition]>({
	id (definition) { 
		return `kitsui:style-reset-${markerIdCounter++}`;
	},
	build (marker, definition) {
		const animations = new Set<StyleAnimation>();
		const rules = registerStyleRules(serializeRules("*", definition, animations));
		resetRules.push(...rules);
		retainAnimations(marker, animations);
		renderStyleSheet();
		return () => {
			Arrays.spliceBy(resetRules, rules);
			releaseAnimations(marker, animations);
			renderStyleSheet();
		}
	},
})

/**
 * Registers :root rules that, when mounted, are placed before all other styles 
 * in the generated stylesheet. The definition uses the `:root` selector.
 *
 * @param definition - CSS properties for the :root selector.
 *
 * @example
 * StyleRoot({
 *  colorScheme: "light dark",
 * }).appendTo(document.head);
 * // When mounted, generates (at start of stylesheet):
 * // :root { color-scheme: light dark }
 */
export const StyleRoot = Marker.builder<[definition: StyleDefinition]>({
	id (definition) { 
		return `kitsui:style-root-${markerIdCounter++}`;
	},
	build (marker, definition) {
		const animations = new Set<StyleAnimation>();
		const rules = registerStyleRules(serializeRules(":root", definition, animations));
		rootRules.push(...rules);
		retainAnimations(marker, animations);
		renderStyleSheet();
		return () => {
			Arrays.spliceBy(rootRules, rules);
			releaseAnimations(marker, animations);
			renderStyleSheet();
		}
	},
})

/**
 * Registers rules by CSS selector that, when mounted, are are placed before all other styles 
 * in the generated stylesheet. The definition uses the specified selector.
 * 
 * This is functionally an escape hatch and should be avoided where possible.
 * It exists to allow styling things like view transitions.
 *
 * @param definition - CSS properties for the specified selector.
 *
 * @example
 * StyleSelector({
 *  "::view-transition-group(root)": {
 *    animationDuration: "0.15s",
 *  },
 * }).appendTo(document.head);
 * // When mounted, generates (at start of stylesheet):
 * // ::view-transition-group(root) { animation-duration: 0.15s }
 */
export const StyleSelector = Marker.builder<[selector: string, definition: StyleDefinition]>({
	id (definition) { 
		return `kitsui:style-selector-${markerIdCounter++}`;
	},
	build (marker, selector, definition) {
		const animations = new Set<StyleAnimation>();
		const rules = registerStyleRules(serializeRules(selector, definition, animations));
		rootRules.push(...rules);
		retainAnimations(marker, animations);
		renderStyleSheet();
		return () => {
			Arrays.spliceBy(rootRules, rules);
			releaseAnimations(marker, animations);
			renderStyleSheet();
		}
	},
})

/**
 * Registers a stylesheet import rule that, when mounted, is placed at the very start of the generated stylesheet.
 * Import rules are placed before reset rules, root rules, font-face declarations, and all other styles.
 * This is commonly used to load external stylesheets such as Google Fonts.
 *
 * @param url - The URL to import.
 *
 * @example
 * StyleImport("https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap").appendTo(document.head);
	* // When mounted, generates an import rule for that URL at the start of the stylesheet.
 */
export const StyleImport = Marker.builder<[url: string]>({
	id (url) {
		return `kitsui:style-import-${markerIdCounter++}`;
	},
	build (marker, url) {
		const rule = { cssText: `@import url("${url}");` };

		importRules.push(rule);
		renderStyleSheet();

		return () => {
			Arrays.spliceOut(importRules, rule);
			renderStyleSheet();
		}
	}
});

/**
 * A CSS `@font-face` definition. Extends `StyleDefinition` with required
 * `fontFamily` and `src` properties, plus @font-face-specific descriptors
 * that are not part of the standard CSSStyleDeclaration.
 */
export type FontFaceDefinition = StyleDefinition & {
	fontFamily: string;
	src: string;
	fontDisplay?: "auto" | "block" | "swap" | "fallback" | "optional";
	unicodeRange?: string;
};

/**
 * Registers a `@font-face` rule that, when mounted, is placed in the generated stylesheet.
 * Font-face rules are placed after reset rules and before regular class styles.
 *
 * @param definition - CSS properties for the @font-face rule. Must include `fontFamily` and `src`.
 *
 * @example
 * StyleFontFace({
 *   fontFamily: "'Inter'",
 *   src: "url(https://fonts.gstatic.com/s/inter/v20/...woff2) format('woff2')",
 *   fontWeight: 400,
 *   fontStyle: "normal",
 *   fontDisplay: "swap",
 * });
 * // Generates: @font-face { font-family: 'Inter'; src: url(...) format('woff2'); font-weight: 400; font-style: normal; font-display: swap }
 */
export const StyleFontFace = Marker.builder<[definition: FontFaceDefinition]>({
	id (definition) {
		return `kitsui:font-face-${markerIdCounter++}`;
	},
	build (marker, definition) {
		const properties = Object.entries(definition)
			.filter((entry): entry is [string, StyleValue] => entry[1] !== undefined && entry[1] !== null)
			.map(([propertyName, value]) => `${toCssPropertyName(propertyName)}: ${String(compileStyleValue(value))}`)
			.join("; ");
		const rule = { cssText: `@font-face { ${properties} }` };

		fontFaceRules.push(rule);
		renderStyleSheet();

		return () => {
			Arrays.spliceOut(fontFaceRules, rule);
			renderStyleSheet();
		}
	}
});

function spreadableSelector (selector: string, definition: StyleDefinition): StyleNestedDefinition {
	selector = selector.includes("&") ? selector : `&${selector}`;
	return { [`{${selector}}`]: definition };
}

function spreadableQuery (query: string, definition: StyleDefinition): StyleNestedDefinition
function spreadableQuery (query: string, selector: string, definition: StyleDefinition): StyleNestedDefinition
function spreadableQuery (query: string, selectorOrDefinition: string | StyleDefinition, definition?: StyleDefinition): StyleNestedDefinition {
	definition = typeof selectorOrDefinition === "string" ? definition! : selectorOrDefinition;
	const selector = typeof selectorOrDefinition === "string" ? selectorOrDefinition : "&";
	query = query.startsWith("@") ? query.slice(1) : query;
	return { [`{@${query}} {${selector}}`]: definition };
}

/** Whether `expression` is a parenthesized query; one that isn't is reported, and its query block is left out. */
function checkQueryExpression (expression: string): boolean {
	if (expression.length < 2 || !expression.startsWith("(") || !expression.endsWith(")")) {
		reportUncaught(new Error(`Query expression '${expression}' must start with '(' and end with ')'.`));
		return false;
	}

	return true;
}

function spreadableContainerQuery (containerName: string, query: string, definition: StyleDefinition): StyleNestedDefinition {
	return spreadableQuery(`@container ${containerName} ${query}`, definition);
}

function createStyleContainerFactory<CAPABILITIES extends StyleContainerCapabilities> (capabilities: CAPABILITIES): StyleContainerFactory<CAPABILITIES> {
	const factory = {};
	const descriptors: PropertyDescriptorMap = {
		inlineSize: {
			get: () => createStyleContainerFactory({ ...capabilities, size: "inline-size" }),
		},
		scrollState: {
			get: () => createStyleContainerFactory({ ...capabilities, scrollState: true }),
		},
		size: {
			get: () => createStyleContainerFactory({ ...capabilities, size: "size" }),
		},
		style: {
			get: () => createStyleContainerFactory({ ...capabilities, style: true }),
		},
	};

	if (capabilities.size || capabilities.style === true || capabilities.scrollState === true) {
		descriptors.name = {
			value: (name: string) => createStyleContainer(name, capabilities as StyleContainerOptions),
		};
	}

	Object.defineProperties(factory, descriptors);
	return Object.freeze(factory) as StyleContainerFactory<CAPABILITIES>;
}

function createStyleContainer<const OPTIONS extends StyleContainerOptions> (name: string, options: OPTIONS): StyleContainer<OPTIONS> {
	if (!name.trim() || name !== name.trim() || ["and", "none", "not", "or"].includes(name.toLowerCase())) {
		throw new Error(`Container name '${name}' must be a non-empty CSS custom identifier and cannot be 'none', 'and', 'not', or 'or'.`);
	}

	if (options.size !== undefined && options.size !== "inline-size" && options.size !== "size") {
		reportUncaught(new Error(`Container '${name}' has unsupported size query capability '${options.size}'.`));
		options = { ...options, size: undefined };
	}

	if (!options.size && options.style !== true && options.scrollState !== true) {
		reportUncaught(new Error(`Container '${name}' must support at least one query capability.`));
	}

	const containerTypes = [options.size, options.scrollState === true ? "scroll-state" : undefined]
		.filter((value): value is string => value !== undefined);
	const containerDefinition: Record<string, unknown> = { containerName: name };
	if (containerTypes.length > 0) {
		containerDefinition.containerType = containerTypes.join(" ");
	}

	const methodDefinitions: PropertyDescriptorMap = {};
	if (options.size) {
		methodDefinitions.query = {
			value: (expression: QueryExpression, definition: StyleDefinition): StyleNestedDefinition => {
				return checkQueryExpression(expression) ? spreadableContainerQuery(name, expression, definition) : {};
			},
		};
	}

	if (options.style === true) {
		methodDefinitions.style = {
			value: (expression: QueryExpression, definition: StyleDefinition): StyleNestedDefinition => {
				return checkQueryExpression(expression) ? spreadableContainerQuery(name, `style(${expression})`, definition) : {};
			},
		};
		methodDefinitions.styleProperty = {
			value: (propertyName: StyleContainerPropertyName, value: StyleValue, definition: StyleDefinition): StyleNestedDefinition => {
				return spreadableContainerQuery(name, `style(${toCssPropertyName(propertyName)}: ${compileStyleValue(value)})`, definition);
			},
		};
	}

	if (options.scrollState === true) {
		methodDefinitions.scrollState = {
			value: (expression: QueryExpression, definition: StyleDefinition): StyleNestedDefinition => {
				return checkQueryExpression(expression) ? spreadableContainerQuery(name, `scroll-state(${expression})`, definition) : {};
			},
		};
		for (const feature of ["scrolled", "scrollable", "snapped"] as const) {
			methodDefinitions[feature] = {
				value: (value: string, definition: StyleDefinition): StyleNestedDefinition => {
					return spreadableContainerQuery(name, `scroll-state(${feature}: ${value})`, definition);
				},
			};
		}
		methodDefinitions.stuck = {
			value: (sideOrDefinition: StyleContainerStuckSide | StyleDefinition, definition?: StyleDefinition): StyleNestedDefinition => {
				if (typeof sideOrDefinition === "string") {
					return spreadableContainerQuery(name, `scroll-state(stuck: ${sideOrDefinition})`, definition!);
				}

				return spreadableContainerQuery(name, "scroll-state((stuck: left) or (stuck: right) or (stuck: top) or (stuck: bottom))", sideOrDefinition);
			},
		};
	}

	Object.defineProperties(containerDefinition, methodDefinitions);
	return Object.freeze(containerDefinition) as StyleContainer<OPTIONS>;
}

/**
 * Creates a spreadable descendant element-type selector for use inside a `StyleDefinition`.
 * The returned object has a single key prefixed with `~` that the Style serializer
 * converts into a descendant CSS selector.
 * 
 * @param tagName - An HTML element tag name.
 * @param definition - CSS properties (and further nested selectors) for the descendant.
 * 
 * @example
 * Style.Class("article", {
 *   color: "#ccc",
 *   ...elements("h1", { color: "#fff", fontSize: "22px" }),
 * });
 * // .article { color: #ccc }
 * // .article h1 { color: #fff; font-size: 22px }
 */
export function elements (tagName: keyof HTMLElementTagNameMap, definition: StyleDefinition): StyleNestedDefinition {
	return spreadableSelector(`& ${tagName}`, definition);
};

function state (selector: string) {
	selector = selector.startsWith(":") ? selector : `:${selector}`;
	return function (definition: StyleDefinition): StyleNestedDefinition {
		return spreadableSelector(selector, definition);
	}
}

/**
 * Creates a spreadable pseudo-class selector that matches the first child element.
 * Produces the CSS pseudo-class `:first-child`.
 *
 * @param definition - CSS properties to apply when the element is the first child.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("item", {
 *   margin: "8px 0",
 *   ...whenFirst({ marginTop: "0" }),
 * });
 * // .item { margin: 8px 0 }
 * // .item:first-child { margin-top: 0 }
 */
export const whenFirst = state("first-child");

/**
 * Creates a spreadable pseudo-class selector that matches all elements except the first child.
 * Produces the CSS pseudo-class `:not(:first-child)`.
 *
 * @param definition - CSS properties to apply when the element is not the first child.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("item", {
 *   ...whenNotFirst({ borderTop: "1px solid #333" }),
 * });
 * // .item:not(:first-child) { border-top: 1px solid #333 }
 */
export const whenNotFirst = state("not(:first-child)");

/**
 * Creates a spreadable pseudo-class selector that matches when the element is immediately preceded by a sibling of the same class.
 * Produces the CSS selector `.class + :where(.class)` (same specificity as other spreadable selectors)
 * 
 * @param definition - CSS properties to apply when the element follows a sibling of the same class.
 * @returns A spreadable `StyleDefinition` entry.
 * 
 * @example
 * Style.Class("item", {
 *   margin: "8px 0",
 *  ...whenAfterSelf({ marginTop: "0" }),
 * });
 * // .item { margin: 8px 0 }
 * // .item + :where(.item) { margin-top: 0 }
 */
export const whenAfterSelf = function (definition: StyleDefinition): StyleNestedDefinition {
	return spreadableSelector("& + :where(&)", definition);
}

/**
 * Creates a spreadable pseudo-class selector that matches the last child element.
 * Produces the CSS pseudo-class `:last-child`.
 *
 * @param definition - CSS properties to apply when the element is the last child.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("item", {
 *   ...whenLast({ marginBottom: "0" }),
 * });
 * // .item:last-child { margin-bottom: 0 }
 */
export const whenLast = state("last-child");

/**
 * Creates a spreadable pseudo-class selector that matches all elements except the last child.
 * Produces the CSS pseudo-class `:not(:last-child)`.
 *
 * @param definition - CSS properties to apply when the element is not the last child.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("item", {
 *   ...whenNotLast({ borderBottom: "1px solid #333" }),
 * });
 * // .item:not(:last-child) { border-bottom: 1px solid #333 }
 */
export const whenNotLast = state("not(:last-child)");

/**
 * Creates a spreadable pseudo-class selector that matches elements that are neither the
 * first nor last child.
 * Produces the CSS pseudo-class `:not(:first-child, :last-child)`.
 *
 * @param definition - CSS properties to apply when the element is a middle child.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("item", {
 *   ...whenMiddle({ opacity: "0.8" }),
 * });
 * // .item:not(:first-child, :last-child) { opacity: 0.8 }
 */
export const whenMiddle = state("not(:first-child, :last-child)");

/**
 * Creates a spreadable pseudo-class selector that matches elements with no children.
 * Produces the CSS pseudo-class `:empty`.
 *
 * @param definition - CSS properties to apply when the element is empty.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("slot", {
 *   ...whenEmpty({ display: "none" }),
 * });
 * // .slot:empty { display: none }
 */
export const whenEmpty = state("empty");

/**
 * Creates a spreadable pseudo-class selector that matches elements with at least one child.
 * Produces the CSS pseudo-class `:not(:empty)`.
 *
 * @param definition - CSS properties to apply when the element has children.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("slot", {
 *   ...whenFull({ padding: "12px" }),
 * });
 * // .slot:not(:empty) { padding: 12px }
 */
export const whenFull = state("not(:empty)");

/**
 * Creates a spreadable pseudo-class selector that matches odd-numbered children.
 * Produces the CSS pseudo-class `:nth-child(odd)`.
 *
 * @param definition - CSS properties to apply to odd-numbered children.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("row", {
 *   ...whenOdd({ background: "#111" }),
 * });
 * // .row:nth-child(odd) { background: #111 }
 */
export const whenOdd = state("nth-child(odd)");

/**
 * Creates a spreadable pseudo-class selector that matches even-numbered children.
 * Produces the CSS pseudo-class `:nth-child(even)`.
 *
 * @param definition - CSS properties to apply to even-numbered children.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("row", {
 *   ...whenEven({ background: "#0a0a0a" }),
 * });
 * // .row:nth-child(even) { background: #0a0a0a }
 */
export const whenEven = state("nth-child(even)");

/**
 * Creates a spreadable pseudo-class selector that matches when the element or any
 * descendant is hovered.
 * Produces the CSS pseudo-class `:hover`.
 *
 * @param definition - CSS properties to apply on hover.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("button", {
 *   background: "#222",
 *   ...whenHover({ background: "#333" }),
 * });
 * // .button { background: #222 }
 * // .button:hover { background: #333 }
 */
export const whenHover = state("hover");

/**
 * Creates a spreadable pseudo-class selector that matches only when the element itself
 * is hovered, excluding cases where only a descendant is hovered.
 * Produces `:hover:not(:has(:hover))`.
 *
 * @param definition - CSS properties to apply when the element itself is hovered.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("card", {
 *   ...whenHoverSelf({ outline: "1px solid #a3e635" }),
 * });
 * // .card:hover:not(:has(:hover)) { outline: 1px solid #a3e635 }
 */
export const whenHoverSelf = state("hover:not(:has(:hover))");

/**
 * Creates a spreadable pseudo-class selector that matches when the element or any
 * descendant is in an active (pressed) state.
 * Produces the CSS pseudo-class `:active`.
 *
 * @param definition - CSS properties to apply during activation.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("button", {
 *   ...whenActive({ transform: "scale(0.98)" }),
 * });
 * // .button:active { transform: scale(0.98) }
 */
export const whenActive = state("active");

/**
 * Creates a spreadable pseudo-class selector that matches only when the element itself
 * is active, excluding cases where only a descendant is active.
 * Produces `:active:not(:has(:active))`.
 *
 * @param definition - CSS properties to apply when the element itself is active.
 * @returns A spreadable `StyleDefinition` entry.
 */
export const whenActiveSelf = state("active:not(:has(:active))");

/**
 * Creates a spreadable pseudo-class selector that matches disabled form controls.
 * Produces the CSS pseudo-class `:disabled`.
 *
 * @param definition - CSS properties to apply while the element is disabled.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("button", {
 *   ...whenDisabled({ opacity: "0.4" }),
 * });
 * // .button:disabled { opacity: 0.4 }
 */
export const whenDisabled = state("disabled");

/**
 * Creates a spreadable pseudo-class selector that matches when the element contains
 * a keyboard-focused (`:focus-visible`) descendant.
 * Produces `:has(:focus-visible)`.
 *
 * @param definition - CSS properties to apply when a descendant has keyboard focus.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("form-group", {
 *   ...whenFocus({ borderColor: "#a3e635" }),
 * });
 * // .form-group:has(:focus-visible) { border-color: #a3e635 }
 */
export const whenFocus = state("has(:focus-visible)");

/**
 * Creates a spreadable pseudo-class selector that matches only when the element itself
 * has keyboard focus, excluding cases where only a descendant has focus.
 * Produces `:focus-visible:not(:has(:focus-visible))`.
 *
 * @param definition - CSS properties to apply when the element itself has keyboard focus.
 * @returns A spreadable `StyleDefinition` entry.
 */
export const whenFocusSelf = state("focus-visible:not(:has(:focus-visible))");

/**
 * Creates a spreadable pseudo-class selector that matches when the element contains
 * any focused descendant (including programmatic focus via `:focus`).
 * Produces `:has(:focus)`.
 *
 * @param definition - CSS properties to apply when a descendant has any focus.
 * @returns A spreadable `StyleDefinition` entry.
 */
export const whenFocusAny = state("has(:focus)");

/**
 * Creates a spreadable pseudo-class selector that matches only when the element itself
 * has focus (any type), excluding cases where only a descendant has focus.
 * Produces `:focus:not(:has(:focus))`.
 *
 * @param definition - CSS properties to apply when the element itself has focus.
 * @returns A spreadable `StyleDefinition` entry.
 */
export const whenFocusAnySelf = state("focus:not(:has(:focus))");

function pseudo (name: string) {
	const selector  = name.startsWith("::") ? name : `::${name}`;
	return function (definition: StyleDefinition): StyleNestedDefinition {
		return spreadableSelector(selector, definition);
	}
}

/**
 * Creates a spreadable `::before` pseudo-element selector for use inside a `StyleDefinition`.
 * Produces the CSS pseudo-element `::before`.
 *
 * @param definition - CSS properties for the `::before` pseudo-element.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("divider", {
 *   ...pseudoBefore({ content: "''", display: "block", height: "1px", background: "#333" }),
 * });
 * // .divider::before { background: #333; content: ''; display: block; height: 1px }
 */
export const pseudoBefore = pseudo("before");

/**
 * Creates a spreadable `::after` pseudo-element selector for use inside a `StyleDefinition`.
 * Produces the CSS pseudo-element `::after`.
 *
 * @param definition - CSS properties for the `::after` pseudo-element.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("badge", {
 *   ...pseudoAfter({ content: "''", position: "absolute", inset: "0", borderRadius: "inherit" }),
 * });
 * // .badge::after { border-radius: inherit; content: ''; inset: 0; position: absolute }
 */
export const pseudoAfter = pseudo("after");

/**
 * Creates a spreadable `@media` wrapper for a parenthesized media-feature expression.
 * The expression may contain compound `and`/`or` conditions as long as its first and
 * last characters are parentheses.
 *
 * @param expression - A parenthesized media-feature expression.
 * @param definition - CSS properties and nested selectors to apply when it matches.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("page", {
 *   padding: "24px",
 *   ...mediaQuery("(width <= 60rem)", { padding: "12px" }),
 * });
 * // @media (width <= 60rem) {
 * // .page { padding: 12px }
 * // }
 */
export function mediaQuery (expression: QueryExpression, definition: StyleDefinition): StyleNestedDefinition {
	return checkQueryExpression(expression) ? spreadableQuery(`@media ${expression}`, definition) : {};
}

/**
 * Creates a spreadable `@media (prefers-color-scheme: light)` wrapper
 * for use inside a `StyleDefinition`. The enclosed properties only apply
 * when the user's operating system or browser is set to a light color scheme.
 *
 * @param definition - CSS properties to apply under the light color scheme.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("card", {
 *   background: "#1a1a1a",
 *   color: "#e4e4e4",
 *   ...lightScheme({ background: "#f5f5f5", color: "#1a1a1a" }),
 * });
 * // .card { background: #1a1a1a; color: #e4e4e4 }
 * // @media (prefers-color-scheme: light) {
 * // .card { background: #f5f5f5; color: #1a1a1a }
 * // }
 */
export function lightScheme (definition: StyleDefinition): StyleNestedDefinition {
	return mediaQuery("(prefers-color-scheme: light)", definition);
}

/**
 * Creates a spreadable `@media (prefers-color-scheme: dark)` wrapper
 * for use inside a `StyleDefinition`. The enclosed properties only apply
 * when the user's operating system or browser is set to a dark color scheme.
 *
 * @param definition - CSS properties to apply under the dark color scheme.
 * @returns A spreadable `StyleDefinition` entry.
 *
 * @example
 * Style.Class("card", {
 *   background: "#f5f5f5",
 *   color: "#1a1a1a",
 *   ...darkScheme({ background: "#1a1a1a", color: "#e4e4e4" }),
 * });
 * // .card { background: #f5f5f5; color: #1a1a1a }
 * // @media (prefers-color-scheme: dark) {
 * // .card { background: #1a1a1a; color: #e4e4e4 }
 * // }
 */
export function darkScheme (definition: StyleDefinition): StyleNestedDefinition {
	return mediaQuery("(prefers-color-scheme: dark)", definition);
}

/**
 * Creates a spreadable pseudo-class selector that matches when the element is in an open state,
 * such as a `<details>` element that is toggled open.
 * Produces the CSS pseudo-class `:open`.
 * 
 * @param definition - CSS properties to apply when the element is open.
 * @returns A spreadable `StyleDefinition` entry.
 * 
 * @example
 * Style.Class("details", {
 *   ...whenOpen({ borderColor: "#a3e635" }),
 * });
 * // .details:open { border-color: #a3e635 }
 */
export function whenOpen (definition: StyleDefinition): StyleNestedDefinition {
	return spreadableSelector(":open", definition);
}

/**
 * Creates a spreadable pseudo-class selector that matches when the element is in a closed state,
 * such as a `<details>` element that is toggled closed.
 * Produces the CSS pseudo-class `:not(:open)`.
 * 
 * @param definition - CSS properties to apply when the element is closed.
 * @returns A spreadable `StyleDefinition` entry.
 * 
 * @example
 * Style.Class("details", {
 *   ...whenClosed({ borderColor: "#e4e4e4" }),
 * });
 * // .details:not(:open) { border-color: #e4e4e4 }
 */
export function whenClosed (definition: StyleDefinition): StyleNestedDefinition {
	return spreadableSelector(":not(:open)", definition);
}

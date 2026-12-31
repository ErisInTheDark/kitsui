declare module "@inthedark/kitsui" {
export type AriaRole = "alert" | "alertdialog" | "application" | "article" | "banner" | "blockquote" | "button" | "caption" | "cell" | "checkbox" | "code" | "columnheader" | "combobox" | "complementary" | "contentinfo" | "definition" | "deletion" | "dialog" | "directory" | "document" | "emphasis" | "feed" | "figure" | "form" | "generic" | "grid" | "gridcell" | "group" | "heading" | "img" | "insertion" | "link" | "list" | "listbox" | "listitem" | "log" | "main" | "marquee" | "math" | "menu" | "menubar" | "menuitem" | "menuitemcheckbox" | "menuitemradio" | "meter" | "navigation" | "none" | "note" | "option" | "paragraph" | "presentation" | "progressbar" | "radio" | "radiogroup" | "region" | "row" | "rowgroup" | "rowheader" | "scrollbar" | "search" | "searchbox" | "separator" | "slider" | "spinbutton" | "status" | "strong" | "subscript" | "superscript" | "switch" | "tab" | "table" | "tablist" | "tabpanel" | "term" | "textbox" | "time" | "timer" | "toolbar" | "tooltip" | "tree" | "treegrid" | "treeitem";

export type AriaText = string | null | undefined;

export type AriaTextInput = AriaText | State.Readonly<string | null>;

export type AriaRoleInput = AriaRole | null | undefined | State.Readonly<AriaRole | null>;

export type AriaBooleanInput = boolean | null | undefined | State.Readonly<boolean | null>;

export type AriaBooleanMixed = boolean | "mixed" | null | undefined;

export type AriaBooleanMixedInput = AriaBooleanMixed | State.Readonly<boolean | "mixed" | null>;

export type AriaCurrent = boolean | "page" | "step" | "location" | "date" | "time" | null | undefined;

export type AriaCurrentInput = AriaCurrent | State.Readonly<boolean | "page" | "step" | "location" | "date" | "time" | null>;

export type AriaLive = "off" | "polite" | "assertive" | null | undefined;

export type AriaLiveInput = AriaLive | State.Readonly<"off" | "polite" | "assertive" | null>;

export type AriaReference = string | HTMLElement | {
    readonly element: HTMLElement;
} | Falsy;

export type AriaReferenceSelection = AriaReference | Iterable<AriaReference>;

export type AriaReferenceInput = AriaReferenceSelection | State.Readonly<AriaReferenceSelection>;

export class AriaManipulator<OWNER extends Owner> {
    private readonly owner;
    private readonly attribute;
    constructor(owner: OWNER, attribute: AttributeManipulator<OWNER>);
    /**
     * Set the ARIA role.
     * @param value The role value or reactive State.
     */
    role(value: AriaRoleInput): OWNER;
    /**
     * Set the ARIA label.
     * @param value The label text or reactive State.
     */
    label(value: AriaTextInput): OWNER;
    /**
     * Set the ARIA description.
     * @param value The description text or reactive State.
     */
    description(value: AriaTextInput): OWNER;
    /**
     * Set the ARIA role description.
     * @param value The role description text or reactive State.
     */
    roleDescription(value: AriaTextInput): OWNER;
    /**
     * Set aria-labelledby: elements that label this element.
     * @param value Element reference(s) or reactive State.
     */
    labelledBy(value: AriaReferenceInput): OWNER;
    /**
     * Set aria-describedby: elements that describe this element.
     * @param value Element reference(s) or reactive State.
     */
    describedBy(value: AriaReferenceInput): OWNER;
    /**
     * Set aria-controls: elements controlled by this element.
     * @param value Element reference(s) or reactive State.
     */
    controls(value: AriaReferenceInput): OWNER;
    /**
     * Set aria-details: elements that provide details for this element.
     * @param value Element reference(s) or reactive State.
     */
    details(value: AriaReferenceInput): OWNER;
    /**
     * Set aria-owns: elements owned by this element.
     * @param value Element reference(s) or reactive State.
     */
    owns(value: AriaReferenceInput): OWNER;
    /**
     * Set aria-flowto: elements that follow this element.
     * @param value Element reference(s) or reactive State.
     */
    flowTo(value: AriaReferenceInput): OWNER;
    /**
     * Set aria-hidden: whether this element is hidden from assistive technology.
     * @param value The boolean value or reactive State.
     */
    hidden(value: AriaBooleanInput): OWNER;
    /**
     * Set aria-disabled: whether this element is disabled.
     * @param value The boolean value or reactive State.
     */
    disabled(value: AriaBooleanInput): OWNER;
    /**
     * Set aria-expanded: whether this element is expanded.
     * @param value The boolean value or reactive State.
     */
    expanded(value: AriaBooleanInput): OWNER;
    /**
     * Set aria-busy: whether this element is busy/loading.
     * @param value The boolean value or reactive State.
     */
    busy(value: AriaBooleanInput): OWNER;
    /**
     * Set aria-selected: whether this element is selected.
     * @param value The boolean value or reactive State.
     */
    selected(value: AriaBooleanInput): OWNER;
    /**
     * Set aria-checked: whether this element is checked (true, false, or "mixed").
     * @param value The boolean/mixed value or reactive State.
     */
    checked(value: AriaBooleanMixedInput): OWNER;
    /**
     * Set aria-pressed: whether this element is pressed (true, false, or "mixed").
     * @param value The boolean/mixed value or reactive State.
     */
    pressed(value: AriaBooleanMixedInput): OWNER;
    /**
     * Set aria-current: mark this element or one of its descendants as the current page/step/location.
     * @param value The current value (true, false, or a location type) or reactive State.
     */
    current(value: AriaCurrentInput): OWNER;
    /**
     * Set aria-live: announce dynamic content updates (off, polite, or assertive).
     * @param value The politeness level or reactive State.
     */
    live(value: AriaLiveInput): OWNER;
    private set;
    /** Checked before resolving, so a disposed owner never gets a mapped reference state. */
    private setReference;
}

export type AttributeNameSelection = string | Falsy | Iterable<string | Falsy>;

type ReactiveAttributeNameSelection = Exclude<AttributeNameSelection, undefined>;

export type AttributeValue = string | number | bigint | boolean;

export type AttributeValueSelection = AttributeValue | null | undefined;

type ReactiveAttributeValueSelection = Exclude<AttributeValueSelection, undefined>;

export type AttributeNameInput = AttributeNameSelection | State.Readonly<ReactiveAttributeNameSelection>;

export type AttributeValueInput = AttributeValueSelection | State.Readonly<ReactiveAttributeValueSelection>;

export interface AttributeEntry {
    name: AttributeNameInput;
    value: AttributeValueInput;
}

export class AttributeManipulator<OWNER extends Owner> {
    private readonly owner;
    private readonly element;
    private readonly determiners;
    /**
     * @param owner The owner managing this manipulator's cleanup.
     * @param element The DOM element whose attributes are managed.
     */
    constructor(owner: OWNER, element: HTMLElement);
    /**
     * Adds valueless attributes to the element. Multiple names can be passed as separate arguments or as an iterable.
     * @param attributes Attribute names to add.
     * @returns The owner of this manipulator.
     */
    add(...attributes: AttributeNameInput[]): OWNER;
    /**
     * Sets attribute values using either a (name, value) pair or entries with name and value.
     * Values or names can be subscribable sources that update automatically.
     * @param name - Attribute name or source.
     * @param value - Attribute value or source.
     * @returns The owner of this manipulator.
     */
    set(name: AttributeNameInput, value: AttributeValueInput): OWNER;
    /**
     * Sets attribute values using entries with name and value pairs.
     * Values or names can be subscribable sources that update automatically.
     * @param entries - Objects with `name` and `value` properties.
     * @returns The owner of this manipulator.
     */
    set(...entries: AttributeEntry[]): OWNER;
    /**
     * Removes attributes from the element. Multiple names can be passed as separate arguments or as an iterable.
     * @param attributes Attribute names to remove.
     * @returns The owner of this manipulator.
     */
    remove(...attributes: AttributeNameInput[]): OWNER;
    /**
     * Toggles valueless attributes on the element based on a boolean.
     * @param attribute Attribute name or names to toggle.
     * @param enabled Whether the attributes should be present.
     * @returns The owner of this manipulator.
     */
    toggle(attribute: AttributeNameInput, enabled: boolean): OWNER;
    /**
     * Binds valueless attributes to a boolean state, adding/removing them based on state value.
     * @param state A subscribable boolean state.
     * @param attributes Attribute names to bind.
     * @returns The owner of this manipulator.
     */
    bind(state: State.Readonly<boolean>, ...attributes: AttributeNameInput[]): OWNER;
    /**
     * Binds attribute entries to a boolean state, setting/removing them based on state value.
     * When state is true, attributes are set; when false, they are removed.
     * @param state A subscribable boolean state.
     * @param entries Objects with `name` and `value` properties.
     * @returns The owner of this manipulator.
     */
    bind(state: State.Readonly<boolean>, ...entries: AttributeEntry[]): OWNER;
    private rejectDisposed;
    private resolveSetEntries;
    /** Applies attributes whose names and value never change. Skips the reactive selection machinery entirely. */
    private installStaticAttributes;
    private installAttributePresence;
    private installAttributeValue;
    private installAttributeSelection;
}

export type Falsy = false | 0 | 0n | "" | null | undefined;

export type StyleSelection = Style.Class | Falsy | Iterable<Style.Class | Falsy>;

export type StyleInput = Style.Class | Falsy | State.Readonly<StyleSelection>;

export class ClassManipulator<OWNER extends Owner> {
    private readonly owner;
    private readonly element;
    private readonly determiners;
    private animatingClassNames;
    private animatingStates;
    private anyAnimatingState;
    /**
     * @param owner The owner managing this manipulator's lifecycle.
     * @param element The HTML element to manipulate.
     */
    constructor(owner: OWNER, element: HTMLElement);
    /**
     * Adds one or more styles to the element. Each style replaces any prior determiner
     * for that class. Falsy values and values in iterables are ignored.
     *
     * @param classes Static or reactive styles to add. Accepts individual styles,
     * falsy values for conditional logic, or reactive style sources (States).
     * @returns The owner of this manipulator.
     *
     * @example
     * // Static
     * component.class.add(primaryStyle);
     *
     * // Conditional
     * component.class.add(isPrimary ? primaryStyle : null);
     *
     * // Reactive
     * const selection = State(component, null);
     * component.class.add(selection);
     */
    add(...classes: StyleInput[]): OWNER;
    /**
     * Removes one or more styles from the element. Each style replaces any prior determiner
     * for that class. Falsy values and values in iterables are ignored.
     *
     * @param classes Static or reactive styles to remove. Accepts individual styles,
     * falsy values for conditional logic, or reactive style sources (States).
     * @returns The owner of this manipulator.
     */
    remove(...classes: StyleInput[]): OWNER;
    /**
     * Binds one or more styles to a boolean State. The classes are added when the
     * state value is true, and removed when false. Each style replaces any prior
     * determiner for that class. Falsy values are ignored.
     *
     * @param state A boolean State controlling the visibility of the classes.
     * @param classes Styles to bind to the state. Accepts individual styles, falsy
     * values, or reactive style sources.
     * @returns The owner of this manipulator.
     *
     * @example
     * const isActive = State(component, false);
     * component.class.bind(isActive, activeStyle);
     * // activeStyle is present iff isActive.value is true
     */
    bind(state: State.Readonly<boolean>, ...classes: StyleInput[]): OWNER;
    /**
     * Adds one or more styles under the ownership of another Owner. The styles are
     * automatically removed when that owner is cleaned up. Falsy values and values
     * in iterables are ignored.
     *
     * @param owner The external owner managing the lifetime of these class additions.
     * @param classes Static or reactive styles to add.
     * @returns The owner of this manipulator.
     *
     * @example
     * const externalOwner = ComponentOwner(); // some lifecycle manager
     * component.class.addFrom(externalOwner, externalStyle);
     * // externalStyle is removed when externalOwner is cleaned up
     */
    addFrom(owner: Owner, ...classes: StyleInput[]): OWNER;
    /**
     * Plays a style's CSS animations each time a trigger fires, or once now when no triggers are given. The class is added to start them,
     * and removed once none of them still play, so their length comes from the CSS. Firing again mid-animation replays them from the start
     * without removing the class. When nothing plays after adding it, such as on a hidden element or under `animation: none`, the class is
     * removed again at once.
     *
     * Like `add`, `remove` and `bind`, this becomes the class's determiner, and a later one replaces it, detaching its triggers.
     * Calling `animate` again while it is the class's determiner keeps it: given triggers are added, and without triggers it plays now.
     *
     * @param style A style whose definition plays at least one {@link StyleAnimation}.
     * @param triggers What plays it: an event from `when`, a state change from `state.when(filter)`, `state.whenTruthy` or
     * `state.whenFalsy`, a state on any change, an owner disposing or a promise settling.
     * @returns The owner of this manipulator.
     *
     * @example
     * bar.class.animate(shakeStyle, health.when((next, previous) => next < previous));
     * bar.class.animate(shakeStyle); // play once now, keeping the trigger above
     */
    animate(style: Style.Animated, ...triggers: Emitter.Trigger[]): OWNER;
    /**
     * Declares the style this element plays as it leaves: when a state takes the component out (a `place` or `*When` placement
     * turning empty or false, a selection state moving off it, a breakdown omitting it), the style's animations play where it sits,
     * and the removal follows once they end. The state bringing it back meanwhile cancels the exit. Commands such as `remove`, owner
     * disposal and `clear` stay immediate, as does any removal while detached or with nothing playing.
     * @param style The exit style, or null to clear the declaration. A running exit keeps its style; the next one uses this.
     * @returns The owner of this manipulator.
     *
     * @example
     * box.class.exit(fadeOutStyle).place(owner, Place => shownPlace);
     */
    exit(style: Style.Animated | null): OWNER;
    /**
     * Whether `animate` is playing a style on this element, or any style when none is given: true from the class going on with an
     * animation playing until it comes off, and through replays. Classes applied by `add` or `bind` do not count.
     * @param style The animated style to follow, or nothing to follow every `animate` on this element.
     * @returns The same readonly state on every call for the same style.
     */
    $animating(style?: Style.Class): State.Readonly<boolean>;
    private rejectDisposed;
    private installAnimation;
    private animatingState;
    private setAnimating;
    private installAddInput;
    /** Statically adds or removes a class, reusing the existing determiner when it already statically decides the same thing. */
    private installStaticPresence;
    private installRemoveInput;
    private installStateDrivenStyles;
}

export type ComponentChild = Component | Node | string | Falsy;

export type ComponentChildren = ComponentChild | Iterable<ComponentChild> | ComponentSelectionState | Collection<Component | Falsy>;

export type ComponentRender<TValue, TComponent extends Component = Component> = (value: TValue, component: TComponent) => void;

export type ComponentSource = Component | keyof HTMLElementTagNameMap | HTMLElement;

export type ComponentFromSource<SOURCE extends ComponentSource> = SOURCE extends Component ? SOURCE : SOURCE extends keyof HTMLElementTagNameMap ? HTMLElementTagNameMap[SOURCE] extends infer ELEMENT extends HTMLElement ? Component<ELEMENT> : Component<HTMLElement> : SOURCE extends HTMLElement ? Component<SOURCE> : never;

export type ComponentBuilderFunction<PARAMS extends readonly unknown[] = unknown[], RESULT extends Component = Component, HOST extends Component | void = Component | void> = (this: HOST, ...params: PARAMS) => RESULT;

export type ComponentExtensionFactory<TComponent extends Component, TExtensions extends object> = (component: TComponent & TExtensions) => TExtensions & ThisType<TComponent & TExtensions>;

export type InsertWhere = "before" | "after";

export type ComponentSelection = Component | Falsy | Iterable<Component | Falsy>;

export interface ComponentSelectionState {
    readonly value: ComponentSelection;
    subscribe(owner: Owner, listener: (value: ComponentSelection) => void): CleanupFunction;
}

interface ComponentExtensions {
}

interface ComponentStaticExtensions {
}

type ExtendableComponentClass = ComponentConstructor & ComponentStaticExtensions;

type ComponentConstructor = {
    /**
     * @returns A new component that wraps a <span> element.
     */
    (): Component<HTMLSpanElement>;
    /**
     * @param tagName - An HTML tag name (creates new element).
     * @returns A new component that wraps a DOM element.
     */
    <NAME extends keyof HTMLElementTagNameMap>(tagName: NAME): Component<HTMLElementTagNameMap[NAME]>;
    /**
     * @param element - An existing HTMLElement to wrap.
     * @returns A new component that wraps a DOM element. An element that already has a component returns that component, reported as uncaught.
     */
    <ELEMENT extends HTMLElement>(element: ELEMENT): Component<ELEMENT>;
    /**
     * @param source - A Component to return, an HTML tag name to create, or an HTMLElement to wrap.
     * @param builder - Function identity that marks the component as having been built by that function.
     * @returns A marked component resolved from the source.
     */
    <SOURCE extends ComponentSource>(source: SOURCE, builder: Function): ComponentFromSource<SOURCE>;
    new (): Component<HTMLSpanElement>;
    /**
     * @param tagName - An HTML tag name (creates new element).
     * @returns A new component that wraps a DOM element.
     */
    new <NAME extends keyof HTMLElementTagNameMap>(tagName: NAME): Component<HTMLElementTagNameMap[NAME]>;
    /**
     * @param element - An existing HTMLElement to wrap.
     * @returns A new component that wraps a DOM element. An element that already has a component returns that component, reported as uncaught.
     */
    new <ELEMENT extends HTMLElement>(element: ELEMENT): Component<ELEMENT>;
    /**
     * @param source - A Component to return, an HTML tag name to create, or an HTMLElement to wrap.
     * @param builder - Function identity that marks the component as having been built by that function.
     * @returns A marked component resolved from the source. An element that already has a component returns that component, reported as uncaught.
     */
    new <SOURCE extends ComponentSource>(source: SOURCE, builder: Function): ComponentFromSource<SOURCE>;
    prototype: Component;
    /**
     * Selects the first element in the document matching the CSS selector and wraps it in a component (or returns the existing).
     * @param selector - A CSS selector string to match the element.
     * @returns A component wrapping the matched element, or null if no element is found.
     */
    query(selector: string): Component | null;
    /**
     * Returns a component wrapping an element created from the provided HTML string.
     * @param html - A string of HTML to parse and create an element from. Should contain a single root element.
     * @returns A component wrapping the created element. HTML with no root element is reported and gives an empty `span`; with several
     * roots, the first is used, reported.
     */
    fromHTML(html: string): Component;
    /**
     * Returns the extendable Component class for adding custom methods to all component instances.
     * Used to define custom extensions that should be available on every component.
     * @returns The Component class prototype that can be extended.
     * @example
     * declare module "kitsui/Component" {
     *   interface ComponentExtensions {
     *     custom (): string;
     *   }
     * }
     * const ComponentClass = Component.extend();
     * ComponentClass.prototype.custom = function() { return "custom"; };
     */
    extend(): ExtendableComponentClass;
};

type ComponentOwnerResolver = (component: Component) => Owner | null;

function registerComponentOwnerResolver(resolver: ComponentOwnerResolver): CleanupFunction;

class ComponentClass<ELEMENT extends HTMLElement> extends Owner {
    /**
     * The underlying DOM element managed by this component.
     */
    readonly element: ELEMENT;
    private readonly domTreeRegistration;
    private readonly structuralCleanups;
    private mounted;
    private retainedResolverOwner;
    private releaseRetainedResolverOwner;
    /** Fields, as most components use these; rarer manipulators memoize as lazy own properties instead. */
    private classManipulator;
    private ownerManipulator;
    constructor(tagNameOrElement: string | HTMLElement);
    /**
     * Lazily creates and memoizes a ClassManipulator for adding/removing CSS classes.
     */
    get class(): ClassManipulator<this>;
    /**
     * Lazily creates and memoizes an AttributeManipulator for managing element attributes.
     */
    get attribute(): AttributeManipulator<this>;
    /**
     * Lazily creates and memoizes a StyleManipulator for managing inline styles.
     */
    get style(): StyleManipulator<this>;
    /**
     * Lazily creates and memoizes an AriaManipulator for managing ARIA attributes.
     */
    get aria(): AriaManipulator<this>;
    /**
     * Lazily creates and memoizes an OwnerManipulator for managing explicit owners.
     */
    get owner(): OwnerManipulator<this>;
    /**
     * Lazily creates and memoizes a TextManipulator for managing text content.
     */
    get text(): TextManipulator<this>;
    /**
     * Lazily creates and memoizes an EventManipulator for managing host event listeners.
     */
    get event(): EventManipulator<this>;
    /**
     * Appends children to this component's element.
     * Strings are converted to text nodes. Falsy values are ignored.
     * Components are owned by this component and removed when this component is removed.
     * @param children - Nodes, components, strings, iterables, or ComponentSelectionState.
     * @returns This component for chaining.
     */
    append(...children: ComponentChildren[]): this;
    /**
     * Prepends children to this component's element, before existing content.
     * Strings are converted to text nodes. Falsy values are ignored.
     * Components are owned by this component and removed when this component is removed.
     * @param children - Nodes, components, strings, iterables, or ComponentSelectionState.
     * @returns This component for chaining.
     */
    prepend(...children: ComponentChildren[]): this;
    /**
     * Inserts children before or after this component (relative to its parent).
     * Strings are converted to text nodes. Falsy values are filtered out. Useful for inserting siblings.
     * @param where - "before" to insert before this component, or "after" to insert after.
     * @param nodes - One or more nodes, strings, iterables, or ComponentSelectionState to insert.
     * A component without a parent node inserts nothing, reporting it as uncaught.
     * @returns This component for chaining.
     */
    insert(where: InsertWhere, ...nodes: ComponentChildren[]): this;
    /**
     * Appends children conditionally based on state.
     * When the state becomes true, children are inserted. When false, they are parked in storage and placeholders remain in-flow.
     * @param state - A State<boolean> that controls visibility.
     * @param nodes - Nodes or iterables of nodes to append conditionally.
     * @returns This component for chaining.
     */
    appendWhen(state: State.Readonly<boolean>, ...nodes: ComponentChildren[]): this;
    /**
     * Prepends children conditionally based on state.
     * When the state becomes true, children are inserted before the current first child.
     * @param state - A State<boolean> that controls visibility.
     * @param nodes - Nodes or iterables of nodes to prepend conditionally.
     * @returns This component for chaining.
     */
    prependWhen(state: State.Readonly<boolean>, ...nodes: ComponentChildren[]): this;
    /**
     * Inserts children conditionally before or after this component, based on state.
     * When the state becomes true, children are inserted. When false, they're stored but stay in the DOM as a placeholder.
     * @param state - A State<boolean> that controls visibility.
     * @param where - "before" to insert before this component, or "after" to insert after.
     * @param nodes - Nodes or iterables of nodes to insert conditionally.
     * @returns This component for chaining.
     */
    insertWhen(state: State.Readonly<boolean>, where: InsertWhere, ...nodes: ComponentChildren[]): this;
    private attachConditionalSelectionState;
    /**
     * Clears all child nodes from this component.
     * @returns This component for chaining.
     */
    clear(): this;
    /**
     * Runs a setup callback against this component, or subscribes a render function to a state.
     * The stateful form invokes the render immediately with the current value, then again each time the state changes.
     * @param setup A setup callback that can perform additional fluent configuration.
     * @returns This component for chaining.
     */
    use<PARAMS extends any[]>(setup: (component: this, ...params: PARAMS) => unknown, ...params: PARAMS): this;
    /**
     * Subscribes this component to state changes and re-renders when the state updates.
     * The render function is called immediately with the current state value, then again each time the state changes.
     * The subscription is automatically cleaned up when this component is removed.
     * @typeParam TValue - The type of state value being rendered.
     * @param state - The state to subscribe to.
     * @param render - Function called with the state value and this component, for each update.
     * @returns This component for chaining.
     */
    use<TValue>(state: State.Readonly<TValue>, render: ComponentRender<TValue, this>): this;
    /**
     * Assigns instance-specific members onto this component and returns the same narrowed component.
     * The extension factory receives this component typed as the final intersection.
     * A disposed component still runs the factory, reporting it as uncaught, so the members its callers expect exist.
     * @param extensions Builds the object members to assign onto this component.
     * @returns This component narrowed with the assigned extension members.
     */
    extend<TExtensions extends object>(extensions: ComponentExtensionFactory<this, TExtensions>): this & TExtensions;
    /**
     * Removes this component from the DOM and disposes its resources.
     * Owned child components are also removed.
     * Modifying the component after removal does nothing, reporting it as uncaught.
     */
    remove(): void;
    /** @internal Dispatches the Mount event if this component has never been mounted. */
    dispatchMount(): void;
    protected beforeDispose(): void;
    protected afterDispose(): void;
    private rejectDisposed;
    private clearOrphanCheck;
    private refreshOrphanCheck;
    private refreshPlacementOwner;
    private releaseShadowPlacementOwner;
    /** @internal Explicit owners, without creating an owner manipulator just to find it empty. */
    explicitOwners(): Owner[];
    private bindRetainedResolverOwner;
    private disposeIfUnmanagedAfterPlacementCleanup;
    private isManaged;
    /** @returns The node to place for `child`, or null for a falsy value or disposed component, which is skipped and reported. */
    private resolveNode;
    private expandChildren;
    private expandConditionalChildren;
    private processPreparedChildren;
    private prepareComponentChildren;
    private disposePreparedChild;
    private trackStructuralCleanup;
    private releaseStructuralCleanups;
    private attachConditionalNode;
    private attachStatefulChildren;
    private resolveComponentSelection;
}

interface ComponentClass<ELEMENT extends HTMLElement> extends ComponentExtensions {
}

export type Component<ELEMENT extends HTMLElement = HTMLElement> = ComponentClass<ELEMENT>;

export namespace Component {
    type EventMap<TEvents extends {
        readonly [K in keyof TEvents]: Event;
    }> = ComponentHTMLElementEventMap & TEvents;
    interface WithEvents<TEvents extends {
        readonly [K in keyof TEvents]: Event;
    }> extends Component {
        readonly event: EventManipulator<this, "component", EventMap<TEvents>>;
    }
}

export const Component: ComponentConstructor & ComponentStaticExtensions;

const heldBy: unique symbol;

interface Holder<T extends {} | null> {
    /** Holds `value`: a State as-is, or a plain value as a new State owned by the component. To change held data, hold your own State. */
    (this: Component, value: T | State.Readonly<T>): Holder.Marked<Holder<T>>;
    /** The State held for a component this holder marked. */
    $of(component: Holder.Marked<Holder<T>>): State.Readonly<T>;
    /** The State held for a component, or undefined when this holder never marked it. */
    $of(component: Component): State.Readonly<T> | undefined;
}

namespace Holder {
    /** A component marked by holder `H`, whose held State `H.of` returns without `undefined`. */
    type Marked<H> = Component & {
        readonly [heldBy]: H;
    };
}

function Holder<T extends {} | null>(name?: string): Holder<T>;

interface Tag {
    (this: Component): Component;
}

function Tag(name?: string): Tag;

export type ComponentBuilderIdentity<RESULT extends Component = Component> = (this: never, ...params: never) => RESULT;

export interface DescendantsOptions {
    /** Leaves out components inside a descendant marked by this builder; that descendant itself still counts. */
    readonly until?: ComponentBuilderIdentity;
}

export type DragPhase = "idle" | "pending" | "dragging";

export interface DragPoint {
    readonly x: number;
    readonly y: number;
}

export type DragInputSource = {
    readonly type: "pointer";
    readonly pointerId: number;
    readonly pointerType: string;
} | {
    readonly type: "external";
    readonly id?: string;
};

export interface DragPosition {
    readonly initial: DragPoint;
    readonly current: DragPoint;
    readonly previous: DragPoint | null;
    readonly offset: DragPoint;
    readonly delta: DragPoint;
    readonly source: DragInputSource;
}

export interface DragStartContext<TComponent extends Component = Component> {
    readonly component: DraggableHost<TComponent>;
    readonly event?: Event;
    readonly localPosition: DragPoint;
    readonly position: DragPoint;
    readonly rect: DOMRectReadOnly;
    readonly source: DragInputSource;
}

export interface DragPreviewContext<TComponent extends Component = Component> extends DragStartContext<TComponent> {
}

export type DragPreviewRenderer<TComponent extends Component = Component> = (context: DragPreviewContext<TComponent>) => Component;

export interface DragInputStart {
    readonly event?: Event;
    readonly localPosition?: DragPoint;
    readonly position: DragPoint;
    readonly source: DragInputSource;
    readonly target?: Component;
}

export interface DragInputMove {
    readonly event?: Event;
    readonly position: DragPoint;
    readonly source?: DragInputSource;
    readonly target?: Component;
}

export interface DragInputEnd {
    readonly event?: Event;
    readonly position?: DragPoint;
    readonly source?: DragInputSource;
    readonly target?: Component;
}

export interface DragInputCancel {
    readonly event?: Event;
    readonly position?: DragPoint;
    readonly source?: DragInputSource;
    readonly target?: Component;
}

export interface DragInputReceiver {
    start(input: DragInputStart): boolean;
    move(input: DragInputMove): void;
    end(input: DragInputEnd): void;
    cancel(input?: DragInputCancel): void;
}

export type DragInputAdapter<TComponent extends Component = Component> = (component: DraggableHost<TComponent>, receiver: DragInputReceiver) => CleanupFunction | void;

export interface DraggableOptions<TComponent extends Component = Component> {
    readonly canStart?: (context: DragStartContext<TComponent>) => boolean;
    readonly input?: DragInputAdapter<TComponent>;
    readonly renderPreview?: false | DragPreviewRenderer<TComponent>;
    readonly threshold?: number;
}

export interface DraggableExtensions {
    readonly draggable: Draggable;
}

export interface Draggable {
    readonly $active: State.Readonly<boolean>;
    readonly $pending: State.Readonly<boolean>;
    readonly $phase: State.Readonly<DragPhase>;
    readonly $position: State.Readonly<DragPosition | null>;
    readonly $preview: State.Readonly<Component | null>;
    cancel(): void;
    dispose(): void;
    end(): void;
}

export interface DragEventDetail<TComponent extends Component = Component> {
    readonly component: DraggableHost<TComponent>;
    readonly event?: Event;
    readonly position: DragPosition;
    readonly target?: Component;
}

export interface DraggableEvents<TComponent extends Component = Component> {
    DragCancel: CustomEvent<DragEventDetail<TComponent>>;
    DragEnd: CustomEvent<DragEventDetail<TComponent>>;
    DragMove: CustomEvent<DragEventDetail<TComponent>>;
    DragStart: CustomEvent<DragEventDetail<TComponent>>;
    DragStartRequested: CustomEvent<DragStartContext<TComponent>>;
}

export interface DraggableComponent<TComponent extends Component = Component> extends Component.WithEvents<DraggableEvents<TComponent>>, DraggableExtensions {
}

type DraggableHost<TComponent extends Component = Component> = TComponent & DraggableComponent<TComponent>;

export type DragComponentEvent<TComponent extends Component = Component> = ComponentEvent<CustomEvent<DragEventDetail<TComponent>>, DraggableHost<TComponent>>;

type DraggableConstructor = ComponentBuilderFunction<[DraggableOptions?], DraggableComponent> & {
    Input<TComponent extends Component = Component>(input: DragInputAdapter<TComponent>): DragInputAdapter<TComponent>;
};

export const Draggable: DraggableConstructor;

export interface DropTargetExtensions {
    readonly dropTarget: DropTarget;
}

export interface DropTarget {
    readonly $accepting: State.Readonly<boolean>;
    readonly $draggable: State.Readonly<DraggableComponent | null>;
    readonly $hovering: State.Readonly<boolean>;
    dispose(): void;
}

export interface DropTargetContext<TTarget extends Component = Component, TDraggable extends DraggableComponent = DraggableComponent> {
    readonly draggable: TDraggable;
    readonly position: DragPoint;
    readonly source: DragInputSource;
    readonly target: TTarget & DropTargetExtensions;
}

export interface DropTargetOptions<TTarget extends Component = Component, TDraggable extends DraggableComponent = DraggableComponent> {
    accepts(context: DropTargetContext<TTarget, TDraggable>): boolean;
    drop(context: DropTargetContext<TTarget, TDraggable>): void;
}

interface ResolvedDropTarget {
    readonly controller: DropTargetController;
    readonly target: Component & DropTargetExtensions;
    drop(): void;
}

function resolveDropTarget(draggable: DraggableComponent, position: DragPoint, source: DragInputSource, explicitTarget?: Component): ResolvedDropTarget | null;

function setActiveDropTarget(documentRef: Document, controller: DropTargetController | null, draggable: DraggableComponent | null): void;

function clearDropTargetState(documentRef: Document): void;

function handleDropTargetDrop(event: Event | null, draggable: DraggableComponent, position: DragPoint, source: DragInputSource, explicitTarget?: Component): boolean;

class DropTargetController implements DropTarget {
    readonly component: Component & DropTargetExtensions;
    private readonly options;
    readonly $accepting: State<boolean>;
    readonly $draggable: State<DraggableComponent | null>;
    readonly $hovering: State<boolean>;
    private cleanupRegistration;
    private disposedValue;
    constructor(component: Component & DropTargetExtensions, options: DropTargetOptions);
    accepts(draggable: DraggableComponent, position: DragPoint, source: DragInputSource): boolean;
    dispose(): void;
    setAccepting(accepting: boolean): void;
    setHovering(hovering: boolean, draggable: DraggableComponent | null): void;
    toResolved(draggable: DraggableComponent, position: DragPoint, source: DragInputSource): ResolvedDropTarget;
}

type DropTargetConstructor = ComponentBuilderFunction<[DropTargetOptions], Component & DropTargetExtensions>;

export const DropTarget: DropTargetConstructor;

type HostedEvent<TEvent extends Event, THost extends Owner, THostKey extends string> = TEvent & {
    readonly [KEY in THostKey]: THost;
};

type EventListenerFor<THost extends Owner, THostKey extends string, TEvent extends Event> = (event: HostedEvent<TEvent, THost, THostKey>) => unknown;

type EventListenerInputFor<THost extends Owner, THostKey extends string, TEvent extends Event> = EventListenerFor<THost, THostKey, TEvent> | State.Readonly<EventListenerFor<THost, THostKey, TEvent> | null> | null | undefined;

type EventMapValue<TEventMap, TEventName extends keyof TEventMap & string> = TEventMap[TEventName] extends Event ? TEventMap[TEventName] : Event;

type ListenerInput<THost extends Owner, THostKey extends string, TEventMap, KEventName extends keyof TEventMap & string> = EventListenerInputFor<THost, THostKey, EventMapValue<TEventMap, KEventName>>;

type EventOnProxyFor<THost extends Owner, THostKey extends string, TEventMap> = {
    [KEventName in keyof TEventMap & string]: (owner: Owner, listener: ListenerInput<THost, THostKey, TEventMap, KEventName>, priority?: number) => THost;
};

type EventOffProxyFor<THost extends Owner, THostKey extends string, TEventMap> = {
    [KEventName in keyof TEventMap & string]: (listener: ListenerInput<THost, THostKey, TEventMap, KEventName>, priority?: number) => THost;
};

type OwnedEventOnProxyFor<THost extends Owner, THostKey extends string, TEventMap> = {
    [KEventName in keyof TEventMap & string]: (listener: ListenerInput<THost, THostKey, TEventMap, KEventName>, priority?: number) => THost;
};

type EventNextProxyFor<THost extends Owner, THostKey extends string, TEventMap> = {
    [KEventName in keyof TEventMap & string]: (signal?: AbortSignal | Owner | null, priority?: number) => Promise<HostedEvent<EventMapValue<TEventMap, KEventName>, THost, THostKey>>;
};

type EventHasProxyFor<THost extends Owner, THostKey extends string, TEventMap> = {
    [KEventName in keyof TEventMap & string]: (listener?: ListenerInput<THost, THostKey, TEventMap, KEventName>, priority?: number) => boolean;
};

type EventWhenProxyFor<TEventMap> = {
    readonly [KEventName in keyof TEventMap & string]: Emitter.EventTrigger;
};

type EventLimitProxyFor<THost extends Owner, TEventMap> = {
    [KEventName in keyof TEventMap & string]: (max: number) => THost;
};

type EventUntilOnProxyFor<THost extends Owner, THostKey extends string, TEventMap> = {
    [KEventName in keyof TEventMap & string]: {
        (listener: ListenerInput<THost, THostKey, TEventMap, KEventName>, priority?: number): THost;
        (owner: Owner, listener: ListenerInput<THost, THostKey, TEventMap, KEventName>, priority?: number): THost;
    };
};

interface EventUntil<THost extends Owner, THostKey extends string, TEventMap> {
    until(...triggers: Emitter.Trigger[]): EventUntil<THost, THostKey, TEventMap>;
    /** `on.x(listener, priority?)` ends at the triggers. `on.x(owner, listener, priority?)` also ends at `owner`. */
    readonly on: EventUntilOnProxyFor<THost, THostKey, TEventMap>;
    /** Like `on`, consumed by the first event it fires for. */
    readonly once: EventUntilOnProxyFor<THost, THostKey, TEventMap>;
}

type CustomEventMapValue<TEventMap, TEventName extends keyof TEventMap & string> = Extract<EventMapValue<TEventMap, TEventName>, CustomEvent>;

type CustomEventDetail<TEvent extends CustomEvent> = TEvent extends CustomEvent<infer TDetail> ? TDetail : never;

type EventDispatchOptions<TEvent extends CustomEvent> = Omit<CustomEventInit<CustomEventDetail<TEvent>>, "detail"> & {
    readonly tweak?: (event: TEvent) => unknown;
};

type EventDispatchArguments<TEvent extends CustomEvent> = undefined extends CustomEventDetail<TEvent> ? [detail?: CustomEventDetail<TEvent>, options?: EventDispatchOptions<TEvent>] : [detail: CustomEventDetail<TEvent>, options?: EventDispatchOptions<TEvent>];

type EventDispatchMethod<TEvent extends CustomEvent> = {
    dispatch(...args: EventDispatchArguments<TEvent>): boolean;
}["dispatch"];

type EventDispatchProxyMap<TEventMap> = {
    [KEventName in keyof TEventMap & string]: EventMapValue<TEventMap, KEventName> extends CustomEvent ? EventDispatchMethod<CustomEventMapValue<TEventMap, KEventName>> : never;
};

type EventDispatchProxyFor<TEventMap> = EventDispatchProxyMap<ComponentHTMLElementEventMap> & EventDispatchProxyMap<TEventMap>;

export type ComponentEvent<TEvent extends Event, THost extends Component = Component> = HostedEvent<TEvent, THost, "component">;

export type ComponentEventListener<THost extends Component, TEvent extends Event> = EventListenerFor<THost, "component", TEvent>;

export type EventListenerInput<THost extends Component, TEvent extends Event> = EventListenerInputFor<THost, "component", TEvent>;

interface ComponentHTMLElementEventMap extends HTMLElementEventMap {
    Mount: CustomEvent;
    Dispose: CustomEvent;
}

type EventOnProxy<THost extends Component> = EventOnProxyFor<THost, "component", ComponentHTMLElementEventMap>;

type EventOffProxy<THost extends Component> = EventOffProxyFor<THost, "component", ComponentHTMLElementEventMap>;

type OwnedEventOnProxy<THost extends Component> = OwnedEventOnProxyFor<THost, "component", ComponentHTMLElementEventMap>;

interface OwnedEventManipulator<THost extends Component> {
    readonly on: OwnedEventOnProxy<THost>;
    readonly once: OwnedEventOnProxy<THost>;
    readonly off: EventOffProxy<THost>;
}

export class EventManipulator<THost extends Owner = Component, THostKey extends string = "component", TEventMap = ComponentHTMLElementEventMap> {
    private readonly owner;
    private readonly target;
    private readonly hostPropertyName;
    private emitProxy;
    private lists;
    private cellLimits;
    private verbViews;
    constructor(owner: THost, target: EventTarget, hostPropertyName?: THostKey);
    get dispatch(): EventDispatchProxyFor<TEventMap>;
    get emit(): EventDispatchProxyFor<TEventMap>;
    /** `event.on.x(owner, listener, priority?)`: listens until `owner` disposes. */
    get on(): EventOnProxyFor<THost, THostKey, TEventMap>;
    /** `event.once.x(owner, listener, priority?)`: like `on`, consumed by the first event it fires for. */
    get once(): EventOnProxyFor<THost, THostKey, TEventMap>;
    /** `event.off.x(listener, priority?)`: removes the listener with this listener and priority. */
    get off(): EventOffProxyFor<THost, THostKey, TEventMap>;
    /** The same listening verbs with the host as the owner. */
    get owned(): {
        readonly on: OwnedEventOnProxyFor<THost, THostKey, TEventMap>;
        readonly once: OwnedEventOnProxyFor<THost, THostKey, TEventMap>;
        readonly off: EventOffProxyFor<THost, THostKey, TEventMap>;
    };
    /** `await event.next.x(signal?, priority?)`: the next event. An aborted signal or disposed owner rejects with the abort reason. */
    get next(): EventNextProxyFor<THost, THostKey, TEventMap>;
    /** `event.has.x()`: whether any kitsui listener would run for this event. `event.has.x(listener, priority?)`: whether that exact one is subscribed. */
    get has(): EventHasProxyFor<THost, THostKey, TEventMap>;
    /** `event.when.x`: a trigger for `until` that fires on this event. */
    get when(): EventWhenProxyFor<TEventMap>;
    /** `event.limit.x(max)`: how many listeners this event can have before the `possible-leak` warning. */
    get limit(): EventLimitProxyFor<THost, TEventMap>;
    /** Starts listeners that end at the first of `triggers`: an event from `when`, an owner disposing, a state changing, or a promise settling. */
    until(...triggers: Emitter.Trigger[]): EventUntil<THost, THostKey, TEventMap>;
    private verbView;
    private get eventHost();
    private eventsClosed;
    private eventOwner;
    private subscribeCell;
    private unsubscribeCell;
    private setCellLimit;
    private hasHandlers;
    private nextValue;
    private createDispatchProxy;
}

export type PlacementTarget = Node | Component | Marker | Place | Falsy;

type PlacementParent = ParentNode & Node;

type PlaceConstructor = {
    (): Place;
    new (): Place;
    prototype: Place;
};

export type PlacerFunction = (Place: PlaceConstructor) => State.Readonly<Place | null>;

type PlacementContainer = Component | PlacementParent;

class PlaceClass {
    readonly owner: Owner;
    readonly marker: Marker;
    constructor(owner: Owner, marker: Marker);
    /**
     * Moves this placement marker to the end of the target component or DOM parent.
     * @param target The target component or DOM parent.
     * @returns This place for chaining.
     */
    appendTo(target: PlacementContainer): this;
    /**
     * Moves this placement marker to the start of the target component or DOM parent.
     * @param target The target component or DOM parent.
     * @returns This place for chaining.
     */
    prependTo(target: PlacementContainer): this;
    /**
     * Moves this placement marker before or after a reference node/component/place.
     * @param where "before" or "after" the target.
     * @param target The reference node, component, or place.
     * @returns This place for chaining, or this unchanged if target does not exist.
     * @throws If the target's parent is not a valid insert location.
     */
    insertTo(where: InsertWhere, target: PlacementTarget): this;
    /**
     * Removes this placement marker from the DOM.
     */
    remove(): void;
}

export type Place = PlaceClass;

type Claimant = Owner | State<boolean>;

export abstract class GenericClaimManipulator<OWNER extends Owner> {
    protected readonly owner: OWNER;
    private readonly anonymousClaims;
    private readonly claimsByClaimant;
    private readonly keyedClaims;
    private activeClaimCount;
    /**
     * True while any registered claim is currently active.
     * Subclasses can observe or bind this state through their own public API.
     */
    protected readonly hasClaim: State<boolean>;
    constructor(owner: OWNER);
    /**
     * Registers a claim against this manipulator.
     * A non-null id reserves a single slot, so later claims with the same id replace the previous claimant.
     * A null id registers an anonymous claim that overlaps with any number of other anonymous claims.
     * Owner claims stay active until that owner is cleaned up, and State claims stay active while their value is true.
     * @param id Unique claim slot to replace, or null to register an overlapping anonymous claim.
     * @param claim Owner or boolean state contributing the claim.
     */
    protected registerClaim(id: string | null, claim: Claimant): void;
    /** Returns the claimant registered in a keyed slot, if any. */
    protected getRegisteredClaimant(id: string): Claimant | null;
    /** Returns whether the claimant has an anonymous registration. */
    protected hasAnonymousClaim(claimant: Claimant): boolean;
    /** Returns every registered claimant in keyed-then-anonymous order. */
    protected getRegisteredClaimants(): Claimant[];
    /** Runs after the registered claim set changes. */
    protected onClaimsChanged(_disposedClaimantRemoved?: boolean): void;
    /**
     * Deregisters claims by claimant, by keyed id, or by the `(id, claimant)` composite used during registration.
     * When `id` is null, the composite form removes all anonymous claims currently registered for that claimant.
     * @param claimant Owner or boolean state whose claims should be removed.
     */
    protected deregisterClaim(claimant: Claimant): void;
    /**
     * Deregisters the currently registered keyed claim for the provided id.
     * @param id Unique keyed claim id.
     */
    protected deregisterClaim(id: string): void;
    /**
     * Deregisters the claim matching the provided registration composite.
     * @param id Unique claim slot, or null for anonymous claims.
     * @param claimant Owner or boolean state contributing the claim.
     */
    protected deregisterClaim(id: string | null, claimant: Claimant): void;
    private createClaimRecord;
    private createOwnerClaimRecord;
    private createStateClaimRecord;
    private cleanupMatchingClaims;
    private trackClaimant;
    private untrackClaimant;
    private setClaimActive;
    private syncHasClaim;
    private rejectDisposed;
}

interface PropertySource<SELECTION> {
    readonly value: SELECTION;
    subscribe(owner: Owner, listener: (value: SELECTION) => void): CleanupFunction;
}

function staticPropertySource<SELECTION>(value: SELECTION): PropertySource<SELECTION>;

export abstract class GenericPropertyManipulator<OWNER extends Owner, INPUT, SELECTION> {
    protected readonly owner: OWNER;
    private determiner;
    constructor(owner: OWNER);
    /**
     * Sets the property from a direct value or subscribable source.
     * @param value Direct or reactive property input.
     * @returns The owner of this manipulator.
     */
    set(value: INPUT): OWNER;
    /**
     * Applies the property while visible and clears it while hidden.
     * @param visible Boolean source controlling whether the property is shown.
     * @param value Direct or reactive property input.
     * @returns The owner of this manipulator.
     */
    bind(visible: State.Readonly<boolean>, value: INPUT): OWNER;
    /**
     * Converts a public input value into the source used by the determiner lifecycle.
     * Return a State for reactive inputs, or {@link staticPropertySource} for direct values.
     * @param value Direct or reactive property input.
     * @returns A source that yields concrete property selections.
     */
    protected abstract toSource(value: INPUT): PropertySource<SELECTION>;
    /**
     * Writes the current selection to the underlying component property.
     * Undefined is used internally to clear the property when a binding is hidden or replaced.
     * @param value Concrete property selection or undefined to clear the property.
     */
    protected abstract writeProperty(value: SELECTION | undefined): void;
    private replaceDeterminer;
    private rejectDisposed;
}

export interface MarkerEventMap {
    Mount: CustomEvent;
    Dispose: CustomEvent;
}

export interface MarkerExtensions {
}

export interface MarkerStaticExtensions {
}

export type ExtendableMarkerClass = MarkerConstructor & MarkerStaticExtensions;

interface MarkerBuilderDefinition<A extends any[]> {
    /**
     * Returns the identifier text to store in the marker's comment node.
     * @param args The arguments passed into the generated marker factory.
     * @returns The comment text for the created marker.
     */
    id(...args: A): string;
    /**
     * Runs when the marker mounts and may return disposal cleanup.
     * @param marker The marker instance created by the factory.
     * @param args The arguments passed into the generated marker factory.
     * @returns Optional cleanup to run when the marker disposes.
     */
    build(marker: Marker, ...args: A): CleanupFunction;
}

type MarkerConstructor = {
    (id: string): Marker;
    new (id: string): Marker;
    prototype: Marker;
    /**
     * Returns the underlying Marker class for prototype extension.
     * Use this when adding methods through module augmentation.
     */
    extend(): ExtendableMarkerClass;
    /**
     * Creates a marker factory from an id/build definition pair.
     * The returned function creates markers lazily and wires their mount/dispose lifecycle automatically.
     */
    builder<A extends any[]>(definition: MarkerBuilderDefinition<A>): (...args: A) => Marker;
};

class MarkerClass extends Owner {
    /** The underlying DOM comment node that this marker wraps. */
    readonly node: Comment;
    private readonly domTreeRegistration;
    private readonly useHooks;
    private mounted;
    /** A field, as most markers are placed and placement uses it. */
    private ownerManipulator;
    /**
     * Creates a new marker comment with the given identifier text.
     * @param id The comment text to store in the marker node.
     */
    constructor(id: string);
    /** Lazily creates the marker's event manipulator for mount and dispose lifecycle events. */
    get event(): EventManipulator<this, "marker", MarkerEventMap>;
    /** Lazily creates and memoizes an OwnerManipulator for managing explicit owners. */
    get owner(): OwnerManipulator<this>;
    /** @internal Explicit owners, without creating an owner manipulator just to find it empty. */
    explicitOwners(): Owner[];
    /** Disposes the marker and removes its comment node from the DOM. */
    remove(): void;
    /**
     * Registers mount and optional dispose hooks tied to this marker's lifecycle events.
     * @param onMount Called when the marker mounts. May return a cleanup function.
     * @param onDispose Called after the marker disposes.
     * @returns This marker for chaining.
     */
    use(onMount: () => CleanupFunction | undefined, onDispose?: () => unknown): this;
    protected beforeDispose(): void;
    protected afterDispose(): void;
    /** @internal */
    private dispatchMount;
    private settleUseHook;
    private clearOrphanCheck;
    /** @internal */
    refreshOrphanCheck(): void;
    /** @internal Updates Kitsui-derived placement ownership from the current virtual tree. */
    private refreshPlacementOwner;
    private isManaged;
}

interface MarkerClass extends MarkerExtensions {
}

export type Marker = MarkerClass;

export const Marker: MarkerConstructor & MarkerStaticExtensions;

export class OwnerManipulator<HOST extends Owner & {
    remove(): void;
}> extends GenericClaimManipulator<HOST> {
    private readonly refreshManagement;
    constructor(owner: HOST, refreshManagement: () => void);
    /**
     * Adds an explicit owner claim to the host.
     * A non-null id replaces any previous claim registered in the same slot.
     * Anonymous claims are deduplicated by owner.
     * An already disposed owner's claim ends at once, removing a host left with no other owner; it is reported as uncaught.
     * @param owner Explicit owner to register.
     * @param id Optional keyed claim slot.
     * A host owning itself is reported as uncaught and skipped.
     * @returns The owning host for fluent chaining.
     */
    add(owner: Owner, id?: string | null): HOST;
    /**
     * Removes explicit owner claims by owner, by keyed id, or by the `(id, owner)` composite.
     * @param owner Explicit owner whose claims should be removed.
     * @returns The owning host for fluent chaining.
     */
    remove(owner: Owner): HOST;
    /**
     * Removes the explicit owner claim registered for a keyed id.
     * @param id Keyed claim slot to clear.
     * @returns The owning host for fluent chaining.
     */
    remove(id: string): HOST;
    /**
     * Removes the explicit owner claim matching the provided composite.
     * When `id` is null, this removes the anonymous claim for that owner if present.
     * @param id Keyed claim slot, or null for the anonymous owner slot.
     * @param owner Explicit owner that registered the claim.
     * @returns The owning host for fluent chaining.
     */
    remove(id: string | null, owner: Owner): HOST;
    /**
     * Returns one explicit owner if any are registered.
     * When multiple owners are present, which owner is returned is not guaranteed.
     * @returns One explicit owner or null when no owners are registered.
     */
    get(): Owner | null;
    /**
     * Returns every currently registered explicit owner without duplicates.
     * @returns All explicit owners currently managing the host.
     */
    getAll(): Owner[];
    protected onClaimsChanged(disposedOwnerRemoved?: boolean): void;
}

export type StyleValue = string | number;

export type QueryExpression = `(${string})`;

export type KeyframesDefinition = Record<string, StyleDefinition | null | undefined>;

class StyleAnimationClass {
    /** The generated, unique `@keyframes` name. */
    readonly name: string;
    /** The `@keyframes` rule for this animation. */
    readonly cssText: string;
    constructor(
    /** The generated, unique `@keyframes` name. */
    name: string, keyframes: KeyframesDefinition);
    /** A reference to this animation for interpolating into style values, such as `` animation: `${fade} 1s` ``. */
    toString(): string;
}

export type StyleAnimation = StyleAnimationClass;

export type StyleDefinition = ({
    [KEY in keyof CSSStyleDeclaration as CSSStyleDeclaration[KEY] extends string ? KEY extends "animationName" ? never : KEY : never]?: StyleValue | null | undefined;
} & {
    [KEY in `$${string}`]?: StyleValue | null | undefined;
} & StyleNestedDefinition & {
    animationName?: readonly StyleAnimation[] | StyleAnimation | "none" | null | undefined;
});

export type StyleNestedDefinition = {
    [KEY in `{${string}}`]?: StyleDefinition | null | undefined;
};

type StyleContainerSize = "inline-size" | "size";

interface StyleContainerCapabilities {
    size?: StyleContainerSize;
    style?: true;
    scrollState?: true;
}

type StyleContainerOptions = ({
    size: StyleContainerSize;
    style?: true;
    scrollState?: true;
} | {
    size?: never;
    style: true;
    scrollState?: true;
} | {
    size?: never;
    style?: true;
    scrollState: true;
});

type StyleContainerFactory<CAPABILITIES extends StyleContainerCapabilities = object> = ({
    readonly inlineSize: StyleContainerFactory<Omit<CAPABILITIES, "size"> & {
        size: "inline-size";
    }>;
    readonly scrollState: StyleContainerFactory<Omit<CAPABILITIES, "scrollState"> & {
        scrollState: true;
    }>;
    readonly size: StyleContainerFactory<Omit<CAPABILITIES, "size"> & {
        size: "size";
    }>;
    readonly style: StyleContainerFactory<Omit<CAPABILITIES, "style"> & {
        style: true;
    }>;
} & (CAPABILITIES extends StyleContainerOptions ? {
    name(name: string): StyleContainer<CAPABILITIES>;
} : object));

type StyleContainerStuckSide = "block-end" | "block-start" | "bottom" | "inline-end" | "inline-start" | "left" | "none" | "right" | "top";

type StyleContainerSnappedAxis = "block" | "both" | "inline" | "none" | "x" | "y";

type StyleContainerScrollDirection = Exclude<StyleContainerStuckSide, "none"> | "block" | "inline" | "none" | "x" | "y";

type StyleContainerPropertyName = `$${string}` | `--${string}`;

type StyleContainerDefinition = {
    readonly containerName: string;
    readonly containerType?: string;
};

interface StyleContainerSizeQueries {
    query(expression: QueryExpression, definition: StyleDefinition): StyleNestedDefinition;
}

interface StyleContainerStyleQueries {
    style(expression: QueryExpression, definition: StyleDefinition): StyleNestedDefinition;
    styleProperty(propertyName: StyleContainerPropertyName, value: StyleValue, definition: StyleDefinition): StyleNestedDefinition;
}

interface StyleContainerScrollStateQueries {
    scrollState(expression: QueryExpression, definition: StyleDefinition): StyleNestedDefinition;
    scrolled(direction: StyleContainerScrollDirection, definition: StyleDefinition): StyleNestedDefinition;
    scrollable(direction: StyleContainerScrollDirection, definition: StyleDefinition): StyleNestedDefinition;
    snapped(axis: StyleContainerSnappedAxis, definition: StyleDefinition): StyleNestedDefinition;
    stuck(definition: StyleDefinition): StyleNestedDefinition;
    stuck(side: StyleContainerStuckSide, definition: StyleDefinition): StyleNestedDefinition;
}

type StyleContainer<OPTIONS extends StyleContainerOptions> = (StyleContainerDefinition & (OPTIONS extends {
    size: StyleContainerSize;
} ? StyleContainerSizeQueries : object) & (OPTIONS extends {
    style: true;
} ? StyleContainerStyleQueries : object) & (OPTIONS extends {
    scrollState: true;
} ? StyleContainerScrollStateQueries : object));

export type AnimatedStyleDefinition = StyleDefinition & {
    animationName: StyleAnimation | readonly StyleAnimation[];
};

type StyleClassFactory = {
    (className: string, definition: AnimatedStyleDefinition): Style.Animated;
    (className: string, definition: StyleDefinition): Style.Class<false>;
};

type StyleClassConstructor = {
    (className: string, definition: AnimatedStyleDefinition): Style.Animated;
    (className: string, definition: StyleDefinition): Style.Class<false>;
    new (className: string, definition: AnimatedStyleDefinition): Style.Animated;
    new (className: string, definition: StyleDefinition): Style.Class<false>;
    prototype: Style.Class;
};

const animatedBrand: unique symbol;

class StyleClass<ANIMATED extends boolean = boolean> {
    readonly [animatedBrand]: ANIMATED;
    readonly className: string;
    readonly afterClassNames: readonly string[];
    readonly definition: Readonly<StyleDefinition>;
    readonly cssText: string;
    /** The generated names of every `StyleAnimation` this style plays, nested definitions included. */
    readonly animationNames: ReadonlySet<string>;
    constructor(className: string, definition: StyleDefinition, cssText: string, afterClassNames: readonly string[], animations: Iterable<StyleAnimation>);
    toString(): string;
}

function mountStylesheet(): void;

function unmountStylesheet(): void;

export function Style(definition: AnimatedStyleDefinition): AnimatedStyleDefinition;

export function Style(definition: StyleDefinition): StyleDefinition;

export namespace Style {
    /**
     * A registered CSS class. `ANIMATED` is whether its definition plays a {@link StyleAnimation} through `animationName`,
     * which `class.animate` and `class.exit` require.
     * @group Style.Class
     */
    type Class<ANIMATED extends boolean = boolean> = StyleClass<ANIMATED>;
    /**
     * A style class whose definition plays at least one {@link StyleAnimation} through `animationName`. Interpolated shorthands
     * such as `` animation: `${fade} 1s` `` are strings to the type system, so animated styles use `animationName` and longhands.
     * @group Style.Class
     */
    type Animated = StyleClass<true>;
    /** A spreadable named CSS query container with methods gated by its configured capabilities. */
    type Container<CAPABILITIES extends StyleContainerOptions = StyleContainerOptions> = StyleContainer<CAPABILITIES>;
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
    const Class: StyleClassConstructor & {
        prototype: StyleClass<any>;
    };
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
    const Container: StyleContainerFactory;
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
    function after(...classes: Style.Class[]): {
        readonly Class: StyleClassFactory;
    };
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
    function context(owner: Owner): void;
}

export function StyleAnimation(name: string, keyframes: KeyframesDefinition): StyleAnimation;

export const StyleReset: (definition: StyleDefinition) => Marker;

export const StyleRoot: (definition: StyleDefinition) => Marker;

export const StyleSelector: (selector: string, definition: StyleDefinition) => Marker;

export const StyleImport: (url: string) => Marker;

export type FontFaceDefinition = StyleDefinition & {
    fontFamily: string;
    src: string;
    fontDisplay?: "auto" | "block" | "swap" | "fallback" | "optional";
    unicodeRange?: string;
};

export const StyleFontFace: (definition: FontFaceDefinition) => Marker;

export function elements(tagName: keyof HTMLElementTagNameMap, definition: StyleDefinition): StyleNestedDefinition;

export const whenFirst: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenNotFirst: (definition: StyleDefinition) => StyleNestedDefinition;

const whenAfterSelf: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenLast: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenNotLast: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenMiddle: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenEmpty: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenFull: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenOdd: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenEven: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenHover: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenHoverSelf: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenActive: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenActiveSelf: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenDisabled: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenFocus: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenFocusSelf: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenFocusAny: (definition: StyleDefinition) => StyleNestedDefinition;

export const whenFocusAnySelf: (definition: StyleDefinition) => StyleNestedDefinition;

export const pseudoBefore: (definition: StyleDefinition) => StyleNestedDefinition;

export const pseudoAfter: (definition: StyleDefinition) => StyleNestedDefinition;

export function mediaQuery(expression: QueryExpression, definition: StyleDefinition): StyleNestedDefinition;

export function lightScheme(definition: StyleDefinition): StyleNestedDefinition;

export function darkScheme(definition: StyleDefinition): StyleNestedDefinition;

export function whenOpen(definition: StyleDefinition): StyleNestedDefinition;

export function whenClosed(definition: StyleDefinition): StyleNestedDefinition;

export type StyleAttributeValue = StyleValue | null | undefined;

type ReactiveStyleAttributeValue = StyleValue | null;

export type StyleAttributeValueInput = StyleAttributeValue | State.Readonly<ReactiveStyleAttributeValue>;

export type StyleAttributeDefinition = ({
    [KEY in keyof CSSStyleDeclaration as KEY extends string ? CSSStyleDeclaration[KEY] extends string ? KEY extends "animation" | "animationName" ? never : KEY : never : never]?: StyleAttributeValueInput;
} & {
    [KEY in `$${string}`]?: StyleAttributeValueInput;
});

export type StyleAttributeInput = StyleAttributeDefinition | State.Readonly<StyleAttributeDefinition | null>;

export class StyleManipulator<OWNER extends Owner> {
    private readonly owner;
    private readonly element;
    private readonly layers;
    private reportedReactiveLayerBuildup;
    /**
     * @param owner The owner managing this manipulator's lifecycle.
     * @param element The element whose inline styles are controlled.
     */
    constructor(owner: OWNER, element: HTMLElement);
    /**
     * Sets inline styles from a direct definition or a subscribable definition source.
     * Each property can also be driven by its own subscribable value.
     * Nullish property values remove that property from the inline style attribute.
     * @param value Direct or reactive inline style definition.
     * @returns The owner of this manipulator.
     */
    set(value: StyleAttributeInput): OWNER;
    /**
     * Reactive layers can't be pruned (their property sets can change), so they live until the owner disposes.
     * Many on one component almost always means `style.set(state)` is being called repeatedly instead of once.
     */
    private reportReactiveLayerBuildup;
    /**
     * Drops static layers that can never win a property again: every property they define is also defined by a later
     * static layer. Reactive-definition layers are kept, since their property set can change. Without this, repeatedly
     * restyling a component (e.g. once per Breakdown pass) would keep every past layer alive until disposal.
     */
    private pruneShadowedLayers;
    private installDefinition;
    private releaseLayerProperties;
    private releaseLayer;
    private writeResolvedProperty;
    private writeProperty;
    private rejectDisposed;
}

type TokenName = `$${string}`;

type TokenOverrides<NAME extends TokenName> = {
    readonly [KEY in NAME]?: StyleValue;
};

type NewTokenValues<VALUES, EXISTING extends TokenName = never> = {
    readonly [KEY in keyof VALUES]: KEY extends EXISTING ? never : KEY extends TokenName ? StyleValue : never;
};

function resolveStyleTokenReference(definition: object, name: string): StyleValue | undefined;

class StyleTokenSet<NAME extends TokenName> {
    constructor(values: Readonly<Record<TokenName, StyleValue>>);
    /**
     * Returns new values for some of this set's tokens, to spread into a `Style.Class`, `StyleSelector` or inline
     * style so they apply within that scope. Unknown token names are rejected.
     */
    override(values: TokenOverrides<NAME>): TokenOverrides<NAME>;
    /**
     * Returns a new set with this set's tokens plus more, whose values can reference this set's tokens.
     * Existing tokens cannot be redefined; override them in a scope instead.
     */
    extend<const VALUES extends Readonly<Record<TokenName, StyleValue>>>(define: (tokens: StyleTokens<NAME>) => VALUES & NewTokenValues<VALUES, NAME>): StyleTokens<NAME | (keyof VALUES & TokenName)>;
}

export type StyleTokens<NAME extends TokenName = TokenName> = StyleTokenSet<NAME> & {
    readonly [KEY in NAME]: KEY;
};

export function StyleTokens<const VALUES extends Readonly<Record<TokenName, StyleValue>>>(values: VALUES & NewTokenValues<VALUES>): StyleTokens<keyof VALUES & TokenName>;

type SortableDraggableItem<TItem extends Component> = TItem & DraggableComponent<TItem>;

export interface SortableExtensions<T, TItem extends Component = Component> {
    readonly sortable: Sortable<T, TItem>;
}

export interface Sortable<T, TItem extends Component = Component> {
    readonly $dragging: State.Readonly<SortableDraggableItem<TItem> | null>;
    /** The sortable's list: the one passed in, or one made from the array passed in. A drop moves, removes or inserts in it. */
    readonly items: StateList<T>;
    readonly $phase: State.Readonly<"idle" | "sorting">;
    /** The items, or, while a drag targets this sortable, the items with the dragged one at the hovered slot. */
    readonly $preview: Collection<T>;
    cancel(): void;
    dispose(): void;
}

export interface SortableTransfer<T> {
    readonly label: string | undefined;
    readonly type?: (value: T) => T;
}

export interface SortableTransferContext<T, TItem extends Component = Component> {
    /** The dragged item. */
    readonly item: T;
    /** Where the dragged item is in its source sortable's list. */
    readonly index: number;
    readonly sortable: Component & SortableExtensions<T, TItem>;
}

export interface SortableOptions<T, TItem extends Component = Component> {
    readonly canTransferIn?: (context: SortableTransferContext<T, TItem>) => boolean;
    readonly canTransferOut?: (context: SortableTransferContext<T, TItem>) => boolean;
    placeholder(component: SortableDraggableItem<TItem>): Component;
    /** Renders one card. Each list entry keeps its card while it moves; replacing the entry hands `item` the new value. */
    render(item: State.Readonly<T>, index: number): TItem;
    readonly transfer?: SortableTransfer<T>;
}

type SortableInput<T> = StateList<T> | readonly T[];

interface SortableCard<T, TItem extends Component> {
    readonly cleanup: CleanupFunction;
    readonly component: SortableDraggableItem<TItem>;
    readonly state: State<T>;
}

type AnyController = SortableController<unknown, Component>;

type AnyCard = SortableCard<unknown, Component>;

interface ActiveSortSession {
    readonly card: AnyCard;
    readonly dragging: SortableDraggableItem<Component>;
    item: unknown;
    placeholder: Component | null;
    readonly source: AnyController;
    target: AnyController;
    /** Where the item goes in the target's list once dropped, counting only the target's other cards. */
    targetIndex: number;
}

class SortableController<T, TItem extends Component = Component> implements Sortable<T, TItem> {
    readonly component: Component & SortableExtensions<T, TItem>;
    private readonly options;
    readonly $dragging: State<SortableDraggableItem<TItem> | null>;
    readonly items: StateList<T>;
    readonly $phase: State<"idle" | "sorting">;
    private readonly previewView;
    /** One per list entry, in list order; null until the entry's card is rendered. */
    private cards;
    /** Cards whose entries left the list in the change being heard; a move puts the same item back, and keeps its card. */
    private parked;
    private cleanupDisposeEvent;
    private disposedValue;
    private stopWatching;
    constructor(component: Component & SortableExtensions<T, TItem>, input: SortableInput<T>, options: SortableOptions<T, TItem>);
    get $preview(): Collection<T>;
    cancel(): void;
    canAcceptSession(session: ActiveSortSession): boolean;
    dispose(): void;
    handleDragStart(card: SortableCard<T, TItem>, detail: DragEventDetail): void;
    handleDragMove(detail: DragEventDetail): void;
    handleDragEnd(event: Event, detail: DragEventDetail): void;
    handleDragCancel(): void;
    previewSession(session: ActiveSortSession, point: {
        readonly x: number;
        readonly y: number;
    }): void;
    transferContextFor(session: ActiveSortSession): SortableTransferContext<T, TItem>;
    /** The drag stopped targeting this sortable. */
    leaveSession(session: ActiveSortSession): void;
    /** Drops the session's item at its slot: a move within this list, or a removal from the source's and an insert into this one. */
    commitSession(session: ActiveSortSession): void;
    private get any();
    private listChanged;
    /** Keeps the drop slot between the same neighbours: an entry coming or going before it moves it along. */
    private shiftTarget;
    /** Where the dragged card is in this list, or -1 when the drag came from elsewhere. */
    private draggedIndex;
    private unpark;
    /** After each change to the list: renders new entries' cards, disposes cards that left, and places them all in order. */
    private settle;
    /** Ends a drag: removes the placeholder, settles both sortables' states, and places their cards. */
    private endSession;
    private cancelDragSession;
    private suspendPlaceholder;
    /** The items while a drag targets this sortable: the other entries, with the dragged item at its slot. */
    private previewItems;
    /** This sortable's cards a drag can drop between: all of them, less the dragged one when it's from here. */
    private baseCards;
    private createCard;
    private placeCards;
    private placePlaceholder;
    private resolveInsertionIndex;
    private insertionSlotsForSession;
}

type SortableConstructor = {
    <T, TItem extends Component = Component>(this: Component | void, input: SortableInput<T>, options: SortableOptions<T, TItem>): Component & SortableExtensions<T, TItem>;
    Transfer<T>(label?: string): SortableTransfer<T>;
};

export const Sortable: SortableConstructor;

export type TextValue = string | number | bigint | boolean;

export type TextSelection = TextValue | null | undefined;

type ReactiveTextSelection = Exclude<TextSelection, undefined>;

export type TextInput = TextSelection | State.Readonly<ReactiveTextSelection>;

export class TextManipulator<OWNER extends Component> extends GenericPropertyManipulator<OWNER, TextInput, ReactiveTextSelection> {
    /**
     * Sets the element's text content from a direct value or subscribable source.
     * Nullish values clear the text content.
     * @param value Direct or reactive text input.
     * @returns The owning component for fluent chaining.
     */
    set(value: TextInput): OWNER;
    /**
     * Shows or clears text content based on a boolean source.
     * When visible, the latest text value is applied; when hidden, the text content is cleared.
     * @param visible Boolean source controlling whether text is shown.
     * @param value Direct or reactive text input.
     * @returns The owning component for fluent chaining.
     */
    bind(visible: State.Readonly<boolean>, value: TextInput): OWNER;
    protected toSource(value: TextInput): PropertySource<ReactiveTextSelection>;
    protected writeProperty(value: ReactiveTextSelection | undefined): void;
}

type ArgsOf<F> = F extends (...args: infer A) => unknown ? A : never;

type ReturnOf<F> = F extends (...args: never[]) => infer R ? R : never;

type TailOf<A> = A extends [unknown?, ...infer T] ? T : never;

type UndefinedFromVoid<V> = V extends void ? undefined : V;

type OnMethod<H, F, R> = {
    on(this: object, owner: Owner | null, handler: Emitter.HandlerInput<H, F>, priority?: number): R;
}["on"];

type ClassOnMethod<H, F> = {
    on(this: object, owner: Owner | null, handler: Emitter.HandlerInput<H, F>, priority?: number): void;
}["on"];

type OwnedOnMethod<H, F, R> = {
    on(this: object, handler: Emitter.HandlerInput<H, F>, priority?: number): R;
}["on"];

type UntilOnMethod<H, F> = {
    on(this: object, handler: Emitter.HandlerInput<H, F>, priority?: number): H;
    on(this: object, owner: Owner | null, handler: Emitter.HandlerInput<H, F>, priority?: number): H;
}["on"];

type OffMethod<H, F, R> = {
    off(this: object, handler: Emitter.HandlerInput<H, F>, priority?: number): R;
}["off"];

type EmitMethod<H, F> = {
    emit(this: object, ...args: ArgsOf<F>): H;
}["emit"];

type FirstMethod<F> = {
    first(this: object, ...args: ArgsOf<F>): UndefinedFromVoid<ReturnOf<F>> | undefined;
}["first"];

type ReduceMethod<F> = {
    reduce<A extends ReturnOf<F> & ArgsOf<F>[0]>(this: object, value: A, ...args: TailOf<ArgsOf<F>>): undefined extends A ? ReturnOf<F> : A;
}["reduce"];

type CollectMethod<F> = {
    collect(this: object, ...args: ArgsOf<F>): Array<ReturnOf<F>>;
}["collect"];

type AsyncMethod<F> = {
    async(this: object, ...args: ArgsOf<F>): Promise<Array<Awaited<ReturnOf<F>>>>;
}["async"];

type NextMethod<F> = {
    next(this: object, signal?: AbortSignal | Owner | null, priority?: number): Promise<ArgsOf<F>>;
}["next"];

type HasMethod<H, F> = {
    has(this: object, handler?: Emitter.HandlerInput<H, F>, priority?: number): boolean;
}["has"];

type LimitMethod<R> = {
    limit(this: object, max: number): R;
}["limit"];

export class Emitter<out H, out E> {
    private readonly eventHost;
    private static classEmitters;
    /**
     * Receives misuse reports from every emitter and element event, for the whole process, like `traceOrphans`.
     * `null` restores the default, which logs each kind of warning for each event once through `console.warn`.
     */
    static warnings(handler: ((warning: Emitter.Warning) => void) | null): void;
    /** Class-level subscriptions: they apply to every instance of the class and of its subclasses, including ones defined later. */
    static of<THost extends {
        readonly event: Emitter<unknown, unknown>;
    }>(cls: {
        readonly prototype: THost;
    }): Emitter.ClassLevel<THost, EventsOf<THost>>;
    private readonly classInfo;
    private instanceLists;
    private wheres;
    /** Each where slot's picked handlers, read by every emit of an event with a where; valid while `wherePicksEpoch` is the where epoch. */
    private wherePicks;
    private wherePicksEpoch;
    private cellLimits;
    private closedValue;
    private emitView;
    private firstView;
    private reduceView;
    private hasView;
    private verbViews;
    /** @param eventHost The value handlers receive first, and whose class selects class-level subscriptions. `null` fires instance subscriptions only. */
    constructor(eventHost: H);
    /** Whether this emitter is closed: it fires nothing and subscribing warns instead of subscribing. */
    get closed(): boolean;
    /** `emitter.on.x(owner, handler, priority?)`: subscribes until `owner` disposes. A `null` owner lives as long as the emitter. */
    get on(): Emitter.On<H, E>;
    /** `emitter.once.x(owner, handler, priority?)`: like `on`, consumed by the first emit it fires in. */
    get once(): Emitter.On<H, E>;
    /** `emitter.off.x(handler, priority?)`: removes the subscription with this handler and priority. Returns the host. */
    get off(): Emitter.Off<H, E>;
    /** The same subscribing verbs with the host as the owner. */
    get owned(): Emitter.Owned<H, E>;
    /**
     * `emitter.emit.x(...args)`, or `emitter.emit("x", ...args)` for an event named at runtime: fires every handler. Returns the host.
     * The view is a function without `Function.prototype`, so `emit.call`, `emit.apply`, `emit.bind` and `emit.toString` are events like
     * any other, and events named `name` or `length` are reached by calling.
     */
    get emit(): Emitter.Emit<H, E>;
    /** `emitter.first.x(...args)`: fires every handler, returning the first non-nullish result in priority order. */
    get first(): Emitter.First<E>;
    /**
     * `emitter.reduce.x(value, ...args)`: threads the first argument through every handler, returning the last result.
     *
     * For decisions made from one call's arguments, like the damage of one hit from one attacker. A value that is state, read by formulas,
     * stats or UI, belongs in a model's derived, shaped by plugins through `compose`, so it stays cached and its `$x` hears changes.
     * @example
     * ```
     * Emitter.of(Human).on.getDamageTaken(mod, (human, damage, attacker) => attacker.undead ? damage * 2 : damage);
     * const taken = human.event.reduce.getDamageTaken(rawDamage, attacker);
     * ```
     */
    get reduce(): Emitter.Reduce<E>;
    /** `emitter.collect.x(...args)`: fires every handler, returning their results. */
    get collect(): Emitter.Collect<E>;
    /** `await emitter.async.x(...args)`: fires handlers one at a time in priority order, awaiting each. */
    get async(): Emitter.Async<E>;
    /** `await emitter.parallel.x(...args)`: fires every handler, awaiting all of them together. */
    get parallel(): Emitter.Async<E>;
    /** `await emitter.next.x(signal?, priority?)`: the arguments of the next emit. An aborted signal or disposed owner rejects with the abort reason. */
    get next(): Emitter.Next<E>;
    /**
     * `emitter.has.x()`: whether emitting would fire anything, for skipping expensive argument construction.
     * `emitter.has.x(handler, priority?)`: whether this emitter holds that exact subscription, as `off` would remove it.
     */
    get has(): Emitter.Has<H, E>;
    /** `emitter.when.x`: a trigger for {@link Emitter.until} that fires on this event. */
    get when(): Emitter.When<E>;
    /** `emitter.limit.x(max)`: how many subscriptions this event can have before the `possible-leak` warning. Returns the host. */
    get limit(): Emitter.Limit<H, E>;
    /** Starts a subscription that ends at the first of `triggers`: an event from `when`, an owner disposing, a state changing, or a promise settling. */
    until(...triggers: Emitter.Trigger[]): Emitter.Until<H, E>;
    /** Prevents further subscriptions and emits and releases every instance subscription. Class-level subscriptions are unaffected. */
    close(): void;
    /** Reopens a closed emitter, with no instance subscriptions. An emitter whose host owner has disposed stays closed. */
    open(): void;
    private verbView;
    private snapshotCell;
    /** The handlers that fire for this host: the class's and its own, less those whose where is `false` for it. */
    private handlersFor;
    private pickWhere;
    private dropWherePicks;
    private whereStatesChanged;
    private eventsClosed;
    private eventOwner;
    private subscribeCell;
    private unsubscribeCell;
    private setCellLimit;
    private hasHandlers;
    private nextValue;
}

export namespace Emitter {
    /** A handler for event signature `F` on host `H`. */
    type Handler<H, F> = (host: H, ...args: ArgsOf<F>) => ReturnOf<F>;
    /** A handler, or a state holding one, which follows it and fires nothing while it holds `null`. */
    type HandlerInput<H, F> = Handler<H, F> | State.Readonly<Handler<H, F> | null | undefined>;
    /**
     * Which instances class-level subscriptions fire for, as a state per instance. It is called once per instance, and again only after the
     * subscriptions of the instance's class change. The states it returns are followed, so when one changes only the instances that returned it
     * pick again, and a state per instance, such as one forwarded from the instance's own type, stays cheap.
     */
    type Where<H> = (host: H) => State.Readonly<boolean>;
    /**
     * Which key an instance has, as the instance's own state, for a keyed {@link ClassLevel.where}. It is called once per instance, and again
     * only after the subscriptions of the instance's class change.
     */
    type WhereKey<H, K> = (host: H) => State.Readonly<K>;
    /**
     * Whether the instances whose key holds `key` fire, as one state shared by all of them. It is called once per key value, keys compared as
     * `Map` keys are, and that state is followed once for every instance with the key.
     */
    type WhereKeyFilter<K> = (key: K) => State.Readonly<boolean>;
    /** Class-level subscribing verbs limited by a {@link Where}, returned by `Emitter.of(C).where`. */
    interface ClassWhere<out H, out E> {
        readonly on: {
            [K in keyof E]-?: ClassOnMethod<H, E[K]>;
        };
        readonly once: {
            [K in keyof E]-?: ClassOnMethod<H, E[K]>;
        };
        readonly self: {
            [K in keyof E]-?: ClassOnMethod<H, E[K]>;
        };
    }
    type On<H, E> = {
        [K in keyof E]-?: OnMethod<H, E[K], H>;
    };
    type Off<H, E> = {
        [K in keyof E]-?: OffMethod<H, E[K], H>;
    };
    type OwnedOn<H, E> = {
        [K in keyof E]-?: OwnedOnMethod<H, E[K], H>;
    };
    type UntilOn<H, E> = {
        [K in keyof E]-?: UntilOnMethod<H, E[K]>;
    };
    /** Events named `name` or `length` are reached by calling, as `emit("name", ...)`: the view is a function, which keeps both. */
    type Emit<H, E> = {
        [K in keyof E]-?: EmitMethod<H, E[K]>;
    } & EmitCall<H, E>;
    type EmitCall<H, E> = <K extends keyof E>(event: K, ...args: ArgsOf<E[K]>) => H;
    type First<E> = {
        [K in keyof E]-?: FirstMethod<E[K]>;
    };
    type Reduce<E> = {
        [K in keyof E]-?: ReduceMethod<E[K]>;
    };
    type Collect<E> = {
        [K in keyof E]-?: CollectMethod<E[K]>;
    };
    type Async<E> = {
        [K in keyof E]-?: AsyncMethod<E[K]>;
    };
    type Next<E> = {
        [K in keyof E]-?: NextMethod<E[K]>;
    };
    type Has<H, E> = {
        [K in keyof E]-?: HasMethod<H, E[K]>;
    };
    type When<E> = {
        readonly [K in keyof E]-?: EventTrigger;
    };
    type Limit<H, E> = {
        [K in keyof E]-?: LimitMethod<H>;
    };
    /** The subscribing verbs with the host as the owner. */
    interface Owned<out H, out E> {
        readonly on: OwnedOn<H, E>;
        readonly once: OwnedOn<H, E>;
        readonly off: Off<H, E>;
    }
    /** Class-level subscribing verbs, returned by {@link Emitter.of}. */
    interface ClassLevel<out H, out E> {
        /**
         * `on.x(owner, handler, priority?)`: observes every instance of this class and its subclasses. `null` lives as long as the class.
         * At equal priority, observers of a subclass run before observers of its parent.
         */
        readonly on: {
            [K in keyof E]-?: ClassOnMethod<H, E[K]>;
        };
        /** Like `on`, consumed by the first emit it fires in. */
        readonly once: {
            [K in keyof E]-?: ClassOnMethod<H, E[K]>;
        };
        /**
         * `self.x(owner, handler, priority?)`: the class's own behaviour for this event, for every instance of it and its subclasses, like
         * a method. At equal priority it runs after observers, parent class first, so a subclass's behaviour extends its parent's as an
         * override calling `super` would. Ends with `owner`; `null` lives as long as the class.
         */
        readonly self: {
            [K in keyof E]-?: ClassOnMethod<H, E[K]>;
        };
        /**
         * `where(host => state).on.x(owner, handler, priority?)`: like `on`, `once` and `self`, for the instances whose state is `true`.
         * The rest skip it, as if it weren't there, and their `has.x()` doesn't count it. Subscribing the same handler and priority again
         * replaces the where, or removes it when subscribed without one, as it replaces the owner.
         * @example
         * ```
         * Emitter.of(Doodad).where(doodad => handlesType(doodad.type)).on.specialTick(mod, handler);
         * ```
         */
        where(filter: Where<H>): ClassWhere<H, E>;
        /**
         * `where(host => keyState, key => sharedState).on.x(owner, handler, priority?)`: like `where`, for instances whose state is shared by
         * every instance with the same key. Each instance follows only its own key state, and each key's shared state is asked for and followed
         * once, so thousands of instances of a few keys allocate and link nothing per instance.
         * @example
         * ```
         * Emitter.of(Doodad).where(doodad => doodad.$type, type => handlesType(type)).on.specialTick(mod, handler);
         * ```
         */
        where<K>(key: WhereKey<H, K>, filter: WhereKeyFilter<K>): ClassWhere<H, E>;
        /** `off.x(handler, priority?)`: removes an `on` or `once` subscription made at this class. */
        readonly off: {
            [K in keyof E]-?: OffMethod<H, E[K], void>;
        };
        /** `has.x()`: whether any class-level handler applies here. `has.x(handler, priority?)`: whether `on` or `once` holds it at this class. */
        readonly has: Has<H, E>;
        /** `when.x`: a trigger for {@link Emitter.until} that fires when any instance emits this event. */
        readonly when: When<E>;
        readonly limit: {
            [K in keyof E]-?: LimitMethod<void>;
        };
    }
    /** A trigger firing on one event, from `emitter.when.x` or a component's `event.when.x`. */
    interface EventTrigger {
        readonly emitter: object;
        readonly event: string;
    }
    /** A trigger firing on the changes of a state that its filter accepts, from `state.when(filter)`, `state.whenTruthy` or `state.whenFalsy`. */
    interface ChangeTrigger {
        readonly state: State.Readonly<unknown>;
    }
    /**
     * What can end an {@link Emitter.until} subscription or play a class animation: an event, a filtered state change, a state on any change
     * whatever the value, an owner disposing or a promise settling.
     */
    type Trigger = EventTrigger | ChangeTrigger | Owner | State.Readonly<unknown> | PromiseLike<unknown>;
    /** A subscription being limited by triggers. */
    interface Until<out H, out E> {
        until(...triggers: Trigger[]): Until<H, E>;
        /** `on.x(handler, priority?)` ends at the triggers. `on.x(owner, handler, priority?)` also ends at `owner`, without ending other subscriptions made through this `until`. */
        readonly on: UntilOn<H, E>;
        /** Like `on`, consumed by the first emit it fires in. */
        readonly once: UntilOn<H, E>;
    }
    type Warning = {
        readonly kind: "closed-subscribe" | "closed-emit" | "until-released";
        readonly event: string;
        readonly host: unknown;
    } | {
        readonly kind: "possible-leak";
        readonly event: string;
        readonly host: unknown;
        readonly count: number;
        readonly max: number;
    };
}

type EventsOf<THost extends {
    readonly event: Emitter<unknown, unknown>;
}> = THost["event"] extends Emitter<unknown, infer E> ? E : never;

export interface CollectionExtensions<T> {
}

export abstract class Collection<T> extends CollectionCore<Collection.Change<T>> implements Iterable<T> {
    /** The number of items. */
    abstract get length(): number;
    /** The item at `index`, counting back from the end when negative, or undefined when out of range. */
    abstract at(index: number): T | undefined;
    abstract [Symbol.iterator](): Iterator<T>;
    /** The first index of `item`, by `===`, or -1. */
    indexOf(item: T): number;
    /** Whether the collection has `item`, by SameValueZero, as `Array.includes`. */
    includes(item: T): boolean;
    /** A copy of the items, as an array. */
    toArray(): T[];
    /** The number of items, as a State. */
    get $length(): State.Readonly<number>;
    /**
     * Whatever is at `index`, or null when out of range, as a State. It hears every change that moves something into or out
     * of that index, like an insert before it. The same State is returned for an index while anything links it.
     * A negative or non-integer index is reported, and gives a State that is always null.
     */
    $at(index: number): State.Readonly<T | null>;
    /**
     * Records that `item` was inserted at `index`, for subclasses: call right after that one change, before the next, so watchers
     * reading the collection while they hear it see it as the record describes. The same goes for every emitter.
     */
    protected emitInsert(index: number, item: T): void;
    /** Records that `item` was removed from `index`, for subclasses: call after the items changed. */
    protected emitRemove(index: number, item: T): void;
    /** Records that the item at `index` became `item`, for subclasses: call after the items changed. */
    protected emitReplace(index: number, item: T, previous: T): void;
    /** Records that the items changed wholesale, for subclasses: call after the items changed. */
    protected emitReset(): void;
    /**
     * Changes `items`, the array this collection reads from, into `next`, as the few insertions, removals and replacements that
     * cover the stretch that differs, emitting each and heard as one change.
     */
    protected syncItems(items: T[], next: readonly T[]): void;
    protected refreshAspects(change: Collection.Change<T>): void;
    /**
     * Returns the Collection class for prototype extension, so every collection, kitsui's and yours, gains the members you add.
     * Declare them on {@link CollectionExtensions}.
     */
    static extend<T = unknown>(): abstract new (owner: Owner | "unowned") => Collection<T>;
}

export interface Collection<T> extends CollectionExtensions<T> {
}

export namespace Collection {
    /**
     * One change to a collection, in order: an item inserted, removed or replaced at an index, or a reset, where everything may
     * have changed. A move is a remove followed by an insert. Views apply these to update themselves.
     */
    type Change<T> = {
        readonly kind: "insert";
        readonly index: number;
        readonly item: T;
    } | {
        readonly kind: "remove";
        readonly index: number;
        readonly item: T;
    } | {
        readonly kind: "replace";
        readonly index: number;
        readonly item: T;
        readonly previous: T;
    } | {
        readonly kind: "reset";
    };
}

function sameValueZero(a: unknown, b: unknown): boolean;

function isCollection(value: unknown): value is Collection<unknown>;

interface CollectionSource<C> {
    readonly value: C;
    subscribe(owner: Owner, listener: (value: C) => void): CleanupFunction;
    subscribeImmediate(owner: Owner, listener: (value: C) => void): CleanupFunction;
}

function collectionSource<C extends CollectionCore<unknown>>(collection: C): CollectionSource<C>;

export interface CollectionWatcher<CHANGE> {
    collectionChanged(change: CHANGE): void;
}

export abstract class CollectionCore<CHANGE> extends Owner {
    private version;
    /** Replaced, never changed in place, so a delivery can walk the array it started with. */
    private watchers;
    /** Made by the first `$` read. */
    private aspects;
    private watchCount;
    private delivering;
    private queued;
    /** @param owner Disposes this with it; `"unowned"` for a collection that lives as long as it's referenced, like a view. */
    constructor(owner: Owner | "unowned");
    /** Counts every change; a view rebuilt from this remembers the count it saw. @internal */
    get _version(): number;
    /** Changes once per change, so its queued listeners hear once per flush after any. @internal */
    get _changed(): State.Readonly<number>;
    /**
     * One value worked out from the whole collection, as a read-only State. `read` runs only when something reads or listens
     * after a change, at most once per change: a change made of several records, like a move, runs it once, after every view
     * caught up. Item States are followed through views, like `$map(item => item.$title).$compute(titles => titles.toArray())`;
     * a State read inside `read` is not.
     *
     * @param read Works out the value from this collection's current items.
     * @param equals Decides whether a new value is a change listeners hear.
     */
    $compute<R>(read: (collection: this) => R, equals?: StateEqualityFunction<R>): State.Readonly<R>;
    /** Whether anything watches this: a watcher, or a linked `$` State. */
    protected get watched(): boolean;
    /** Whether a change record needs the index it happened at: some watcher or `$at` reads it. */
    protected get needsIndex(): boolean;
    /** Runs when this starts or stops being watched. */
    protected watchedChanged(_watched: boolean): void;
    /** Refreshes the linked `$` States a change reaches, with the `refresh` methods; watchers have already heard it. */
    protected abstract refreshAspects(change: CHANGE): void;
    /** Starts delivering this collection's change records to `watcher`, until the returned cleanup. @internal */
    _watch(watcher: CollectionWatcher<CHANGE>): () => void;
    /**
     * A `$` State reading `read()`, the same one for this tag and key while anything links it. `whole` ones are refreshed by
     * {@link refreshWhole}, `index` ones, keyed by index, by {@link refreshIndexes}, and `key` ones by {@link refreshKey}.
     */
    protected aspect<T>(reach: "whole" | "index" | "key", tag: string, key: unknown, read: () => T, equals?: StateEqualityFunction<T>): State.Readonly<T>;
    private registry;
    /**
     * Counts a change, and delivers it if anything watches; `change` is only called then, so an unwatched change allocates nothing.
     * Watchers hear it at once, and views pass it on to theirs. The `$` States it reaches refresh only once every view has, so no
     * listener ever sees a view behind its source.
     */
    protected changed(change: () => CHANGE): void;
    /**
     * Runs `run`, holding back `$` State refreshes until it's done, so one change made of several records, like a move, is heard
     * as a whole and never half done.
     */
    protected batch(run: () => void): void;
    /** Counts a change nobody needs to hear, like a view rebuilding itself while unwatched. */
    protected touch(): void;
    protected refreshWhole(): void;
    protected refreshKey(key: unknown): void;
    protected refreshKeys(): void;
    /** Refreshes the index States at `from` and after, or only at `from` when `only` is set. */
    protected refreshIndexes(from: number, only?: boolean): void;
    protected beforeDispose(): void;
    private deliver;
    private refreshAfter;
    private countWatch;
}

function batchChanges(run: () => void): void;

export abstract class CollectionView<T, SOURCE extends CollectionCore<unknown> = Collection<T>> extends Collection<T> {
    protected readonly source: SOURCE;
    /** The view's items. Change them only through the emitters, so watchers hear. */
    protected items: T[];
    private readonly link;
    private inputLists;
    constructor(source: SOURCE);
    get length(): number;
    at(index: number): T | undefined;
    indexOf(item: T): number;
    includes(item: T): boolean;
    [Symbol.iterator](): Iterator<T>;
    /** @internal */
    get _version(): number;
    /** Computes every item from the source. Runs on first read, after a source reset, and on reads after unwatched changes. */
    protected abstract rebuild(): T[];
    /** Applies one source change, other than a reset, while watched. */
    protected abstract sourceChanged(change: Exclude<CollectionView.SourceChange<SOURCE>, {
        readonly kind: "reset";
    }>): void;
    /** Whether something this view reads besides its source and its item inputs changed while unwatched. */
    protected isStale(): boolean;
    /** Runs when the view starts or stops being watched, after it started or stopped following its source. */
    protected liveChanged(_live: boolean): void;
    /**
     * Callback results, one per source item, for a callback that may return a State per item. They are followed while this
     * view is watched; `changed` hears one changing, with its item's index, and should update that item.
     */
    protected itemInputs<S, U>(select: (item: S) => ItemInput<U>, changed: (index: number, value: U, previous: U) => void): ItemInputs<S, U>;
    protected insertAt(index: number, item: T): void;
    protected removeAt(index: number): T;
    protected replaceAt(index: number, item: T): void;
    /** Replaces every item, as one reset. */
    protected resetTo(items: T[]): void;
    /** Changes the items into `next`, as the few insertions, removals and replacements that cover the stretch that differs. */
    protected syncTo(next: readonly T[]): void;
    protected watchedChanged(watched: boolean): void;
}

export namespace CollectionView {
    /** The change records a view's source sends. */
    type SourceChange<SOURCE> = SOURCE extends CollectionCore<infer CHANGE> ? CHANGE : never;
    /** A sequence change a view applies in `sourceChanged`: anything but a reset. */
    type ItemChange<T> = Exclude<Collection.Change<T>, {
        readonly kind: "reset";
    }>;
}

export type ItemInput<U> = U | State.Readonly<U>;

export class ItemInputs<S, U> {
    private readonly select;
    private readonly changed;
    private entries;
    private live;
    /**
     * @param select The view's callback.
     * @param changed Hears a followed State change one item's value, with that item's index.
     */
    constructor(select: (item: S) => ItemInput<U>, changed: (index: number, value: U, previous: U) => void);
    get length(): number;
    /** The callback's current result for the item at `index`. */
    value(index: number): U;
    /** The source item at `index`. */
    item(index: number): S;
    /** Whether a State some item's result follows has moved since it was read; only meaningful while not live. */
    get stale(): boolean;
    /** Replaces every entry, running the callback for each item. */
    reset(items: Iterable<S>): void;
    /** @returns The callback's result for the inserted item. */
    insert(index: number, item: S): U;
    /** @returns The removed item's last result. */
    remove(index: number): U;
    /** @returns The callback's result for the new item. */
    replace(index: number, item: S): U;
    /** Starts or stops following each item's State. */
    setLive(live: boolean): void;
    private make;
    private follow;
    private stateChanged;
    private stopAll;
}

export type FlatMapResult<U> = readonly U[] | Collection<U>;

class FlatMapView<S, U> extends CollectionView<U, Collection<S>> {
    private readonly select;
    private parts;
    private live;
    constructor(source: Collection<S>, select: (item: S) => FlatMapResult<U>);
    protected rebuild(): U[];
    protected sourceChanged(change: CollectionView.ItemChange<S>): void;
    protected isStale(): boolean;
    protected liveChanged(live: boolean): void;
    private part;
    private follow;
    private partChanged;
    /** Where the part at `index` starts in the view. */
    private offset;
}

export interface MapCollectionExtensions<K, V> {
}

export abstract class MapCollection<K, V> extends CollectionCore<MapCollection.Change<K, V>> implements Iterable<[K, V]> {
    abstract get size(): number;
    abstract get(key: K): V | undefined;
    abstract has(key: K): boolean;
    abstract keys(): MapIterator<K>;
    abstract values(): MapIterator<V>;
    abstract entries(): MapIterator<[K, V]>;
    [Symbol.iterator](): MapIterator<[K, V]>;
    /** The number of entries, as a State. */
    get $size(): State.Readonly<number>;
    /** The value at `key`, or null when absent, as a State that hears only that key. The same State while anything links it. */
    $get(key: K): State.Readonly<V | null>;
    /** Whether `key` is present, as a State that hears only that key coming and going. */
    $has(key: K): State.Readonly<boolean>;
    /** Records that `key` now maps to `value`, for subclasses: call after the entries changed. */
    protected emitSet(key: K, value: V, previous: V | undefined, added: boolean): void;
    /** Records that `key`, which mapped to `value`, was deleted, for subclasses: call after the entries changed. */
    protected emitDelete(key: K, value: V): void;
    /** Records that the entries changed wholesale, for subclasses: call after the entries changed. */
    protected emitReset(): void;
    protected refreshAspects(change: MapCollection.Change<K, V>): void;
    /** Returns the MapCollection class for prototype extension. Declare added members on {@link MapCollectionExtensions}. */
    static extend<K = unknown, V = unknown>(): abstract new (owner: Owner | "unowned") => MapCollection<K, V>;
}

export interface MapCollection<K, V> extends MapCollectionExtensions<K, V> {
}

export namespace MapCollection {
    /** One change to a map, in order: a key set (`added` when it's new), a key deleted, or a reset, where anything may have changed. */
    type Change<K, V> = {
        readonly kind: "set";
        readonly key: K;
        readonly value: V;
        readonly previous: V | undefined;
        readonly added: boolean;
    } | {
        readonly kind: "delete";
        readonly key: K;
        readonly value: V;
    } | {
        readonly kind: "reset";
    };
}

export class StateList<T> extends Collection<T> {
    private items;
    /**
     * @param owner Disposes the list with it.
     * @param items The first items, copied.
     */
    constructor(owner: Owner, items?: Iterable<T>);
    get length(): number;
    at(index: number): T | undefined;
    indexOf(item: T): number;
    includes(item: T): boolean;
    [Symbol.iterator](): Iterator<T>;
    /** Adds items to the end. @returns The new length. */
    push(...items: T[]): number;
    /** Removes the last item. @returns It, or undefined when the list is empty. */
    pop(): T | undefined;
    /** Inserts items at `index`, from 0 to the length, shifting later ones along. */
    insert(index: number, ...items: T[]): this;
    /** Removes the item at `index`. @returns It, or undefined when skipped. */
    removeAt(index: number): T | undefined;
    /** Removes the first `item`, by `===`. @returns Whether it was there. */
    remove(item: T): boolean;
    /** Moves the item at `from` to `to`, both indexes of the list as it is now. */
    move(from: number, to: number): this;
    /** Replaces the item at `index`. */
    set(index: number, item: T): this;
    /** Removes every item. */
    clear(): this;
    /** Replaces every item at once, as one change. */
    replace(items: Iterable<T>): this;
    private checkIndex;
}

export class StateMap<K, V> extends MapCollection<K, V> {
    private entriesByKey;
    /**
     * @param owner Disposes the map with it.
     * @param entries The first entries, copied.
     */
    constructor(owner: Owner, entries?: Iterable<readonly [K, V]>);
    get size(): number;
    get(key: K): V | undefined;
    has(key: K): boolean;
    keys(): MapIterator<K>;
    values(): MapIterator<V>;
    entries(): MapIterator<[K, V]>;
    set(key: K, value: V): this;
    /** @returns Whether `key` was there. */
    delete(key: K): boolean;
    /** Removes every entry. */
    clear(): this;
    /** Replaces every entry at once, as one change. */
    replace(entries: Iterable<readonly [K, V]>): this;
}

export class StateSet<T> extends Collection<T> {
    private items;
    /**
     * @param owner Disposes the set with it.
     * @param items The first items, copied.
     */
    constructor(owner: Owner, items?: Iterable<T>);
    get length(): number;
    /** The number of items, as `length`. */
    get size(): number;
    /** The number of items, as a State, as `$length`. */
    get $size(): State.Readonly<number>;
    /** In insertion order; walks the set, so prefer iterating to reading many indexes. */
    at(index: number): T | undefined;
    has(item: T): boolean;
    includes(item: T): boolean;
    [Symbol.iterator](): Iterator<T>;
    /** Whether the set has `item`, as a State that hears only changes to that item. */
    $has(item: T): State.Readonly<boolean>;
    /** Adds `item` at the end, unless already there. */
    add(item: T): this;
    /** @returns Whether `item` was there. */
    delete(item: T): boolean;
    /** Removes every item. */
    clear(): this;
    /** Replaces every item at once, as one change. */
    replace(items: Iterable<T>): this;
    indexOf(item: T): number;
    protected refreshAspects(change: Collection.Change<T>): void;
}

type Nullish = null;

export type Mapper<T, TMapped> = (value: T, oldValue?: T) => TMapped;

export const AsyncPending: Readonly<{
    readonly type: "pending";
}>;

export type AsyncPending = typeof AsyncPending;

export interface AsyncResolved<T> {
    readonly type: "resolved";
    readonly value: T;
}

export interface AsyncRejected<E> {
    readonly type: "rejected";
    readonly error: E;
}

export type AsyncResult<T, E> = AsyncPending | AsyncResolved<T> | AsyncRejected<E>;

export type AsyncSettled<T, E> = AsyncResolved<T> | AsyncRejected<E>;

export interface AsyncState<T, E> extends State.Readonly<AsyncResult<T, E>> {
    /**
     * The latest accepted resolved or rejected result, or `null` before the first settlement.
     * Starting a newer evaluation does not clear this State.
     */
    readonly $lastSettled: State.Readonly<AsyncSettled<T, E> | null>;
}

interface RecomputableState<T> extends State.Readonly<T> {
    /**
     * Recomputes the current value of the state by reapplying all mapping and transformation functions.
     * Useful when external conditions affecting the mapped values have changed and a manual update is needed.
     */
    recompute(): void;
}

export type ChangeFilter<T> = (next: T, previous: T) => boolean;

interface Table {
    /** Unique within an inheritance chain; prefixes the class's slots. */
    readonly name: string;
    /** Plain and forward-section keys alike: each is a state, read from its own slot or through a forward. */
    readonly state: readonly string[];
    /** The keys of the declaration's forward section: states read through a forward, which `forward` contributors can't pick. */
    readonly forwards: readonly string[];
    /** Each derived with the state and derived of the lineage it reads unguarded. Order gives each its dirty bit. */
    readonly derived: Readonly<Record<string, readonly string[]>>;
    /**
     * Each derived that compares other reads on every access, with the path each reads as written, `?.` as `.`:
     * `"this.type"`, `"this.description.attack"`. Paths rooted at a state or derived of the lineage are pushed.
     */
    readonly guards: Readonly<Record<string, readonly string[]>>;
    /** Derived whose body runs on every read. */
    readonly volatile: readonly string[];
}

function lock(owner: Owner, locked: State.Readonly<boolean>): void;

function verify(host: object, compare?: (a: unknown, b: unknown) => boolean): Fields.Mismatch[];

function equals(a: unknown, b: unknown): boolean;

const runtime: {
    /** The compose generation, already shifted into the high bits of a dirty word. Never zero, so an unset word reads as stale. */
    generation: number;
    /** How many observed lazy states must be polled every flush. Written by LazyState. */
    observing: number;
    /** Nonzero while a model write must schedule a flush: something is polled and no flush is pending. Written by LazyState. */
    wake: number;
    /** Above zero while a derived computes. Anything that must not run inside one, like a seeded random, can throw on this. */
    computing: number;
    /** The class and key of the last derived a read found changed unpushed, to name in a livelock report. The class, so no host outlives its work. */
    discoveredClass: Function | null;
    discoveredKey: string;
    /** The derived whose discovered change is being passed on now, by host and key. Read by LazyState. */
    discovering: [object, string][];
    /** A lazy state's value may have changed: queues it for the next flush if anything eager listens. Set by LazyState. */
    touch: (_state: unknown) => void;
    /** Every lazy state's value may have changed, after a compose loaded or unloaded. Set by LazyState. */
    touchAll: () => void;
    /** Which derived are polled moved, with no value changed: every observed `$x` sorts itself into or out of polling. Set by LazyState. */
    classifyObserved: () => void;
    /** The `$x` state of a field, made on first use. Set by LazyState. */
    of: (_host: object, _key: string, _writable: boolean) => unknown;
    /** A model's state was written, on a host with a linked `$x` or while `wake` is set. Set by LazyState. */
    onWrite: (_host: object, _key: string) => void;
    /** A state write changed a value on a class with class-wide write listeners. */
    written(host: object, listeners: unknown, value: unknown, previous: unknown): void;
    /** Carries a write to `host[key]` to everything lazy that reads it. */
    propagate(host: object, key: string): void;
    /** A host's pulling links changed: its observed `$x` classify again. Set by LazyState. */
    reclassify: (_host: object) => void;
    /**
     * Whether `host[key]` can change with no write reaching it, through a check, a rerun, or a link to a state that can: its `$x` must
     * be polled, and readers that cache must read it again.
     */
    pushless(host: object, key: string): boolean;
    /** Before the derived `host[key]` trusts its cached value: reads what it may find changed, so the change dirties it. */
    pull(host: object, keys: readonly string[] | null, key: string): void;
    /**
     * A derived just computed `value`: if it changes unpushed and differs, its readers are dirtied and lazy ones told, as for a write.
     * Its watched `$x` aren't touched: they're polled, and a delivery from inside a read could arrive after a newer one.
     */
    discover(host: object, key: string, previous: unknown, value: unknown): void;
    /** A host computes for the first time since a compose or forward change: its pull links classify again. */
    regenerated(host: object): void;
    /** Dirties the derived a state's write reaches in other classes of the lineage. */
    dirty(host: object, target: unknown): void;
    /** Links a forward field's state to its host, for generated forward fields. */
    bindForward(host: object, key: string, state: unknown): State<unknown>;
    /** Drops a generated forward field's link to `state`, bound before the host's constructor set its slots. */
    unbindForward(host: object, key: string, state: unknown): void;
    /** What a plain state field reads while its class has forward contributors for it. */
    forwardRead(host: object, key: string, chain: unknown, own: unknown): unknown;
    /** Writes a plain state field through its pick, if it has one; says whether it did. */
    forwardWrite(host: object, key: string, chain: unknown, value: unknown): boolean;
    /** A plain state field whose `o_` slot is `keys` was written: those forwarded keys select again. */
    ownWrite(host: object, keys: unknown): void;
    enter(): void;
    exit(): void;
    /** Runs composed mappers over a computed value. */
    chain(chain: unknown, host: object, value: unknown): unknown;
};

const accessorMode: {
    closures: boolean;
};

export const Fields: {
    /**
     * Returns a class extending `Base` with the declared fields. Extend it, adding your own members; derived bodies receive the instance.
     * `name` prefixes the class's slots and must be unique within an inheritance chain. A model extending a model inherits its fields.
     *
     * - `state`: writable fields, with their initial values.
     * - `derived`: cached values. `reads` lists the state and derived of the class or its ancestors the body reads: a write to one marks
     *   the value stale. `checks` maps each other read, by its path from `this`, to a function reading it; it is compared on every read.
     *   A check rooted at a state or derived, like `"this.description.attack"` under a derived `description`, is pushed by its writes too.
     *   `volatile` runs the body on every read, for bodies that call methods or loop over other objects.
     * - `forward`: fields that read and write whichever state `select` returns, usually a `$forward` of one of the model's own states.
     *   Made on first use per instance; their `$x` is that state.
     *
     * Every field `x` also gets `$x`, its State, made on first use; an `undefined` value reads as `null` there.
     *
     * Initial state values are shared by every instance, so give objects and arrays their own in the constructor, after `super()`.
     * Don't redeclare a model field as a class field in the subclass: a class field replaces the accessor on the instance, so writes
     * to it reach nothing. Use `declare` for a narrower type.
     */
    define: <BASE extends abstract new (...args: never[]) => object, DECLARATION extends Fields.Declaration>(Base: BASE, name: string, declaration: DECLARATION) => Fields.Model<BASE, DECLARATION>;
    /**
     * Whether a class's `forward` contributor currently picks a State for `host[key]`, so a saver can skip the field. Exact on every call.
     * Fields of a declaration's `forward` section always read through a state, and aren't counted.
     * @example
     * ```
     * if (!Fields.isForwarded(item, "quality")) save(item.quality);
     * ```
     */
    isForwarded(host: object, key: string): boolean;
    /**
     * While `locked` is true, adding or removing composes only marks their class, and going false rebuilds each marked class once.
     * Wrap bursts of compose changes, like loading or unloading mods, in it. Reads stay exact: a derived computing while
     * locked applies the pending rebuild first, so reads in the middle of a burst cost a rebuild each. Several locks hold while
     * any is true. Lasts until the owner is disposed.
     */
    lock: typeof lock;
    /** Recomputes every derived on a host and returns the ones whose cached value was wrong. Development sweep; catches checks or mappers that miss a read. */
    verify: typeof verify;
    /** Makes instances of a class (any constructor visibility) compare by value wherever field values are compared, such as `$x` deciding whether to notify. */
    equality<T>(cls: Function & {
        readonly prototype: T;
    } & (0 extends 1 & T ? {
        readonly prototype: never;
    } : unknown), classEquals: (a: T, b: T) => boolean): void;
    /** `Object.is`, then the equality registered for both values' class. */
    equals: typeof equals;
    /** Above zero while a derived computes. Anything that must not run inside one, like a seeded random, can throw on this. */
    readonly computing: number;
};

type StateFields<S> = {
    -readonly [KEY in keyof S]: S[KEY];
} & {
    readonly [KEY in keyof S & string as `$${KEY}`]: State<Exclude<S[KEY], undefined> | (undefined extends S[KEY] ? null : never)>;
};

type DerivedFields<D> = {
    readonly [KEY in keyof D]: D[KEY] extends Fields.Derived<infer VALUE> ? VALUE : never;
} & {
    readonly [KEY in keyof D & string as `$${KEY}`]: State.Readonly<D[KEY] extends Fields.Derived<infer VALUE> ? Exclude<VALUE, undefined> | (undefined extends VALUE ? null : never) : never>;
};

type ForwardState<F> = F extends (host: never) => infer S ? S : never;

type ForwardValue<F> = ForwardState<F> extends State.Readonly<infer VALUE> ? VALUE : never;

type ForwardFields<F> = {
    -readonly [KEY in keyof F as ForwardState<F[KEY]> extends State<unknown> ? KEY : never]: ForwardValue<F[KEY]>;
} & {
    readonly [KEY in keyof F as ForwardState<F[KEY]> extends State<unknown> ? never : KEY]: ForwardValue<F[KEY]>;
} & {
    readonly [KEY in keyof F & string as `$${KEY}`]: ForwardState<F[KEY]>;
};

type Section<DECLARATION, KEY extends keyof Fields.Declaration> = DECLARATION extends {
    readonly [K in KEY]: infer SECTION;
} ? SECTION : Record<never, never>;

export namespace Fields {
    /** One derived value of a model. */
    interface Derived<VALUE = unknown> {
        /** State and derived of the class or its ancestors the body reads; a write to one marks the value stale. */
        readonly reads?: readonly string[];
        /** Every other read, by its path from `this` (`"this.description.attack"`), to a function reading it. Compared on every read. */
        readonly checks?: Readonly<Record<string, (host: never) => unknown>>;
        readonly get: (host: never) => VALUE;
        /** Runs the body on every read. */
        readonly volatile?: boolean;
    }
    /** What {@link Fields.define} builds a model from. */
    interface Declaration {
        readonly state?: Readonly<Record<string, unknown>>;
        readonly derived?: Readonly<Record<string, Derived>>;
        readonly forward?: Readonly<Record<string, (host: never) => State.Readonly<unknown>>>;
    }
    /** The fields a declaration gives each instance, with a `$x` State for each. */
    type Instance<DECLARATION extends Declaration> = StateFields<Section<DECLARATION, "state">> & DerivedFields<Section<DECLARATION, "derived">> & ForwardFields<Section<DECLARATION, "forward">>;
    /**
     * The class {@link Fields.define} returns: `Base`, plus the declared fields, a `compose` for the derived ones and a `forward` for the state ones.
     */
    type Model<BASE extends abstract new (...args: never[]) => object, DECLARATION extends Declaration> = Omit<BASE, "prototype"> & {
        new (...args: ConstructorParameters<BASE>): InstanceType<BASE> & Instance<DECLARATION>;
        readonly prototype: InstanceType<BASE> & Instance<DECLARATION>;
        readonly compose: Compose<Instance<DECLARATION>, keyof Section<DECLARATION, "derived"> & keyof Instance<DECLARATION>>;
        /**
         * Makes a state field of every instance read and write through another state, chosen per host, the state-field sibling of `compose`.
         * Contributors run in registration order; the first whose `select` returns a live State wins, and `null`, `undefined` or a disposed
         * state pick nothing. With no pick, the field keeps its own value, which reads return again once the pick goes. A host's pick is
         * kept until its `input` states change, the host is released, the picked state is disposed, or contributors are added or removed;
         * `select` runs only then. An input selecting the host's own plain state fields as `$x` costs the host nothing: a write to one
         * selects again, and a host that picks nothing keeps only a bit. Picks stay owned by whoever made them, and writing through a
         * readonly one throws. Until the host is released or disposed, its inputs and pick hold it. Lasts until the owner is disposed.
         *
         * ```ts
         * Item.forward.quality(mod, item => ({ held: item.$heldDoodad }), (item, { held }) => held?.$quality);
         * Item.forward.quality(mod, item => item.sharedQuality);
         * ```
         */
        readonly forward: Forwards<Instance<DECLARATION>, keyof Section<DECLARATION, "state"> & keyof Instance<DECLARATION>>;
        /**
         * Hears every write that changes a state field on any instance of the class or a subclass, inside the write, with the new and
         * previous values. Costs instances nothing. A listener on a subclass hears only that subclass's instances; listeners run concrete
         * class first, then up the chain, each in registration order. A field a `forward` contributor picks a state for hears every change
         * of that state's value, made through the field or straight to the state, once the host has read or written the field; the state's
         * own host hears it too. Picking another state is no write, so it fires nothing. A `null` owner lives as long as the class.
         *
         * ```ts
         * Item.written.durability(owner, (item, durability, previous) => finder.invalidate(item));
         * ```
         */
        readonly written: Writes<Instance<DECLARATION>, keyof Section<DECLARATION, "state"> & keyof Instance<DECLARATION>>;
    };
    /** Adds a class-wide listener for writes to one state field. */
    interface Writer<HOST, VALUE> {
        (owner: Owner | null, listener: (host: HOST, value: VALUE, previous: VALUE) => void): void;
    }
    /** The static `written` of a class, for the named state members. */
    type Writes<HOST, KEYS extends keyof HOST> = {
        readonly [KEY in KEYS]: Writer<HOST, HOST[KEY]>;
    };
    interface Mismatch {
        readonly key: string;
        readonly cached: unknown;
        readonly fresh: unknown;
    }
    /** What an input selects for a host: one state, a tuple of them, or a record of them by name. */
    type Input = State.Readonly<unknown> | readonly State.Readonly<unknown>[] | {
        readonly [name: string]: State.Readonly<unknown>;
    };
    /** The values a mapper receives for an input: the state's value, or a tuple or record of values, as `State.Group` gives them. */
    type InputValue<INPUT extends Input> = INPUT extends State.Readonly<infer VALUE> ? VALUE : {
        readonly [KEY in keyof INPUT]: INPUT[KEY] extends State.Readonly<infer VALUE> ? VALUE : never;
    };
    /**
     * Maps a derived value until the owner is disposed. The value stays cached between reads.
     *
     * With an input, `input(host)` runs on each compute and its states are watched for that host: a change dirties the derived
     * at once, so the next read is exact. Pass a tuple, or a record of states by name, for several: the mapper gets their values the same
     * way, a record like `State.Group`'s value without a State per host.
     * A host with inputs must be an Owner; it owns its watching, so its release or disposal stops it, and until then the states it
     * watches hold it. A `$x` of the host itself is watched through its own setter, so it's exact too, and costs the host nothing: asked
     * for while the input runs, it isn't kept.
     *
     * Mappers read host data through inputs or the derived body, never `host.x` directly: nothing watches that read, so its value goes
     * stale. `verify` catches it in development.
     *
     * Compose is for values that are state: read by formulas, stats or UI. For a decision made from one call's arguments, like whether
     * a creature can move in one direction, use an `Emitter`'s `first` or `reduce`.
     * @example
     * ```
     * Item.compose.attack(mod, (item, attack) => attack + 2);
     * const multiplier = State(mod, 1.5);
     * Item.compose.attack(mod, () => multiplier, (item, attack, scale) => Math.round(attack * scale));
     * Human.compose.defense(mod, human => human.$tactics, (human, defense, tactics) => defense + tactics);
     * Human.compose.defense(mod, human => ({ tactics: human.$tactics, armor: human.$armor }), (human, defense, { tactics, armor }) => defense + tactics + armor);
     * ```
     */
    interface Composer<HOST, VALUE> {
        (owner: Owner, mapper: (host: HOST, value: VALUE) => VALUE): void;
        <const INPUT extends Input>(owner: Owner, input: (host: HOST) => INPUT, mapper: (host: HOST, value: VALUE, input: InputValue<INPUT>) => VALUE): void;
    }
    /** The static `compose` of a class, for the named derived members. */
    type Compose<HOST, KEYS extends keyof HOST> = {
        readonly [KEY in KEYS]: Composer<HOST, HOST[KEY]>;
    };
    /**
     * The State a forwarded field of `VALUE` reads and writes through: the same State type `$x` gives that field, so `null` stands in for `undefined`.
     */
    type Picked<VALUE> = State<Exclude<VALUE, undefined> | (undefined extends VALUE ? null : never)>;
    /**
     * Makes a state field of `HOST` read and write through the State `select` picks for each host, as a forward does. With `input`, the
     * input states are watched per host and `select` runs again when they change. The first contributor to pick a live State wins.
     * @example
     * ```
     * Item.forward.quality(mod, item => ({ held: item.$heldDoodad }), (item, { held }) => held?.$quality);
     * ```
     */
    interface Forwarder<HOST, VALUE> {
        (owner: Owner, select: (host: HOST) => Picked<VALUE> | null | undefined): void;
        <const INPUT extends Input>(owner: Owner, input: (host: HOST) => INPUT, select: (host: HOST, input: InputValue<INPUT>) => Picked<VALUE> | null | undefined): void;
    }
    /** The static `forward` of a class, for the named state members. */
    type Forwards<HOST, KEYS extends keyof HOST> = {
        readonly [KEY in KEYS]: Forwarder<HOST, HOST[KEY]>;
    };
}

/**
 * Function invoked during cleanup to release resources.
 */
export type CleanupFunction = () => void;

type IsAny<T> = 0 extends (1 & T) ? true : false;

type RejectUndefined<T> = IsAny<T> extends true ? T : [undefined] extends [T] ? never : T;

type WidenStateValue<T> = [T] extends [string] ? string : [T] extends [number] ? number : [T] extends [boolean] ? boolean : [T] extends [bigint] ? bigint : [T] extends [symbol] ? symbol : T;

export type StateEqualityFunction<T> = (currentValue: T, nextValue: T) => boolean;

type StateFixFunction<T> = (value: T) => T | void;

export type StateListener<T> = (value: T, previousValue: T) => void;

export type StateUpdater<T> = (currentValue: T) => T | void;

export interface StateOptions<T> {
    /**
     * Custom equality function for comparing state values.
     * Defaults to `Object.is` if not provided.
     */
    equals?: StateEqualityFunction<T>;
    /**
     * Adjusts candidate state values after construction, `set()`, or `update()` resolves them.
     * Runs before equality checks, storage, and listener emission.
     *
     * Like a state updater, it can return a replacement value or `undefined` to keep the candidate value.
     */
    fix?: StateFixFunction<T>;
}

interface StateExtensions<T> {
}

interface StateStaticExtensions {
}

export namespace State {
    /** Public readonly-looking state surface for derived or internally-owned state values. */
    interface Readonly<T> extends StateExtensions<T> {
        readonly disposed: boolean;
        readonly value: T;
        /** The state's owners. A state with several stays alive until the last one disposes. */
        readonly owner: OwnerManipulator<this>;
        isMutable(): this is State<T>;
        subscribe(owner: Owner, listener: StateListener<T>): CleanupFunction;
        subscribeImmediate(owner: Owner, listener: StateListener<T>): CleanupFunction;
        subscribeUnbound(listener: StateListener<T>): CleanupFunction;
        subscribeImmediateUnbound(listener: StateListener<T>): CleanupFunction;
    }
    /**
     * Manages the owners of a state. Owners overlap: the state stays alive while any of them does and disposes with the last.
     * Subscribing never adds an owner here; a subscriber only becomes the implicit owner of an otherwise ownerless state.
     * Constant states from {@link State.Readonly} have no owners and ignore these calls.
     *
     * @example One state per id, shared by every panel showing it:
     * ```
     * const counters = new Map<string, State<number>>();
     * function counter (id: string, panel: Owner): State<number> {
     *   let state = counters.get(id);
     *   if (!state) {
     *     state = State(0);
     *     state.onCleanup(() => counters.delete(id));
     *     counters.set(id, state);
     *   }
     *   return state.owner.add(panel);
     * }
     * ```
     * @typeParam HOST The state returned for fluent chaining.
     */
    interface OwnerManipulator<HOST> {
        /**
         * Adds an owner, keeping the state alive at least as long as it. Adding a current owner again does nothing.
         * An implicit owner is replaced: from then on the state only takes explicit owners, and states that borrowed
         * the implicit owner from it lose theirs unless it is the owner added.
         * Owners that own each other in a cycle never dispose each other.
         * An already disposed owner is reported as uncaught and disposes a state left with no other owner.
         * Adding the state as its own owner is reported as uncaught and skipped.
         */
        add(owner: Owner): HOST;
        /**
         * Removes an owner without disposing the state. A state left with no owner must gain one before the next tick.
         */
        remove(owner: Owner): HOST;
        /**
         * Returns one owner, explicit or implicit, or null when there are none. Which one, when several, is not guaranteed.
         */
        get(): Owner | null;
        /** Returns every current owner. */
        getAll(): Owner[];
    }
}

type MutableStateConstructor = Omit<StateConstructor, "prototype"> & {
    prototype: State<unknown>;
};

export type ExtendableStateClass = MutableStateConstructor & StateStaticExtensions;

interface StateGraph {
    /** Queued (`subscribe`) links only. */
    pending: StateLink<unknown>[];
    scheduled: boolean;
    /** Runs first in every flush, before deliveries are snapshotted, for states that commit lazily, like a model's `$x`. This flush delivers what it queues. */
    prepare: (() => void) | null;
    /** Names what kept changing, for the report of flushes that keep scheduling each other. */
    describeLoop: (() => string) | null;
    flushing: boolean;
    /** The running flush scheduled the next one. */
    chainedNext: boolean;
    /** How many flushes in a row were each scheduled by the one before. */
    chain: number;
}

type StateInternalOptions<T> = StateOptions<T> & {
    graph?: StateGraph;
    /** Needs no owner and never takes a subscriber's as its own, for states another object keeps alive, like a collection's aspects. */
    detached?: boolean;
};

function createStateGraph(): StateGraph;

function flushGraph(graph: StateGraph): void;

function scheduleGraphFlush(graph: StateGraph): void;

abstract class CleanupLink {
    cleanupOwner: OwnerClass | null;
    previousCleanup: CleanupLink | null;
    nextCleanup: CleanupLink | null;
    /** Runs once when the owner this link is registered on disposes. */
    abstract runCleanup(): void;
    /** Unregisters this link from its owner without running it. */
    releaseCleanup(): void;
}

class DisposeLink extends CleanupLink {
    private readonly target;
    constructor(target: OwnerClass);
    runCleanup(): void;
}

function linkCleanup(owner: OwnerClass, link: CleanupLink): void;

abstract class OwnerClass {
    private abortController;
    private cleanupHead;
    private cleanupTail;
    private ownerFlags;
    /** @hidden */
    constructor();
    /**
     * Whether this owner has been disposed.
     * @readonly
     */
    get disposed(): boolean;
    /**
     * Whether this owner is currently executing its synchronous disposal lifecycle.
     * This remains true through pre-disposal hooks, cleanup functions, and post-disposal hooks.
     * @readonly
     */
    get disposing(): boolean;
    /**
     * An abort signal for work scoped to this owner's lifetime.
     * The signal is created lazily, keeps a stable identity until it aborts, and aborts synchronously when the owner is disposed.
     * @readonly
     */
    get signal(): AbortSignal;
    /**
     * Disposes this owner and invokes all registered cleanup functions.
     * Once disposed, an owner cannot be used again.
     * Subsequent calls to `dispose()` are no-ops.
     * A throwing cleanup or disposal hook is reported as uncaught and the rest still run, so disposing never throws.
     */
    dispose(): void;
    /**
     * Releases everything bound to this owner, leaving it alive to own more, for objects that are reused after being removed.
     *
     * Aborts the current {@link signal}, then runs every cleanup registered so far exactly as disposal would, each once and in order,
     * reporting each error as uncaught instead of throwing. Disposal hooks don't run and {@link disposed} stays false. A later read of
     * `signal` gets a fresh one. Cleanups registered while this runs belong to the next release or disposal. Does nothing once disposed.
     *
     * Protected because kitsui's own owners, such as components and states, register cleanups on themselves that assume they run once.
     * A subclass whose lifetime supports reuse can widen it to public.
     */
    protected release(): void;
    /**
     * Registers a cleanup function to be invoked when this owner is disposed.
     * If the owner is already disposed, the cleanup function is invoked immediately.
     * @param cleanupFunction Function to invoke during cleanup.
     * @returns A function that unregisters the cleanup function. Calling it prevents the cleanup function from being invoked later.
     */
    onCleanup(cleanupFunction: CleanupFunction): CleanupFunction;
    /**
     * Registers a cleanup function to be invoked when this owner is disposed, while binding the registration to another owner.
     * If the registration owner is disposed first, the cleanup function is unregistered without being invoked.
     * @param owner Owner that manages the cleanup registration lifetime.
     * @param cleanupFunction Function to invoke during cleanup.
     * @returns A function that unregisters the cleanup function from both owners.
     */
    onCleanup(owner: Owner, cleanupFunction: CleanupFunction): CleanupFunction;
    /**
     * Hook invoked before cleanup functions run during disposal.
     * Subclasses may override to perform custom pre-disposal logic.
     * @protected
     */
    protected beforeDispose(): void;
    /**
     * Hook invoked after all cleanup functions have run during disposal.
     * Subclasses may override to perform custom post-disposal logic.
     * @protected
     */
    protected afterDispose(): void;
}

export type Owner = OwnerClass;

type OwnerConstructor = (abstract new () => Owner) & {
    (): Owner;
    prototype: Owner;
};

export const Owner: OwnerConstructor;

function isOwner(value: unknown): value is Owner;

function pushlessEpoch(): number;

function pushlessMoved(): void;

abstract class StateLink<T> extends CleanupLink {
    source: StateClass<T> | null;
    /** Where this sits in its source's link array, so detaching clears the slot instead of searching. */
    slot: number;
    /** Whether this hears every change during the write, rather than once per flush with the first and last value. Only `subscribe` queues. */
    get immediate(): boolean;
    /** Receives a change from the source state. */
    abstract notify(value: T, previousValue: T): void;
    /**
     * The source's value already changed, but its listeners hear later: a lazy state was written, so `notify` waits for the flush.
     * Lazy readers mark themselves stale here to stay exact mid-tick; everything else waits for `notify`.
     */
    invalidate(): void;
    /** Whether this link only reads lazily, through `invalidate`, rather than listening; lazy links don't make their source observed. */
    get lazy(): boolean;
    /** Whether this is a subscriber's own listener, rather than another state following this one. */
    get isListener(): boolean;
    /** The source was disposed. The link is already detached from it and from its owner, and never hears from it again. */
    sourceDisposed(): void;
    runCleanup(): void;
    /** Stops receiving changes and releases the owner registration. Idempotent. */
    unsubscribe(): void;
}

function attachLink<T>(state: StateClass<T>, link: StateLink<T>): void;

function detachLink<T>(state: StateClass<T>, link: StateLink<T>): void;

class StateClass<T> extends OwnerClass {
    private ownerLinks;
    private implicitOwnerDependents;
    private currentValue;
    private equalityFunction;
    private readonly fixFunction;
    private graph;
    private immediateLinks;
    private immediateHoles;
    /** Immediate links that aren't lazy readers, so `linksChanged` can tell eager from lazy linking without a scan. */
    private eagerLinks;
    private queuedLinks;
    private queuedHoles;
    private pendingNotifications;
    /** Counts commits, forced ones included, so readers can tell an in-place `update()` from no change. */
    private changes;
    constructor(owner: Owner | null, initialValue: T, options?: StateInternalOptions<T>, requiresOwner?: boolean);
    /**
     * Lazily creates and memoizes the manipulator for this state's owners.
     */
    get owner(): State.OwnerManipulator<this>;
    /**
     * The current state value. Changes to this value trigger listeners.
     */
    get value(): T;
    /**
     * Whether the public state reference can be safely treated as mutable.
     */
    isMutable(): this is State<T>;
    /**
     * Returns the internal state graph used for batching queued listeners.
     * This is typically used internally by extensions and should not be accessed directly.
     * @internal
     */
    getGraph(): StateGraph;
    /**
     * Updates the state to a new value.
     * If the new value is equal to the current value (by the equality function),
     * the value is unchanged and no listeners are invoked.
     * Immediate listeners are invoked synchronously; queued listeners are batched and called asynchronously.
     * @param nextValue The new value for this state.
     * A disposed state ignores the write, reporting it as uncaught.
     * @returns The new state value.
     */
    set(nextValue: T): T;
    private commit;
    private deliver;
    /**
     * Increases whenever the value may have changed, even in place. Derived states compare it to tell whether to recompute.
     * @internal
     */
    get _changes(): number;
    /**
     * Whether the value can change with nothing notifying, like a model derived with checks: readers that cache must read it again.
     * @internal
     */
    get _pushless(): boolean;
    /**
     * The model field this state reads and writes, as a `$x` does, or null.
     * @internal
     */
    get _field(): {
        readonly host: object;
        readonly key: string;
    } | null;
    /**
     * Checks and fixes a value the way `set` would, without storing it.
     * @internal
     */
    _prepare(value: T): T;
    /**
     * Replaces the internal state value without checking disposal or notifying listeners.
     * This is intended for silent state resets during disposal and cleanup flows.
     * @param nextValue The new value for this state.
     * @returns The stored state value.
     */
    clear(nextValue: T): T;
    /**
     * Updates the state by applying a function to the current value.
     * Returning `undefined` keeps the current value, which is still passed through `fix()` and emitted to listeners.
     * Unlike {@link set}, `update` always notifies listeners, even when the effective value is unchanged.
     * @param updater Function that transforms the current value to a new value.
     * A disposed state skips the updater, reporting the update as uncaught.
     * @returns The stored state value after the update.
     */
    update(updater: StateUpdater<T>): T;
    /**
     * Sets a new equality function for comparing state values.
     * This affects all subsequent calls to `set()` but does not re-evaluate existing listeners.
     * @param equals Custom equality function.
     * @returns This state instance for method chaining.
     */
    setEquality(equals: StateEqualityFunction<T>): this;
    /**
     * Subscribes to synchronous state changes without binding to an owner.
     * The listener is invoked immediately (synchronously) whenever the state value changes.
     * Use this for quick derivations and computed values. If the state is disposed, returns a no-op unsubscribe function.
     * @param listener Function called with (newValue, previousValue) on each change.
     * @returns Function to unsubscribe the listener.
     */
    subscribeImmediateUnbound(listener: StateListener<T>): CleanupFunction;
    /**
     * Subscribes to asynchronous state changes without binding to an owner.
     * Listeners are batched and invoked together in microtasks, receiving only the original and final values.
     * Multiple state changes between listener invocations are coalesced.
     * Use this for side effects that can tolerate slight delays. If the state is disposed, returns a no-op unsubscribe function.
     * @param listener Function called with (finalValue, originalValue) after batched changes.
     * @returns Function to unsubscribe the listener.
     */
    subscribeUnbound(listener: StateListener<T>): CleanupFunction;
    /**
     * Subscribes to synchronous state changes with automatic cleanup via an owner.
     * The listener is invoked immediately (synchronously) whenever the state value changes.
     * The subscription is automatically cleaned up when the owner is disposed.
     * @param owner The owner that will manage the subscription lifecycle.
     * @param listener Function called with (newValue, previousValue) on each change.
     * @returns Function to unsubscribe (also triggered automatically when owner is disposed).
     */
    subscribeImmediate(owner: Owner, listener: StateListener<T>): CleanupFunction;
    /**
     * Subscribes to asynchronous state changes with automatic cleanup via an owner.
     * Listeners are batched and invoked together in microtasks, receiving only the original and final values.
     * The subscription is automatically cleaned up when the owner is disposed.
     * @param owner The owner that will manage the subscription lifecycle.
     * @param listener Function called with (finalValue, originalValue) after batched changes.
     * @returns Function to unsubscribe (also triggered automatically when owner is disposed).
     */
    subscribe(owner: Owner, listener: StateListener<T>): CleanupFunction;
    /**
     * Attaches a subscription link bounded by an owner, with the same ownership effects as `subscribe`.
     * @internal
     */
    _link(owner: Owner, link: StateLink<any>): void;
    /** @internal */
    _registerImplicitOwnerDependent(dependent: State.Readonly<unknown>): CleanupFunction;
    /** Runs after a link attaches or detaches, for states whose own links decide what they link to. */
    protected linksChanged(): void;
    protected beforeDispose(): void;
    private static checkOrphan;
    private refreshOrphanCheck;
    /** The owner a link is registered on, or null while a release has it detached. */
    private ownerOf;
    private findOwnerLink;
    private linkOwner;
    /** Takes a link out of the owner chain, leaving its cleanup registration to the caller. Returns whether it was in the chain. */
    private unlinkOwner;
    /** Called by an owner link when its owner disposes or releases it. */
    private ownerGone;
    /** Drops the implicit owner, after which only explicit owners can own this state. */
    private dropImplicitOwner;
    private addOwner;
    private removeOwner;
    /** Whether a subscriber's owner can still become, or replace, this state's owner. Once false, it stays false. */
    private canTakeImplicitOwner;
    private setImplicitOwnerCandidate;
    private notifyImplicitOwnerDependents;
    private rejectDisposed;
}

interface StateClass<T> extends State.Readonly<T>, StateExtensions<T> {
}

export type State<T> = StateClass<T>;

type StateConstructor = {
    <T>(owner: Owner, initialValue: RejectUndefined<T>, options?: StateOptions<WidenStateValue<T>>): State<WidenStateValue<T>>;
    new <T>(owner: Owner, initialValue: RejectUndefined<T>, options?: StateOptions<WidenStateValue<T>>): State<WidenStateValue<T>>;
    <T>(initialValue: RejectUndefined<T>, options?: StateOptions<WidenStateValue<T>>): State<WidenStateValue<T>>;
    new <T>(initialValue: RejectUndefined<T>, options?: StateOptions<WidenStateValue<T>>): State<WidenStateValue<T>>;
    prototype: State.Readonly<unknown>;
    /**
     * Returns the underlying State class for prototype extension.
     * This allows modules to add custom methods and properties to all State instances.
     *
     * @returns The ExtendableStateClass constructor, whose prototype can be modified.
     *
     * @example
     * ```
     * const StateClass = State.extend<number>();
     * StateClass.prototype.double = function() {
     *   return this.value * 2;
     * };
     *
     * const num = State(owner, 5);
     * num.double(); // 10
     * ```
     */
    extend<T = unknown>(): ExtendableStateClass;
    /**
     * Creates a new State instance that can never change.
     * The returned state has a fixed value and ignores all updates.
     * It is not associated with any owner and does not require disposal.
     * @param value The fixed value for the readonly state.
     * @returns A new readonly state instance with the specified value.
     */
    Readonly<T>(value: RejectUndefined<T>): State.Readonly<WidenStateValue<T>>;
};

export const State: StateConstructor & StateStaticExtensions;

/** Verifies a target once, after the tick it was scheduled in settles. */
type NextTickCheck<TARGET extends object> = (target: TARGET) => void;

function scheduleNextTickCheck<TARGET extends object>(target: TARGET, check: NextTickCheck<TARGET>): void;

function scheduleNextTickSettle<TARGET extends object>(target: TARGET, settle: NextTickCheck<TARGET>): void;

function cancelNextTickCheck(target: object): void;

export function flushNextTickChecks(): void;

function hasPendingNextTickChecks(): boolean;

function isNextTickCheckScheduled(target: object): boolean;

/**
 * Reported when a Component, Marker or State is still unmanaged after the tick it became unmanaged in.
 * `orphan` is the offending object, for debuggers and error reporters. While {@link traceOrphans} is on,
 * `cause` is an error whose stack shows where the orphan became unmanaged.
 */
export class OrphanError<ORPHAN extends object = object> extends Error {
    readonly orphan: ORPHAN;
    readonly name = "OrphanError";
    constructor(orphan: ORPHAN, message: string);
}

export function traceOrphans(enabled: boolean): void;

function scheduleOrphanCheck<TARGET extends object>(target: TARGET, check: (target: TARGET) => void): void;

type BreakdownPartBuilder<TPart> = (state: State<TPart>) => Component;

type StatelessBreakdownPartBuilder = () => Component;

type BreakdownPartRegistrar = {
    /** @param key Stable per logical item; the same key returns the same Component and hands it `value`. A fresh key each pass rebuilds the part. */
    <TPart>(key: PropertyKey, value: TPart, build: BreakdownPartBuilder<TPart>): Component;
    /** @param key Stable per logical item; the same key returns the same Component. A fresh key each pass rebuilds the part. */
    (key: PropertyKey, build: StatelessBreakdownPartBuilder): Component;
};

type BreakdownRenderer<TValue> = (Part: BreakdownPartRegistrar, value: TValue) => void;

type ComponentBreakdownRenderer<TValue, TComponent extends Component = Component> = (component: TComponent, Part: BreakdownPartRegistrar, value: TValue) => void;

type BreakdownConstructor = {
    <TValue>(owner: Owner, state: State.Readonly<TValue>, breakdown: BreakdownRenderer<TValue>): CleanupFunction;
    <TCollection extends CollectionCore<unknown>>(owner: Owner, collection: TCollection, breakdown: BreakdownRenderer<TCollection>): CleanupFunction;
};

type ForwardValues<U extends readonly State.Readonly<unknown>[]> = {
    readonly [K in keyof U]: U[K] extends State.Readonly<infer V> ? V : never;
};

type GroupedStateObject = Record<string, State.Readonly<any>>;

type GroupedValue<T extends GroupedStateObject> = {
    [K in keyof T]: T[K] extends State.Readonly<infer TValue> ? TValue : never;
};

type GroupConstructor = {
    /**
     * Creates a grouped state that mirrors the current values of multiple states.
     *
     * Reads are always exact, and only while something listens does it link the input states.
     *
     * @param owner The owner that manages the grouped state's lifecycle.
     * @param states A record of source states to group.
     * @param options Optional state configuration for the grouped state.
     * @returns A state whose value is an object with the current value of each source state.
     */
    <T extends GroupedStateObject>(owner: Owner, states: T, options?: StateOptions<GroupedValue<T>>): State<GroupedValue<T>>;
    /**
     * Creates a grouped state that mirrors the current values of multiple states.
     *
     * Reads are always exact, and only while something listens does it link the input states.
     *
     * When called without an owner, the grouped state must gain an implicit or explicit
     * owner before the next tick.
     *
     * @param states A record of source states to group.
     * @param options Optional state configuration for the grouped state.
     * @returns A state whose value is an object with the current value of each source state.
     */
    <T extends GroupedStateObject>(states: T, options?: StateOptions<GroupedValue<T>>): State<GroupedValue<T>>;
    /**
     * Creates a grouped state that mirrors the current values of multiple states.
     *
     * Reads are always exact, and only while something listens does it link the input states.
     *
     * @param owner The owner that manages the grouped state's lifecycle.
     * @param states A record of source states to group.
     * @param options Optional state configuration for the grouped state.
     * @returns A state whose value is an object with the current value of each source state.
     */
    new <T extends GroupedStateObject>(owner: Owner, states: T, options?: StateOptions<GroupedValue<T>>): State<GroupedValue<T>>;
    /**
     * Creates a grouped state that mirrors the current values of multiple states.
     *
     * Reads are always exact, and only while something listens does it link the input states.
     *
     * When called without an owner, the grouped state must gain an implicit or explicit
     * owner before the next tick.
     *
     * @param states A record of source states to group.
     * @param options Optional state configuration for the grouped state.
     * @returns A state whose value is an object with the current value of each source state.
     */
    new <T extends GroupedStateObject>(states: T, options?: StateOptions<GroupedValue<T>>): State<GroupedValue<T>>;
    /**
     * Creates a grouped state that mirrors the current values of multiple states and maps them into a derived value.
     *
     * Reads are always exact, and only while something listens does it link the input states.
     *
     * @param owner The owner that manages the grouped state's lifecycle.
     * @param states A record of source states to group.
     * @param mapper Maps each grouped snapshot and its previous grouped snapshot, or undefined during the initial call, into the derived value stored by the grouped state.
     * @param options Optional state configuration for the grouped state.
     * @returns A state whose value is the mapper result for the current grouped snapshot.
     */
    <T extends GroupedStateObject, U>(owner: Owner, states: T, mapper: Mapper<GroupedValue<T>, U>, options?: StateOptions<U>): State<U>;
    /**
     * Creates a grouped state that mirrors the current values of multiple states and maps them into a derived value.
     *
     * Reads are always exact, and only while something listens does it link the input states.
     *
     * When called without an owner, the grouped state must gain an implicit or explicit
     * owner before the next tick.
     *
     * @param states A record of source states to group.
     * @param mapper Maps each grouped snapshot and its previous grouped snapshot, or undefined during the initial call, into the derived value stored by the grouped state.
     * @param options Optional state configuration for the grouped state.
     * @returns A state whose value is the mapper result for the current grouped snapshot.
     */
    <T extends GroupedStateObject, U>(states: T, mapper: Mapper<GroupedValue<T>, U>, options?: StateOptions<U>): State<U>;
    /**
     * Creates a grouped state that mirrors the current values of multiple states and maps them into a derived value.
     *
     * Reads are always exact, and only while something listens does it link the input states.
     *
     * @param owner The owner that manages the grouped state's lifecycle.
     * @param states A record of source states to group.
     * @param mapper Maps each grouped snapshot and its previous grouped snapshot, or undefined during the initial call, into the derived value stored by the grouped state.
     * @param options Optional state configuration for the grouped state.
     * @returns A state whose value is the mapper result for the current grouped snapshot.
     */
    new <T extends GroupedStateObject, U>(owner: Owner, states: T, mapper: Mapper<GroupedValue<T>, U>, options?: StateOptions<U>): State<U>;
    /**
     * Creates a grouped state that mirrors the current values of multiple states and maps them into a derived value.
     *
     * Reads are always exact, and only while something listens does it link the input states.
     *
     * When called without an owner, the grouped state must gain an implicit or explicit
     * owner before the next tick.
     *
     * @param states A record of source states to group.
     * @param mapper Maps each grouped snapshot and its previous grouped snapshot, or undefined during the initial call, into the derived value stored by the grouped state.
     * @param options Optional state configuration for the grouped state.
     * @returns A state whose value is the mapper result for the current grouped snapshot.
     */
    new <T extends GroupedStateObject, U>(states: T, mapper: Mapper<GroupedValue<T>, U>, options?: StateOptions<U>): State<U>;
};

type LogicConstructor = {
    /**
     * @param owner The owner that manages the combined state's lifecycle. Must not be a State.
     * @param states The states to combine by truthiness.
     */
    (owner: Owner, ...states: State.Readonly<unknown>[]): State.Readonly<boolean>;
    /**
     * @param states The states to combine by truthiness.
     */
    (...states: State.Readonly<unknown>[]): State.Readonly<boolean>;
};

export interface ComponentExtensions {
        /**
         * Renders keyed Components from a State and owns them with this Component.
         *
         * The initial render runs synchronously. Later State updates are queued, batched, and coalesced through State.subscribe.
         * Virtual parent, order, containment, connectivity, and lifecycle intent update synchronously during the handler.
         * Only physical DOM mutation and Mount wait until the handler returns.
         * Async handlers, await, and Part or structural calls after the handler returns are unsupported.
         *
         * Kitsui structural APIs update the scoped virtual tree during the pass. Raw DOM operations and non-structural manipulators remain physical and immediate.
         * Part only builds, registers, or reuses a Component; it never places that Component.
         * Give each logical item a stable key: Part reuses its Component while the key stays. A fresh key every pass, like `Symbol()`, rebuilds every part every pass.
         * Part builders must return an ownerless, unplaced Component root.
         * The returned root must still be active.
         * Explicitly place every returned part during each pass to establish its destination and order.
         *
         * If the handler throws, recorded structural intents still commit, omission reconciliation is skipped, and there is no rollback.
         * After a successful pass, omitted parts are disposed once their declared class exit has played, and stale or disposed relative references are ignored.
         * A part registered again while its exit plays is kept.
         * Placement does not transfer Breakdown lifetime.
         *
         * Mount fires once after the transaction closes and materializes. It means managed-parent placement, not document connectivity.
         * Mount listeners run outside the Breakdown transaction, so their structural changes are separate and immediate.
         * Nested Breakdown calls join the outer transaction.
         *
         * @param state The State that supplies each render value.
         * @param breakdown The render callback.
         * @returns This Component for chaining.
         * A Part builder returning a non-Component, disposed, owned, or already placed root is reported, and Part returns a disposed stand-in.
         */
        breakdown<TValue>(this: Component, state: State.Readonly<TValue>, breakdown: ComponentBreakdownRenderer<TValue>): this;
        /**
         * Renders keyed Components from a live collection, as the State form does: the collection is the render value, and it
         * renders again once per flush after it changed.
         * @param collection The collection to render, like a `StateList` or one of its views.
         * @param breakdown The render callback.
         * @returns This Component for chaining.
         */
        breakdown<TCollection extends CollectionCore<unknown>>(this: Component, collection: TCollection, breakdown: ComponentBreakdownRenderer<TCollection>): this;
    }

export interface ComponentStaticExtensions {
        /**
         * Renders keyed Components from a State and owns them with the supplied owner.
         *
         * The initial render runs synchronously. Later State updates are queued, batched, and coalesced through State.subscribe.
         * Virtual parent, order, containment, connectivity, and lifecycle intent update synchronously during the handler.
         * Only physical DOM mutation and Mount wait until the handler returns.
         * Async handlers, await, and Part or structural calls after the handler returns are unsupported.
         *
         * Kitsui structural APIs update the scoped virtual tree during the pass. Raw DOM operations and non-structural manipulators remain physical and immediate.
         * Part only builds, registers, or reuses a Component; it never places that Component.
         * Give each logical item a stable key: Part reuses its Component while the key stays. A fresh key every pass, like `Symbol()`, rebuilds every part every pass.
         * Part builders must return an ownerless, unplaced Component root.
         * The returned root must still be active.
         * Explicitly place every returned part during each pass to establish its destination and order.
         *
         * If the handler throws, recorded structural intents still commit, omission reconciliation is skipped, and there is no rollback.
         * After a successful pass, omitted parts are disposed once their declared class exit has played, and stale or disposed relative references are ignored.
         * A part registered again while its exit plays is kept.
         * Placement does not transfer Breakdown lifetime.
         *
         * Mount fires once after the transaction closes and materializes. It means managed-parent placement, not document connectivity.
         * Mount listeners run outside the Breakdown transaction, so their structural changes are separate and immediate.
         * Nested Breakdown calls join the outer transaction.
         *
         * @param owner The Owner responsible for every keyed part.
         * @param state The State that supplies each render value, or a live collection, which is the render value itself and
         * renders again once per flush after it changed.
         * @param breakdown The render callback.
         * @returns A cleanup function that stops future renders and disposes all parts.
         * A Part builder returning a non-Component, disposed, owned, or already placed root is reported, and Part returns a disposed stand-in.
         */
        Breakdown: BreakdownConstructor;
    }

export interface ComponentExtensions {
        /**
         * Whether the pointer is over this element or anything inside it, as CSS `:hover`. Bind classes from it instead of styling
         * through `:hover` on an ancestor. Made on first read and owned by this component; components never read pay nothing.
         * A touch hover ends when the finger lifts. Assigning or extending a member of the same name shadows it, as for each of these states.
         */
        readonly $hovered: State.Readonly<boolean>;
        /** Whether a primary-button press began on this element or inside it and hasn't been released or cancelled, as CSS `:active`. */
        readonly $active: State.Readonly<boolean>;
        /** Whether focus is on this element or inside it, as CSS `:focus-within`. */
        readonly $focused: State.Readonly<boolean>;
        /** Whether the focused element, this one or one inside it, shows its focus, as CSS `:focus-visible` or `:has(:focus-visible)`. */
        readonly $focusVisible: State.Readonly<boolean>;
    }

export interface StateStaticExtensions {
        /**
         * Creates a live list: change it in place with `push`, `insert`, `removeAt`, `move`, `set`…, read it like an array,
         * and react through `$length`, `$at(i)` and views like `$filter`, which hear exactly what changed. Not a State.
         * @param owner Disposes the list with it.
         * @param items The first items, copied.
         * @example
         * const jobs = State.List<Job>(owner);
         * jobs.push(job);
         * jobs.$length.subscribe(owner, length => console.log(length));
         * @group Collections
         */
        List<T>(owner: Owner, items?: Iterable<T>): StateList<T>;
        /**
         * Creates a live set, in insertion order: change it in place with `add` and `delete`, and react through `$has(item)`,
         * which hears only that item, `$size`, and views. Not a State.
         * @param owner Disposes the set with it.
         * @param items The first items, copied.
         * @group Collections
         */
        Set<T>(owner: Owner, items?: Iterable<T>): StateSet<T>;
        /**
         * Creates a live map: change it in place with `set` and `delete`, and react through `$get(key)`, which hears only that
         * key, `$has(key)`, `$size`, and the `$keys`, `$values` and `$entries` views. Not a State.
         * @param owner Disposes the map with it.
         * @param entries The first entries, copied.
         * @example
         * const stats = State.Map<Stat, number>(owner);
         * stats.set(Stat.Strength, 5);
         * stats.$get(Stat.Strength).subscribe(owner, strength => console.log(strength));
         * @group Collections
         */
        Map<K, V>(owner: Owner, entries?: Iterable<readonly [K, V]>): StateMap<K, V>;
    }

export interface StateExtensions<T> {
        /**
         * This State's array as a live, read-only list, so views like `$filter` and `$sorted` work on it. While watched, each
         * new array becomes changes for only the stretch that differs. The same list for a state every time.
         */
        $items<ITEM>(this: State.Readonly<readonly ITEM[]>): Collection<ITEM>;
    }

/**
     * Every view is a live, read-only collection, updated change by change from its source while watched, never copied, and
     * computed on read while unwatched. Views chain: `jobs.$filter(isUrgent).$sorted(byDeadline).$at(0)`.
     * Callbacks that may return a State per item follow it while the view is watched, so a change to one item's State updates
     * only that item. A callback that throws is reported, and its item reads as null.
     */
    export interface CollectionExtensions<T> {
        /** The items whose `predicate` is truthy, in order. `predicate` may return a State per item, like `job => job.$urgent`. */
        $filter<U extends T>(predicate: (item: T) => item is U): Collection<U>;
        $filter(predicate: (item: T) => ItemInput<unknown>): Collection<T>;
        /** Each item mapped, in order. `select` may return a State per item. */
        $map<U>(select: (item: T) => ItemInput<U>): Collection<U>;
        /** The items in `compare` order; equal ones keep the order they entered the view. */
        $sorted(compare: (a: T, b: T) => number): Collection<T>;
        /**
         * The items ordered by `key`, ascending by default; equal ones keep the order they entered the view. `key` may return a
         * State per item, like `job => job.$deadline`, and then a change moves only that item.
         */
        $sortedBy<K>(key: (item: T) => ItemInput<K>, compare?: (a: K, b: K) => number): Collection<T>;
        /** Each item once, where it first occurs, by SameValueZero as `Set` uses. */
        $distinct(): Collection<T>;
        /** The items from `start` up to `end`, as `Array.slice` reads them; negative indexes count from the end. */
        $slice(start?: number, end?: number): Collection<T>;
        /** The items, last first. */
        $reverse(): Collection<T>;
        /** Each item's results, in order: a fixed array per item, or a live collection whose own changes update its stretch. */
        $flatMap<U>(select: (item: T) => FlatMapResult<U>): Collection<U>;
        /**
         * The items by `key`, as a read-only map from each key to a read-only collection of its items, in order. Groups come in the
         * order their keys first appeared, and leave the map when they empty. `key` may return a State per item.
         */
        $groupBy<K>(key: (item: T) => ItemInput<K>): MapCollection<K, Collection<T>>;
    }

export interface MapCollectionExtensions<K, V> {
        /** The keys, in the map's order, as a live read-only collection. The same one every time. */
        readonly $keys: Collection<K>;
        /** The values, in the map's order, as a live read-only collection. The same one every time. */
        readonly $values: Collection<V>;
        /** The entries, in the map's order, as a live read-only collection. The same one every time. */
        readonly $entries: Collection<readonly [K, V]>;
    }

export interface StateExtensions<T> {
        /**
         * Creates a state that forwards to whichever state `select` picks for this state's value: it reads that state's value, and
         * `set` writes into it. When this state changes, `select` runs again and the forward follows the new pick, notifying once if
         * the value it reads changed. Equality is the picked state's own.
         *
         * `value` is exact on every read, even mid-tick over lazy states whose listeners hear on the next flush.
         * The forward links its source and pick only while something listens to it, so an unwatched forward keeps neither awake.
         * For a source written in bursts that nothing reads in between, see {@link StateExtensions.$lazyForward}.
         * @param owner The owner responsible for the forward's lifecycle. Disposing this state disposes it too.
         * @param select Picks the state to forward to. Runs only when this state's value changes, so it should return existing states.
         * @returns A state reading and writing through the current pick.
         * @example
         * ```
         * const quality = item.$heldDoodad.forward(item, doodad => doodad?.$quality ?? item.$ownQuality);
         * quality.set(3); // writes the held doodad's quality, or the item's own when it holds none
         * ```
         */
        $forward<U>(owner: Owner, select: (value: T) => State<U>): State<U>;
        /**
         * Like {@link StateExtensions.$forward} with an owner, for a forward consumed at once: it must gain an owner before the next tick,
         * which the first owner to subscribe to it becomes, as with `$map`. That owner never owns the picked states.
         */
        $forward<U>(select: (value: T) => State<U>): State<U>;
        /**
         * Creates a readonly state that forwards to whichever state `select` picks for this state's value.
         * When this state changes, `select` runs again and the forward follows the new pick, notifying once if its value changed.
         * @param owner The owner responsible for the forward's lifecycle. Disposing this state disposes it too.
         * @param select Picks the state to forward to. Runs only when this state's value changes, so it should return existing states.
         * @returns A readonly state reading through the current pick.
         */
        $forward<U>(owner: Owner, select: (value: T) => State.Readonly<U>): State.Readonly<U>;
        /** The readonly {@link StateExtensions.$forward}, without an owner: it must gain one before the next tick, as with `$map`. */
        $forward<U>(select: (value: T) => State.Readonly<U>): State.Readonly<U>;
        /**
         * Creates a readonly state that forwards to the list of states `select` picks for this state's value, reading their values
         * as one array. When this state changes, `select` runs again: states still picked keep their link, the rest are dropped.
         * It notifies once when any value changed, comparing each with its own state's equality.
         *
         * `value` is exact on every read, and stays the same array while no picked value changed.
         * @param owner The owner responsible for the forward's lifecycle. Disposing this state disposes it too.
         * @param select Picks the states to forward to. Runs only when this state's value changes, so it should return existing states.
         * @returns A readonly state of the picked states' values.
         * @example
         * ```
         * const defenses = human.$equipped.forward(human, items => items.map(item => item.$defense));
         * defenses.value; // each equipped item's defense, exact mid-tick
         * ```
         */
        $forward<const U extends readonly State.Readonly<unknown>[]>(owner: Owner, select: (value: T) => U): State.Readonly<ForwardValues<U>>;
        /** The list {@link StateExtensions.$forward}, without an owner: it must gain one before the next tick, as with `$map`. */
        $forward<const U extends readonly State.Readonly<unknown>[]>(select: (value: T) => U): State.Readonly<ForwardValues<U>>;
        /**
         * Like {@link StateExtensions.$forward}, but while only lazy readers (other derived states and model fields) read it, `select`
         * waits for the next read instead of running on each change of this state. A burst of writes nothing reads in between costs no
         * `select`, and one undone before a read costs none at all. Its readers can't know the new pick without it, so a change of this
         * state tells them even when it keeps the pick, and they read again. With listeners it picks on each change, as `$forward` does.
         * @param owner The owner responsible for the forward's lifecycle. Disposing this state disposes it too.
         * @param select Picks the state to forward to. Should return existing states.
         * @example
         * ```
         * const around = human.$tile.lazyForward(human, tile => tile.neighbours.map(each => each.$doodad));
         * human.tile = probe; human.tile = home; // no select ran
         * ```
         */
        $lazyForward<U>(owner: Owner, select: (value: T) => State<U>): State<U>;
        /** The {@link StateExtensions.$lazyForward} without an owner: it must gain one before the next tick, as with `$map`. */
        $lazyForward<U>(select: (value: T) => State<U>): State<U>;
        /** The readonly {@link StateExtensions.$lazyForward}. */
        $lazyForward<U>(owner: Owner, select: (value: T) => State.Readonly<U>): State.Readonly<U>;
        /** The readonly {@link StateExtensions.$lazyForward}, without an owner. */
        $lazyForward<U>(select: (value: T) => State.Readonly<U>): State.Readonly<U>;
        /** The list {@link StateExtensions.$lazyForward}, reading the picked states' values as one array like the list `$forward`. */
        $lazyForward<const U extends readonly State.Readonly<unknown>[]>(owner: Owner, select: (value: T) => U): State.Readonly<ForwardValues<U>>;
        /** The list {@link StateExtensions.$lazyForward}, without an owner. */
        $lazyForward<const U extends readonly State.Readonly<unknown>[]>(select: (value: T) => U): State.Readonly<ForwardValues<U>>;
    }

export interface StateStaticExtensions {
        /**
         * Creates a grouped state that mirrors the current values of multiple states.
         *
         * Reads are always exact. Listeners hear once per tick, and only while something listens does it link the input states.
         * For immediate listeners that hear each member change inside its `set`, see {@link StateStaticExtensions.ImmediateGroup}.
         * @group Group
         */
        Group: GroupConstructor;
        /**
         * Creates a grouped state like {@link StateStaticExtensions.Group}, except that its immediate listeners hear each member change
         * at once, inside the member's `set`, like a `$map`'s. Several members changed in one call chain are heard one by one, each with the
         * snapshot of that moment; queued `subscribe` listeners still hear once per tick.
         * @group Group
         */
        ImmediateGroup: GroupConstructor;
    }

export interface StateExtensions<T> {
        /**
         * Returns a boolean state that is true while this state and every other state are truthy.
         * A leading owner that is not a State owns it; otherwise it must gain an owner before the next tick, like an ownerless `$map`.
         * Like `$map`, its immediate listeners hear each flip at once.
         * @param others The other states to combine with this one.
         */
        $and(...others: State.Readonly<unknown>[]): State.Readonly<boolean>;
        /**
         * @param owner The owner that manages the combined state's lifecycle. Must not be a State.
         * @param others The other states to combine with this one.
         */
        $and(owner: Owner, ...others: State.Readonly<unknown>[]): State.Readonly<boolean>;
        /**
         * Returns a boolean state that is true while this state or any other state is truthy.
         * A leading owner that is not a State owns it; otherwise it must gain an owner before the next tick, like an ownerless `$map`.
         * Like `$map`, its immediate listeners hear each flip at once.
         * @param others The other states to combine with this one.
         */
        $or(...others: State.Readonly<unknown>[]): State.Readonly<boolean>;
        /**
         * @param owner The owner that manages the combined state's lifecycle. Must not be a State.
         * @param others The other states to combine with this one.
         */
        $or(owner: Owner, ...others: State.Readonly<unknown>[]): State.Readonly<boolean>;
    }

export interface StateStaticExtensions {
        /**
         * Creates a boolean state that is true while every input state is truthy, and true when there are none.
         * A leading owner that is not a State owns it; otherwise it must gain an owner before the next tick, like an ownerless `$map`.
         * @group Logic
         */
        $every: LogicConstructor;
        /**
         * Creates a boolean state that is true while any input state is truthy, and false when there are none.
         * A leading owner that is not a State owns it; otherwise it must gain an owner before the next tick, like an ownerless `$map`.
         * @group Logic
         */
        $some: LogicConstructor;
    }

export interface StateExtensions<T> {
        /**
         * Creates an ownerless readonly state that waits until source changes stop for the requested duration.
         * The initial value is available synchronously and later source changes are processed after queued State batching.
         * @param milliseconds The quiet duration in milliseconds. Must be finite and non-negative.
         * @returns A debounced readonly derivation that follows the normal implicit-owner lifecycle.
         */
        $debounce(milliseconds: number): State.Readonly<T>;
        /**
         * Creates an explicitly owned readonly state that waits until source changes stop for the requested duration.
         * The initial value is available synchronously and later source changes are processed after queued State batching.
         * @param owner The owner responsible for managing the debounced state's lifecycle.
         * @param milliseconds The quiet duration in milliseconds. Must be finite and non-negative.
         * @returns A debounced readonly derivation owned by the provided owner.
         */
        $debounce(owner: Owner, milliseconds: number): State.Readonly<T>;
        /**
         * Creates an ownerless readonly state that emits the first queued change immediately and then at most once per interval.
         * The latest value received during an interval is emitted at its trailing boundary.
         * @param milliseconds The throttle interval in milliseconds. Must be finite and non-negative.
         * @returns A leading-and-trailing readonly derivation that follows the normal implicit-owner lifecycle.
         */
        $throttle(milliseconds: number): State.Readonly<T>;
        /**
         * Creates an explicitly owned readonly state that emits the first queued change immediately and then at most once per interval.
         * The latest value received during an interval is emitted at its trailing boundary.
         * @param owner The owner responsible for managing the throttled state's lifecycle.
         * @param milliseconds The throttle interval in milliseconds. Must be finite and non-negative.
         * @returns A leading-and-trailing readonly derivation owned by the provided owner.
         */
        $throttle(owner: Owner, milliseconds: number): State.Readonly<T>;
    }

export interface ComponentExtensions {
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
        and<SELF extends Component, PARAMS extends readonly unknown[], RESULT extends Component>(this: SELF, builder: ComponentBuilderFunction<PARAMS, RESULT, SELF>, ...params: NoInfer<PARAMS>): SELF & RESULT;
        /**
         * Checks whether this component has been marked with a builder identity.
         *
         * @param builder The builder identity to check.
         * @returns True when the builder has been applied to this component.
         */
        is<RESULT extends Component>(builder: ComponentBuilderIdentity<RESULT>): this is this & RESULT;
        /**
         * Returns this component narrowed to the builder result type when the builder has been applied.
         *
         * @param builder The builder identity to check.
         * @returns This component when marked with the builder, otherwise undefined.
         */
        as<RESULT extends Component>(builder: ComponentBuilderIdentity<RESULT>): (this & RESULT) | undefined;
    }

export interface ComponentExtensions {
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
        $descendants<RESULT extends Component>(owner: Owner, builder: ComponentBuilderIdentity<RESULT>, options?: DescendantsOptions): Collection<RESULT>;
        /**
         * A live State of the nearest component above this one that `builder` marked, or null.
         * Follows the same changes as {@link ComponentExtensions.$descendants}.
         */
        $ancestor<RESULT extends Component>(owner: Owner, builder: ComponentBuilderIdentity<RESULT>): State.Readonly<RESULT | null>;
        /**
         * A live, read-only list of every component above this one that `builder` marked, nearest first.
         * Follows the same changes as {@link ComponentExtensions.$descendants}.
         */
        $ancestors<RESULT extends Component>(owner: Owner, builder: ComponentBuilderIdentity<RESULT>): Collection<RESULT>;
    }

export interface ComponentExtensions {
        /**
         * Physically appends this component to the end of the target component or DOM parent.
         * If placement crosses a ShadowRoot boundary, the nearest wrapped host owns this component's lifetime.
         * Ordinary light-DOM placement does not add an explicit owner.
         * This authoring call synchronously replaces any prior Kitsui placement authority for this component.
         * A disposed component does nothing, and a disposed target component removes this component; both are reported as uncaught.
         * @param target The target component or DOM parent.
         * @returns This component for chaining.
         */
        appendTo(target: PlacementContainer): this;
        /**
         * Conditionally appends this component based on a boolean state.
         * Automatically removes the component when the state becomes false.
         * @param state The boolean state that controls visibility.
         * @param target The target component or DOM parent.
         * @returns This component for chaining.
         */
        appendToWhen(state: State.Readonly<boolean>, target: PlacementContainer): this;
        /**
         * Physically prepends this component to the start of the target component or DOM parent.
         * If placement crosses a ShadowRoot boundary, the nearest wrapped host owns this component's lifetime.
         * Ordinary light-DOM placement does not add an explicit owner.
         * This authoring call synchronously replaces any prior Kitsui placement authority for this component.
         * A disposed component does nothing, and a disposed target component removes this component; both are reported as uncaught.
         * @param target The target component or DOM parent.
         * @returns This component for chaining.
         */
        prependTo(target: PlacementContainer): this;
        /**
         * Conditionally prepends this component based on a boolean state.
         * Automatically removes the component when the state becomes false.
         * @param state The boolean state that controls visibility.
         * @param target The target component or DOM parent.
         * @returns This component for chaining.
         */
        prependToWhen(state: State.Readonly<boolean>, target: PlacementContainer): this;
        /**
         * Physically inserts this component before or after the target node, component, or place.
         * If placement crosses a ShadowRoot boundary, the nearest wrapped host owns this component's lifetime.
         * Ordinary light-DOM placement does not add an explicit owner.
         * This authoring call synchronously replaces any prior Kitsui placement authority for this component.
         * @param where \"before\" or \"after\" the target.
         * @param target The reference node, component, place, or null.
         * A disposed component, or a target without a parent to insert into, does nothing, reported as uncaught.
         * @returns This component for chaining.
         */
        insertTo(where: InsertWhere, target: PlacementTarget): this;
        /**
         * Conditionally inserts this component based on a boolean state.
         * Automatically removes the component when the state becomes false.
         * @param state The boolean state that controls visibility.
         * @param where \"before\" or \"after\" the target.
         * @param target The reference node, component, place, or null.
         * @returns This component for chaining.
         */
        insertToWhen(state: State.Readonly<boolean>, where: InsertWhere, target: PlacementTarget): this;
        /**
         * Manually controls component placement with a reactive placer function.
         * The placer receives a Place constructor and returns State<Place | null> that controls where the component is inserted.
         * @param owner The owner who manages the placement lifecycle.
         * @param placer A function that produces State<Place | null> determining the component's location.
         * A disposed component, including one its placer disposes, places nothing, reported as uncaught; so does a placer not returning a State.
         * @returns This component for chaining.
         */
        place(owner: Owner, placer: PlacerFunction): this;
    }

export interface MarkerExtensions {
        /**
         * Appends this marker to the end of the target component or DOM parent.
         * @param target The target component or DOM parent.
         * @returns This marker for chaining.
         */
        appendTo(target: PlacementContainer): this;
        /**
         * Prepends this marker to the start of the target component or DOM parent.
         * @param target The target component or DOM parent.
         * @returns This marker for chaining.
         */
        prependTo(target: PlacementContainer): this;
        /**
         * Inserts this marker relative to another target.
         * @param where Whether to insert before or after the target.
         * @param target The component, marker, place, or DOM node to insert around.
         * @returns This marker for chaining.
         */
        insertTo(where: InsertWhere, target: PlacementTarget): this;
    }

export interface ComponentExtensions {
        and<T, TItem extends Component = Component>(builder: typeof Sortable, input: SortableInput<T>, options: SortableOptions<T, TItem>): this & Component & SortableExtensions<T, TItem>;
    }

export interface StateExtensions<T> {
        /**
         * Creates a new ownerless state containing the mapped value of this state.
         * Reads are always exact. While something listens it maps each source change at once; unwatched, it links nothing and maps on read.
         * The mapped state must gain an owner before the next tick.
         * @param mapValue Function that transforms each value from the source state.
         * @param options Optional state configuration for the mapped state.
         * @returns A new ownerless state with the transformed values.
         */
        $map<TMapped>(mapValue: Mapper<T, TMapped>, options?: StateOptions<TMapped>): RecomputableState<TMapped>;
        /**
         * Creates a new state containing the mapped value of this state.
         * Reads are always exact. While something listens it maps each source change at once; unwatched, it links nothing and maps on read.
         * @param owner The owner responsible for managing the mapped state's lifecycle.
         * @param mapValue Function that transforms each value from the source state.
         * @param options Optional state configuration for the mapped state.
         * @returns A new state with the transformed values.
         */
        $map<TMapped>(owner: Owner, mapValue: Mapper<T, TMapped>, options?: StateOptions<TMapped>): RecomputableState<TMapped>;
        /**
         * Maps the latest coalesced source value asynchronously.
         * Superseded operations are aborted and ignored, and the returned State is disposed with the explicit owner.
         * @param owner The owner responsible for the asynchronous mapping lifetime.
         * @param mapper Maps a source value with a signal that aborts on supersession or disposal.
         * @returns A readonly asynchronous State that begins with the canonical pending value.
         */
        $mapAsync<U, E = unknown>(owner: Owner, mapper: (value: T, signal: AbortSignal) => Promise<U>): AsyncState<U, E>;
        /**
         * A boolean state indicating whether the current value is truthy.
         * The value is memoized per state instance for efficiency.
         */
        readonly $truthy: RecomputableState<boolean>;
        /**
         * A boolean state indicating whether the current value is falsy.
         * The value is memoized per state instance for efficiency.
         */
        readonly $falsy: RecomputableState<boolean>;
        /**
         * Returns a new ownerless state that falls back to a computed value when this state is null, and is otherwise its value.
         * Like an ownerless `$map`, it must gain an owner before the next tick.
         * @param getValue Function invoked to compute the fallback value when needed.
         * @param options Optional state configuration for the derived state.
         */
        $else<TFallback>(getValue: () => TFallback, options?: StateOptions<Exclude<T, Nullish> | TFallback>): RecomputableState<Exclude<T, Nullish> | TFallback>;
        /**
         * Returns a new state that falls back to a computed value when this state is null, and is otherwise its value.
         * @param owner The owner responsible for the state's lifecycle.
         * @param getValue Function invoked to compute the fallback value when needed.
         * @param options Optional state configuration for the derived state.
         */
        $else<TFallback>(owner: Owner, getValue: () => TFallback, options?: StateOptions<Exclude<T, Nullish> | TFallback>): RecomputableState<Exclude<T, Nullish> | TFallback>;
        /**
         * Returns a boolean state that is true while this state's value is strictly equal (===) to `compareValue`.
         * A primitive `compareValue` returns one state per this state and value, owned by this state, like `$truthy`.
         * An object or state `compareValue` returns a new ownerless state that must gain an owner before the next tick, like an ownerless `$map`.
         * @param compareValue The value or state to compare against.
         */
        $equals(compareValue: T | State.Readonly<T>): RecomputableState<boolean>;
        /**
         * Returns a new boolean state, owned by `owner`, that is true while this state's value is strictly equal (===) to `compareValue`.
         * @param owner The owner responsible for the state's lifecycle.
         * @param compareValue The value or state to compare against.
         */
        $equals(owner: Owner, compareValue: T | State.Readonly<T>): RecomputableState<boolean>;
        /**
         * Returns a boolean state that is true while this state's value is not strictly equal (!==) to `compareValue`.
         * Owned like {@link StateExtensions.$equals}: shared per primitive value, otherwise ownerless.
         * @param compareValue The value or state to compare against.
         */
        $notEquals(compareValue: T | State.Readonly<T>): RecomputableState<boolean>;
        /**
         * Returns a new boolean state, owned by `owner`, that is true while this state's value is not strictly equal (!==) to `compareValue`.
         * @param owner The owner responsible for the state's lifecycle.
         * @param compareValue The value or state to compare against.
         */
        $notEquals(owner: Owner, compareValue: T | State.Readonly<T>): RecomputableState<boolean>;
    }

export interface StateExtensions<T> {
        /**
         * A trigger firing on each change this state makes that `filter` accepts, for `until` or `component.class.animate`.
         * Every set is seen, so a change undone within one batch still fires.
         * @param filter Called with the new and previous value of each change.
         * @example
         * ```
         * bar.class.animate(shakeStyle, health.when((next, previous) => next < previous));
         * ```
         */
        when(filter: ChangeFilter<T>): Emitter.ChangeTrigger;
        /** A trigger firing when this state changes from a falsy value to a truthy one. */
        readonly whenTruthy: Emitter.ChangeTrigger;
        /** A trigger firing when this state changes from a truthy value to a falsy one. */
        readonly whenFalsy: Emitter.ChangeTrigger;
    }
}

# kitsui

kitsui is a DOM-first UI library built around owned `Component` and `State` objects. A `Component` wraps a real `HTMLElement`; a `State` is an owned reactive value.

Think of kitsui like react but with less magic. Every possible effect is explicitly declared and controlled by you. Build and move real Components directly; kitsui does not run an application-wide render cycle behind your code.

```sh
pnpm add @inthedark/kitsui
```

## A Typical Component

```ts
import { Component, State, Style } from "@inthedark/kitsui"

const counterStyle = Style.Class("counter", {
	alignItems: "center",
	display: "flex",
	gap: 8,
})

function Counter (): Component {
	const root = Component("section")
		.class.add(counterStyle)

	const count = State(root, 0)

	Component("output")
		.text.set(count.$map(value => `Count: ${value}`))
		.appendTo(root)

	Component("button")
		.attribute.set("type", "button")
		.text.set("Increment")
		.event.owned.on.click(() => {
			count.update(value => value + 1)
		})
		.appendTo(root)

	return root
}

Counter().appendTo(document.body)
```

This style keeps ownership simple: `root` owns the state, event cleanup, and child components, so removing `root` disposes the whole subtree.

## Best Practices

- Return `Component` instances from small factory functions.
- Create `State` on the component or owner that should dispose it.
- Use `Owner()` for a living scope that has no owning `Component`, then pass it to every owner-aware API in that scope.
- Use derived state, manipulators, and conditional placement before manual `subscribe` plus DOM mutation.
- Build most static structure in one fluent chain.
- Use `component.class`, `component.style`, `component.attribute`, `component.aria`, `component.text`, and `component.event` for DOM effects.
- Use `event.owned` for handlers that should be cleaned up with the component.
- Use `Style.Class` for reusable, selectable, or shared styles. Use `component.style` for dynamic or reactive inline properties.
- Keep direct DOM access inside event handlers or genuinely custom behavior.

## Reusable Components

Reusable component files should exactly match the component name and default-export the component function. Use one local symbol as both the interface name and function name, then export it once with `export default Name`.

Do not force assignability with `as Name` in the return statement. Give the function an explicit return type and let `component.extend(...)` typecheck the result.

Custom component methods should return `this` unless there is a strong reason to return something else.

```ts
import { Component } from "@inthedark/kitsui"

interface ButtonExtensions {
	setBusy (busy: boolean): this
	setLabel (label: string): this
}

interface Button extends Component<HTMLButtonElement>, ButtonExtensions { }

function Button (this: Component<HTMLButtonElement> | void, label: string): Button {
	const button = Component(this ?? "button", Button)
		.attribute.set("type", "button")

	const labelText = Component("span")
		.text.set(label)
		.appendTo(button)

	return button.extend<ButtonExtensions>(root => ({
		setBusy (busy) {
			root.attribute.toggle("disabled", busy)
			return root
		},

		setLabel (label) {
			labelText.text.set(label)
			return root
		},
	}))
}

export default Button
```

Composable builders must pass their own function identity to the initial `Component(...)` call. `and` injects the current component as `this`, forwards params, and skips builders already applied to that component. `is` and `as` check the same builder identity.

```ts
const standalone = Button("Save")
const composed = Component("button").and(Button, "Save")

if (composed.is(Button)) {
	composed.setBusy(true)
}
```

A builder that only makes sense on one kind of component declares it as `this` instead of `this: Component | void`. It composes only onto that host, through `and`, which marks it, so it skips the `Component(...)` call:

```ts
interface TemperatureBarExtensions {
	readonly heat: number
}

interface TemperatureBar extends StatRow, TemperatureBarExtensions { }

function TemperatureBar (this: StatRow, heat: number): TemperatureBar {
	return this.and(StatBar)
		.extend<TemperatureBarExtensions>(() => ({ heat }))
}

const bar = StatRow().and(TemperatureBar, 3) // StatRow & TemperatureBar
Component("div").and(TemperatureBar, 3) // type error: not a StatRow
```

`Tag(name?)` makes a builder that only marks, and `Holder<T>(name?)` one that marks and holds a typed State, read back with `holder.$of(component)`.

### Lineage

Builder marks double as live lineage queries. `$descendants(owner, builder)` is a read-only list of every component below that the builder marked, in tree order, with every collection view. `$ancestors(owner, builder)` lists all of them above, nearest first, and `$ancestor(owner, builder)` is a State of the nearest one, or `null`. The caller's `owner` owns each. They follow marks, appends, removals, moves of any subtree and disposal, as long as kitsui makes the moves. Detached trees count, and updates land once the DOM operation finishes, before its `Mount` callbacks. A mark on its own publishes on the next microtask.

```ts
const NestedTooltipText = Tag("NestedTooltipText")
const LevelBand = Holder<DisplayLevel>("LevelBand")

// anywhere below the tooltip, built by anyone
span.and(NestedTooltipText)
part.and(LevelBand, $shownAt)

// the tooltip derives what it needs
const $needsDialog = tooltip.$descendants(owner, NestedTooltipText)
	.$length.$map(owner, count => count > 0)
const $levels = tooltip.$descendants(owner, LevelBand, { until: Tooltip })
	.$map(part => LevelBand.$of(part))
const $tooltip = span.$ancestor(owner, Tooltip)
```

`until` leaves out components inside a nested one that another builder marked, such as a tooltip inside a tooltip. A view callback that returns a State follows it, so `$levels` also changes when one part's `$shownAt` does; returning `.value` would miss that. Any builder works in place of `Holder`, including one that puts several States on its component.

### Component-Specific Events

Base component events are only for events available on every component, such as `Mount` and `Dispose`. Feature-specific components should expose custom events through `Component.WithEvents<Events>` instead of augmenting the shared component event map.

Custom kitsui component event names should be `PascalCase`, such as `DragStart` or `WidgetCommit`, so they stay distinct from native DOM events like `click` and `pointerdown`.

```ts
import { Component } from "@inthedark/kitsui"

interface WidgetEvents {
	WidgetCommit: CustomEvent<{
		readonly value: string
	}> & {
		readonly source: "user" | "api"
	}
}

interface WidgetExtensions {
	commit (value: string): this
}

interface Widget extends Component.WithEvents<WidgetEvents>, WidgetExtensions { }

function emitWidgetCommit (widget: Widget, value: string): boolean {
	return widget.event.emit.WidgetCommit({ value }, {
		tweak: event => Object.defineProperty(event, "source", {
			value: "api",
		}),
	})
}

declare const widget: Widget

widget.event.owned.on.WidgetCommit(event => {
	event.detail.value.toUpperCase()
	event.source
})
```

`event.emit.*` and `event.dispatch.*` are aliases that construct the mapped `CustomEvent`, run the optional `tweak` callback, and return the target's native `dispatchEvent` result. Native `CustomEvent` defaults are preserved, so kitsui custom events do not bubble unless `bubbles: true` is explicitly supplied. Bubbling does not add the feature event to ancestor component types; an ancestor must still opt into the event map before its typed `event` API exposes that name.

Synchronous `Dispose` handlers may emit final custom notifications while the owner reports both `disposed` and `disposing`. This is a narrow lifecycle window: listener registration and other component mutations are still rejected, and custom-event emission is rejected again after disposal finishes.

## State And Derived Values

Use short-form derived state when the derived value is consumed immediately. Use owner-explicit derived state when the derived state is reused, grouped, passed around, or otherwise needs an obvious owner.

Keep behavior and UI state consistent. A disabled button should not be the only thing enforcing an invariant.

```ts
const root = Component("section")
const count = State(root, 0)
const atLimit = count.$map(root, value => value >= 10)

Component("output")
	.text.set(count.$map(value => `Count: ${value}`))
	.appendTo(root)

Component("button")
	.attribute.set("type", "button")
	.attribute.bind(atLimit, "disabled")
	.text.set(atLimit.$map(value => value ? "Limit reached" : "Increment"))
	.event.owned.on.click(() => {
		count.update(value => Math.min(value + 1, 10))
	})
	.appendTo(root)

Component("p")
	.text.bind(atLimit, "The counter is capped.")
	.appendTo(root)
```

Use `State.Group(owner, states)` when one derived value needs a coherent snapshot of multiple states. Use `$truthy`, `$falsy`, and `$else(...)` instead of writing repetitive boolean or nullish mapping by hand. Combine states by truthiness with `a.$and(b)`, `a.$or(b)`, `State.$every(...states)` and `State.$some(...states)`.

Derived states (`$map`, `State.Group`, `$forward` and the helpers above) read exact values every time, even mid-tick, and count in-place `update()`s of their sources. They link their sources only while something listens: an unwatched one maps on read and keeps nothing awake. A watched `$map` maps each change at once; a watched group's listeners hear once per tick.

Use `$forward(owner, select)` when a value lives in whichever state another state currently points at. It reads and writes the picked state, follows a new pick when the source changes, and uses the picked state's equality. Like `$map`, `$forward(select)` without an owner suits a forward consumed at once; the picked states keep their own owners. `select` must return a state, so pass your own fallback:

```ts
const quality = heldDoodad.$forward(item, doodad => doodad?.quality ?? ownQuality)
quality.set(3) // writes the held doodad's quality, or ownQuality while none is held
```

A forward links its source and pick only while something listens to it; unwatched, `value` pulls through on each read, so a forward on an idle object keeps nothing awake.

`select` can also return a list of states. The forward is then a readonly array of their values, exact on every read, re-linked when the source picks a new list and notifying only when some value changed by its own state's equality. Prefer it over `State.Group` when the list of states itself changes:

```ts
const defenses = equipped.$forward(human, items => items.map(item => item.$defense))
const total = defenses.value.reduce((sum, defense) => sum + defense, 0)
```

## Collections

Use `State.List`, `State.Set` and `State.Map` for collections you change in place. A collection is not a State: plain reads (`at`, `length`, `get`, iterating) are exact and never reactive, and its `$` members are the reactive reads, each hearing only the changes that reach it.

```ts
const stats = State.Map<Stat, number>(owner)
stats.set(Stat.Strength, 5)
stats.$get(Stat.Strength) // State<number | null>: hears only Strength
stats.$size // hears keys coming and going, not value changes

const jobs = State.List<Job>(owner)
jobs.push(job)
jobs.move(0, 2)
jobs.$length
jobs.$at(0) // whatever is first, so it hears an insert before it
```

A change that leaves a collection as it was, like setting a key to the value it has, is no change. Nothing is kept for a collection nobody watches, so changing one then costs no more than changing the `Map`, `Set` or array under it. `$get(key)`, `$has(key)` and `$at(index)` return the same State for a key while anything links it.

Views are live, read-only collections computed from another: `$filter`, `$map`, `$sorted`, `$sortedBy`, `$distinct`, `$slice`, `$reverse`, `$flatMap` and `$groupBy`, plus a map's `$keys`, `$values` and `$entries`. While watched, a view applies each change to its source incrementally, never copying, and unwatched it keeps nothing awake and computes on read. A callback may return a State per item, which the view follows while watched, so a change to one item's State updates only that item:

```ts
const next = jobs.$filter(job => job.$urgent).$sortedBy(job => job.$deadline).$at(0)
const titles = State(owner, ["b", "a"]).$items().$sorted((a, b) => a.localeCompare(b))
```

`$compute(read)` works out one value from a whole collection as a State, at most once per change and only while something reads or listens, like `jobs.$filter(job => job.$urgent).$compute(urgent => urgent.toArray())`. Item States reach it through views, not by reading them inside `read`.

`state.$items()` turns a State holding an array into a list, so views work on it too. To write your own view, extend `CollectionView` and add it to every collection through `Collection.extend()`.

Render a collection with `breakdown`, which hands the collection itself to each pass, or append a list of components directly. Both render again once per flush after the collection changed:

```ts
list.breakdown(jobs, (list, Part, jobs) => {
	for (const job of jobs) {
		Part(job.id, () => Component("li").text.set(job.label)).appendTo(list)
	}
})
```

## Standalone Owner Scopes

Use `Owner()` when a living scope does not have an owning `Component`. Pass the owner to `State` and other owner-aware APIs so the whole scope shares one lifetime. Dispose the owner when the scope ends.

```ts
const session = Owner()
const status = State(session, "connecting")
const label = status.$map(session, value => `Status: ${value}`)

label.subscribe(session, value => {
	console.log(value)
})

session.dispose()
```

When a scope belongs to a UI subtree, use the `Component` as its owner. Integration helpers for routers, sockets, observers, and other systems can accept an `Owner` and use `owner.onCleanup(...)` internally; ordinary application code usually only passes the owner to the helper.

Every owner exposes a lifetime-bound `signal` for cancellable platform work.

kitsui never throws into its caller over lifetimes or someone else's failure. Changing something already disposed does nothing, and handing a component to a disposed owner disposes it. A throwing listener or cleanup lets the rest run. Each of these is reported as uncaught (through `reportError`), so the bug stays visible without breaking the code that happened to trigger it. Passing kitsui invalid arguments still throws.

An object that is removed and later reused can subclass `Owner` and widen the protected `release()`. It runs every cleanup and aborts the signal as disposal would, but the owner stays alive to own more.

```ts
class Entity extends Owner {
	override release () {
		super.release()
	}
}
```

## Non-DOM Events

`Emitter` is a generic event emitter for objects that are not components, and it loads with no DOM, such as in a Web Worker or on a server. Events are an interface of method signatures, and the verbs read like `component.event`. Handlers receive the host first, and subscribing takes an owner, or an explicit `null` to live as long as the emitter.

```ts
interface HumanEvents {
	creatureKilled (creature: Creature): void
	getDefense (defense: number): number
	canMove (direction: Direction): boolean | undefined
}

class Human {
	readonly event = new Emitter<this, HumanEvents>(this)
}

human.event.on.creatureKilled(owner, (human, creature) => grantExperience(human, creature))
human.event.on.getDefense(owner, (human, defense) => defense + 1, 100)

human.event.emit.creatureKilled(creature)
const defense = human.event.reduce.getDefense(baseDefense)
const canMove = human.event.first.canMove(direction)
```

`first` runs every handler and returns the first non-nullish result. `reduce` threads its first argument through them. There is also `collect`, `async` and `parallel`.

`Emitter.of(Human)` subscribes for every instance of a class and its subclasses, including ones defined later, without allocating anything per instance. `on` observes them; `self` is the class's own behaviour, like a method. Higher priorities fire first; ties fire observers by concrete class then up the chain, then behaviour parent class first, then instance subscriptions. A `null` owner lives as long as the class.

```ts
Emitter.of(Human).on.creatureKilled(owner, (human, creature) => recordKill(human, creature))
Emitter.of(Human).self.getDefense(null, (human, defense) => human.applyArmor(defense))
```

`where` limits class-level subscriptions to the instances whose state is `true`. It is called once per instance, and again only after the class's subscriptions change. The states it returns are followed, so when one changes only the instances that returned it pick again, and a state per instance, such as one forwarded from the instance's own type, stays cheap.

```ts
Emitter.of(Doodad).where(doodad => doodad.$type.$forward(doodad, type => handlesType(type))).on.specialTick(owner, handler)
```

`close()` drops every instance subscription and stops the emitter firing, for an object that is removed but may come back; `open()` brings it back with none. Class-level subscriptions stay through both. `Emitter.warnings(handler)` receives misuse reports, such as an event passing its `limit`, for the whole process.

## Subscribing To Events

Components and emitters subscribe the same way. Every subscription has an owner, takes an optional priority, and can be a state holding a handler, which it follows and which fires nothing while it holds `null`.

```ts
button.event.on.click(owner, handler, 10)
button.event.owned.once.click(handler)
human.event.owned.on.creatureKilled(handler)
const [creature] = await human.event.next.creatureKilled()
const click = await button.event.next.click()
```

There are also `off`, `has` (whether anything listens), and `limit` (how many subscriptions before a leak warning). Listeners run highest priority first, then in subscription order; on components `stopImmediatePropagation()` skips the rest. A throwing listener is reported without stopping the others, and its result is left out of `first`, `reduce`, `collect` and `async`.

`until` ends subscriptions at the first of any events, owners, states, or promises:

```ts
human.event.until(dialog.event.when.Close, session).on.creatureKilled(refreshKillCount)
```

Pass an owner as well, as in `.on.creatureKilled(owner, refreshKillCount)`, to also end that one subscription with `owner`, leaving others made through the same `until` alone.

Call verbs through the emitter, as `human.event.emit.x()`. Their methods read the emitter from `this`, so `const emit = human.event.emit.x` is a compile error. The normal form is just as fast, because each is an ordinary method after an event's first use.

## Manipulator Binding

Use manipulators for reactive DOM effects. A single state can drive text, class, raw attributes, typed ARIA attributes, and events without manual DOM bookkeeping.

```ts
const expandedStyle = Style.Class("panel-expanded", {
	borderColor: "#0f766e",
})

const panel = Component("section")
const expanded = State(panel, false)

Component("button")
	.attribute.set("type", "button")
	.aria.expanded(expanded)
	.text.set(expanded.$map(value => value ? "Collapse" : "Expand"))
	.event.owned.on.click(() => {
		expanded.update(value => !value)
	})
	.appendTo(panel)

Component("div")
	.class.bind(expanded, expandedStyle)
	.attribute.bind(expanded, "data-expanded")
	.aria.hidden(expanded.$falsy)
	.text.set(expanded.$map(value => value ? "Expanded" : "Collapsed"))
	.appendTo(panel)
```

Use `attribute.toggle(name, enabled)` for immediate boolean attribute toggling in imperative methods. Use `attribute.bind(state, name)` when attribute presence should follow state.

## Movement And Placement

Use `appendTo`, `prependTo`, and `insertTo` when an existing component should move relative to another component, node, or marker. Use `appendToWhen`, `prependToWhen`, `insertToWhen`, `appendWhen`, `prependWhen`, and `insertWhen` for conditional placement. Use `place` when the target location itself is reactive.

Keep one active kitsui placement flow per Component or raw Node. If you place it again through another kitsui API, the newer call takes control and the older conditional or selection flow stops moving it. Replacing one Component from a shared selection does not stop its siblings.

Conditional placement keeps hidden nodes alive off-DOM and restores them when their condition becomes true. Removing their lifetime owner disposes them.

```ts
const root = Component("section")
const open = State(root, false)
const details = Component("p")
	.text.set("More detail")
	.appendToWhen(open, root)
```

```ts
const root = Component("section")
const left = Component("div").appendTo(root)
const right = Component("div").appendTo(root)
const side = State<"left" | "right">(root, "left")

const badge = Component("span")
	.text.set("moving")

badge.place(root, (Place) => {
	const leftPlace = Place().appendTo(left)
	const rightPlace = Place().appendTo(right)

	return side.$map(value => value === "left" ? leftPlace : rightPlace)
})
```

Use `append`, `prepend`, and `insert` when the owner should select which children are present. State-backed child selections are anchored in place; when the state changes, kitsui replaces and disposes the old selection.

```ts
const root = Component("section")
const view = State<"summary" | "details">(root, "summary")

Component("button")
	.attribute.set("type", "button")
	.text.set("Summary")
	.event.owned.on.click(() => view.set("summary"))
	.appendTo(root)

Component("button")
	.attribute.set("type", "button")
	.text.set("Details")
	.event.owned.on.click(() => view.set("details"))
	.appendTo(root)

root.append(view.$map(root, value => {
	if (value === "summary") {
		return Component("p").text.set("Short summary")
	}

	return Component("p").text.set("Full details")
}))
```

## Styling

Use `Style(...)` for reusable style fragments and `Style.Class(...)` for registered CSS classes. Use `Style.after(...)` when order matters between reusable classes.

```ts
const cardBase = Style({
	borderRadius: 8,
	padding: 12,
})

const cardStyle = Style.Class("card", {
	...cardBase,
	$accent: "#0a7",
	border: "1px solid $accent",
})

const raisedStyle = Style.after(cardStyle).Class("card-raised", {
	...cardBase,
	boxShadow: "0 2px 12px rgba(0, 0, 0, 0.15)",
})

const card = Component("button")

card
	.attribute.set("type", "button")
	.class.add(cardStyle)
	.class.bind(card.$hovered, raisedStyle)
	.style.set({
		$panelAccent: "#0a7",
		borderColor: "$panelAccent",
	})
	.text.set("Hover for elevation")
```

### Interaction States

`component.$hovered`, `$active`, `$focused` and `$focusVisible` are States following CSS `:hover`, `:active`, `:focus-within` and `:focus-visible` (on the element or inside it). Bind a class on the element a condition changes instead of styling it through another element's `:hover` or `:has(...)`, so style recalculation stays on that element. Each is made on first read and owned by the component. One set of document listeners serves them all, and components whose states were never read cost nothing.

```ts
row.class.bind(row.$hovered.$or(row, row.$focused), expandedStyle)
```

String style values support calculation shorthand. Kitsui compiles `[expression]` to `calc(expression)` and expands variable shorthand inside the expression. Double the square brackets when CSS needs literal brackets, such as named grid lines.

```ts
const layoutStyle = Style.Class("layout", {
	$gap: "1rem",
	gridTemplateColumns: "[[content-start]] [100% - ${sidebarWidth: 18rem} - $gap] [[content-end]]",
	width: "[100% - $gap]",
})
```

This emits literal `[content-start]` and `[content-end]` grid line names. The bracketed expressions become `calc(...)` values, and `$gap` plus `${sidebarWidth: 18rem}` become CSS variable references.

Inside template literals, where `${...}` is JavaScript interpolation, write variable fallbacks as `$(name: fallback)` instead, or `$(name)` to end a reference before adjacent text:

```ts
const padded = Style.Class("padded", {
	padding: `$(panelPadding: ${basePadding}px) $(gap)px`,
})
```

Interpolating a `StyleAnimation` into a value makes the rule depend on it, so its keyframes stay in the stylesheet while the rule exists:

```ts
const fade = StyleAnimation("fade", { from: { opacity: 0 } })
const toastStyle = Style.Class("toast", {
	animation: `${fade} 200ms ease-out`,
})
```

## Breakdown

Use `component.breakdown(...)` when a State drives a keyed list or region and each Component should be reused by key.

```ts
interface Todo {
	id: string
	label: string
}

const list = Component("ul")
const todos = State(list, [
	{ id: "first", label: "Write the README" },
])

list.breakdown(todos, (list, Part, todos) => {
	for (const todo of todos) {
		Part(todo.id, () => Component("li"))
			.text.set(todo.label)
			.appendTo(list)
	}
})
```

Use a stable key for each logical item. `Part` returns the same Component while that key remains present. Its builder runs when the key needs a new Component and must return a new, active, ownerless Component that has not been placed yet.

Update and place every returned part during every pass. `Part` never places a Component for you, and the order of your placement calls establishes the rendered order. If a successful pass omits a key, kitsui disposes that part.

Keep the callback synchronous: do not use an async callback, `await`, or delayed `Part` and placement calls. Later State updates are batched and can skip intermediate values, so author each pass from the value supplied to the callback.

Use kitsui placement APIs inside the callback. If you need to inspect the physical DOM, do so after the callback returns. Breakdown continues to own each part even when you place it somewhere else.

## Feature Index

- [`Component`](./Component.html): `append`, `prepend`, `insert`, conditional variants, `clear`, `use`, `and`, `is`, `as`, `remove`, `extend`.
- Breakdown: `component.breakdown(...)` and `Component.Breakdown(...)` for stable keyed rendering from State values.
- Placement extensions: `appendTo`, `prependTo`, `insertTo`, conditional variants, and `place`.
- Interaction states: `$hovered`, `$active`, `$focused` and `$focusVisible`, as States for binding classes.
- Manipulators: [`ClassManipulator`](./ClassManipulator.html), [`StyleManipulator`](./StyleManipulator.html), [`AttributeManipulator`](./AttributeManipulator.html), [`TextManipulator`](./TextManipulator.html), [`EventManipulator`](./EventManipulator.html), [`AriaManipulator`](./AriaManipulator.html).
- [`Emitter`](./Emitter.html): non-DOM events with priorities, class-level subscriptions, and `emit`, `first`, `reduce`, `collect`, `async`, `parallel`, `next`, `until`.
- [`Fields`](./Fields.html): reactive models, classes whose fields are plain slots with cached derived values and a `$x` State per field on demand, extensible through `compose` and `forward`, with class-wide write listeners through `written`, such as `Item.written.durability(owner, (item, durability, previous) => ...)`, which also hear a forwarded field's picked state change.
- [`State`](./State.html): `set`, `update`, equality options, subscriptions, `$map`, `$debounce`, `$throttle`, `$mapAsync`, `$truthy`, `$falsy`, `$or`, `Group`, `extend`.
- Collections: `State.List`, `State.Set` and `State.Map`, changed in place, with `$length`, `$at`, `$has`, `$get` and `$size` States that hear only what reaches them, and incremental views like `$filter`, `$sortedBy` and `$groupBy`.
- [`Style`](./Style.html): fragments, classes, ordered classes with `after`, variables, nested selectors, media queries, pseudo selectors, animation helpers, and sticky helpers.
- ARIA: typed helpers for roles, labels, references, booleans, `current`, and `live`.
- Docs examples: [counter](./playground.html?example=counter.ts), [composition](./playground.html?example=composition.ts), [append-when](./playground.html?example=append-when.ts), [bind-manipulators](./playground.html?example=bind-manipulators.ts), [place-iframe](./playground.html?example=place-iframe.ts), [state-group](./playground.html?example=state-group.ts), [mount-dispose](./playground.html?example=mount-dispose.ts).

import type * as KitsuiModule from "../../src/index";
import type { Kitsui } from "./load";

/** One live scenario instance. `build` creates it, each step mutates it, `dispose` tears it down. */
export interface ScenarioInstance {
	build (): void;
	steps: Record<string, () => void>;
	dispose (): void;
}

export interface Scenario {
	name: string;
	description: string;
	create (kitsui: Kitsui): ScenarioInstance;
}

const DIALOG_ROWS = 200;
const LIST_ITEMS = 500;
const GRAPH_STATES = 2000;
const CHURN_DIALOGS = 40;
const CHURN_ROWS = 25;
const COMPOSES = 52;
const COMPOSE_HOSTS = 1000;
const ENTITY_DERIVED = 10;
const ITEM_DERIVED = 40;
const ITEM_SUBCLASSES = 4;
const MODEL_HOSTS = 10_000;
const MODEL_BOUND = 200;
const ENTITY_HOSTS = 3000;
const ENTITY_MAGIC_DERIVED = 22;
const PUSHLESS_HOLDERS = 1000;
const PUSHLESS_SLOTS = 8;
const RARE_HOSTS = 20_000;
const RARE_KEYS = 8;
const RARE_STRIDE = 1000;
const CHURN_LINKS = 5000;
const RESTORE_HOSTS = 2000;
const RESTORE_AROUND = 8;
const TURN_HOSTS = 1000;
const TURN_EXTRAS = 20;
const OWNER_INSTANCES = 1000;
const OWNER_PASSES = 1000;
const WHERE_HOSTS = 3000;
const WHERE_TYPES = 60;
const WHERE_SUBS = 10;
const SPARSE_HOSTS = 5000;
const SPARSE_HANDLED_TYPES = 3;
const SPARSE_TICKS = 10;
const TOOLTIP_ROWS = 12;
/** Raw ancestors above each tooltip, like a game UI's nesting. */
const TOOLTIP_HOST_DEPTH = 20;
const CHURN_WRITER_STRIDE = 20;
const VIEW_ITEMS = 10_000;
const VIEW_CHANGES = 200;

type Slots = Record<string, unknown>;

/** A model: `state` keys plus derived over the first of them. */
function compiledClass (kitsui: Kitsui, parent: new () => object, name: string, state: string[], derived: string[]): new () => Slots {
	return kitsui.Fields.define(parent, name, {
		state: Object.fromEntries(state.map(key => [key, 1])),
		derived: Object.fromEntries(derived.map((key, index) => [key, { reads: [state[0]], get: (host: Slots) => (host[state[0]] as number) + index }])),
	}) as unknown as new () => Slots;
}

function buildDialog (kitsui: Kitsui, rows: number): { root: KitsuiModule.Component; selected: KitsuiModule.State<number>; counts: KitsuiModule.State<number>[] } {
	const { Component, State, Style } = kitsui;
	const rowStyle = Style.Class("bench-row", { display: "flex", gap: 4 });
	const activeStyle = Style.Class("bench-row-active", { fontWeight: "bold" });

	const root = Component("dialog").class.add(rowStyle);
	const selected = State(root, 0);
	const counts: KitsuiModule.State<number>[] = [];

	for (let index = 0; index < rows; index++) {
		const count = State(root, index);
		counts.push(count);
		const isSelected = selected.$equals(index);

		const row = Component("div")
			.class.add(rowStyle)
			.class.bind(isSelected, activeStyle)
			.attribute.bind(isSelected, "data-selected")
			.event.owned.on.click(() => selected.set(index))
			.appendTo(root);

		Component("span")
			.text.set(count.$map(value => `Item ${value}`))
			.appendTo(row);

		Component("button")
			.attribute.set("type", "button")
			.aria.pressed(isSelected)
			.text.set("Pick")
			.appendTo(row);
	}

	return { root, selected, counts };
}

function buildRawDialog (rows: number): { root: HTMLElement; labels: HTMLElement[] } {
	const root = document.createElement("dialog");
	root.className = "bench-row";
	const labels: HTMLElement[] = [];

	for (let index = 0; index < rows; index++) {
		const row = document.createElement("div");
		row.className = "bench-row";
		row.addEventListener("click", () => undefined);
		root.appendChild(row);

		const label = document.createElement("span");
		label.textContent = `Item ${index}`;
		row.appendChild(label);
		labels.push(label);

		const button = document.createElement("button");
		button.setAttribute("type", "button");
		button.setAttribute("aria-pressed", "false");
		button.textContent = "Pick";
		row.appendChild(button);
	}

	return { root, labels };
}

export const scenarios: Scenario[] = [
	{
		name: "state-graph",
		description: `${GRAPH_STATES} owned states, each with map + truthy + equals derivations and 2 subscriptions`,
		create ({ Owner, State }) {
			let owner: KitsuiModule.Owner | null = null;
			let states: KitsuiModule.State<number>[] = [];
			let sink = 0;

			return {
				build () {
					owner = Owner();
					states = [];
					for (let index = 0; index < GRAPH_STATES; index++) {
						const state = State(owner, index);
						const label = state.$map(owner, value => `#${value}`);
						const isEven = state.$map(owner, value => value % 2 === 0);
						state.$truthy.subscribe(owner, value => { sink += value ? 1 : 0; });
						isEven.subscribeImmediate(owner, value => { sink += value ? 1 : 0; });
						label.subscribe(owner, value => { sink += value.length; });
						state.$equals(index + 1);
						states.push(state);
					}
				},
				steps: {
					"set all": () => {
						for (const state of states) {
							state.set(state.value + 1);
						}
					},
				},
				dispose () {
					owner?.dispose();
					owner = null;
					states = [];
					if (sink < 0) console.log(sink);
				},
			};
		},
	},
	{
		name: "dialog",
		description: `dialog with ${DIALOG_ROWS} rows: class/attribute/aria/text bindings + owned click handler per row`,
		create (kitsui) {
			let dialog: ReturnType<typeof buildDialog> | null = null;

			return {
				build () {
					dialog = buildDialog(kitsui, DIALOG_ROWS);
					dialog.root.appendTo(document.body);
				},
				steps: {
					"select row": () => {
						dialog!.selected.set(DIALOG_ROWS - 1);
					},
					"update all labels": () => {
						for (const count of dialog!.counts) {
							count.set(count.value + 1);
						}
					},
				},
				dispose () {
					dialog?.root.remove();
					dialog = null;
				},
			};
		},
	},
	{
		name: "dialog (raw DOM control)",
		description: "same DOM shape as dialog built with raw DOM calls; separates happy-dom cost from kitsui cost",
		create () {
			let dialog: ReturnType<typeof buildRawDialog> | null = null;

			return {
				build () {
					dialog = buildRawDialog(DIALOG_ROWS);
					document.body.appendChild(dialog.root);
				},
				steps: {
					"update all labels": () => {
						for (const [index, label] of dialog!.labels.entries()) {
							label.textContent = `Item ${index + 1}`;
						}
					},
				},
				dispose () {
					dialog?.root.remove();
					dialog = null;
				},
			};
		},
	},
	{
		name: "keyed list",
		description: `${LIST_ITEMS}-item keyed breakdown, per-item text + class updated every pass`,
		create ({ Component, State, Style }) {
			const doneStyle = Style.Class("bench-done", { opacity: 0.5 });
			let root: KitsuiModule.Component | null = null;
			let items: KitsuiModule.State<Array<{ id: number; label: string; done: boolean }>> | null = null;

			return {
				build () {
					root = Component("ul").appendTo(document.body);
					items = State(root, Array.from({ length: LIST_ITEMS }, (_, id) => ({ id, label: `Task ${id}`, done: id % 3 === 0 })));
					root.breakdown(items, (list, Part, values) => {
						for (const item of values) {
							const part = Part(item.id, () => Component("li"))
								.text.set(item.label)
								.appendTo(list);
							if (item.done) part.class.add(doneStyle);
							else part.class.remove(doneStyle);
						}
					});
				},
				steps: {
					"reverse": () => {
						items!.set([...items!.value].reverse());
					},
					"relabel all": () => {
						items!.set(items!.value.map(item => ({ ...item, label: `${item.label}!` })));
					},
				},
				dispose () {
					root?.remove();
					root = null;
					items = null;
				},
			};
		},
	},
	{
		name: "open/close churn",
		description: `${CHURN_DIALOGS}x open then close a ${CHURN_ROWS}-row dialog`,
		create (kitsui) {
			return {
				build () {
					for (let index = 0; index < CHURN_DIALOGS; index++) {
						const dialog = buildDialog(kitsui, CHURN_ROWS);
						dialog.root.appendTo(document.body);
						dialog.selected.set(1);
						dialog.root.remove();
					}
				},
				steps: {},
				dispose () { },
			};
		},
	},
	{
		name: "small component churn",
		description: `${CHURN_DIALOGS} tooltip-sized trees of ${TOOLTIP_ROWS} rows (class, inline style, attribute and mapped text each) built under a ${TOOLTIP_HOST_DEPTH}-deep host, then removed`,
		create ({ Component, State, Style }) {
			const rowStyle = Style.Class("bench-tooltip-row", { display: "flex", gap: 4 });
			let tooltips: KitsuiModule.Component[] = [];
			let host: HTMLElement = document.body;
			for (let depth = 0; depth < TOOLTIP_HOST_DEPTH; depth++) {
				host = host.appendChild(document.createElement("div"));
			}

			return {
				build () {
					for (let index = 0; index < CHURN_DIALOGS; index++) {
						const tooltip = Component("div").class.add(rowStyle).appendTo(host);
						const level = State(tooltip, index);
						for (let row = 0; row < TOOLTIP_ROWS; row++) {
							const line = Component("div")
								.class.add(rowStyle)
								.style.set({ marginLeft: `${row * 2}px`, $indent: row })
								.attribute.set("data-row", String(row))
								.appendTo(tooltip);
							Component("span").text.set(level.$map(line, value => `Value ${value + row}`)).appendTo(line);
							Component("span").class.add(rowStyle).text.set("label").appendTo(line);
						}
						tooltips.push(tooltip);
					}
				},
				steps: {},
				dispose () {
					for (const tooltip of tooltips) tooltip.remove();
					tooltips = [];
				},
			};
		},
	},
	{
		name: "ancestor lineage",
		description: `${CHURN_DIALOGS} root-tagged trees of ${TOOLTIP_ROWS} rows, each row watching its nearest root from before it is appended, built then removed`,
		create ({ Component, Tag }) {
			const Root = Tag("BenchLineageRoot");
			let tooltips: KitsuiModule.Component[] = [];

			return {
				build () {
					for (let index = 0; index < CHURN_DIALOGS; index++) {
						const tooltip = Component("div").and(Root).appendTo(document.body);
						for (let row = 0; row < TOOLTIP_ROWS; row++) {
							const line = Component("div");
							line.$ancestor(line, Root);
							const label = Component("span").appendTo(line);
							label.$ancestor(label, Root);
							line.appendTo(Component("div").appendTo(tooltip));
						}
						tooltips.push(tooltip);
					}
				},
				steps: {},
				dispose () {
					for (const tooltip of tooltips) tooltip.remove();
					tooltips = [];
				},
			};
		},
	},
	composeRegistration(false),
	composeRegistration(true),
	{
		name: "model fields",
		description: `${MODEL_HOSTS} model instances: cached derived reads, writes then reads, and writes heard by a bound component`,
		create (kitsui) {
			const { Component, Fields, Owner } = kitsui;
			const Model = Fields.define(Owner, "BenchModel", {
				state: { quality: 1, bonus: 0 },
				derived: {
					attack: { reads: ["quality", "bonus"], get: (host: { quality: number; bonus: number }) => host.quality * 10 + host.bonus },
					label: { reads: ["attack"], get: (host: { attack: number }) => `attack ${host.attack}` },
				},
			});
			let hosts: InstanceType<typeof Model>[] = [];
			let root: KitsuiModule.Component | null = null;
			let sink = 0;
			return {
				build () {
					hosts = Array.from({ length: MODEL_HOSTS }, () => new Model());
					root = Component();
					for (let index = 0; index < MODEL_BOUND; index++) {
						Component("span").text.set(hosts[index].$label).appendTo(root);
					}
					root.appendTo(document.body);
				},
				steps: {
					"read all": () => {
						for (let pass = 0; pass < 10; pass++) {
							for (const host of hosts) sink += host.attack;
						}
					},
					"write then read all": () => {
						for (const host of hosts) {
							host.quality++;
							sink += host.attack;
						}
					},
					"write bound, flush": () => {
						for (let index = 0; index < MODEL_BOUND; index++) hosts[index].bonus++;
					},
				},
				dispose () {
					root?.remove();
					root = null;
					for (const host of hosts) host.dispose();
					hosts = [];
					if (sink < 0) console.log(sink);
				},
			};
		},
	},
	{
		name: "model forwards",
		description: `${MODEL_HOSTS} items whose quality forwards to the doodad they hold (half hold one), against a model with no contributors`,
		create (kitsui) {
			const { Fields, Owner } = kitsui;
			interface ForwardItem { quality: number; held: { readonly $quality: KitsuiModule.State<number> } | null; readonly $held: KitsuiModule.State<ForwardItem["held"]> }
			const Doodad = Fields.define(Owner, "BenchFwdDoodad", { state: { quality: 1 } });
			const Plain = Fields.define(Owner, "BenchFwdPlain", { state: { quality: 1 } });
			const Item = Fields.define(Owner, "BenchFwdItem", {
				state: { quality: 1, held: null as ForwardItem["held"] },
				derived: { score: { reads: ["quality"], get: (host: ForwardItem) => host.quality * 10 } },
			});
			let mod: KitsuiModule.Owner | null = null;
			let plain: InstanceType<typeof Plain>[] = [];
			let held: InstanceType<typeof Item>[] = [];
			let unheld: InstanceType<typeof Item>[] = [];
			let doodads: InstanceType<typeof Doodad>[] = [];
			let spares: InstanceType<typeof Doodad>[] = [];
			let sink = 0;
			return {
				build () {
					mod = Owner();
					Item.forward.quality(mod, item => item.$held, (_item, doodad) => doodad?.$quality);
					plain = Array.from({ length: MODEL_HOSTS / 2 }, () => new Plain());
					doodads = Array.from({ length: MODEL_HOSTS / 2 }, () => new Doodad());
					spares = Array.from({ length: MODEL_HOSTS / 2 }, () => new Doodad());
					held = doodads.map(doodad => {
						const item = new Item();
						item.held = doodad;
						return item;
					});
					unheld = Array.from({ length: MODEL_HOSTS / 2 }, () => new Item());
				},
				steps: {
					"first read, picks": () => {
						for (const host of held) sink += host.quality;
						for (const host of unheld) sink += host.quality;
					},
					"read, no contributors": () => {
						for (let pass = 0; pass < 10; pass++) {
							for (const host of plain) sink += host.quality;
						}
					},
					"read, nothing picked": () => {
						for (let pass = 0; pass < 10; pass++) {
							for (const host of unheld) sink += host.quality;
						}
					},
					"read, picked": () => {
						for (let pass = 0; pass < 10; pass++) {
							for (const host of held) sink += host.quality;
						}
					},
					"write through": () => {
						for (const host of held) host.quality++;
					},
					"swap pick, read derived": () => {
						held.forEach((host, index) => {
							host.held = host.held === doodads[index] ? spares[index] : doodads[index];
							sink += host.score;
						});
					},
				},
				dispose () {
					for (const host of [...plain, ...held, ...unheld, ...doodads, ...spares]) host.dispose();
					plain = held = unheld = doodads = spares = [];
					mod?.dispose();
					mod = null;
					if (sink < 0) console.log(sink);
				},
			};
		},
	},
	rarePickForwards("reactive input"),
	rarePickForwards("own field input"),
	pushlessForwards(),
	entityLifecycle("unwatched"),
	entityLifecycle("watched"),
	entityLifecycle("read once"),
	composedRecompute(),
	forwardWriteRestore(),
	turnReads(),
	ownerInstanceof(),
	linkChurn(),
	whereLifecycle(false),
	whereLifecycle(true),
	sparseWhereTick(),
	hostChurnWhereTick(),
	mixedBookkeepingReads(),
	emitViewCalls(),
	collectionViews(),
];

/**
 * A watched `$filter().$sorted()` over a big list taking changes, against the native way: recomputing the filtered, sorted array
 * after each change. Plus plain unwatched list writes against native array writes, which should cost about the same.
 */
function collectionViews (): Scenario {
	return {
		name: "collection views",
		description: `${VIEW_ITEMS} items: a watched $filter().$sorted() over ${VIEW_CHANGES} changes vs recomputing arrays, and unwatched writes vs array writes`,
		create ({ Owner, State }) {
			let owner: KitsuiModule.Owner | null = null;
			let list: KitsuiModule.StateList<number> | null = null;
			let quiet: KitsuiModule.StateList<number> | null = null;
			let native: number[] = [];
			let nativeQuiet: number[] = [];
			let seed = 1;
			let sink = 0;
			const next = (below: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % below;
			const isEven = (item: number) => item % 2 === 0;
			const ascending = (a: number, b: number) => a - b;

			return {
				build () {
					owner = Owner();
					const items = Array.from({ length: VIEW_ITEMS }, (_, index) => (index * 7919) % VIEW_ITEMS);
					list = State.List(owner, items);
					quiet = State.List(owner, items);
					native = [...items];
					nativeQuiet = [...items];
					list.$filter(isEven).$sorted(ascending).$at(0).subscribeImmediate(owner, value => { sink += value ?? 0; });
				},
				steps: {
					"watched view, changes": () => {
						for (let change = 0; change < VIEW_CHANGES; change++) {
							const index = next(list!.length);
							if (change % 3 === 0) list!.removeAt(index);
							else if (change % 3 === 1) list!.insert(index, next(VIEW_ITEMS));
							else list!.set(index, next(VIEW_ITEMS));
						}
					},
					"recomputed arrays, changes": () => {
						for (let change = 0; change < VIEW_CHANGES; change++) {
							const index = next(native.length);
							if (change % 3 === 0) native.splice(index, 1);
							else if (change % 3 === 1) native.splice(index, 0, next(VIEW_ITEMS));
							else native[index] = next(VIEW_ITEMS);
							sink += native.filter(isEven).sort(ascending)[0] ?? 0;
						}
					},
					"unwatched list writes": () => {
						for (let index = 0; index < VIEW_ITEMS; index++) {
							quiet!.set(index, quiet!.at(index)! + 1);
						}
					},
					"array writes": () => {
						for (let index = 0; index < VIEW_ITEMS; index++) {
							nativeQuiet[index] = nativeQuiet[index] + 1;
						}
					},
				},
				dispose () {
					owner?.dispose();
					owner = null;
					list = null;
					quiet = null;
					native = [];
					nativeQuiet = [];
					if (sink < 0) console.log(sink);
				},
			};
		},
	};
}

/** Many links on one state, each released alone, as thousands of same-type entities following one shared state are torn down one by one. */
function linkChurn (): Scenario {
	return {
		name: "link churn",
		description: `${CHURN_LINKS} listeners on one state released in order, ${CHURN_LINKS} released in reverse, ${CHURN_LINKS} derived followers of one state released`,
		create ({ Owner, State }) {
			let root: KitsuiModule.Owner | null = null;
			let forward: KitsuiModule.Owner[] = [];
			let reverse: KitsuiModule.Owner[] = [];
			let derived: KitsuiModule.Owner[] = [];
			let sink = 0;
			const listen = (value: number) => { sink += value; };

			return {
				build () {
					root = Owner();
					const inOrder = State(root, 0);
					const inReverse = State(root, 0);
					const followed = State(root, 0);
					const owners = () => Array.from({ length: CHURN_LINKS }, () => Owner());
					forward = owners();
					reverse = owners();
					derived = owners();
					for (const owner of forward) inOrder.subscribe(owner, listen);
					for (const owner of reverse) inReverse.subscribe(owner, listen);
					for (const owner of derived) followed.$map(owner, value => value + 1).subscribe(owner, listen);
				},
				steps: {
					"release listeners in order": () => {
						for (const owner of forward) owner.dispose();
					},
					"release listeners in reverse": () => {
						for (let index = reverse.length - 1; index >= 0; index--) reverse[index].dispose();
					},
					"release derived followers": () => {
						for (const owner of derived) owner.dispose();
					},
				},
				dispose () {
					root?.dispose();
					root = null;
					forward = reverse = derived = [];
					if (sink < 0) console.log(sink);
				},
			};
		},
	};
}

interface WhereEvents {
	tick (value: number): void;
}

/**
 * Same-type entities with class-level handlers limited to the types each handles, through states shared per type: forwarded, a state per
 * host forwarded from its own type as a game would write it, or keyed, each host following only its own type.
 */
function whereLifecycle (keyed: boolean): Scenario {
	return {
		name: keyed ? "where lifecycle (keyed)" : "where lifecycle (forwarded)",
		description: `${WHERE_HOSTS} hosts of ${WHERE_TYPES} types, ${WHERE_SUBS} class subscriptions each limited by a state shared per type, ${keyed ? "keyed by the host's type" : "forwarded from the host's type"}`,
		create ({ Emitter, Owner, State }) {
			class Doodad extends Owner {
				readonly event = new Emitter<Doodad, WhereEvents>(this);
				readonly $type: KitsuiModule.State<number>;

				constructor (type: number) {
					super();
					this.$type = State(this, type);
				}
			}

			let root: KitsuiModule.Owner | null = null;
			let handled: Array<Array<KitsuiModule.State<boolean>>> = [];
			let hosts: Doodad[] = [];
			let sink = 0;
			const emitAll = (value: number) => {
				for (const host of hosts) host.event.emit.tick(value);
			};

			return {
				build () {
					root = Owner();
					handled = [];
					for (let index = 0; index < WHERE_SUBS; index++) {
						const states = Array.from({ length: WHERE_TYPES }, (_, type) => State(root!, type % WHERE_SUBS === index));
						handled.push(states);
						const where = keyed
							? Emitter.of(Doodad).where(doodad => doodad.$type, type => states[type])
							: Emitter.of(Doodad).where(doodad => doodad.$type.$forward(doodad, type => states[type]));
						where.on.tick(root, (_doodad, value) => { sink += value; });
					}
					hosts = Array.from({ length: WHERE_HOSTS }, (_, index) => new Doodad(index % WHERE_TYPES));
				},
				steps: {
					"first emit": () => emitAll(1),
					"emit": () => emitAll(2),
					"flip shared + emit": () => {
						handled[0][0].set(!handled[0][0].value);
						emitAll(3);
					},
					"dispose hosts": () => {
						for (const host of hosts) host.dispose();
						hosts = [];
					},
				},
				dispose () {
					root?.dispose();
					root = null;
					handled = [];
					if (sink < 0) console.log(sink);
				},
			};
		},
	};
}

interface SparseWhereEvents {
	tick (value: number): void;
	decay (value: number): void;
	grow (value: number): void;
	spread (value: number): void;
	processWater (): boolean | undefined;
	returnsToLife (): void;
}

/**
 * A game tick over many entities that each emit several events every tick, where every event's class-level handlers are keyed by type and
 * only a few types have any, so almost every emit finds nothing to fire.
 */
function sparseWhereTick (): Scenario {
	return {
		name: "where tick (sparse keyed)",
		description: `${SPARSE_HOSTS} hosts of ${WHERE_TYPES} types each emitting 6 events per tick, ${WHERE_SUBS} keyed class subscriptions per event, ${SPARSE_HANDLED_TYPES} types handled`,
		create ({ Emitter, Owner, State }) {
			class Doodad extends Owner {
				readonly event = new Emitter<Doodad, SparseWhereEvents>(this);
				readonly $type: KitsuiModule.State<number>;

				constructor (type: number) {
					super();
					this.$type = State(this, type);
				}
			}

			let root: KitsuiModule.Owner | null = null;
			let handled: Array<KitsuiModule.State<boolean>> = [];
			let hosts: Doodad[] = [];
			let sink = 0;
			const tickAll = () => {
				for (const host of hosts) {
					const event = host.event;
					if (event.first.processWater()) sink++;
					if (event.has.returnsToLife()) sink++;
					event.emit.tick(1);
					event.emit.decay(1);
					event.emit.grow(1);
					event.emit.spread(1);
				}
			};

			return {
				build () {
					root = Owner();
					handled = Array.from({ length: WHERE_TYPES }, (_, type) => State(root!, type < SPARSE_HANDLED_TYPES));
					const doodads = Emitter.of(Doodad);
					for (let index = 0; index < WHERE_SUBS; index++) {
						const where = () => doodads.where(doodad => doodad.$type, type => handled[type]);
						const add = (_doodad: Doodad, value: number) => { sink += value; };
						where().on.tick(root, add);
						where().on.decay(root, add);
						where().on.grow(root, add);
						where().on.spread(root, add);
						where().on.processWater(root, () => true);
						where().on.returnsToLife(root, () => { sink++; });
					}
					hosts = Array.from({ length: SPARSE_HOSTS }, (_, index) => new Doodad(index % WHERE_TYPES));
				},
				steps: {
					"first tick": tickAll,
					[`tick x${SPARSE_TICKS}`]: () => {
						for (let tick = 0; tick < SPARSE_TICKS; tick++) tickAll();
					},
					"flip shared + tick": () => {
						handled[SPARSE_HANDLED_TYPES].set(!handled[SPARSE_HANDLED_TYPES].value);
						tickAll();
					},
					"dispose hosts": () => {
						for (const host of hosts) host.dispose();
						hosts = [];
					},
				},
				dispose () {
					root?.dispose();
					root = null;
					handled = [];
					if (sink < 0) console.log(sink);
				},
			};
		},
	};
}

interface EmitViewEvents {
	specialTick (ticks: number): void;
}

/** One event emitted on each of many emitters that nothing listens to, through the emit view, as a game tick over its entities does. */
function emitViewCalls (): Scenario {
	return {
		name: "emit view (many emitters)",
		description: `${SPARSE_HOSTS} owner hosts each emitting one unheard event per pass`,
		create ({ Emitter, Owner }) {
			class Doodad extends Owner {
				readonly event = new Emitter<Doodad, EmitViewEvents>(this);
			}

			let hosts: Doodad[] = [];
			let sink = 0;
			const emitAll = () => {
				for (const host of hosts) if (host.event.emit.specialTick(1) === host) sink++;
			};
			return {
				build () {
					hosts = Array.from({ length: SPARSE_HOSTS }, () => new Doodad());
				},
				steps: {
					"first emit.x": emitAll,
					"emit.x x20": () => {
						for (let pass = 0; pass < 20; pass++) emitAll();
					},
					"emit(\"x\") x20": () => {
						for (let pass = 0; pass < 20; pass++) {
							for (const host of hosts) if (host.event.emit("specialTick", 1) === host) sink++;
						}
					},
				},
				dispose () {
					for (const host of hosts) host.dispose();
					hosts = [];
					if (sink < 0) console.log(sink);
				},
			};
		},
	};
}

/**
 * Plain reads of model fields on hosts that kitsui's bookkeeping reached in different orders, as a game's entities are: some had a `$x`
 * read, some a forward bound, some a derived over that forward. A getter reading two states should cost about two field reads.
 */
function mixedBookkeepingReads (): Scenario {
	return {
		name: "model field reads (mixed bookkeeping)",
		description: `${SPARSE_HOSTS} hosts touched by $x reads, forwards and derived pulls in index-dependent orders; a two-field getter and a derived read`,
		create ({ Fields, Owner, State }) {
			type Declaration = Parameters<typeof Fields.define>[2];
			interface ShapeHost { type: number; described: { readonly type: number } | null; decay: number; readonly held: boolean; readonly worth: number; readonly quality: number; readonly $type: KitsuiModule.State<number> }
			let mod: KitsuiModule.Owner | null = null;
			let source: KitsuiModule.State<number> | null = null;
			const Model = Fields.define(Owner, "BenchShapeEntity", {
				state: { type: 1, described: null, decay: 0 },
				derived: {
					held: { reads: ["decay"], get: (host: ShapeHost) => host.decay >= 0 },
					worth: { reads: ["quality"], get: (host: ShapeHost) => host.quality * 2 },
				},
				forward: { quality: () => source },
			} as unknown as Declaration) as unknown as new () => KitsuiModule.Owner;
			class Entity extends Model {
				get description (): boolean {
					const self = this as unknown as ShapeHost;
					const described = self.described;
					return described !== null && described.type === self.type;
				}
			}
			class Doodad extends Entity { }

			const touches: Array<(host: ShapeHost) => void> = [
				host => { void host.$type; },
				host => { void host.quality; },
				host => { void host.worth; },
			];
			let hosts: Doodad[] = [];
			let sink = 0;
			return {
				build () {
					mod = Owner();
					source = State(mod, 3);
					hosts = Array.from({ length: SPARSE_HOSTS }, (_, index) => {
						const host = new Doodad();
						const shape = host as unknown as ShapeHost;
						shape.described = { type: 1 };
						for (let at = 0; at < touches.length; at++) {
							if ((index >> at) % 2 === 1) touches[(at + index) % touches.length](shape);
						}
						return host;
					});
				},
				steps: {
					"two-field getter x20": () => {
						for (let pass = 0; pass < 20; pass++) {
							for (const host of hosts) if (host.description) sink++;
						}
					},
					"derived read x20": () => {
						for (let pass = 0; pass < 20; pass++) {
							for (const host of hosts) if ((host as unknown as ShapeHost).held) sink++;
						}
					},
				},
				dispose () {
					for (const host of hosts) host.dispose();
					hosts = [];
					mod?.dispose();
					mod = null;
					source = null;
					if (sink < 0) console.log(sink);
				},
			};
		},
	};
}

interface ChurnWhereEvents {
	tick (value: number): void;
	decay (value: number): void;
}

/**
 * A game tick where hosts also have a class subscription limited by each host's own derived state, and a few hosts write what that
 * derived reads every tick, as decaying doodads do. Hosts that wrote nothing should stay on their cached picks.
 */
function hostChurnWhereTick (): Scenario {
	return {
		name: "where tick (host churn)",
		description: `${SPARSE_HOSTS} model hosts of ${WHERE_TYPES} types emitting tick, has and decay per tick; ${WHERE_SUBS} keyed tick subscriptions and one decay subscription limited by a per-host derived; 1 in ${CHURN_WRITER_STRIDE} hosts writes its own decay`,
		create ({ Emitter, Fields, Owner, State }) {
			interface ChurnHost { decay: number; type: number; readonly $type: KitsuiModule.State<number>; readonly $held: KitsuiModule.State.Readonly<boolean> }
			const Base = Fields.define(Owner, "BenchChurnDoodad", {
				state: { decay: 0, type: 0 },
				derived: { held: { reads: ["decay"], get: (host: ChurnHost) => host.decay >= 0 } },
			});
			class Doodad extends Base {
				readonly event = new Emitter<Doodad, ChurnWhereEvents>(this);
			}

			const model = (doodad: Doodad) => doodad as unknown as ChurnHost;
			let root: KitsuiModule.Owner | null = null;
			let hosts: Doodad[] = [];
			let sink = 0;
			const tickAll = () => {
				for (const host of hosts) {
					const event = host.event;
					event.emit.tick(1);
					if (event.has.tick()) sink++;
					event.emit.decay(1);
				}
			};
			const writeSome = () => {
				for (let index = 0; index < hosts.length; index += CHURN_WRITER_STRIDE) {
					model(hosts[index]).decay++;
				}
			};

			return {
				build () {
					root = Owner();
					const handled = Array.from({ length: WHERE_TYPES }, (_, type) => State(root!, type < SPARSE_HANDLED_TYPES));
					const doodads = Emitter.of(Doodad);
					for (let index = 0; index < WHERE_SUBS; index++) {
						doodads.where(doodad => model(doodad).$type, type => handled[type]).on.tick(root, (_doodad, value) => { sink += value; });
					}
					doodads.where(doodad => model(doodad).$held).on.decay(root, (_doodad, value) => { sink += value; });
					hosts = Array.from({ length: SPARSE_HOSTS }, (_, index) => {
						const host = new Doodad();
						model(host).type = index % WHERE_TYPES;
						return host;
					});
				},
				steps: {
					"first tick": tickAll,
					[`tick x${SPARSE_TICKS}`]: () => {
						for (let tick = 0; tick < SPARSE_TICKS; tick++) tickAll();
					},
					[`some write + tick x${SPARSE_TICKS}`]: () => {
						for (let tick = 0; tick < SPARSE_TICKS; tick++) {
							writeSome();
							tickAll();
						}
					},
				},
				dispose () {
					for (const host of hosts) host.dispose();
					hosts = [];
					root?.dispose();
					root = null;
					if (sink < 0) console.log(sink);
				},
			};
		},
	};
}

type EntityVariant = "unwatched" | "watched" | "read once";

/**
 * Short-lived game entities: built, a few fields set and read once, then dropped, like items made for a disassembly tree. Watched
 * hosts have a listener on one `$x` from the start. Read-once hosts are never read again, and their compose also reads a state of
 * their own holder slot, as an item's magic reads its capability chain.
 */
function entityLifecycle (variant: EntityVariant): Scenario {
	const watched = variant === "watched";
	const readOnce = variant === "read once";
	return {
		name: variant === "unwatched" ? "model entity lifecycle" : `model entity lifecycle (${variant})`,
		description: `${ENTITY_HOSTS} item-like hosts (${ENTITY_MAGIC_DERIVED + 4} derived, a compose over an own forward field${readOnce ? " and a per-host slot" : ""}, 3 forward contributors)${watched ? ", each watched" : ""}: construct, first writes, first reads${readOnce ? "" : ", cached reads"}, release`,
		create (kitsui) {
			const { Fields, Owner, State } = kitsui;
			type Declaration = Parameters<typeof Fields.define>[2];
			type Entity = KitsuiModule.Owner & Slots & {
				readonly description: { attack: number; weight: number; durability: number };
				maxDur?: number;
				bonusAttack?: number;
				quality?: number;
				ownWeight?: number;
				readonly $capability: KitsuiModule.State<Entity | null>;
				readonly $magic: KitsuiModule.State<Entity | null>;
			};
			type EntityClass = (new () => Entity) & {
				compose: Record<string, (owner: KitsuiModule.Owner, input: (host: Entity) => unknown, mapper: (host: Entity, value: number, input: [unknown, number]) => number) => void>;
				forward: Record<string, (owner: KitsuiModule.Owner, input: (host: Entity) => unknown, select: (host: Entity, input: Slots | undefined) => unknown) => void>;
			};
			const descriptions = [{ attack: 1, weight: 1, durability: 10 }, { attack: 2, weight: 2, durability: 20 }];
			const Base = Fields.define(Owner, "BenchEntity", {
				state: { type: 0, x: 0, y: 0, z: 0, describedDescription: undefined, holdsConcern: undefined },
				derived: {
					tileKey: { reads: ["x", "y", "z"], get: (host: Slots) => `${host.x as number},${host.y as number},${host.z as number}` },
					description: {
						reads: [],
						checks: { "this.describedDescription": (host: Slots) => host.describedDescription, "this.type": (host: Slots) => host.type },
						get: (host: Slots) => host.describedDescription ?? descriptions[host.type as number],
					},
				},
			} as unknown as Declaration) as unknown as new () => Entity;
			const magicDerived = Object.fromEntries(Array.from({ length: ENTITY_MAGIC_DERIVED }, (_, index) => [`magic${index}`, { reads: [], get: () => index }]));
			const Item = Fields.define(Base, "BenchEntityItem", {
				state: { ownWeight: undefined, bonusAttack: undefined, maxDur: undefined, quality: undefined, decaysConcern: undefined, capability: null },
				derived: {
					holdsConcernRead: { reads: [], checks: { "this.holdsConcern": (host: Slots) => host.holdsConcern }, get: (host: Slots) => host.holdsConcern },
					maximumDurability: { reads: ["maxDur"], get: (host: Entity) => host.maxDur ?? host.description.durability },
					attack: { reads: ["bonusAttack", "quality"], checks: { "this.description.attack": (host: Entity) => host.description?.attack }, get: (host: Entity) => host.description.attack + (host.bonusAttack ?? 0) + (host.quality ?? 0) },
					weight: { reads: ["ownWeight"], checks: { "this.description": (host: Entity) => host.description }, get: (host: Entity) => host.ownWeight ?? host.description.weight },
					...magicDerived,
				},
				forward: { magic: (host: Entity) => host.$capability.$forward(host, (capability: Entity | null) => capability ? capability.$magic : noMagic) },
			} as unknown as Declaration) as unknown as EntityClass;
			let mod: KitsuiModule.Owner | null = null;
			let noMagic: KitsuiModule.State<Entity | null>;
			let hosts: Entity[] = [];
			let sink = 0;
			return {
				build () {
					mod = Owner();
					noMagic = State(mod, null);
					const noValue = State(mod, 0);
					// One input state per host, shared by its contributors, as a holder's slot state is.
					const slots = new WeakMap<Entity, KitsuiModule.State.Readonly<unknown>>();
					const slotOf = (host: Entity) => {
						let slot = slots.get(host);
						if (slot === undefined) {
							slots.set(host, slot = (host.$decaysConcern as KitsuiModule.State<Slots | null>).$forward(host, concern => concern?.$held as KitsuiModule.State<unknown> ?? noMagic));
						}
						return slot;
					};
					Item.compose.maximumDurability(mod, host => readOnce ? [host.$magic, noValue, slotOf(host)] : [host.$magic, noValue], (_host, value, [magic, extra]) => value + (magic ? 1 : 0) + extra);
					for (const key of ["ownWeight", "quality", "maxDur"]) {
						Item.forward[key](mod, slotOf, (_host, held) => (held as Slots | null)?.[`$${key}`]);
					}
					hosts = Array.from({ length: ENTITY_HOSTS }, () => new Item());
					if (watched) {
						for (const host of hosts) (host.$tileKey as KitsuiModule.State<string>).subscribe(host, () => { });
					}
				},
				steps: {
					"first forwarded writes": () => {
						hosts.forEach((host, index) => {
							host.type = index & 1;
							host.quality = 1;
							host.ownWeight = 2;
						});
					},
					"first composed read": () => {
						for (const host of hosts) sink += host.maximumDurability as number;
					},
					"first derived reads": () => {
						for (const host of hosts) sink += (host.weight as number) + (host.attack as number);
					},
					...readOnce ? {} : cachedReads(),
				},
				dispose () {
					// Released, not disposed, as a game removes an entity it may restore: the release must free what the host linked.
					for (const host of hosts) (host as unknown as { release (): void }).release();
					hosts = [];
					mod?.dispose();
					mod = null;
					if (sink < 0) console.log(sink);
				},
			};

			function cachedReads (): Record<string, () => void> {
				return {
					"cached composed reads x10": () => {
						for (let pass = 0; pass < 10; pass++) {
							for (const host of hosts) sink += host.maximumDurability as number;
						}
					},
					"cached forwarded reads x10": () => {
						for (let pass = 0; pass < 10; pass++) {
							for (const host of hosts) sink += host.quality ?? 0;
						}
					},
					"cached plain derived reads x10": () => {
						for (let pass = 0; pass < 10; pass++) {
							for (const host of hosts) sink += host.weight as number;
						}
					},
				};
			}
		},
	};
}

/**
 * Doodad-like hosts whose derived carries a compose, recomputed after a write to what it reads, as a game's far entities read one once
 * per update slot. Own-only hosts select just their own `$x`, as a host without magic does; mixed ones also select a shared state.
 */
function composedRecompute (): Scenario {
	return {
		name: "model composed recompute",
		description: `${ENTITY_HOSTS} hosts with a composed derived (own-only input) and ${ENTITY_HOSTS} more (own + shared state input): write, recompute x10`,
		create (kitsui) {
			const { Fields, Owner, State } = kitsui;
			type Declaration = Parameters<typeof Fields.define>[2];
			type Host = Slots & { durabilityMax: number; readonly maximumDurability: number; readonly $concern: KitsuiModule.State<unknown> };
			type HostClass = (new () => Host) & {
				compose: Record<string, (owner: KitsuiModule.Owner, input: (host: Host) => unknown, mapper: (host: Host, value: number) => number) => void>;
			};
			const define = (name: string) => Fields.define(Owner, name, {
				state: { durabilityMax: 0, concern: undefined },
				derived: { maximumDurability: { reads: ["durabilityMax"], get: (host: Host) => host.durabilityMax } },
			} as unknown as Declaration) as unknown as HostClass;
			const OwnOnly = define("BenchRecomputeOwn");
			const Mixed = define("BenchRecomputeMixed");
			let mod: KitsuiModule.Owner | null = null;
			let hosts: Host[] = [];
			let sink = 0;
			return {
				build () {
					mod = Owner();
					const manager = State(mod, 0);
					OwnOnly.compose.maximumDurability(mod, host => ({ magic: host.$concern }), (_host, value) => value + 1);
					Mixed.compose.maximumDurability(mod, host => ({ magic: host.$concern, manager }), (_host, value) => value + 1);
					hosts = [...Array.from({ length: ENTITY_HOSTS }, () => new OwnOnly()), ...Array.from({ length: ENTITY_HOSTS }, () => new Mixed())];
					for (const host of hosts) sink += host.maximumDurability;
				},
				steps: {
					"write, recompute x10": () => {
						for (let pass = 1; pass <= 10; pass++) {
							for (const host of hosts) {
								host.durabilityMax = pass;
								sink += host.maximumDurability;
							}
						}
					},
				},
				dispose () {
					for (const host of hosts) (host as unknown as KitsuiModule.Owner).dispose();
					hosts = [];
					mod?.dispose();
					mod = null;
					if (sink < 0) console.log(sink);
				},
			};
		},
	};
}

/**
 * Hosts standing on a tile, forwarding to the cells around it, with a derived over those, as a game moves an entity to a tile for a
 * check and back. Half the hosts are watched. A write and its restore with no read between should cost little more than the writes.
 */
function forwardWriteRestore (): Scenario {
	return {
		name: "model forward write-restore",
		description: `${RESTORE_HOSTS} hosts with a list forward over the ${RESTORE_AROUND} cells around their tile and a derived over it, half watched: write + restore with no read, write/read/restore/read, cached reads`,
		create (kitsui) {
			const { Fields, Owner, State } = kitsui;
			type Declaration = Parameters<typeof Fields.define>[2];
			type Walker = KitsuiModule.Owner & Slots & { tile: number; readonly nearby: number; readonly $tile: KitsuiModule.State<number> };
			let mod: KitsuiModule.Owner | null = null;
			let cells: KitsuiModule.State<number>[] = [];
			let hosts: Walker[] = [];
			let selects = 0;
			let sink = 0;
			const around = (tile: number) => {
				selects++;
				return Array.from({ length: RESTORE_AROUND }, (_, offset) => cells[(tile + offset) % cells.length]);
			};
			const Walker = Fields.define(Owner, "BenchWalker", {
				state: { tile: 0 },
				derived: {
					nearby: { reads: ["cellsAround"], get: (host: Slots) => (host.cellsAround as number[]).reduce((sum, value) => sum + value, 0) },
				},
				forward: { cellsAround: (host: Walker) => host.$tile.$forward(host, around) },
			} as unknown as Declaration) as unknown as new () => Walker;
			const eachHost = (action: (host: Walker, index: number) => void) => hosts.forEach(action);

			return {
				build () {
					mod = Owner();
					cells = Array.from({ length: RESTORE_HOSTS + RESTORE_AROUND }, (_, index) => State(mod!, index % 3));
					hosts = Array.from({ length: RESTORE_HOSTS }, (_, index) => {
						const host = new Walker();
						host.tile = index;
						return host;
					});
					eachHost((host, index) => {
						sink += host.nearby;
						if (index % 2 === 0) (host.$nearby as KitsuiModule.State<number>).subscribe(host, value => { sink += value; });
					});
				},
				steps: {
					"write + restore, no read x10": () => {
						for (let pass = 0; pass < 10; pass++) {
							eachHost((host, index) => {
								host.tile = index + 1;
								host.tile = index;
							});
						}
					},
					"write, read, restore, read": () => {
						eachHost((host, index) => {
							host.tile = index + 1;
							sink += host.nearby;
							host.tile = index;
							sink += host.nearby;
						});
					},
					"cached reads x10": () => {
						for (let pass = 0; pass < 10; pass++) {
							eachHost(host => { sink += host.nearby; });
						}
					},
				},
				dispose () {
					for (const host of hosts) host.dispose();
					hosts = [];
					mod?.dispose();
					mod = null;
					if (sink < 0 || selects < 0) console.log(sink, selects);
				},
			};
		},
	};
}

function turnReads (): Scenario {
	return {
		name: "model turn reads",
		description: `${TURN_HOSTS} movers, each with a list forward over the cells around its tile, a forward to a checked options derived, and ${TURN_EXTRAS} forwards to derived chains: move then read the options derived, move then read the tile derived, clean reads`,
		create (kitsui) {
			const { Fields, Owner, State } = kitsui;
			type Declaration = Parameters<typeof Fields.define>[2];
			type Options = KitsuiModule.Owner & Slots & { world: { revision: number }; readonly $options: KitsuiModule.State<number> };
			type Mover = KitsuiModule.Owner & Slots & { tile: number; concern: Options; readonly bonus: number; readonly nearby: number; readonly $tile: KitsuiModule.State<number> };
			const extras = Array.from({ length: TURN_EXTRAS }, (_, index) => `extra${index}`);
			let mod: KitsuiModule.Owner | null = null;
			let cells: KitsuiModule.State<number>[] = [];
			let chains: KitsuiModule.State.Readonly<number>[] = [];
			let hosts: Mover[] = [];
			let selects = 0;
			let sink = 0;
			const around = (tile: number) => {
				selects++;
				return Array.from({ length: RESTORE_AROUND }, (_, offset) => cells[(tile + offset) % cells.length]);
			};
			const world = { revision: 1 };
			const Options = Fields.define(Owner, "BenchTurnOptions", {
				state: { revision: 0 },
				derived: {
					options: {
						checks: { "this.world.revision": (host: Options) => host.world.revision },
						get: (host: Options) => host.world.revision + (host.revision as number),
						reads: ["revision"],
					},
				},
			} as unknown as Declaration) as unknown as new () => Options;
			const Mover = Fields.define(Owner, "BenchTurnMover", {
				state: { tile: 0, concern: undefined },
				derived: {
					bonus: { reads: ["options"], get: (host: Slots) => (host.options as number) * 2 },
					nearby: { reads: ["cellsAround"], get: (host: Slots) => (host.cellsAround as number[]).reduce((sum, value) => sum + value, 0) },
					extraSum: { reads: extras, get: (host: Slots) => extras.reduce((sum, key) => sum + (host[key] as number), 0) },
				},
				forward: {
					cellsAround: (host: Mover) => host.$tile.$forward(host, around),
					options: (host: Mover) => host.concern.$options,
					...Object.fromEntries(extras.map((key, index) => [key, () => chains[index % chains.length]])),
				},
			} as unknown as Declaration) as unknown as new () => Mover;
			const eachHost = (action: (host: Mover, index: number) => void) => hosts.forEach(action);

			return {
				build () {
					mod = Owner();
					cells = Array.from({ length: TURN_HOSTS + RESTORE_AROUND }, (_, index) => State(mod!, index % 3));
					chains = cells.slice(0, TURN_EXTRAS * 4).map(cell => cell.$map(mod!, value => value + 1).$map(mod!, value => value * 2).$map(mod!, value => value - 1));
					hosts = Array.from({ length: TURN_HOSTS }, (_, index) => {
						const host = new Mover();
						const options = new Options();
						options.world = world;
						host.concern = options;
						host.tile = index;
						return host;
					});
					eachHost(host => {
						sink += host.bonus + host.nearby + (host.extraSum as number);
					});
				},
				steps: {
					"move, read options derived x2": () => {
						eachHost(host => {
							host.tile++;
							sink += host.bonus;
							sink += host.bonus;
						});
					},
					"move, read tile derived": () => {
						eachHost(host => {
							host.tile++;
							sink += host.nearby;
						});
					},
					"clean reads x10": () => {
						for (let pass = 0; pass < 10; pass++) {
							eachHost(host => { sink += host.bonus; });
						}
					},
				},
				dispose () {
					for (const host of hosts) {
						host.concern.dispose();
						host.dispose();
					}
					hosts = [];
					mod?.dispose();
					mod = null;
					if (sink < 0 || selects < 0) console.log(sink, selects);
				},
			};
		},
	};
}

function ownerInstanceof (): Scenario {
	return {
		name: "owner instanceof",
		description: `${OWNER_INSTANCES} instances of a 3-deep Owner subclass, checked ${OWNER_PASSES} times each against the subclass and Owner; constructing them and plain owners`,
		create (kitsui) {
			const { Owner } = kitsui;
			class Host extends Owner { id = 0; }
			class Entity extends Host { health = 1; }
			class Creature extends Entity { hunger = 0; }
			let instances: object[] = [];
			let created: KitsuiModule.Owner[] = [];
			let sink = 0;
			return {
				build () {
					instances = Array.from({ length: OWNER_INSTANCES }, (_, index) => index % 4 === 0 ? {} : new Creature());
				},
				steps: {
					"instanceof subclass": () => {
						for (let pass = 0; pass < OWNER_PASSES; pass++) {
							for (const instance of instances) {
								if (instance instanceof Entity) sink++;
							}
						}
					},
					"instanceof Owner": () => {
						for (let pass = 0; pass < OWNER_PASSES; pass++) {
							for (const instance of instances) {
								if (instance instanceof Owner) sink++;
							}
						}
					},
					"new subclass x100k": () => {
						for (let index = 0; index < 100_000; index++) created.push(new Creature());
					},
					"Owner() x100k": () => {
						for (let index = 0; index < 100_000; index++) created.push(Owner());
					},
				},
				dispose () {
					for (const owner of created) owner.dispose();
					for (const instance of instances) (instance as Partial<KitsuiModule.Owner>).dispose?.();
					created = [];
					instances = [];
					if (sink < 0) console.log(sink);
				},
			};
		},
	};
}

type RarePickShape = "reactive input" | "own field input";

/**
 * Items forwarding every key through a slot only a few ever fill, as items forward to a doodad only a picked-up chest holds. A load
 * reads every key of every item once, so `retained` is what each host keeps for forwards that pick nothing.
 */
function rarePickForwards (shape: RarePickShape): Scenario {
	return {
		name: `model forwards, rare picks (${shape})`,
		description: `${RARE_HOSTS} items forwarding ${RARE_KEYS} keys through a slot 1 in ${RARE_STRIDE} fills, ${shape === "own field input" ? "selecting the item's own held field as input" : "watching a per-host slot forward as input"}`,
		create (kitsui) {
			const { Fields, Owner, State } = kitsui;
			type Declaration = Parameters<typeof Fields.define>[2];
			type Forwarder = (owner: KitsuiModule.Owner, inputOrSelect: unknown, select?: unknown) => void;
			type RareHolds = Slots & { held: Slots | null; readonly $held: KitsuiModule.State<Slots | null>; dispose (): void };
			type RareItem = KitsuiModule.Owner & Slots & {
				holds: RareHolds | null;
				heldDoodad: Slots | null;
				readonly $holds: KitsuiModule.State<RareHolds | null>;
				readonly $heldDoodad: KitsuiModule.State<Slots | null>;
			};
			const own = shape === "own field input";
			const keys = Array.from({ length: RARE_KEYS }, (_, index) => `key${index}`);
			const values = Object.fromEntries(keys.map(key => [key, 1]));
			const Doodad = Fields.define(Owner, `BenchRareDoodad${own ? "O" : "I"}`, { state: values } as Declaration) as unknown as new () => Slots & { dispose (): void };
			const Holds = Fields.define(Owner, `BenchRareHolds${own ? "O" : "I"}`, { state: { held: null } } as unknown as Declaration) as unknown as new () => RareHolds;
			const Item = Fields.define(Owner, `BenchRareItem${own ? "O" : "I"}`, { state: { ...values, holds: null, heldDoodad: null } } as unknown as Declaration) as unknown as (new () => RareItem) & { forward: Record<string, Forwarder> };

			const noHeld = State.Readonly<Slots | null>(null);
			const slots = new WeakMap<RareItem, KitsuiModule.State.Readonly<Slots | null>>();
			const slotOf = (item: RareItem): KitsuiModule.State.Readonly<Slots | null> => {
				let slot = slots.get(item);
				if (slot === undefined) {
					slots.set(item, slot = item.$holds.$forward(item, holds => holds === null ? noHeld : holds.$held));
				}
				return slot;
			};
			let mod: KitsuiModule.Owner | null = null;
			let items: RareItem[] = [];
			let holders: RareItem[] = [];
			let doodads: (Slots & { dispose (): void })[] = [];
			let sink = 0;
			const link = (holder: RareItem, doodad: Slots | null): void => {
				holder.holds!.held = doodad;
				holder.heldDoodad = doodad;
			};
			return {
				build () {
					mod = Owner();
					for (const key of keys) {
						if (own) {
							Item.forward[key](mod, (item: RareItem) => item.$heldDoodad, (_item: RareItem, held: Slots | null) => held === null ? undefined : held[`$${key}`]);
						} else {
							Item.forward[key](mod, slotOf, (_item: RareItem, held: Slots | null) => held === null ? undefined : held[`$${key}`]);
						}
					}
					items = Array.from({ length: RARE_HOSTS }, () => new Item());
					holders = items.filter((_, index) => index % RARE_STRIDE === 0);
					doodads = holders.map(holder => {
						holder.holds = new Holds();
						const doodad = new Doodad();
						link(holder, doodad);
						return doodad;
					});
					for (const item of items) {
						for (const key of keys) sink += item[key] as number;
					}
				},
				steps: {
					"read every key": () => {
						for (let pass = 0; pass < 5; pass++) {
							for (const item of items) {
								for (const key of keys) sink += item[key] as number;
							}
						}
					},
					"isForwarded sweep": () => {
						for (const item of items) {
							for (const key of keys) sink += Fields.isForwarded(item, key) ? 1 : 0;
						}
					},
					"unlink and relink holders": () => {
						holders.forEach((holder, index) => {
							link(holder, null);
							sink += holder[keys[0]] as number;
							link(holder, doodads[index]);
							sink += holder[keys[0]] as number;
						});
					},
				},
				dispose () {
					for (const item of items) {
						item.holds?.dispose();
						item.dispose();
					}
					for (const doodad of doodads) doodad.dispose();
					items = holders = [];
					doodads = [];
					mod?.dispose();
					mod = null;
					if (sink < 0) console.log(sink);
				},
			};
		},
	};
}

function pushlessForwards (): Scenario {
	return {
		name: "model pushless forwards",
		description: `${PUSHLESS_HOLDERS} holders forwarding ${PUSHLESS_SLOTS} fields each to items' derived with a deep check, read through derived reaching one, all or none of them`,
		create (kitsui) {
			const { Fields, Owner } = kitsui;
			interface PushlessItem extends Slots { description: { decay: number }; readonly $effect: KitsuiModule.State<number> }
			type Declaration = Parameters<typeof Fields.define>[2];
			const slots = Array.from({ length: PUSHLESS_SLOTS }, (_, index) => `slot${index}`);
			const Item = Fields.define(Owner, "BenchPushlessItem", {
				state: { quality: 1 },
				derived: {
					effect: {
						checks: { "this.description.decay": (host: PushlessItem) => host.description.decay },
						get: (host: PushlessItem) => host.description.decay * (host.quality as number),
						reads: ["quality"],
					},
				},
			} as unknown as Declaration) as unknown as new () => PushlessItem;
			const Holder = Fields.define(Owner, "BenchPushlessHolder", {
				state: { items: [] as PushlessItem[], level: 1 },
				forward: Object.fromEntries(slots.map((slot, index) => [slot, (host: { items: PushlessItem[] }) => host.items[index].$effect])),
				derived: {
					first: { reads: [slots[0]], get: (host: Slots) => host[slots[0]] as number },
					total: { reads: slots, get: (host: Slots) => slots.reduce((sum, slot) => sum + (host[slot] as number), 0) },
					unrelated: { reads: ["level"], get: (host: Slots) => (host.level as number) * 2 },
				},
			} as unknown as Declaration) as unknown as new () => Slots & { items: PushlessItem[]; dispose (): void };
			let holders: InstanceType<typeof Holder>[] = [];
			let items: PushlessItem[] = [];
			let sink = 0;
			return {
				build () {
					holders = Array.from({ length: PUSHLESS_HOLDERS }, () => {
						const holder = new Holder();
						const held = slots.map(() => {
							const item = new Item();
							item.description = { decay: 1 };
							return item;
						});
						items.push(...held);
						holder.items = held;
						sink += holder.total as number;
						return holder;
					});
				},
				steps: {
					"read unrelated derived": () => {
						for (let pass = 0; pass < 10; pass++) {
							for (const host of holders) sink += host.unrelated as number;
						}
					},
					"read one-slot derived": () => {
						for (let pass = 0; pass < 10; pass++) {
							for (const host of holders) sink += host.first as number;
						}
					},
					"read all-slot derived": () => {
						for (let pass = 0; pass < 10; pass++) {
							for (const host of holders) sink += host.total as number;
						}
					},
					"check change, read all-slot derived": () => {
						for (const item of items) item.description.decay++;
						for (const host of holders) sink += host.total as number;
					},
				},
				dispose () {
					for (const host of holders) host.dispose();
					for (const item of items) (item as unknown as { dispose (): void }).dispose();
					holders = [];
					items = [];
					if (sink < 0) console.log(sink);
				},
			};
		},
	};
}

function composeRegistration (useLock: boolean): Scenario {
	return {
		name: useLock ? "compose registration (locked)" : "compose registration",
		description: `${COMPOSES} composes added then removed on an entity/item/${ITEM_SUBCLASSES}-subclass chain with ${COMPOSE_HOSTS} live items${useLock ? ", inside Fields.lock" : ""}`,
		create (kitsui) {
			const { Fields, Owner, State } = kitsui;
			const keys = (prefix: string, count: number) => Array.from({ length: count }, (_, index) => `${prefix}${index}`);
			const entityDerived = keys("e", ENTITY_DERIVED);
			const itemDerived = keys("i", ITEM_DERIVED);
			const Entity = compiledClass(kitsui, Owner as unknown as new () => object, "BenchEntity", ["type"], entityDerived);
			const Item = compiledClass(kitsui, Entity, "BenchItem", ["quality"], itemDerived);
			for (let index = 0; index < ITEM_SUBCLASSES; index++) {
				compiledClass(kitsui, Item, `BenchItem${index}`, ["extra"], ["sub"]);
			}
			const compose = (Item as unknown as { compose: Record<string, (owner: KitsuiModule.Owner, mapper: (host: unknown, value: number) => number) => void> }).compose;
			const lockable = useLock && typeof (Fields as { lock?: unknown }).lock === "function";

			let root: KitsuiModule.Owner | null = null;
			let mods: KitsuiModule.Owner[] = [];
			let locked: KitsuiModule.State<boolean> | null = null;
			let sink = 0;

			return {
				build () {
					root = Owner();
					locked = State(root, false);
					if (lockable) Fields.lock(root, locked);
					for (let index = 0; index < COMPOSE_HOSTS; index++) {
						sink += (new Item() as Slots).i0 as number;
					}
				},
				steps: {
					"add composes": () => {
						locked!.set(true);
						mods = Array.from({ length: COMPOSES }, (_, index) => {
							const mod = Owner();
							compose[[...entityDerived, ...itemDerived][index % (ENTITY_DERIVED + ITEM_DERIVED)]](mod, (_host, value) => value + 1);
							return mod;
						});
						locked!.set(false);
					},
					"remove composes": () => {
						locked!.set(true);
						for (const mod of mods) mod.dispose();
						mods = [];
						locked!.set(false);
					},
				},
				dispose () {
					root?.dispose();
					root = null;
					locked = null;
					if (sink < 0) console.log(sink);
				},
			};
		},
	};
}

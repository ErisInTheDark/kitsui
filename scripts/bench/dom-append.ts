// Runs in the page `bench-dom.ts` writes: interleaved rounds of two kitsui copies building, appending and disposing tooltip-sized trees.
import type * as KitsuiModule from "../../src/index";

type Kitsui = typeof KitsuiModule;

interface PageConfig {
	readonly base: string;
	readonly trees: number;
	readonly rounds: number;
	readonly warmup: number;
}

interface Copy {
	readonly label: string;
	readonly kitsui: Kitsui;
	readonly styles: readonly KitsuiModule.Style.Class[];
}

/** Detached: build, then append the finished trees under the host. Mounted: append each empty box first, then fill it in place. */
const PHASES = ["build", "append", "dispose", "build mounted", "dispose mounted"] as const;
type Phase = typeof PHASES[number];
type Samples = Record<Phase, number[]>;
type Summary = Record<Phase, { median: number; min: number }>;

interface BenchResult {
	readonly components: number;
	readonly copies: Record<string, Summary>;
}

const SECTIONS = 4;
const ROWS = 9;
const HOST_DEPTH = 10;

declare global {
	interface Window {
		KitsuiBase: Kitsui;
		KitsuiHead: Kitsui;
		benchConfig: PageConfig;
		benchResult?: BenchResult;
	}
}

let componentCount = 0;

/** A tooltip box: sections of a heading plus rows with a class, an attribute, a static label and a mapped value. */
function buildTree ({ kitsui: { Component, State }, styles: [boxStyle, rowStyle, labelStyle] }: Copy, seed: number, host: HTMLElement | null): KitsuiModule.Component {
	const box = Component("div").class.add(boxStyle);
	if (host !== null) {
		box.appendTo(host);
	}

	const level = State(box, seed);
	let count = 2;
	for (let section = 0; section < SECTIONS; section++) {
		const list = Component("div").attribute.set("data-section", String(section)).appendTo(box);
		Component("h3").class.add(labelStyle).text.set(`Section ${section}`).appendTo(list);
		count += 2;
		for (let row = 0; row < ROWS; row++) {
			Component("div")
				.class.add(rowStyle)
				.attribute.set("data-row", String(row))
				.append(
					Component("span").class.add(labelStyle).text.set("Label"),
					Component("span").text.set(level.$map(box, value => `${value + row}`)),
				)
				.appendTo(list);
			count += 3;
		}
	}

	componentCount = count;
	return box;
}

function deepHost (): HTMLElement {
	let host: HTMLElement = document.body;
	for (let depth = 0; depth < HOST_DEPTH; depth++) {
		host = host.appendChild(document.createElement("div"));
	}

	return host;
}

function round (copy: Copy, host: HTMLElement, trees: number, samples: Samples | null): void {
	const t0 = performance.now();
	const boxes: KitsuiModule.Component[] = [];
	for (let index = 0; index < trees; index++) {
		boxes.push(buildTree(copy, index, null));
	}

	const t1 = performance.now();
	for (const box of boxes) {
		box.appendTo(host);
	}

	const t2 = performance.now();
	for (const box of boxes) {
		box.remove();
	}

	const t3 = performance.now();
	boxes.length = 0;
	for (let index = 0; index < trees; index++) {
		boxes.push(buildTree(copy, index, host));
	}

	const t4 = performance.now();
	for (const box of boxes) {
		box.remove();
	}

	const t5 = performance.now();
	if (samples) {
		samples.build.push(t1 - t0);
		samples.append.push(t2 - t1);
		samples.dispose.push(t3 - t2);
		samples["build mounted"].push(t4 - t3);
		samples["dispose mounted"].push(t5 - t4);
	}
}

/** Lets deferred next-tick work (orphan checks, flushes) run between rounds, outside the timings. */
function settle (): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, 0));
}

function byPhase<T> (value: (phase: Phase) => T): Record<Phase, T> {
	return {
		build: value("build"),
		append: value("append"),
		dispose: value("dispose"),
		"build mounted": value("build mounted"),
		"dispose mounted": value("dispose mounted"),
	};
}

function median (values: readonly number[]): number {
	const sorted = [...values].sort((left, right) => left - right);
	const middle = sorted.length >> 1;
	return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function copyOf (label: string, kitsui: Kitsui): Copy {
	const prefix = `bench-${label}`;
	return {
		label,
		kitsui,
		styles: [
			kitsui.Style.Class(`${prefix}-box`, { display: "flex", flexDirection: "column", gap: 4 }),
			kitsui.Style.Class(`${prefix}-row`, { display: "flex", gap: 4 }),
			kitsui.Style.Class(`${prefix}-label`, { fontWeight: "bold" }),
		],
	};
}

async function run (): Promise<void> {
	const config = window.benchConfig;
	const output = document.getElementById("output")!;
	const copies = [copyOf("base", window.KitsuiBase), copyOf("head", window.KitsuiHead)];
	const samples = new Map(copies.map(copy => [copy, byPhase((): number[] => [])]));
	const host = deepHost();

	for (let index = 0; index < config.warmup + config.rounds; index++) {
		const measured = index >= config.warmup;
		output.textContent = `${measured ? "round" : "warmup"} ${index + 1}/${config.warmup + config.rounds}`;
		const order = index % 2 === 0 ? copies : [...copies].reverse();
		for (const copy of order) {
			round(copy, host, config.trees, measured ? samples.get(copy)! : null);
			await settle();
		}
	}

	const summaries: Record<string, Summary> = {};
	const lines = [
		`base ${config.base} vs head (working tree); ${config.trees} trees of ${componentCount} components per round, ${config.rounds} rounds each, alternating AB/BA`,
		"",
		`${"phase".padEnd(16)}${"base median".padStart(14)}${"head median".padStart(14)}${"delta".padStart(9)}${"base min".padStart(12)}${"head min".padStart(12)}`,
	];
	for (const copy of copies) {
		const phases = samples.get(copy)!;
		summaries[copy.label] = byPhase(phase => ({ median: median(phases[phase]), min: Math.min(...phases[phase]) }));
	}

	for (const phase of PHASES) {
		const base = summaries.base[phase];
		const head = summaries.head[phase];
		const delta = ((head.median - base.median) / base.median) * 100;
		lines.push(`${phase.padEnd(16)}${`${base.median.toFixed(2)} ms`.padStart(14)}${`${head.median.toFixed(2)} ms`.padStart(14)}${`${delta >= 0 ? "+" : ""}${delta.toFixed(0)}%`.padStart(9)}${`${base.min.toFixed(2)} ms`.padStart(12)}${`${head.min.toFixed(2)} ms`.padStart(12)}`);
	}

	output.textContent = lines.join("\n");
	window.benchResult = { components: componentCount, copies: summaries };
}

void run();

// Writes a real-browser A/B page: kitsui at a git ref (base) against the working tree (head), interleaved in one page.
//   pnpm bench:dom --base <git ref> [--trees <n>] [--rounds <n>] [--warmup <n>] [<src file>...]
// Open .bench/dom/index.html from disk (file:// works, the bundles are classic scripts); the table also lands on window.benchResult.
// Base reads every src file from the ref, or only the listed ones over the working tree, which isolates uncommitted changes.
// Imports resolve against today's file names, so a ref importing files since removed fails to build.
import { arcTree } from "@inthedark/wb";
import { build, type Plugin } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import arcSourcePlugin from "./arc/arcSourcePlugin";
import { projectRoot } from "./bench/load";

const outputDirectory = path.join(projectRoot, ".bench", "dom");
const sourceDirectory = path.join(projectRoot, "src");

/** Loads kitsui source files as `ref` has them: every one, or only `only` (src-relative) over the head view. */
function gitRefSourcePlugin (ref: string, only: ReadonlySet<string> | null): Plugin {
	return {
		name: "git-ref-source",
		setup (build) {
			build.onLoad({ filter: /\.ts$/ }, (args) => {
				const relative = path.relative(sourceDirectory, args.path).split(path.sep).join("/");
				if (relative.startsWith("..") || path.isAbsolute(relative) || (only !== null && !only.has(relative))) {
					return undefined;
				}

				const contents = execFileSync("git", ["show", `${ref}:src/${relative}`], {
					cwd: projectRoot,
					encoding: "utf8",
					maxBuffer: 64 * 1024 * 1024,
				});
				return { contents, loader: "ts" };
			});
		},
	};
}

async function bundle (entry: string, globalName: string | undefined, plugins: Plugin[]): Promise<string> {
	const result = await build({
		absWorkingDir: projectRoot,
		bundle: true,
		entryPoints: [entry],
		format: "iife",
		globalName,
		platform: "browser",
		plugins,
		target: "es2022",
		write: false,
	});
	return result.outputFiles[0].text;
}

function page (config: { base: string; trees: number; rounds: number; warmup: number }): string {
	return `<!doctype html>
<html>
<head><meta charset="utf-8"><title>kitsui dom a/b</title></head>
<body>
<pre id="output">loading</pre>
<script>window.benchConfig = ${JSON.stringify(config)};</script>
<script src="base.js"></script>
<script src="head.js"></script>
<script src="runner.js"></script>
</body>
</html>
`;
}

async function main (): Promise<void> {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			base: { type: "string" },
			rounds: { type: "string", default: "20" },
			trees: { type: "string", default: "20" },
			warmup: { type: "string", default: "4" },
		},
	});
	if (!values.base) {
		throw new Error("bench:dom needs --base <git ref> to compare the working tree against.");
	}

	const entry = path.join(sourceDirectory, "index.ts");
	const tree = await arcTree({ cwd: projectRoot });
	try {
		const headPlugin = arcSourcePlugin(tree);
		const only = positionals.length === 0
			? null
			: new Set(positionals.map(file => path.relative(sourceDirectory, path.resolve(projectRoot, file)).split(path.sep).join("/")));
		const [base, head, runner] = await Promise.all([
			bundle(entry, "KitsuiBase", [gitRefSourcePlugin(values.base, only), headPlugin]),
			bundle(entry, "KitsuiHead", [headPlugin]),
			bundle(path.join(projectRoot, "scripts/bench/dom-append.ts"), undefined, [headPlugin]),
		]);

		await mkdir(outputDirectory, { recursive: true });
		await Promise.all([
			writeFile(path.join(outputDirectory, "base.js"), base),
			writeFile(path.join(outputDirectory, "head.js"), head),
			writeFile(path.join(outputDirectory, "runner.js"), runner),
			writeFile(path.join(outputDirectory, "index.html"), page({
				base: values.base,
				rounds: Number(values.rounds),
				trees: Number(values.trees),
				warmup: Number(values.warmup),
			})),
		]);
	} finally {
		await tree.dispose();
	}

	console.log(`Wrote ${path.join(outputDirectory, "index.html")}`);
}

void main().catch((error: unknown) => {
	console.error(error);
	process.exitCode = 1;
});

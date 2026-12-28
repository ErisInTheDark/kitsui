import { arcTree } from "@inthedark/wb";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type * as KitsuiModule from "../../src/index";
import arcSourcePlugin from "../arc/arcSourcePlugin";

export type Kitsui = typeof KitsuiModule;

export const projectRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/**
 * Bundles kitsui in memory as the published build does, so closures don't pay the name wrappers a dev loader adds: those redefine each
 * function's `name`, which leaves callable views such as `emit` in dictionary mode.
 * @param entry kitsui's `src/index.ts`, or another checkout's.
 */
export async function loadKitsui (entry = path.join(projectRoot, "src/index.ts")): Promise<Kitsui> {
	const tree = await arcTree({ cwd: projectRoot });
	try {
		const result = await build({
			absWorkingDir: projectRoot,
			bundle: true,
			entryPoints: [path.resolve(entry)],
			format: "esm",
			platform: "browser",
			plugins: [arcSourcePlugin(tree)],
			sourcemap: "inline",
			target: "es2022",
			write: false,
		});
		const code = result.outputFiles[0].text;
		return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`) as Kitsui;
	} finally {
		await tree.dispose();
	}
}

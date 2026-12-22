import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

/** Tests of whole tool runs: each runs its tool in `test/<name>.setup.ts`, outside test timeouts, only when its test is in the run. */
const tools = ["build", "build-docs", "typecheck"];

export default defineConfig({
	resolve: {
		alias: {
			"@inthedark/kitsui": fileURLToPath(new URL("src/index.ts", import.meta.url)),
		},
	},
	test: {
		environment: "happy-dom",
		projects: [
			{
				extends: true,
				test: {
					exclude: [...configDefaults.exclude, "test/.tmp/**", ...tools.map(tool => `test/${tool}.test.ts`)],
					include: ["test/**/*.test.ts"],
					name: "unit",
				},
			},
			...tools.map(tool => ({
				extends: true as const,
				test: {
					globalSetup: [`test/${tool}.setup.ts`],
					include: [`test/${tool}.test.ts`],
					name: tool,
				},
			})),
		],
	},
});

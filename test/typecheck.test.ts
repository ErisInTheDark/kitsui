import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, inject, it } from "vitest";
import { unwrap } from "./utility/settled";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDirectory, "..");
const docsClientTsconfigPath = path.join(projectRoot, "scripts", "docs", "client", "tsconfig.json");

describe("typecheck", () => {
	it("points the docs client project at source types instead of dist declarations", async () => {
		const docsClientTsconfig = await readFile(docsClientTsconfigPath, "utf8");

		expect(docsClientTsconfig).toMatch(/"@inthedark\/kitsui"\s*:\s*\["\.\.\/\.\.\/\.\.\/src\/index\.ts"\]/u);
	});

	it("reports errors in files the arc view holds, not their disk versions", () => {
		const root = unwrap(inject("typecheckOfHeldSource"));

		expect(root.diagnosticCount).toBeGreaterThan(0);
		expect(root.output).toContain("reportUncaught.ts");
	});

	it("checks the consumer probe against the published declaration bundle", () => {
		expect(unwrap(inject("typecheckOfBrokenConsumerProbe")).output).toContain("kitsui-dts-check.ts");
	});

	it("passes the bundled declaration project for the current sources", () => {
		expect(unwrap(inject("typecheckOfBundledDeclarations")).output).toBe("");
	});
});

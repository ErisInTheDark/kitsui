import type { TestProject } from "vitest/node";
import { buildDocsSite, type DocsOutput } from "../scripts/docs";
import { settled, type Settled } from "./utility/settled";

declare module "vitest" {
	export interface ProvidedContext {
		docsSite: Settled<DocsOutput>;
	}
}

export default async function setup (project: TestProject): Promise<void> {
	// Built in memory: nothing touches the shared docs/ or dist/, which other projects may be reading.
	project.provide("docsSite", await settled(() => buildDocsSite({ write: false })));
}

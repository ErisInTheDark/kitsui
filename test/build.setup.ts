import type { TestProject } from "vitest/node";
import { buildProject, type BuildOutput } from "../scripts/build";
import { heldTree, withAppended, withReplaced } from "./utility/heldTree";
import { settled, type Settled } from "./utility/settled";

declare module "vitest" {
	export interface ProvidedContext {
		buildOfHeldFiles: Settled<BuildOutput>;
		buildWithoutSourceFile: Settled<BuildOutput>;
		buildOfProject: Settled<BuildOutput>;
	}
}

export default async function setup (project: TestProject): Promise<void> {
	project.provide("buildOfHeldFiles", await settled(async () => buildProject({
		tree: heldTree({
			"src/index.ts": await withAppended("src/index.ts", "export const arcViewMarker = \"held-by-another-thread\";"),
			"src/component/TextManipulator.ts": await withReplaced("src/component/TextManipulator.ts", "override set (value: TextInput): OWNER {", "override set (value: TextInput, heldParameter?: boolean): OWNER {"),
		}),
		write: false,
	})));
	project.provide("buildWithoutSourceFile", await settled(() => buildProject({ tree: heldTree({ "src/utility/reportUncaught.ts": null }), write: false })));
	project.provide("buildOfProject", await settled(() => buildProject({ write: false })));
}

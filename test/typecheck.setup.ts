import type { TestProject } from "vitest/node";
import { runTypecheck, type TypecheckProjectName } from "../scripts/typecheck";
import { heldTree, withAppended } from "./utility/heldTree";
import { settled, type Settled } from "./utility/settled";

/** What the tests read of one checked project; TypeScript's diagnostics can't be sent to a worker. */
interface CheckedProject {
	readonly diagnosticCount: number;
	readonly output: string;
}

declare module "vitest" {
	export interface ProvidedContext {
		typecheckOfHeldSource: Settled<CheckedProject>;
		typecheckOfBrokenConsumerProbe: Settled<CheckedProject>;
		typecheckOfBundledDeclarations: Settled<CheckedProject>;
	}
}

async function check (tree: ReturnType<typeof heldTree>, project: TypecheckProjectName): Promise<Settled<CheckedProject>> {
	return settled(async () => {
		const [result] = await runTypecheck({ tree, only: [project] });
		return { diagnosticCount: result.diagnostics.length, output: result.output };
	});
}

export default async function setup (project: TestProject): Promise<void> {
	project.provide("typecheckOfHeldSource", await check(heldTree({
		"src/utility/reportUncaught.ts": "export function reportUncaught (error: unknown): number {\n\treturn error;\n}\n",
	}), "root"));
	project.provide("typecheckOfBrokenConsumerProbe", await check(heldTree({
		"scripts/typecheck/kitsui-dts-check.ts": await withAppended("scripts/typecheck/kitsui-dts-check.ts", "const notAState: number = State(Owner(), \"text\");"),
	}), "bundled declarations"));
	project.provide("typecheckOfBundledDeclarations", await check(heldTree({}), "bundled declarations"));
}

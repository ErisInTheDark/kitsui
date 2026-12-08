// Runs `agents:typecheck` and `agents:test`: side by side for a top-level agent thread or outside Workbench, one after the other
// for a subagent, so each agent keeps to one core.
//   pnpm agents:verify
import { spawn } from "node:child_process";
import WorkbenchThread from "./WorkbenchThread";

const scripts = ["agents:typecheck", "agents:test"];

function run (script: string): Promise<number> {
	// pnpm is a .cmd shim on Windows, which only a shell runs.
	const child = spawn("pnpm", [script], { shell: process.platform === "win32", stdio: "inherit" });
	return new Promise<number>((resolve, reject) => {
		child.once("error", reject);
		child.once("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
	});
}

async function main (): Promise<number> {
	const codes: number[] = [];
	if (await WorkbenchThread.caller() === "subagent") {
		for (const script of scripts) {
			codes.push(await run(script));
		}
	} else {
		codes.push(...await Promise.all(scripts.map(run)));
	}
	return codes.some(code => code !== 0) ? 1 : 0;
}

void main().then((code) => {
	process.exitCode = code;
}, (error: unknown) => {
	console.error(error);
	process.exitCode = 1;
});

import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

/** Who is running a script: a Workbench agent thread (and whether a parent owns it), or someone outside Workbench. */
export type WorkbenchCaller = "outside" | "thread" | "subagent";

const wb = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "node_modules", "@inthedark", "wb", "wb");

namespace WorkbenchThread {
	/**
	 * The caller of this process, from `WORKBENCH_THREAD_ID` and `wb thread summary`, whose line reads
	 * `<id>  <status>  subagent "<name>" of <parent> ...` for a child and `<id>  <status>  thread ...` otherwise.
	 * Throws when the summary cannot be read or has neither shape.
	 */
	export async function caller (): Promise<WorkbenchCaller> {
		const threadId = process.env.WORKBENCH_THREAD_ID;
		if (!threadId) {
			return "outside";
		}

		const { stdout } = await promisify(execFile)(process.execPath, [wb, "thread", "summary", "--thread", threadId], {
			env: { ...process.env, THIS_IS_A_MANAGED_SCRIPT: "1" },
		});
		const line = stdout.split(/\r?\n/).find(text => text.startsWith(threadId));
		const kind = line?.split(/\s+/)[2];
		if (kind !== "thread" && kind !== "subagent") {
			throw new Error(`wb thread summary gave no thread kind for ${threadId}: ${stdout.trim()}`);
		}
		return kind;
	}
}

export default WorkbenchThread;

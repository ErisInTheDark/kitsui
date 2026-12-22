import { afterEach, describe, expect, it } from "vitest";

afterEach(() => {
	document.body.innerHTML = "";
});

async function settleExampleLifecycle (): Promise<void> {
	await new Promise<void>((resolve) => setTimeout(resolve, 0));
	await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

async function expectTeardownToStayQuiet (teardown: () => void): Promise<void> {
	const uncaughtErrors: unknown[] = [];
	const onUncaughtException = (error: unknown) => {
		uncaughtErrors.push(error);
	};
	const onUnhandledRejection = (reason: unknown) => {
		uncaughtErrors.push(reason);
	};

	process.on("uncaughtException", onUncaughtException);
	process.on("unhandledRejection", onUnhandledRejection);

	try {
		expect(teardown, "teardown should not throw synchronously").not.toThrow();
		await settleExampleLifecycle();
	} finally {
		process.off("uncaughtException", onUncaughtException);
		process.off("unhandledRejection", onUnhandledRejection);
	}

	expect(uncaughtErrors, "teardown should not emit deferred runtime errors").toEqual([]);
}

type ExampleRoot = {
	element: HTMLElement;
	remove (): void;
};

/**
 * Loaded while the file is collected, outside test timeouts. A variable specifier keeps the typecheck from following the examples,
 * which resolve `@inthedark/kitsui` to the sources only through vitest's alias.
 */
async function importExample (exampleFileName: string): Promise<() => ExampleRoot> {
	const specifier = `../../scripts/docs/examples/${exampleFileName}`;
	return (await import(specifier) as { default: () => ExampleRoot }).default;
}

const HighlyAccurateFishingSimulator = await importExample("highly-accurate-fishing-simulator.ts");
const MountDisposeExample = await importExample("mount-dispose.ts");

describe("docs example teardown", () => {
	/** Verifies the fishing simulator can restock its pond and dispose without throwing. */
	it("tears down highly-accurate-fishing-simulator cleanly", async () => {
		const root = HighlyAccurateFishingSimulator();
		document.body.appendChild(root.element);

		expect(root.element.isConnected, "the fishing simulator example should mount").toBe(true);
		await settleExampleLifecycle();

		const fish = root.element.querySelector<HTMLButtonElement>('button[aria-label^="Catch "]');
		expect(fish, "the pond should start with one catchable fish").not.toBeNull();
		fish!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
		fish!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
		fish!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
		await settleExampleLifecycle();

		const restock = Array.from(root.element.querySelectorAll<HTMLButtonElement>("button"))
			.find((button) => button.textContent?.startsWith("Restock ("));
		expect(restock, "three catches should make the Restock upgrade affordable").not.toBeUndefined();
		restock!.click();
		const fishAfterRestock = root.element.querySelectorAll<HTMLButtonElement>('button[aria-label^="Catch "]');
		expect(
			fishAfterRestock,
			"buying Restock should synchronously author a second fish",
		).toHaveLength(2);
		await settleExampleLifecycle();
		await new Promise<void>((resolve) => setTimeout(resolve, 50));
		await settleExampleLifecycle();
		expect(
			fishAfterRestock[1].style.getPropertyValue("--fish-opacity"),
			"the restocked fish should become visible after Mount",
		).toBe("1");

		await expectTeardownToStayQuiet(() => root.remove());
	});

	/** Verifies the mount/dispose example can tear down after its Dispose handler mutates state. */
	it("tears down mount-dispose cleanly", async () => {
		const root = MountDisposeExample();
		document.body.appendChild(root.element);

		expect(root.element.isConnected, "the mount/dispose example should mount").toBe(true);
		await settleExampleLifecycle();
		await expectTeardownToStayQuiet(() => root.remove());
	});
});

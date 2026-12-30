import type { CleanupFunction, State } from "../../State";
import { Collection } from "../Collection";

/**
 * `state.$items`: a State holding an array, as a read-only list. While watched, each new array is compared with the last one,
 * and only the stretch that differs becomes changes. Unwatched, it follows nothing and copies the array on a read after it changed.
 */
export class ArrayStateView<T> extends Collection<T> {
	/** A copy, changed one record at a time so watchers reading it see what each record describes. */
	private items: T[] = [];
	private seenValue: unknown = undefined;
	private seenChanges = -1;
	private stop: CleanupFunction | null = null;

	constructor (private readonly state: State.Readonly<readonly T[]>) {
		super("unowned");
	}

	get length (): number {
		this.sync();
		return this.items.length;
	}

	at (index: number): T | undefined {
		this.sync();
		return this.items.at(index);
	}

	indexOf (item: T): number {
		this.sync();
		return this.items.indexOf(item);
	}

	[Symbol.iterator] (): Iterator<T> {
		this.sync();
		return this.items.values();
	}

	/** @internal */
	get _version (): number {
		this.sync();
		return super._version;
	}

	protected watchedChanged (watched: boolean): void {
		if (!watched) {
			this.stop?.();
			this.stop = null;
			return;
		}

		this.sync();
		this.stop = this.state.subscribeImmediateUnbound(() => {
			this.syncItems(this.items, this.read());
			this.remember();
		});
	}

	private sync (): void {
		if (this.stop !== null || !this.remember()) {
			return;
		}

		this.items = [...this.read()];
		this.touch();
	}

	/** @returns Whether the state moved since last remembered. */
	private remember (): boolean {
		const value = this.state.value;
		const changes = (this.state as unknown as { readonly _changes: number })._changes;
		if (value === this.seenValue && changes === this.seenChanges) {
			return false;
		}

		this.seenValue = value;
		this.seenChanges = changes;
		return true;
	}

	private read (): readonly T[] {
		const value = this.state.value;
		return Array.isArray(value) ? value : [];
	}
}

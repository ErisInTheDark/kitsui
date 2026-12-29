import type { CleanupFunction } from "../state/State";

/** One key's current determiner. A static one wrote a fixed value and holds no release: the map unsets its key instead. */
class DeterminerRecord<DATA> {
	/** Frees the determiner and clears what it wrote, whether it ends itself or a later determiner replaces it; null when static. */
	release: CleanupFunction | null = null;

	constructor (
		readonly key: string,
		readonly data: DATA | undefined,
		readonly onCleanup: CleanupFunction | undefined,
		readonly onReplaced: CleanupFunction | undefined,
	) { }
}

/** How a determiner reacts to its lifecycle, plus data callers read back through {@link DeterminerMap.get}. */
export interface DeterminerOptions<DATA> {
	readonly data?: DATA;
	/** Report through `console.error` when this determiner replaces an existing one. */
	readonly logStateReplacement?: boolean;
	/** Runs after the determiner ends itself, never on replacement. */
	readonly onCleanup?: CleanupFunction;
	/** Runs after a later determiner replaces this one. */
	readonly onReplaced?: CleanupFunction;
}

const NO_OPTIONS: DeterminerOptions<never> = {};

const noop: CleanupFunction = () => {
	// Intentionally empty.
};

/**
 * Decides each key (a class, an attribute) by its latest determiner: installing one replaces and releases the previous, and only the
 * current one may write the key.
 * @internal
 */
export default class DeterminerMap<VALUE, DATA = never> {
	private readonly records = new Map<string, DeterminerRecord<DATA>>();

	/**
	 * @param kind Names keys in replacement reports, such as `"style"` or `"attribute"`.
	 * @param write Writes a current determiner's value for a key.
	 * @param unset Clears what a static determiner wrote for a key when it ends or is replaced.
	 */
	constructor (
		private readonly kind: string,
		private readonly write: (key: string, value: VALUE) => void,
		private readonly unset: (key: string) => void,
	) { }

	/** The data of the key's current determiner. */
	get (key: string): DATA | undefined {
		return this.records.get(key)?.data;
	}

	/**
	 * Makes a new determiner current for `key`, releasing the previous one.
	 * @param install Applies the determiner through `applyIfCurrent` and returns what releases it.
	 * @returns Ends the determiner while it is still current.
	 */
	replace (
		key: string,
		install: (applyIfCurrent: (value: VALUE) => void) => CleanupFunction,
		options: DeterminerOptions<DATA> = NO_OPTIONS,
	): CleanupFunction {
		const record = this.install(key, options.data, options.onCleanup, options.onReplaced, options.logStateReplacement === true);
		// Not static, even while installing.
		record.release = noop;
		record.release = install(value => {
			if (this.records.get(key) === record) {
				this.write(key, value);
			}
		});

		return () => this.end(record);
	}

	/** Makes `value` the key's fixed determiner, with no callbacks: ending or replacing it unsets the key. */
	setStatic (key: string, value: VALUE, data?: DATA): void {
		this.install(key, data, undefined, undefined, false);
		this.write(key, value);
	}

	/** Ends every current determiner. */
	clear (): void {
		for (const record of [...this.records.values()]) {
			this.end(record);
		}
	}

	private install (key: string, data: DATA | undefined, onCleanup: CleanupFunction | undefined, onReplaced: CleanupFunction | undefined, logReplacement: boolean): DeterminerRecord<DATA> {
		const record = new DeterminerRecord(key, data, onCleanup, onReplaced);
		const previous = this.records.get(key);
		if (previous && logReplacement) {
			console.error(`State-driven ${this.kind} '${key}' replaced an existing ${this.kind} determiner.`);
		}

		this.records.set(key, record);
		if (previous !== undefined) {
			this.release(previous);
			previous.onReplaced?.();
		}
		return record;
	}

	/** Ends the determiner while it is current; a no-op once replaced. */
	private end (record: DeterminerRecord<DATA>): void {
		if (this.records.get(record.key) !== record) {
			return;
		}

		this.records.delete(record.key);
		this.release(record);
		record.onCleanup?.();
	}

	private release (record: DeterminerRecord<DATA>): void {
		if (record.release === null) {
			this.unset(record.key);
		} else {
			record.release();
		}
	}
}

import type { CleanupFunction } from "../state/State";

interface DeterminerRecord<DATA> {
	readonly data: DATA | undefined;
	/** Frees the determiner and clears what it wrote, whether it ends itself or a later determiner replaces it. */
	release: CleanupFunction;
	/** Ends the determiner while it is current; a no-op once replaced. */
	readonly cleanup: CleanupFunction;
	readonly onReplaced: CleanupFunction | undefined;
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
	 */
	constructor (
		private readonly kind: string,
		private readonly write: (key: string, value: VALUE) => void,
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
		options: DeterminerOptions<DATA> = {},
	): CleanupFunction {
		const record: DeterminerRecord<DATA> = {
			data: options.data,
			release: noop,
			cleanup: () => {
				if (this.records.get(key) !== record) {
					return;
				}

				this.records.delete(key);
				record.release();
				options.onCleanup?.();
			},
			onReplaced: options.onReplaced,
		};

		const previous = this.records.get(key);
		if (previous && options.logStateReplacement) {
			console.error(`State-driven ${this.kind} '${key}' replaced an existing ${this.kind} determiner.`);
		}

		this.records.set(key, record);
		previous?.release();
		previous?.onReplaced?.();

		record.release = install(value => {
			if (this.records.get(key) === record) {
				this.write(key, value);
			}
		});

		return record.cleanup;
	}

	/** Ends every current determiner. */
	clear (): void {
		for (const record of [...this.records.values()]) {
			record.cleanup();
		}
	}
}

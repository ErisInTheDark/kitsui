import type { ForwardRecords } from "./field-forwards";
import type { InputBindings } from "./field-inputs";
import type { HostLinks } from "./field-pulls";
import type { LazyFields } from "./LazyState";

/** The one own slot kitsui adds to a model host. Each model prototype defaults it to `null`; generated accessors read it directly. */
export const HOST_SLOT = "_$host";

/**
 * kitsui's bookkeeping for one model host, made the first time any of it is needed. Keeping all of it behind one slot, defined once,
 * leaves every host of a class at one of two shapes, whatever reached it first, so property reads on hosts stay inline-cached.
 */
export class HostRecord {
	/** The host's `$x` states by key. */
	lazy: LazyFields | null = null;
	/** How many `$x` states have links: while it's zero, a write has nobody to tell. */
	live = 0;
	/** Every pull link of the host. */
	links: HostLinks | null = null;
	/** `links` while any of them pulls, else `null`: the gate generated getters read on every derived read. */
	pulls: HostLinks | null = null;
	/** Forward records of the keys whose pick holds a state, or every read key past the class's memo bits. */
	forwards: ForwardRecords | null = null;
	/** The memo bits of forwarded keys found picking nothing at forward epoch `unpickedEpoch`: those cost no record. */
	unpicked = 0;
	unpickedEpoch = -1;
	inputs: InputBindings | null = null;
}

/**
 * The host whose input selector is running, or `null`. Its own `$x` asked for then only names a field to watch, which the input
 * entry tracks through the class, so one not already made is made transient: not kept, not owned by the host. Anything that links
 * it links the kept one instead.
 */
export const selection: { host: object | null } = { host: null };

/** The host's record, or `null` while nothing has needed one. */
export function recordOf (host: object): HostRecord | null {
	return (host as Record<string, HostRecord | null>)[HOST_SLOT];
}

/** The host's record, made on first use. Non-enumerable, so copies and serializer walks of the host don't carry its bookkeeping along. */
export function hostRecord (host: object): HostRecord {
	const known = recordOf(host);
	if (known !== null) {
		return known;
	}

	const record = new HostRecord();
	Object.defineProperty(host, HOST_SLOT, { configurable: true, enumerable: false, value: record, writable: true });
	return record;
}

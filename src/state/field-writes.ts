import { reportUncaught } from "../utility/reportUncaught";
import { rejectDisposed } from "../utility/rejectDisposed";
import type { Owner } from "./State";

/** A class-wide listener for one state key, as stored: it hears every write that changes the key on the class's instances. */
export type WriteListener = (host: object, value: unknown, previous: unknown) => void;
export type WriteAdder = (owner: Owner | null, listener: WriteListener) => void;

/** The part of a model class's registration write listeners read and keep. */
export interface WriteClass {
	readonly cls: Function;
	readonly table: { readonly name: string; readonly state: readonly string[]; readonly forwards: readonly string[] };
	readonly children: readonly WriteClass[];
	readonly writes: Map<string, WriteListener[]>;
	written: Record<string, WriteAdder> | undefined;
	lineage (): readonly WriteClass[];
}

let listening = 0;

/** Whether any class has a write listener, so paths outside the setters can skip looking for them. */
export function anyWriteListeners (): boolean {
	return listening !== 0;
}

/** Whether `key` is a state of the lineage its setter stores, so writes to it reach its `h_` slot. */
function isPlainState (lineage: readonly WriteClass[], key: string): boolean {
	return lineage.some(each => each.table.state.includes(key) && !each.table.forwards.includes(key));
}

/**
 * Writes each plain state key's `h_` slot on the class's prototype: the listeners of the class, then of each ancestor, or null.
 * Every class keeps its own slots, so a listener on a subclass never hears its ancestors' other instances.
 */
export function writeWriteSlots (fields: WriteClass): void {
	const lineage = fields.lineage();
	const prototype = fields.cls.prototype as Record<string, unknown>;
	for (const each of lineage) {
		for (const key of each.table.state) {
			if (each.table.forwards.includes(key)) {
				continue;
			}

			const listeners: WriteListener[] = [];
			for (let at = lineage.length - 1; at >= 0; at--) {
				const own = lineage[at].writes.get(key);
				if (own) {
					listeners.push(...own);
				}
			}
			prototype[`_$${each.table.name}$h_${key}`] = listeners.length === 0 ? null : listeners;
		}
	}
}

function refresh (fields: WriteClass): void {
	writeWriteSlots(fields);
	for (const child of fields.children) {
		refresh(child);
	}
}

function add (fields: WriteClass, key: string, owner: Owner | null, listener: WriteListener, listened: (key: string) => void): void {
	if (typeof listener !== "function") {
		reportUncaught(new TypeError(`${fields.table.name}.written.${key} requires a listener function.`));
		return;
	}

	if (owner !== null && rejectDisposed(owner, "Disposed owners cannot be modified.")) {
		return;
	}

	let listeners = fields.writes.get(key);
	if (!listeners) {
		fields.writes.set(key, listeners = []);
	}

	const own = listeners;
	own.push(listener);
	listening++;
	refresh(fields);
	listened(key);
	owner?.onCleanup(() => {
		const at = own.indexOf(listener);
		if (at < 0) {
			return;
		}

		own.splice(at, 1);
		listening--;
		refresh(fields);
	});
}

/**
 * The static `written` of a class: one adder per plain state key of its lineage.
 * `listened` runs after each add, so forwarding hosts start their previous value from what they read now.
 */
export function writeAdders (fields: WriteClass, listened: (key: string) => void): Record<string, WriteAdder> {
	if (fields.written) {
		return fields.written;
	}

	const lineage = fields.lineage();
	const adders: Record<string, WriteAdder> = {};
	for (const each of lineage) {
		for (const key of each.table.state) {
			if (isPlainState(lineage, key)) {
				adders[key] = (owner, listener) => add(fields, key, owner, listener, listened);
			}
		}
	}
	return fields.written = Object.freeze(adders);
}

/** Runs a write's class-wide listeners in order; one throwing is reported and the rest still hear. */
export function written (host: object, listeners: readonly WriteListener[], value: unknown, previous: unknown): void {
	let at = 0;
	while (at < listeners.length) {
		try {
			for (; at < listeners.length; at++) {
				listeners[at](host, value, previous);
			}
		} catch (error) {
			reportUncaught(error);
			at++;
		}
	}
}

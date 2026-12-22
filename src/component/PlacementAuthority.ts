import type { Owner } from "../state/State";
import { existingRecord, recordOf } from "./NodeRecord";

export interface PlacementAuthority {
	readonly owner: Owner | null;
	readonly node: Node;
	isCurrent (): boolean;
	relinquish (): void;
	release (preservePosition?: boolean): void;
	setCleanup (cleanup: (preservePosition: boolean) => void): void;
}

export interface PlacementAuthorityAuthor {
	claim (node: Node, owner?: Owner | null): PlacementAuthority | null;
}

let nextAuthoringGeneration = 0;

function isCurrentAuthority (record: AuthorityRecord): boolean {
	return existingRecord(record.node)?.authority === record;
}

function clearAuthority (record: AuthorityRecord): void {
	const nodeRecord = existingRecord(record.node);
	if (nodeRecord?.authority === record) {
		nodeRecord.authority = null;
	}
}

/** The current right to place one node, held by whichever placement flow claimed it last. */
export class AuthorityRecord implements PlacementAuthority {
	private active = true;
	private cleanup: ((preservePosition: boolean) => void) | null = null;
	private cleanupAssigned = false;
	private preservePosition = true;

	constructor (
		readonly node: Node,
		readonly owner: Owner | null,
	) { }

	isCurrent (): boolean {
		return this.active && isCurrentAuthority(this);
	}

	relinquish (): void {
		if (!this.active) return;
		this.active = false;
		clearAuthority(this);
		this.cleanup = null;
	}

	release (preservePosition = false): void {
		if (this.active) {
			this.active = false;
			this.preservePosition = preservePosition;
			clearAuthority(this);
		}

		const cleanup = this.cleanup;
		if (cleanup) {
			this.cleanup = null;
			cleanup(this.preservePosition);
		}
	}

	setCleanup (cleanup: (preservePosition: boolean) => void): void {
		if (this.cleanupAssigned) {
			throw new Error("Placement authority cleanup can only be assigned once.");
		}
		this.cleanupAssigned = true;
		this.cleanup = cleanup;
		if (!this.isCurrent()) {
			this.release(true);
		}
	}
}

function installPlacementAuthority (node: Node, owner: Owner | null, generation: number): PlacementAuthority {
	const nodeRecord = recordOf(node);
	const previous = nodeRecord.authority;
	const record = new AuthorityRecord(node, owner);
	nodeRecord.generation = generation;
	nodeRecord.authority = record;
	previous?.release(true);
	return record;
}

export function createPlacementAuthorityAuthor (): PlacementAuthorityAuthor {
	const generation = ++nextAuthoringGeneration;

	return {
		claim: (node, owner = null) => {
			if ((existingRecord(node)?.generation ?? 0) > generation) {
				return null;
			}

			return installPlacementAuthority(node, owner, generation);
		},
	};
}

export function replacePlacementAuthority (node: Node, owner: Owner | null = null): PlacementAuthority {
	return installPlacementAuthority(node, owner, ++nextAuthoringGeneration);
}

export function releasePlacementAuthority (node: Node, preservePosition = true): void {
	existingRecord(node)?.authority?.release(preservePosition);
}

export function placementAuthorityOwner (node: Node): Owner | null {
	const authority = existingRecord(node)?.authority;
	return authority?.isCurrent() ? authority.owner : null;
}

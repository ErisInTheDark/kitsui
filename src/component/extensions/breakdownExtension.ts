import { collectionSource } from "../../state/collections/Collection";
import { CollectionCore } from "../../state/collections/CollectionCore";
import { isOwner, Owner, State, type CleanupFunction } from "../../state/State";
import { cleanupAndRethrow, runCleanupSteps } from "../../utility/cleanup";
import { rejectDisposed } from "../../utility/rejectDisposed";
import { reportUncaught } from "../../utility/reportUncaught";
import { Component, type ComponentStaticExtensions } from "../Component";
import { beginDOMTreeTransaction, DOMTree } from "../DOMTree";
import { cancelExit, runExit } from "../Exit";

type BreakdownPartBuilder<TPart> = (state: State<TPart>) => Component;
type StatelessBreakdownPartBuilder = () => Component;
type BreakdownPartRegistrar = {
	/** @param key Stable per logical item; the same key returns the same Component and hands it `value`. A fresh key each pass rebuilds the part. */
	<TPart> (key: PropertyKey, value: TPart, build: BreakdownPartBuilder<TPart>): Component;
	/** @param key Stable per logical item; the same key returns the same Component. A fresh key each pass rebuilds the part. */
	(key: PropertyKey, build: StatelessBreakdownPartBuilder): Component;
};
type BreakdownRenderer<TValue> = (Part: BreakdownPartRegistrar, value: TValue) => void;
type ComponentBreakdownRenderer<TValue, TComponent extends Component = Component> = (
	component: TComponent,
	Part: BreakdownPartRegistrar,
	value: TValue,
) => void;

type BreakdownConstructor = {
	<TValue> (owner: Owner, state: State.Readonly<TValue>, breakdown: BreakdownRenderer<TValue>): CleanupFunction;
	<TCollection extends CollectionCore<unknown>> (owner: Owner, collection: TCollection, breakdown: BreakdownRenderer<TCollection>): CleanupFunction;
};

type PartRecord<TPart = unknown> = {
	component: Component;
	state?: State<TPart>;
};

declare module "../Component" {
	interface ComponentExtensions {
		/**
		 * Renders keyed Components from a State and owns them with this Component.
		 *
		 * The initial render runs synchronously. Later State updates are queued, batched, and coalesced through State.subscribe.
		 * Virtual parent, order, containment, connectivity, and lifecycle intent update synchronously during the handler.
		 * Only physical DOM mutation and Mount wait until the handler returns.
		 * Async handlers, await, and Part or structural calls after the handler returns are unsupported.
		 *
		 * Kitsui structural APIs update the scoped virtual tree during the pass. Raw DOM operations and non-structural manipulators remain physical and immediate.
		 * Part only builds, registers, or reuses a Component; it never places that Component.
		 * Give each logical item a stable key: Part reuses its Component while the key stays. A fresh key every pass, like `Symbol()`, rebuilds every part every pass.
		 * Part builders must return an ownerless, unplaced Component root.
		 * The returned root must still be active.
		 * Explicitly place every returned part during each pass to establish its destination and order.
		 *
		 * If the handler throws, recorded structural intents still commit, omission reconciliation is skipped, and there is no rollback.
		 * After a successful pass, omitted parts are disposed once their declared class exit has played, and stale or disposed relative references are ignored.
		 * A part registered again while its exit plays is kept.
		 * Placement does not transfer Breakdown lifetime.
		 *
		 * Mount fires once after the transaction closes and materializes. It means managed-parent placement, not document connectivity.
		 * Mount listeners run outside the Breakdown transaction, so their structural changes are separate and immediate.
		 * Nested Breakdown calls join the outer transaction.
		 *
		 * @param state The State that supplies each render value.
		 * @param breakdown The render callback.
		 * @returns This Component for chaining.
		 * A Part builder returning a non-Component, disposed, owned, or already placed root is reported, and Part returns a disposed stand-in.
		 */
		breakdown<TValue> (this: Component, state: State.Readonly<TValue>, breakdown: ComponentBreakdownRenderer<TValue>): this;
		/**
		 * Renders keyed Components from a live collection, as the State form does: the collection is the render value, and it
		 * renders again once per flush after it changed.
		 * @param collection The collection to render, like a `StateList` or one of its views.
		 * @param breakdown The render callback.
		 * @returns This Component for chaining.
		 */
		breakdown<TCollection extends CollectionCore<unknown>> (this: Component, collection: TCollection, breakdown: ComponentBreakdownRenderer<TCollection>): this;
	}

	interface ComponentStaticExtensions {
		/**
		 * Renders keyed Components from a State and owns them with the supplied owner.
		 *
		 * The initial render runs synchronously. Later State updates are queued, batched, and coalesced through State.subscribe.
		 * Virtual parent, order, containment, connectivity, and lifecycle intent update synchronously during the handler.
		 * Only physical DOM mutation and Mount wait until the handler returns.
		 * Async handlers, await, and Part or structural calls after the handler returns are unsupported.
		 *
		 * Kitsui structural APIs update the scoped virtual tree during the pass. Raw DOM operations and non-structural manipulators remain physical and immediate.
		 * Part only builds, registers, or reuses a Component; it never places that Component.
		 * Give each logical item a stable key: Part reuses its Component while the key stays. A fresh key every pass, like `Symbol()`, rebuilds every part every pass.
		 * Part builders must return an ownerless, unplaced Component root.
		 * The returned root must still be active.
		 * Explicitly place every returned part during each pass to establish its destination and order.
		 *
		 * If the handler throws, recorded structural intents still commit, omission reconciliation is skipped, and there is no rollback.
		 * After a successful pass, omitted parts are disposed once their declared class exit has played, and stale or disposed relative references are ignored.
		 * A part registered again while its exit plays is kept.
		 * Placement does not transfer Breakdown lifetime.
		 *
		 * Mount fires once after the transaction closes and materializes. It means managed-parent placement, not document connectivity.
		 * Mount listeners run outside the Breakdown transaction, so their structural changes are separate and immediate.
		 * Nested Breakdown calls join the outer transaction.
		 *
		 * @param owner The Owner responsible for every keyed part.
		 * @param state The State that supplies each render value, or a live collection, which is the render value itself and
		 * renders again once per flush after it changed.
		 * @param breakdown The render callback.
		 * @returns A cleanup function that stops future renders and disposes all parts.
		 * A Part builder returning a non-Component, disposed, owned, or already placed root is reported, and Part returns a disposed stand-in.
		 */
		Breakdown: BreakdownConstructor;
	}
}

const noop: CleanupFunction = () => {
	// Intentionally empty.
};

const createOwnedState = State as unknown as <T>(owner: Owner, initialValue: T) => State<T>;

let componentClass: ReturnType<typeof Component.extend> | null = null;
let patched = false;

function getComponentClass (): ReturnType<typeof Component.extend> {
	componentClass ??= Component.extend();
	return componentClass;
}

function isStateLike<TValue> (value: unknown): value is State.Readonly<TValue> {
	if (typeof value !== "object" || value === null) {
		return false;
	}

	const maybeState = value as Partial<State.Readonly<TValue>>;
	return "value" in maybeState && typeof maybeState.subscribe === "function";
}

function isBreakdownKey (value: unknown): value is PropertyKey {
	return typeof value === "string" || typeof value === "number" || typeof value === "symbol";
}

/** @returns The built part, or null, reported, when the builder returned something unusable. */
function validateCreatedPartComponent (component: unknown): Component | null {
	const problem = !(component instanceof getComponentClass())
		? new TypeError("Component.Breakdown part builders must return a Component.")
		: component.disposed
			? new Error("Component.Breakdown part builders must return an active Component.")
			: component.owner.get() !== null
				? new Error("Component.Breakdown part builders must return an ownerless Component.")
				: DOMTree.parentOf(component.element) !== null
					? new Error("Component.Breakdown part builders must return an unplaced Component.")
					: null;
	if (problem !== null) {
		reportUncaught(problem);
		return null;
	}

	return component as Component;
}

/** What `Part` hands back for a part it skipped: already disposed, so placing or changing it is reported and does nothing. */
function skippedPart (): Component {
	const component = Component();
	component.remove();
	return component;
}

/**
 * Registers the static Component.Breakdown helper.
 * Safe to call multiple times; subsequent calls are no-ops.
 */
export default function breakdownExtension (): void {
	if (patched) {
		return;
	}

	patched = true;

	const ComponentWithBreakdown = Component as typeof Component & ComponentStaticExtensions;
	const Breakdown = function Breakdown<TValue> (owner: Owner, source: State.Readonly<TValue> | CollectionCore<unknown>, breakdown: BreakdownRenderer<TValue>): CleanupFunction {
		const state = source instanceof CollectionCore ? collectionSource(source) as unknown as State.Readonly<TValue> : source;
		const misuse = !isOwner(owner)
			? "Component.Breakdown requires an Owner as the first argument."
			: !isStateLike<TValue>(state)
				? "Component.Breakdown requires a State or a collection as the second argument."
				: typeof breakdown !== "function"
					? "Component.Breakdown requires a breakdown function as the third argument."
					: null;
		if (misuse !== null) {
			reportUncaught(new TypeError(misuse));
			return noop;
		}

		const parts = new Map<PropertyKey, PartRecord>();
		let active = true;
		let latestValue = state.value;
		let rendering = false;
		let rerenderQueued = false;
		let releaseOwnerCleanup: CleanupFunction = noop;
		let releaseStateSubscription: CleanupFunction = noop;

		const removePart = (key: PropertyKey, record: PartRecord | undefined = parts.get(key)) => {
			if (!record || parts.get(key) !== record) {
				return;
			}

			parts.delete(key);
			runCleanupSteps([
				() => record.state?.dispose(),
				() => record.component.remove(),
			]);
		};

		const cleanup = () => {
			if (!active) {
				return;
			}

			active = false;
			runCleanupSteps([
				releaseOwnerCleanup,
				releaseStateSubscription,
				...[...parts].map(([key, record]) => () => removePart(key, record)),
			]);
		};

		const render = () => {
			if (!active) {
				return;
			}

			if (rendering) {
				rerenderQueued = true;
				return;
			}

			rendering = true;

			try {
				do {
					rerenderQueued = false;
					const currentValue = latestValue;
					const seenKeys = new Set<PropertyKey>();
					const treeTransaction = beginDOMTreeTransaction();
					let renderError: unknown;
					let renderFailed = false;

					try {
						const Part: BreakdownPartRegistrar = <TPart> (key: PropertyKey, valueOrBuild: TPart | StatelessBreakdownPartBuilder, maybeBuild?: BreakdownPartBuilder<TPart>): Component => {
							if (!isBreakdownKey(key)) {
								reportUncaught(new TypeError("Component.Breakdown part keys must be strings, numbers, or symbols."));
								return skippedPart();
							}

							const isStateless = maybeBuild === undefined;
							const build = (isStateless ? valueOrBuild : maybeBuild) as StatelessBreakdownPartBuilder | BreakdownPartBuilder<TPart>;

							if (typeof build !== "function") {
								reportUncaught(new TypeError("Component.Breakdown parts require a builder function."));
								return skippedPart();
							}

							seenKeys.add(key);

							const existing = parts.get(key) as PartRecord<TPart> | undefined;
							if (existing) {
								cancelExit(existing.component.element);
								if (!isStateless) {
									existing.state?.set(valueOrBuild as TPart);
								}
								return existing.component;
							}

							let component: Component | null;
							let partState: State<TPart> | undefined;

							try {
								if (isStateless) {
									component = validateCreatedPartComponent((build as StatelessBreakdownPartBuilder)());
								}
								else {
									partState = createOwnedState(owner, valueOrBuild as Exclude<TPart, undefined>) as unknown as State<TPart>;
									component = validateCreatedPartComponent((build as BreakdownPartBuilder<TPart>)(partState!));
								}
							} catch (error) {
								cleanupAndRethrow(error, () => partState?.dispose());
							}

							if (component === null) {
								partState?.dispose();
								seenKeys.delete(key);
								return skippedPart();
							}

							try {
								component.owner.add(owner);
								const record: PartRecord<TPart> = {
									component,
									state: partState,
								};
								parts.set(key, record);

								const releaseComponentCleanup = component.onCleanup(() => {
									if (parts.get(key) !== record) {
										return;
									}

									parts.delete(key);
									partState?.dispose();
								});

								partState?.onCleanup(() => {
									releaseComponentCleanup();
								});
							} catch (error) {
								const pendingRecord = parts.get(key);
								if (pendingRecord?.component === component) {
									parts.delete(key);
								}

								cleanupAndRethrow(error, () => runCleanupSteps([
									() => partState?.dispose(),
									() => component.remove(),
								]));
							}

							return component;
						};

						breakdown(Part, currentValue);

						runCleanupSteps([...parts]
							.filter(([key]) => !seenKeys.has(key))
							.map(([key, record]) => () => runExit(record.component.element, () => removePart(key, record))));
					} catch (error) {
						renderFailed = true;
						renderError = error;
					}

					try {
						treeTransaction.commit();
					} catch (commitError) {
						if (!renderFailed) {
							throw commitError;
						}

						try {
							console.error("Breakdown transaction commit failed after render cleanup.", commitError);
						} catch {
							// Preserve the render-side failure when error reporting itself fails.
						}
					}

					if (renderFailed) {
						throw renderError;
					}
				} while (active && rerenderQueued);
			} finally {
				rendering = false;
			}
		};

		releaseOwnerCleanup = owner.onCleanup(cleanup);
		releaseStateSubscription = state.subscribe(owner, (value) => {
			latestValue = value;
			render();
		});

		render();
		return cleanup;
	} as BreakdownConstructor;

	ComponentWithBreakdown.Breakdown = Breakdown;

	const prototype = getComponentClass().prototype as Component;
	prototype.breakdown = function breakdown (
		this: Component,
		source: State.Readonly<unknown>,
		breakdown: ComponentBreakdownRenderer<unknown>,
	): Component {
		if (rejectDisposed(this, "Disposed components cannot be modified.")) {
			return this;
		}

		Breakdown(this, source, (Part, value) => {
			breakdown(this, Part, value);
		});
		return this;
	} as Component["breakdown"];
}

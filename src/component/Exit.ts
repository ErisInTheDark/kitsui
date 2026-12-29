import type { Owner } from "../state/State";
import ClassAnimation from "./ClassAnimation";
import type { Style } from "./Style";

interface ExitDeclaration {
	readonly owner: Owner;
	readonly style: Style.Animated;
}

interface RunningExit {
	readonly animation: ClassAnimation;
	readonly then: () => void;
	cancelled: boolean;
}

const declarations = new WeakMap<Element, ExitDeclaration>();
const running = new WeakMap<Element, RunningExit>();

/**
 * Sets or clears the style `element` plays when a state takes it out. A running exit keeps its style; the next exit uses this one.
 * @internal
 */
export function declareExit (element: HTMLElement, owner: Owner, style: Style.Animated | null): void {
	if (style === null) {
		declarations.delete(element);
		return;
	}

	declarations.set(element, { owner, style });
}

/**
 * Takes `element` out the way its declared exit says: plays the exit style where it sits, then runs `then` once its last own animation
 * ends. Runs `then` at once without a declaration, when detached, or when nothing plays. Already exiting, the running exit keeps its own
 * `then`. Never runs `then` once the declaring owner disposes or the exit is cancelled.
 * @internal
 */
export function runExit (element: HTMLElement, then: () => void): void {
	if (running.has(element)) {
		return;
	}

	const declaration = declarations.get(element);
	if (declaration === undefined || declaration.owner.disposed || !element.isConnected) {
		then();
		return;
	}

	let started = false;
	const animation = new ClassAnimation(element, declaration.style.className, declaration.style.animationNames, declaration.owner, playing => {
		if (playing) {
			started = true;
			return;
		}

		const exit = running.get(element);
		if (exit?.animation !== animation) {
			return;
		}

		running.delete(element);
		animation.dispose();
		if (!exit.cancelled && !declaration.owner.disposed) {
			exit.then();
		}
	});

	running.set(element, { animation, then, cancelled: false });
	animation.play();
	if (!started) {
		running.delete(element);
		animation.dispose();
		then();
	}
}

/**
 * Stops `element`'s running exit, if any, without running its `then`: the state brought it back, so it stays where it is.
 * @internal
 */
export function cancelExit (element: HTMLElement): void {
	const exit = running.get(element);
	if (exit === undefined) {
		return;
	}

	exit.cancelled = true;
	running.delete(element);
	exit.animation.dispose();
}

/**
 * Ends `element`'s running exit now, running its `then` at once: what drove the exit is being torn down.
 * @internal
 */
export function finishExit (element: HTMLElement): void {
	const exit = running.get(element);
	if (exit === undefined) {
		return;
	}

	cancelExit(element);
	exit.then();
}

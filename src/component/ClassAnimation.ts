import type { Emitter } from "../event/Emitter";
import { attachTrigger } from "../event/trigger";
import { Owner } from "../state/State";

/** A CSS animation, which the Web Animations API reports with the keyframes name it plays. */
type NamedAnimation = Animation & { readonly animationName: string };

function isNamedAnimation (animation: Animation): animation is NamedAnimation {
	return typeof (animation as Partial<NamedAnimation>).animationName === "string";
}

function isPlaying (animation: Animation): boolean {
	return animation.playState === "running" || animation.playState === "paused";
}

/**
 * Plays one style's CSS animations on an element by adding its class, replays them in place when played again mid-animation, and removes
 * the class once none of them still play. Triggers play it until it is disposed or its owner disposes.
 * Owns every Web Animations API and animation event detail, so environments without `getAnimations` simply have nothing playing.
 * @internal
 */
export default class ClassAnimation {
	private readonly lifetime = Owner();
	private playing = false;

	constructor (
		private readonly element: HTMLElement,
		private readonly className: string,
		private readonly animationNames: ReadonlySet<string>,
		owner: Owner,
		private readonly onPlayingChange: (playing: boolean) => void,
	) {
		owner.onCleanup(this.lifetime, this.dispose);
		element.addEventListener("animationend", this.onAnimationEnd);
		element.addEventListener("animationcancel", this.onAnimationEnd);
	}

	/** Plays each time `trigger` fires, until this animation is disposed. */
	attach (trigger: Emitter.Trigger): void {
		attachTrigger(trigger, this.lifetime, this.play);
	}

	/** Adds the class to start the animations, or replays them from the start when they are already playing. */
	readonly play = (): void => {
		if (this.lifetime.disposed) {
			return;
		}

		if (!this.playing) {
			this.element.classList.add(this.className);
			if (this.ownAnimations().some(isPlaying)) {
				this.setPlaying(true);
			} else {
				this.element.classList.remove(this.className);
			}

			return;
		}

		const animations = this.ownAnimations();
		if (animations.length === 0) {
			this.stop();
			return;
		}

		for (const animation of animations) {
			animation.currentTime = 0;
			animation.play();
		}
	};

	/** Detaches every trigger and listener and removes the class. */
	readonly dispose = (): void => {
		if (this.lifetime.disposed) {
			return;
		}

		this.lifetime.dispose();
		this.element.removeEventListener("animationend", this.onAnimationEnd);
		this.element.removeEventListener("animationcancel", this.onAnimationEnd);
		this.stop();
	};

	private readonly onAnimationEnd = (event: AnimationEvent): void => {
		if (!this.playing || !this.animationNames.has(event.animationName) || !this.owns(event.target)) {
			return;
		}

		if (!this.ownAnimations().some(isPlaying)) {
			this.stop();
		}
	};

	private stop (): void {
		this.element.classList.remove(this.className);
		this.setPlaying(false);
	}

	private setPlaying (playing: boolean): void {
		if (this.playing === playing) {
			return;
		}

		this.playing = playing;
		this.onPlayingChange(playing);
	}

	/** The style's animations on the element and on descendants its rules reach, not on nested elements that have the class themselves. */
	private ownAnimations (): NamedAnimation[] {
		if (typeof this.element.getAnimations !== "function") {
			return [];
		}

		return this.element.getAnimations({ subtree: true })
			.filter(isNamedAnimation)
			.filter(animation => this.animationNames.has(animation.animationName)
				&& this.owns((animation.effect as KeyframeEffect | null)?.target ?? null));
	}

	/** Whether `target` is the element, or a descendant whose nearest element with the class is this one. */
	private owns (target: EventTarget | null): boolean {
		let node = target instanceof Element ? target : null;
		while (node !== null && node !== this.element) {
			if (node.classList.contains(this.className)) {
				return false;
			}

			node = node.parentElement;
		}

		return node === this.element;
	}
}

import { vi } from "vitest";

/** A CSS animation as the Web Animations API reports it, running while its host element has the class that plays it. */
export class FakeAnimation {
	playState: AnimationPlayState = "running";
	currentTime: number | null = 120;
	readonly play = vi.fn(() => {
		this.playState = "running";
	});
	readonly effect: { readonly target: Element };

	constructor (readonly animationName: string, readonly host: Element, readonly className: string, target: Element = host) {
		this.effect = { target };
	}

	finish (): void {
		this.playState = "finished";
		this.effect.target.dispatchEvent(new AnimationEvent("animationend", { animationName: this.animationName, bubbles: true }));
		if (!this.host.classList.contains(this.className)) {
			this.playState = "running";
			this.currentTime = 120;
		}
	}
}

/** happy-dom has no Web Animations API: serves `getAnimations` from fakes that run while their host has their class. */
export function fakeAnimations (element: HTMLElement, ...animations: FakeAnimation[]): void {
	element.getAnimations = () => animations
		.filter(animation => animation.host.classList.contains(animation.className) && animation.playState !== "finished") as unknown as Animation[];
}

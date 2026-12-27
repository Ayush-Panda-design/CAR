import gsap from 'gsap';
import { Events } from '../../core/events.js';

/** Controls the loading screen markup in index.html, driven by loading events. */
export class LoadingScreen {
  constructor(root, bus, settings) {
    this.root = root;
    this.settings = settings;
    this.fill = root.querySelector('[data-loading-fill]');
    this.bar = root.querySelector('[role="progressbar"]');
    this.status = root.querySelector('[data-loading-status]');

    this.unsubscribers = [
      bus.on(Events.LOADING_TASK, ({ label }) => this.setStatus(label)),
      bus.on(Events.LOADING_PROGRESS, ({ progress }) => this.setProgress(progress)),
      bus.on(Events.GAME_READY, () => this.hide()),
    ];
  }

  setStatus(text) {
    this.status.textContent = text;
  }

  setProgress(progress) {
    this.bar.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
    gsap.to(this.fill, {
      scaleX: progress,
      duration: this.settings.barDuration,
      ease: 'power2.out',
      overwrite: true,
    });
  }

  /** Lets the bar reach the end, fades out, then removes the screen from the page. */
  hide() {
    this.setStatus('Ready');
    gsap.to(this.root, {
      autoAlpha: 0,
      delay: this.settings.barDuration,
      duration: this.settings.fadeDuration,
      ease: 'power1.inOut',
      onComplete: () => this.dispose(),
    });
  }

  showError(message) {
    this.root.classList.add('loading--error');
    this.setStatus(message);
  }

  dispose() {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers = [];
    this.root.remove();
  }
}

import Stats from 'three/addons/libs/stats.module.js';

/** stats.js performance panel. Click it to cycle between FPS, frame time and memory. */
export class StatsOverlay {
  constructor(container) {
    this.stats = new Stats();
    this.element = this.stats.dom;
    this.element.id = 'stats';
    this.element.hidden = true;
    container.appendChild(this.element);
  }

  toggle() {
    this.element.hidden = !this.element.hidden;
  }

  begin() {
    this.stats.begin();
  }

  end() {
    this.stats.end();
  }

  dispose() {
    this.element.remove();
  }
}

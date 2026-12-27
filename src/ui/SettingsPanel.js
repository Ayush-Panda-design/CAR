import gsap from 'gsap';
import { Events } from '../core/events.js';

const CONTROL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter']);
const capitalise = (word) => word[0].toUpperCase() + word.slice(1);

/**
 * The player's settings: time of day, clock speed, weather and graphics preset. The game
 * keeps running while it is open, so changes show at once.
 */
export class SettingsPanel {
  constructor({ container, skyAndSun, weather, quality, bus }) {
    this.skyAndSun = skyAndSun;
    this.weather = weather;
    this.quality = quality;
    this.open = false;
    this.dragging = false;
    this.shown = {};

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'settings-button';
    this.button.innerHTML = 'Settings <kbd>Esc</kbd>';

    this.element = document.createElement('section');
    this.element.className = 'settings';
    this.element.setAttribute('aria-label', 'Settings');
    this.element.hidden = true;
    this.element.innerHTML = `
      <header class="settings__header">
        <h2>Settings</h2>
        <button type="button" class="settings__close" aria-label="Close settings">&times;</button>
      </header>
      <label class="settings__field">
        <span>Time of day <output data-clock></output></span>
        <input type="range" data-hour min="0" max="23.98" step="0.02">
      </label>
      <label class="settings__field">
        <span>Clock speed <output data-speed-text></output></span>
        <input type="range" data-speed min="0" max="30" step="0.5">
      </label>
      <fieldset class="settings__field" data-weather><legend>Weather</legend></fieldset>
      <fieldset class="settings__field" data-quality><legend>Graphics</legend></fieldset>`;
    container.append(this.button, this.element);
    const find = (selector) => this.element.querySelector(selector);

    this.hour = find('[data-hour]');
    this.clock = find('[data-clock]');
    this.speed = find('[data-speed]');
    this.speedText = find('[data-speed-text]');

    this.weatherButtons = this.addChoices(find('[data-weather]'), weather.names, (name) => weather.set(name));
    this.qualityButtons = this.addChoices(find('[data-quality]'), quality.names, (name) => quality.setPreset(name));

    this.speed.value = skyAndSun.time.speed;
    this.showSpeed();
    this.speed.addEventListener('input', () => {
      skyAndSun.time.speed = Number(this.speed.value);
      this.showSpeed();
    });
    this.hour.addEventListener('input', () => skyAndSun.setHour(Number(this.hour.value)));
    this.hour.addEventListener('pointerdown', () => { this.dragging = true; });
    this.release = () => { this.dragging = false; };
    window.addEventListener('pointerup', this.release);

    this.button.addEventListener('click', () => this.toggle());
    find('.settings__close').addEventListener('click', () => this.toggle(false));
    // Keys that work a slider or button must not also drive the car.
    this.element.addEventListener('keydown', (event) => {
      if (CONTROL_KEYS.has(event.code)) event.stopPropagation();
    });

    this.unsubscribe = bus.on(Events.QUALITY_CHANGED, () => { this.shown.quality = null; });
  }

  addChoices(fieldset, names, choose) {
    const row = document.createElement('div');
    row.className = 'settings__choices';
    fieldset.append(row);
    return names.map((name) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = capitalise(name);
      button.dataset.name = name;
      button.addEventListener('click', () => choose(name));
      row.append(button);
      return button;
    });
  }

  showSpeed() {
    const speed = Number(this.speed.value);
    this.speedText.textContent = speed === 0 ? 'stopped' : `${speed} min per second`;
  }

  toggle(open = !this.open) {
    if (open === this.open) return;
    this.open = open;
    gsap.killTweensOf(this.element);
    if (open) {
      this.element.hidden = false;
      gsap.fromTo(this.element, { opacity: 0, x: 24 }, { opacity: 1, x: 0, duration: 0.25, ease: 'power2.out' });
    } else {
      if (this.element.contains(document.activeElement)) document.activeElement.blur();
      gsap.to(this.element, {
        opacity: 0, x: 24, duration: 0.18, ease: 'power2.in', onComplete: () => { this.element.hidden = true; },
      });
    }
  }

  /** Keeps the controls matching the game, which also changes through keys and the clock. */
  update() {
    if (!this.open) return;
    const { clock } = this.skyAndSun;
    if (this.shown.clock !== clock) {
      this.shown.clock = clock;
      this.clock.textContent = clock;
      if (!this.dragging) this.hour.value = this.skyAndSun.hour;
    }
    this.mark('weather', this.weatherButtons, this.weather.name);
    this.mark('quality', this.qualityButtons, this.quality.name);
  }

  mark(key, buttons, name) {
    if (this.shown[key] === name) return;
    this.shown[key] = name;
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.name === name));
  }

  dispose() {
    window.removeEventListener('pointerup', this.release);
    this.unsubscribe();
    this.button.remove();
    this.element.remove();
  }
}

import { clamp, moveTowards } from '../core/utils/math.js';

/** Current weather: it moves smoothly towards the chosen state, and the road gets wet. */
export class Weather {
  /** settings: the weather config, also read by the sky and the effects. */
  constructor(settings) {
    this.settings = settings;
    this.name = settings.start;
    this.current = { ...settings.states[this.name] };
    this.wetness = this.current.rain > 0 ? 1 : 0;
  }

  get names() {
    return Object.keys(this.settings.states);
  }

  set(name) {
    if (this.settings.states[name]) this.name = name;
  }

  next() {
    const { names } = this;
    this.set(names[(names.indexOf(this.name) + 1) % names.length]);
    return this.name;
  }

  /** Share of dry tyre grip that the road gives now. */
  get grip() {
    return 1 - (1 - this.settings.wetGrip) * this.wetness;
  }

  update(dt) {
    const { transition, wetTime, dryTime, states } = this.settings;
    const target = states[this.name];
    for (const key in target) this.current[key] = moveTowards(this.current[key], target[key], dt / transition);
    const { rain } = this.current;
    this.wetness = clamp(this.wetness + (rain > 0.05 ? (rain / wetTime) * dt : -dt / dryTime), 0, 1);
  }
}

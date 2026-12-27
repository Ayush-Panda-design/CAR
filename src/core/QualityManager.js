import { Events } from './events.js';

/** Holds the active graphics preset and tells other systems when it changes. */
export class QualityManager {
  constructor(settings, bus) {
    this.settings = settings;
    this.bus = bus;
    this.name = settings.preset;
  }

  get names() {
    return Object.keys(this.settings.presets);
  }

  get preset() {
    return this.settings.presets[this.name];
  }

  setPreset(name) {
    if (!this.settings.presets[name]) throw new Error(`Unknown graphics preset "${name}"`);
    this.name = name;
    this.bus.emit(Events.QUALITY_CHANGED, { name, preset: this.preset });
  }
}

/** Speed, gear, engine speed and boost meter. */
export class DriveHud {
  constructor(container, settings) {
    this.settings = settings;
    this.element = document.createElement('div');
    this.element.className = 'hud';
    this.element.innerHTML = `
      <p class="hud__notice" aria-live="polite"></p>
      <div class="hud__panel">
        <div class="hud__readout">
          <span class="hud__gear">1</span>
          <span class="hud__speed">0</span>
          <span class="hud__unit">km/h</span>
        </div>
        <div class="hud__bar hud__bar--rpm" aria-label="Engine speed"><div></div></div>
        <div class="hud__bar hud__bar--boost" role="meter" aria-label="Boost" aria-valuemin="0" aria-valuemax="100"><div></div></div>
      </div>`;
    container.appendChild(this.element);
    const find = (selector) => this.element.querySelector(selector);
    this.notice = find('.hud__notice');
    this.gear = find('.hud__gear');
    this.speed = find('.hud__speed');
    this.rpm = find('.hud__bar--rpm div');
    this.boostBar = find('.hud__bar--boost');
    this.boost = find('.hud__bar--boost div');
    this.noticeTime = 0;
    this.shown = {};
  }

  /** Shows a short message, such as the car or camera just chosen. */
  announce(text) {
    this.notice.textContent = text;
    this.noticeTime = this.settings.noticeDuration;
  }

  update(dt, car) {
    const { drivetrain, boost, speed } = car.physics;
    this.set('gear', drivetrain.gear < 0 ? 'R' : String(drivetrain.gear), (value) => { this.gear.textContent = value; });
    this.set('speed', Math.round(Math.abs(speed) * 3.6), (value) => { this.speed.textContent = value; });
    this.set('rpm', Math.round((drivetrain.rpm / car.data.engine.redlineRpm) * 100), (value) => {
      this.rpm.style.transform = `scaleX(${Math.min(value, 100) / 100})`;
    });
    this.set('boost', Math.round(boost.charge * 100), (value) => {
      this.boost.style.transform = `scaleX(${value / 100})`;
      this.boostBar.setAttribute('aria-valuenow', value);
    });
    this.set('boosting', boost.active, (value) => this.boostBar.classList.toggle('hud__bar--active', value));

    this.noticeTime = Math.max(0, this.noticeTime - dt);
    this.set('notice', this.noticeTime > 0, (value) => this.notice.classList.toggle('hud__notice--visible', value));
  }

  /** Touches the page only when a value changes. */
  set(key, value, apply) {
    if (this.shown[key] === value) return;
    this.shown[key] = value;
    apply(value);
  }

  setVisible(visible) {
    this.element.hidden = !visible;
  }

  dispose() {
    this.element.remove();
  }
}

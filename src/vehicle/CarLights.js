/** Switches and blink timing for the car's lamps. Kept when the player changes car. */
export class CarLights {
  constructor(settings) {
    this.settings = settings;
    this.headlights = false;
    this.hazards = false;
    this.automatic = null; // what the darkness last asked for
    this.signal = 0; // -1 left, 1 right
    this.signalTime = 0;
    this.blinkTime = 0;
    /** What the lamps show this frame. The model and the effects read this. */
    this.state = { head: false, braking: false, reversing: false, left: false, right: false, night: 0 };
  }

  toggleHeadlights() {
    this.headlights = !this.headlights;
    return this.headlights;
  }

  toggleHazards() {
    this.hazards = !this.hazards;
    this.blinkTime = 0;
    return this.hazards;
  }

  /** physics: CarPhysics of the car being driven. */
  update(dt, physics, night) {
    const { autoNight, blinkRate, signalSteer, signalMaxSpeed, signalHold } = this.settings;

    // Follows the darkness, but only when it changes, so L can still overrule it.
    const dark = night >= autoNight;
    if (dark !== this.automatic) {
      this.automatic = dark;
      this.headlights = dark;
    }

    const wanted = Math.abs(physics.steer) >= signalSteer && Math.abs(physics.speed) < signalMaxSpeed
      ? Math.sign(physics.steer) : 0;
    if (wanted !== 0) {
      if (wanted !== this.signal) this.blinkTime = 0;
      this.signal = wanted;
      this.signalTime = signalHold;
    } else {
      this.signalTime -= dt;
      if (this.signalTime <= 0) this.signal = 0;
    }

    this.blinkTime += dt;
    const lit = (this.blinkTime * blinkRate) % 1 < 0.5;
    const { state } = this;
    state.head = this.headlights;
    state.braking = physics.braking > 0.05 && Math.abs(physics.speed) > 0.3;
    state.reversing = physics.drivetrain.gear < 0;
    state.left = lit && (this.hazards || this.signal < 0);
    state.right = lit && (this.hazards || this.signal > 0);
    state.night = night;
  }
}

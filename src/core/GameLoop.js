/**
 * Runs the simulation in fixed steps and renders once per display frame.
 *
 * Callbacks, in the order they run each frame:
 *   beginFrame()        poll input
 *   fixedUpdate(step)   zero or more times, always with the same step length
 *   update(dt, alpha)   once; alpha (0 to 1) is how far we are between the last two steps
 *   render()            once
 *   endFrame()          once
 */
export class GameLoop {
  constructor(settings, callbacks) {
    this.settings = settings;
    this.callbacks = callbacks;
    this.accumulator = 0;
    this.lastTime = null;
    this.frameRequest = null;
    this.tick = this.tick.bind(this);
  }

  get isRunning() {
    return this.frameRequest !== null;
  }

  start() {
    if (this.isRunning) return;
    this.accumulator = 0;
    this.lastTime = null;
    this.frameRequest = requestAnimationFrame(this.tick);
  }

  stop() {
    if (!this.isRunning) return;
    cancelAnimationFrame(this.frameRequest);
    this.frameRequest = null;
  }

  tick(time) {
    this.frameRequest = requestAnimationFrame(this.tick);

    const elapsed = this.lastTime === null ? 0 : (time - this.lastTime) / 1000;
    this.lastTime = time;
    this.advance(elapsed);
  }

  /** Advances the game by one display frame that took `elapsed` seconds. */
  advance(elapsed) {
    const { fixedStep, maxFrameTime, maxStepsPerFrame } = this.settings;
    const { beginFrame, fixedUpdate, update, render, endFrame } = this.callbacks;

    // Browsers pause animation frames in hidden tabs, so the first frame back can span minutes.
    const dt = Math.min(Math.max(elapsed, 0), maxFrameTime);
    this.accumulator += dt;

    beginFrame();

    let steps = 0;
    while (this.accumulator >= fixedStep && steps < maxStepsPerFrame) {
      fixedUpdate(fixedStep);
      this.accumulator -= fixedStep;
      steps += 1;
    }

    // Too slow to keep up: drop whole steps instead of carrying a growing backlog.
    if (this.accumulator >= fixedStep) this.accumulator %= fixedStep;

    update(dt, this.accumulator / fixedStep);
    render();
    endFrame();
  }
}

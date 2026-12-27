export const physicsConfig = {
  /** Length of one simulation step, in seconds. */
  fixedStep: 1 / 60,
  /** Longest frame the loop will try to simulate. Longer gaps (tab switches) are cut to this. */
  maxFrameTime: 0.1,
  /** Most simulation steps allowed in one frame. Any time left over is dropped. */
  maxStepsPerFrame: 5,

  gravity: -9.82, // m/s^2
};

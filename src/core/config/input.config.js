/** Actions map to KeyboardEvent.code values, so they do not depend on keyboard layout. */
export const inputConfig = {
  keyBindings: {
    throttle: ['KeyW', 'ArrowUp'],
    brake: ['KeyS', 'ArrowDown'],
    steerLeft: ['KeyA', 'ArrowLeft'],
    steerRight: ['KeyD', 'ArrowRight'],
    handbrake: ['Space'],
    boost: ['ShiftLeft', 'ShiftRight'],
    camera: ['KeyC'],
    horn: ['KeyH'],
    lights: ['KeyL'],
    hazards: ['KeyZ'],
    reset: ['KeyR'],
    car1: ['Digit1'],
    car2: ['Digit2'],
    car3: ['Digit3'],
    toggleStats: ['KeyF'],
    toggleDebug: ['KeyG'],
    pause: ['Escape'],
    freeCamera: ['KeyV'],
    freeCameraUp: ['KeyE'],
    freeCameraDown: ['KeyQ'],
    freeCameraFast: ['ShiftLeft', 'ShiftRight'],
    timeOfDay: ['KeyN'],
    weather: ['KeyT'],
  },

  /** Keys whose browser default (scrolling, clicking a focused button) is suppressed. */
  preventDefault: ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'],

  /** Indices follow the W3C "standard" gamepad mapping. */
  gamepad: {
    steerAxis: 0, // left stick, horizontal
    throttleButton: 7, // right trigger
    brakeButton: 6, // left trigger
    steerDeadzone: 0.12,
    triggerDeadzone: 0.04,
    steerExponent: 1.5, // above 1 gives finer control near the centre
  },
};

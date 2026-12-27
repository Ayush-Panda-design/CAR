import { clamp } from './utils/math.js';

/**
 * Stub for controller support: analog steering, throttle and brake from the first
 * connected gamepad. Buttons, rumble and remapping are not handled yet.
 */
export class GamepadInput {
  constructor(settings) {
    this.settings = settings;
    this.connected = false;
    this.steer = 0; // -1 (left) to 1 (right)
    this.throttle = 0; // 0 to 1
    this.brake = 0; // 0 to 1
  }

  /** The Gamepad API has no change events, so its state must be read every frame. */
  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad = null;
    for (const candidate of pads) {
      if (candidate && candidate.connected && candidate.mapping === 'standard') {
        pad = candidate;
        break;
      }
    }

    this.connected = pad !== null;
    if (!pad) {
      this.steer = 0;
      this.throttle = 0;
      this.brake = 0;
      return;
    }

    const { steerAxis, throttleButton, brakeButton, steerDeadzone, triggerDeadzone, steerExponent } =
      this.settings;

    const rawSteer = pad.axes[steerAxis] ?? 0;
    const steerAmount = applyDeadzone(Math.abs(rawSteer), steerDeadzone);
    this.steer = Math.sign(rawSteer) * Math.pow(steerAmount, steerExponent);
    this.throttle = applyDeadzone(pad.buttons[throttleButton]?.value ?? 0, triggerDeadzone);
    this.brake = applyDeadzone(pad.buttons[brakeButton]?.value ?? 0, triggerDeadzone);
  }
}

/** Ignores small values and rescales the rest so the output still covers 0 to 1. */
function applyDeadzone(value, deadzone) {
  return clamp((value - deadzone) / (1 - deadzone), 0, 1);
}

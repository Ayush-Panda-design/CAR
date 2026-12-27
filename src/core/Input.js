import { GamepadInput } from './GamepadInput.js';

/**
 * Turns keyboard and gamepad state into named actions (see input.config.js).
 *
 * wasPressed and wasReleased are true exactly once per key event, both in per-frame code
 * and in fixedUpdate code. A display frame can contain zero or several fixed steps, so the
 * two are tracked separately; otherwise fast displays would miss presses and slow ones
 * would see them twice.
 */
export class Input {
  constructor(settings) {
    this.settings = settings;
    this.gamepad = new GamepadInput(settings.gamepad);

    this.keysDown = new Set();
    this.frameEdges = createEdges();
    this.fixedEdges = createEdges();
    this.activeEdges = this.frameEdges;

    this.preventDefaultCodes = new Set(settings.preventDefault);
    this.boundCodes = new Set(Object.values(settings.keyBindings).flat());

    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.releaseAll = this.releaseAll.bind(this);
    this.onVisibilityChange = this.onVisibilityChange.bind(this);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseAll);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  // ---- Queries -------------------------------------------------------------

  /** True while any key bound to the action is held. */
  isDown(action) {
    return this.anyBound(action, this.keysDown);
  }

  /** True once when a key bound to the action goes down. */
  wasPressed(action) {
    return this.anyBound(action, this.activeEdges.pressed);
  }

  /** True once when a key bound to the action goes up. */
  wasReleased(action) {
    return this.anyBound(action, this.activeEdges.released);
  }

  /** Steering from -1 (left) to 1 (right), from whichever device is pushed further. */
  get steer() {
    const keyboard = Number(this.isDown('steerRight')) - Number(this.isDown('steerLeft'));
    return Math.abs(this.gamepad.steer) > Math.abs(keyboard) ? this.gamepad.steer : keyboard;
  }

  /** Throttle from 0 to 1. */
  get throttle() {
    return Math.max(Number(this.isDown('throttle')), this.gamepad.throttle);
  }

  /** Brake or reverse from 0 to 1. */
  get brake() {
    return Math.max(Number(this.isDown('brake')), this.gamepad.brake);
  }

  // ---- Called by the game loop ---------------------------------------------

  beginFrame() {
    this.gamepad.poll();
  }

  beginFixedStep() {
    this.activeEdges = this.fixedEdges;
  }

  endFixedStep() {
    clearEdges(this.fixedEdges);
    this.activeEdges = this.frameEdges;
  }

  endFrame() {
    clearEdges(this.frameEdges);
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.releaseAll);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.keysDown.clear();
  }

  // ---- Internals -----------------------------------------------------------

  anyBound(action, codes) {
    const bindings = this.settings.keyBindings[action];
    if (!bindings) throw new Error(`Unknown input action "${action}"`);
    for (const code of bindings) {
      if (codes.has(code)) return true;
    }
    return false;
  }

  onKeyDown(event) {
    // Leave browser shortcuts (Ctrl+R) and typing in debug panel fields alone.
    if (event.ctrlKey || event.metaKey || event.altKey || isTextField(event.target)) return;
    if (this.preventDefaultCodes.has(event.code)) event.preventDefault();
    if (event.repeat || !this.boundCodes.has(event.code) || this.keysDown.has(event.code)) return;

    this.keysDown.add(event.code);
    this.frameEdges.pressed.add(event.code);
    this.fixedEdges.pressed.add(event.code);
  }

  onKeyUp(event) {
    this.release(event.code);
  }

  release(code) {
    if (!this.keysDown.delete(code)) return;
    this.frameEdges.released.add(code);
    this.fixedEdges.released.add(code);
  }

  /** The browser sends no keyup while unfocused, which would leave keys stuck down. */
  releaseAll() {
    for (const code of [...this.keysDown]) this.release(code);
  }

  onVisibilityChange() {
    if (document.hidden) this.releaseAll();
  }
}

function createEdges() {
  return { pressed: new Set(), released: new Set() };
}

function clearEdges(edges) {
  edges.pressed.clear();
  edges.released.clear();
}

function isTextField(target) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === 'TEXTAREA') return true;
  return target.tagName === 'INPUT' && ['text', 'number', 'search'].includes(target.type);
}

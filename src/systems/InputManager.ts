/**
 * One global input abstraction: keyboard today, touch (and whatever you add)
 * behind the same four intents.
 *
 * Game code never asks "is Space down?" — it asks for the *intent*:
 * `input.left`, `input.right`, `input.jumpHeld`, `input.consumeJump()`.
 */

const LEFT_KEYS = ['ArrowLeft', 'KeyA'];
const RIGHT_KEYS = ['ArrowRight', 'KeyD'];
const DOWN_KEYS = ['ArrowDown', 'KeyS'];
const JUMP_KEYS = ['Space', 'KeyZ', 'KeyW', 'ArrowUp'];
const SHOOT_KEYS = ['KeyJ', 'KeyX'];
const GRAPPLE_KEYS = ['KeyK', 'KeyC'];

const CAPTURED = new Set([
  ...LEFT_KEYS,
  ...RIGHT_KEYS,
  ...DOWN_KEYS,
  ...JUMP_KEYS,
  ...SHOOT_KEYS,
  ...GRAPPLE_KEYS,
]);

/**
 * Key codes Phaser should `preventDefault` (so the page never scrolls).
 * InputManager must NOT call preventDefault itself: it listens before Phaser,
 * and Phaser's keyboard ignores events that are already default-prevented,
 * which silently disabled scene shortcuts on these keys (menu arrows, Space).
 */
export const CAPTURED_KEY_CODES = [37, 38, 39, 40, 32, 65, 68, 83, 87, 90];

class InputManager {
  private held = new Set<string>();
  private jumpQueued = false;
  private shootQueued = false;
  private grappleQueued = false;
  private touch = { left: false, right: false, jump: false, shoot: false, grapple: false };

  constructor() {
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (CAPTURED.has(event.code)) {
      if (event.repeat) return;
      this.held.add(event.code);
      if (JUMP_KEYS.includes(event.code)) this.jumpQueued = true;
      if (SHOOT_KEYS.includes(event.code)) this.shootQueued = true;
      if (GRAPPLE_KEYS.includes(event.code)) this.grappleQueued = true;
    }
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    if (CAPTURED.has(event.code)) {
      this.held.delete(event.code);
    }
  };

  private onBlur = (): void => {
    this.held.clear();
    this.touch.left = this.touch.right = this.touch.jump = false;
    this.touch.shoot = this.touch.grapple = false;
  };

  get left(): boolean {
    return this.touch.left || LEFT_KEYS.some((k) => this.held.has(k));
  }

  get right(): boolean {
    return this.touch.right || RIGHT_KEYS.some((k) => this.held.has(k));
  }

  get down(): boolean {
    return DOWN_KEYS.some((k) => this.held.has(k));
  }

  /** True while a jump button is held — used for variable jump height. */
  get jumpHeld(): boolean {
    return this.touch.jump || JUMP_KEYS.some((k) => this.held.has(k));
  }

  /**
   * Returns true exactly once per jump press. The player calls this every
   * frame; the result feeds the jump buffer.
   */
  consumeJump(): boolean {
    if (!this.jumpQueued) return false;
    this.jumpQueued = false;
    return true;
  }

  /** True while the grapple button is held (release to let go). */
  get grappleHeld(): boolean {
    return this.touch.grapple || GRAPPLE_KEYS.some((k) => this.held.has(k));
  }

  /** True once per shoot press. */
  consumeShoot(): boolean {
    if (!this.shootQueued) return false;
    this.shootQueued = false;
    return true;
  }

  /** True once per grapple press. */
  consumeGrapple(): boolean {
    if (!this.grappleQueued) return false;
    this.grappleQueued = false;
    return true;
  }

  /** Called by on-screen touch buttons. */
  setTouch(action: 'left' | 'right' | 'jump' | 'shoot' | 'grapple', down: boolean): void {
    this.touch[action] = down;
    if (!down) return;
    if (action === 'jump') this.jumpQueued = true;
    if (action === 'shoot') this.shootQueued = true;
    if (action === 'grapple') this.grappleQueued = true;
  }

  /** Drop transient state between levels so a held key does not leak. */
  clearTransient(): void {
    this.jumpQueued = false;
    this.shootQueued = false;
    this.grappleQueued = false;
  }

  destroy(): void {
    if (typeof window === 'undefined') return;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}

export const input = new InputManager();

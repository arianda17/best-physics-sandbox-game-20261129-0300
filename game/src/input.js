// Mouse and keyboard input handling.

import { FIELD, TOOL, TOOLS, GRID_SIZE, GRAVITY_MIN, GRAVITY_MAX } from './config.js';
import { snapToGrid, clampToField, getToolByIndex } from './tools.js';

/** Action bit flags. */
export const ACTION = {
  CONFIRM: 1,      // Space/Enter/Click - start, place, confirm
  PAUSE: 2,        // P/Esc - pause/unpause
  GRAVITY_FLIP: 4, // G - toggle gravity direction
  ROTATE: 8,       // R - rotate current placement
  CLEAR: 16,       // C - clear all (sandbox only)
  DELETE: 32,      // Delete/Backspace - erase tool
  TOOL_1: 64,
  TOOL_2: 128,
  TOOL_3: 256,
  TOOL_4: 512,
  TOOL_5: 1024,
  TOOL_6: 2048,
  TOOL_7: 4096,
  TOOL_8: 8192,
  SLOWMO: 16384,   // Shift - slow motion toggle
  GRID: 32768,     // Shift held during placement - grid snap
};

const TOOL_KEYS = [
  ACTION.TOOL_1, ACTION.TOOL_2, ACTION.TOOL_3, ACTION.TOOL_4,
  ACTION.TOOL_5, ACTION.TOOL_6, ACTION.TOOL_7, ACTION.TOOL_8,
];

export function createInput(canvas, world) {
  let mouseX = 0;
  let mouseY = 0;
  let mouseDown = false;
  let mouseJustDown = false;
  let mouseJustUp = false;
  let wheelDelta = 0;
  let keysDown = new Set();
  let actions = 0;
  let shiftHeld = false;

  // Screen-to-field coordinate conversion
  function screenToField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    const offsetX = (rect.width - FIELD.width * scale) / 2;
    const offsetY = (rect.height - FIELD.height * scale) / 2;
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  // Keyboard
  window.addEventListener('keydown', (event) => {
    const code = event.code;
    keysDown.add(code);

    // One-shot actions (not repeat)
    if (!event.repeat) {
      if (code === 'Space' || code === 'Enter') actions |= ACTION.CONFIRM;
      else if (code === 'KeyP' || code === 'Escape') actions |= ACTION.PAUSE;
      else if (code === 'KeyG') actions |= ACTION.GRAVITY_FLIP;
      else if (code === 'KeyR') actions |= ACTION.ROTATE;
      else if (code === 'KeyC') actions |= ACTION.CLEAR;
      else if (code === 'Delete' || code === 'Backspace') actions |= ACTION.DELETE;
      else if (code === 'ShiftLeft' || code === 'ShiftRight') {
        shiftHeld = true;
        actions |= ACTION.GRID | ACTION.SLOWMO;
      }
      // Number keys 1-8 for tools
      const num = parseInt(event.key, 10);
      if (num >= 1 && num <= 8) {
        actions |= TOOL_KEYS[num - 1];
      }
    }
    // Prevent default for game keys
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyP', 'KeyG', 'KeyR', 'KeyC', 'Delete', 'Backspace', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8'].includes(code)) {
      event.preventDefault();
    }
  });

  window.addEventListener('keyup', (event) => {
    const code = event.code;
    keysDown.delete(code);
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      shiftHeld = false;
      actions &= ~(ACTION.GRID | ACTION.SLOWMO);
    }
  });

  // Mouse
  canvas.addEventListener('mousemove', (event) => {
    const pos = screenToField(event.clientX, event.clientY);
    mouseX = pos.x;
    mouseY = pos.y;
  });

  canvas.addEventListener('mousedown', (event) => {
    if (event.button === 0) { // Left click
      mouseDown = true;
      mouseJustDown = true;
      actions |= ACTION.CONFIRM;
    }
    event.preventDefault();
  });

  canvas.addEventListener('mouseup', (event) => {
    if (event.button === 0) {
      mouseDown = false;
      mouseJustUp = true;
    }
  });

  canvas.addEventListener('wheel', (event) => {
    wheelDelta = event.deltaY > 0 ? 1 : -1;
    event.preventDefault();
  }, { passive: false });

  canvas.addEventListener('contextmenu', (event) => {
    event.preventDefault();
  });

  // Touch support (basic)
  canvas.addEventListener('touchstart', (event) => {
    if (event.touches.length === 1) {
      const touch = event.touches[0];
      const pos = screenToField(touch.clientX, touch.clientY);
      mouseX = pos.x;
      mouseY = pos.y;
      mouseDown = true;
      mouseJustDown = true;
      actions |= ACTION.CONFIRM;
    }
    event.preventDefault();
  }, { passive: false });

  canvas.addEventListener('touchmove', (event) => {
    if (event.touches.length === 1) {
      const touch = event.touches[0];
      const pos = screenToField(touch.clientX, touch.clientY);
      mouseX = pos.x;
      mouseY = pos.y;
    }
    event.preventDefault();
  }, { passive: false });

  canvas.addEventListener('touchend', (event) => {
    mouseDown = false;
    mouseJustUp = true;
  });

  // Blur = release all
  window.addEventListener('blur', () => {
    keysDown.clear();
    mouseDown = false;
    shiftHeld = false;
    actions &= ~(ACTION.GRID | ACTION.SLOWMO);
  });

  return {
    /** Current mouse position in field coordinates. */
    getMousePos() {
      return { x: mouseX, y: mouseY };
    },
    /** Mouse pressed this frame. */
    isMouseJustDown() {
      return mouseJustDown;
    },
    /** Mouse released this frame. */
    isMouseJustUp() {
      return mouseJustUp;
    },
    /** Mouse currently held. */
    isMouseDown() {
      return mouseDown;
    },
    /** Mouse wheel delta this frame (-1 up, 1 down). */
    takeWheelDelta() {
      const d = wheelDelta;
      wheelDelta = 0;
      return d;
    },
    /** Whether Shift is held. */
    isShiftHeld() {
      return shiftHeld;
    },
    /** Take one-shot actions since last call. */
    takeActions() {
      const taken = actions;
      actions = 0;
      // Keep shift state
      if (shiftHeld) actions |= ACTION.GRID | ACTION.SLOWMO;
      return taken;
    },
    /** Check if a key is currently held. */
    isKeyDown(code) {
      return keysDown.has(code);
    },
    /** Get tool index from action flags (0-7 or -1). */
    getToolAction(actions) {
      for (let i = 0; i < TOOL_KEYS.length; i++) {
        if (actions & TOOL_KEYS[i]) return i;
      }
      return -1;
    },
    /** Screen-to-field conversion for external use. */
    screenToField,
  };
}
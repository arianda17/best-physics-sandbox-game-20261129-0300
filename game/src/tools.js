// Toolbar tools and placement logic.

import { TOOL, TOOLS, FIELD, GRID_SIZE } from './config.js';

/** Snap point to grid. */
export function snapToGrid(x, y, gridSize = GRID_SIZE) {
  return {
    x: Math.round(x / gridSize) * gridSize,
    y: Math.round(y / gridSize) * gridSize,
  };
}

/** Clamp point to field bounds. */
export function clampToField(x, y, margin = 0) {
  return {
    x: Math.max(margin, Math.min(FIELD.width - margin, x)),
    y: Math.max(margin, Math.min(FIELD.height - margin, y)),
  };
}

/** Get tool definition by ID. */
export function getToolDef(toolId) {
  return TOOLS.find(t => t.id === toolId) || TOOLS[0];
}

/** Get tool index by ID (for keyboard 1-8). */
export function getToolIndex(toolId) {
  return TOOLS.findIndex(t => t.id === toolId);
}

/** Get tool ID by index (0-7). */
export function getToolByIndex(index) {
  if (index >= 0 && index < TOOLS.length) return TOOLS[index].id;
  return TOOL.BEAM;
}

/** Calculate beam angle from two points. */
export function getBeamAngle(x1, y1, x2, y2) {
  return Math.atan2(y2 - y1, x2 - x1);
}

/** Calculate beam length from two points. */
export function getBeamLength(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

/** Calculate block dimensions from two points. */
export function getBlockRect(x1, y1, x2, y2) {
  const x = Math.min(x1, x2);
  const y = Math.min(y1, y2);
  const width = Math.max(20, Math.abs(x2 - x1));
  const height = Math.max(20, Math.abs(y2 - y1));
  return { x, y, width, height };
}

/** Calculate wheel radius from two points. */
export function getWheelRadius(x1, y1, x2, y2) {
  return Math.max(12, Math.min(60, Math.hypot(x2 - x1, y2 - y1)));
}

/** Calculate ball radius from two points. */
export function getBallRadius(x1, y1, x2, y2) {
  return Math.max(10, Math.min(50, Math.hypot(x2 - x1, y2 - y1)));
}

/** Calculate rope endpoints (snap to nearby particles handled by world). */
export function getRopeEndpoints(x1, y1, x2, y2) {
  return { x1, y1, x2, y2 };
}

/** Tool cursor styles. */
export const TOOL_CURSORS = {
  [TOOL.BEAM]: 'crosshair',
  [TOOL.BLOCK]: 'crosshair',
  [TOOL.WHEEL]: 'crosshair',
  [TOOL.BALL]: 'crosshair',
  [TOOL.ROPE]: 'crosshair',
  [TOOL.PIN]: 'crosshair',
  [TOOL.BOMB]: 'crosshair',
  [TOOL.ERASER]: 'cell',
};

/** Tool descriptions for toolbar tooltips. */
export const TOOL_DESCRIPTIONS = {
  [TOOL.BEAM]: 'Wood Beam (1) - Drag to place a structural beam. Shift to snap to grid.',
  [TOOL.BLOCK]: 'Block (2) - Drag to place a solid rectangular block.',
  [TOOL.WHEEL]: 'Wheel (3) - Drag from center to set radius. Wheels roll freely.',
  [TOOL.BALL]: 'Ball (4) - Drag from center to set radius. Balls bounce and roll.',
  [TOOL.ROPE]: 'Rope (5) - Drag between two points to create a flexible rope.',
  [TOOL.PIN]: 'Pin (6) - Click to anchor a particle in place. Click pinned particle to remove.',
  [TOOL.BOMB]: 'Bomb (7) - Click to place an explosive. Click again to detonate. Auto-detonates after 5s.',
  [TOOL.ERASER]: 'Eraser (8) - Click to remove any part. Hold to erase multiple.',
};
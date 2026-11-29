// Every tuning number, colour and constant in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720, groundY: 620 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Maximum constraint solver iterations per step (capped for stability). */
export const SOLVER_ITERATIONS = 8;

/** Gravity in pixels per second squared. */
export const GRAVITY = 1200;

/** Particle radius for physics calculations. */
export const PARTICLE_RADIUS = 8;

/** Beam thickness (distance between parallel particle chains). */
export const BEAM_THICKNESS = 12;

/** Grid snap size for precision placement. */
export const GRID_SIZE = 24;

/** Maximum number of particles/constraints pooled at startup. */
export const MAX_PARTICLES = 2048;
export const MAX_CONSTRAINTS = 4096;

/** Tool types. */
export const TOOL = {
  BEAM: 'beam',
  BLOCK: 'block',
  WHEEL: 'wheel',
  BALL: 'ball',
  ROPE: 'rope',
  PIN: 'pin',
  BOMB: 'bomb',
  ERASER: 'eraser',
};

/** Level IDs. */
export const LEVEL = {
  SANDBOX: 'sandbox',
  BRIDGE: 'bridge',
  TOWER: 'tower',
  DEMOLITION: 'demolition',
};

/** Colours and visual constants. */
export const PALETTE = {
  // Sky gradient stops
  skyTop: '#2d2a24',
  skyBottom: '#3d352a',
  // Ground
  groundFar: '#1a1814',
  groundNear: '#2a241c',
  grass: '#2d4a1a',
  dirt: '#3d2f1a',
  // Wood beams
  woodLight: '#c9a876',
  woodMid: '#a68a62',
  woodDark: '#8b6f4a',
  woodGrain: '#7a5f3d',
  // Metal pins
  pinLight: '#c8c8cc',
  pinMid: '#9a9aa0',
  pinDark: '#6a6a70',
  pinShine: '#e8e8ec',
  // Blocks
  blockLight: '#d4b88c',
  blockMid: '#b89a6f',
  blockDark: '#967a54',
  // Wheels
  wheelTire: '#1a1a1c',
  wheelRim: '#5a5a60',
  wheelSpoke: '#7a7a80',
  // Balls
  ballLight: '#e8c87a',
  ballMid: '#d4a85a',
  ballDark: '#b88a3a',
  // Ropes
  ropeLight: '#6b5b4a',
  ropeMid: '#4a3f32',
  ropeDark: '#2d261f',
  // Stress colours (green to red)
  stressLow: '#4ade80',
  stressMid: '#facc15',
  stressHigh: '#f87171',
  stressBreak: '#ef4444',
  // UI
  panelBg: '#1e1c18',
  panelBorder: '#4a4238',
  panelText: '#f0e8d8',
  panelMuted: '#9a8a7a',
  panelAccent: '#e8c87a',
  buttonIdle: '#2a2620',
  buttonHover: '#3a342c',
  buttonActive: '#4a4238',
  buttonSelected: '#5a5044',
  buttonDanger: '#6a2a20',
  toolIcon: '#d8c8a8',
  // Particles
  dust: '#8a7a6a',
  spark: '#f8d858',
  impact: '#f0c060',
  // HUD
  hudBg: 'rgba(30, 28, 24, 0.85)',
  hudBorder: '#4a4238',
  hudText: '#f0e8d8',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_MONO = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace';

/** Stress threshold for breaking constraints (normalized 0-1). */
export const BREAK_THRESHOLD = 1.0;

/** Stress visualisation starts showing at this fraction. */
export const STRESS_VISIBLE = 0.4;

/** Friction coefficients. */
export const FRICTION_GROUND = 0.6;
export const FRICTION_AIR = 0.02;
export const FRICTION_PARTICLE = 0.1;

/** Restitution (bounciness). */
export const RESTITUTION = 0.3;

/** Screen shake settings. */
export const SHAKE_MAX = 12;
export const SHAKE_DECAY = 0.85;

/** Particle system limits. */
export const MAX_DUST = 256;
export const MAX_SPARKS = 128;

/** Challenge level parameters. */
export const CHALLENGE = {
  bridge: {
    gapWidth: 400,
    gapLeft: 440,
    gapRight: 840,
    groundY: 620,
    ballStartX: 200,
    ballStartY: 400,
    targetX: 1080,
  },
  tower: {
    baseWidth: 200,
    baseX: 540,
    minHeight: 300,
    timeRequired: 5,
    heightMeterX: 50,
    heightMeterY: 50,
  },
  demolition: {
    crateX: 900,
    crateY: 300,
    crateSize: 60,
    perchX: 870,
    perchY: 360,
    perchWidth: 120,
    perchHeight: 20,
    bombLimit: 3,
    ballLimit: 5,
  },
};

/** Tool definitions for the toolbar. */
export const TOOLS = [
  { id: TOOL.BEAM, name: 'Wood Beam', key: '1', icon: 'beam', cursor: 'crosshair' },
  { id: TOOL.BLOCK, name: 'Block', key: '2', icon: 'block', cursor: 'crosshair' },
  { id: TOOL.WHEEL, name: 'Wheel', key: '3', icon: 'wheel', cursor: 'crosshair' },
  { id: TOOL.BALL, name: 'Ball', key: '4', icon: 'ball', cursor: 'crosshair' },
  { id: TOOL.ROPE, name: 'Rope', key: '5', icon: 'rope', cursor: 'crosshair' },
  { id: TOOL.PIN, name: 'Pin', key: '6', icon: 'pin', cursor: 'crosshair' },
  { id: TOOL.BOMB, name: 'Bomb', key: '7', icon: 'bomb', cursor: 'crosshair' },
  { id: TOOL.ERASER, name: 'Eraser', key: '8', icon: 'eraser', cursor: 'cell' },
];

/** Gravity slider range. */
export const GRAVITY_MIN = 0;
export const GRAVITY_MAX = 2400;

/** Maximum frame time to simulate (avoid catch-up spiral). */
export const MAX_FRAME = 0.25;

/** Slow-motion factor. */
export const SLOWMO_FACTOR = 0.25;

/** Part limits per mode. */
export const PART_LIMITS = {
  sandbox: { beam: 100, block: 50, wheel: 20, ball: 30, rope: 30, pin: 40 },
  bridge: { beam: 30, block: 10, wheel: 0, ball: 1, rope: 10, pin: 10 },
  tower: { beam: 40, block: 20, wheel: 0, ball: 0, rope: 10, pin: 10 },
  demolition: { beam: 10, block: 5, wheel: 0, ball: 5, rope: 5, pin: 5, bomb: 3 },
};
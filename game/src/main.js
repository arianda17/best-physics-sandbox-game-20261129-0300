// Main game loop: input, world step, rendering, screen management.

import { FIELD, STEP, TOOL, TOOLS, GRAVITY, GRAVITY_MIN, GRAVITY_MAX, SLOWMO_FACTOR, MAX_FRAME } from './config.js';
import { createRandom, randomFloat } from './random.js';
import { createInput, ACTION } from './input.js';
import { createWorld, SCREEN, MODE, OBJ_TYPE } from './world.js';
import { createRenderer, SCREEN_TITLE, SCREEN_MODE_SELECT, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_LEVEL_COMPLETE } from './render.js';
import { stageShot } from './shots.js';
import { snapToGrid, clampToField, getToolDef, getToolByIndex, TOOL_DESCRIPTIONS } from './tools.js';
import { initAudio, playImpactSound, playBreakSound, playPlaceSound, playToolSelectSound, playLevelCompleteSound, playGravityFlipSound, playExplosionSound, playEraseSound, playPinSound } from './audio.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');

const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const input = createInput(canvas, world);

// Initialize audio callbacks
initAudio();
world.setAudioCallbacks({
  playImpactSound,
  playBreakSound,
  playPlaceSound,
  playToolSelectSound,
  playLevelCompleteSound,
});

function announce(message) {
  statusEl.textContent = message;
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, input);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();

  // Tool placement state
  let placing = false;
  let placeStart = { x: 0, y: 0 };
  let selectedTool = TOOL.BEAM;

  function startPlacing(tool, x, y) {
    placing = true;
    placeStart = { x, y };
    selectedTool = tool;
    world.state.placing = true;
    world.state.placeStart = { x, y };
    world.state.placeCurrent = { x, y };
    world.state.selectedTool = tool;
  }

  function finishPlacing(x, y) {
    if (!placing) return;
    placing = false;
    world.state.placing = false;
    const tool = selectedTool;
    const shiftHeld = input.isShiftHeld();
    const startX = shiftHeld ? snapToGrid(placeStart.x, placeStart.y).x : placeStart.x;
    const startY = shiftHeld ? snapToGrid(placeStart.x, placeStart.y).y : placeStart.y;
    const endX = shiftHeld ? snapToGrid(x, y).x : x;
    const endY = shiftHeld ? snapToGrid(x, y).y : y;
    const clampedStart = clampToField(startX, startY, 10);
    const clampedEnd = clampToField(endX, endY, 10);

    switch (tool) {
      case TOOL.BEAM:
        world.createBeam(clampedStart.x, clampedStart.y, clampedEnd.x, clampedEnd.y);
        break;
      case TOOL.BLOCK: {
        const rect = {
          x: Math.min(clampedStart.x, clampedEnd.x),
          y: Math.min(clampedStart.y, clampedEnd.y),
          width: Math.abs(clampedEnd.x - clampedStart.x),
          height: Math.abs(clampedEnd.y - clampedStart.y),
        };
        if (rect.width >= 20 && rect.height >= 20) {
          world.createBlock(rect.x, rect.y, rect.width, rect.height);
        }
        break;
      }
      case TOOL.WHEEL: {
        const radius = Math.hypot(clampedEnd.x - clampedStart.x, clampedEnd.y - clampedStart.y);
        if (radius >= 12) world.createWheel(clampedStart.x, clampedStart.y, radius);
        break;
      }
      case TOOL.BALL: {
        const radius = Math.hypot(clampedEnd.x - clampedStart.x, clampedEnd.y - clampedStart.y);
        if (radius >= 10) world.createBall(clampedStart.x, clampedStart.y, radius);
        break;
      }
      case TOOL.ROPE:
        if (Math.hypot(clampedEnd.x - clampedStart.x, clampedEnd.y - clampedStart.y) >= 20) {
          world.createRope(clampedStart.x, clampedStart.y, clampedEnd.x, clampedEnd.y);
        }
        break;
      case TOOL.PIN:
        world.createPin(clampedStart.x, clampedStart.y);
        break;
      case TOOL.BOMB:
        world.createBomb(clampedStart.x, clampedStart.y);
        break;
    }
    if (tool !== TOOL.ERASER) playPlaceSound();
  }

  function handleEraser(x, y) {
    if (world.eraseAt(x, y)) {
      playEraseSound();
    }
  }

  function selectTool(index) {
    if (index >= 0 && index < TOOLS.length) {
      selectedTool = TOOLS[index].id;
      world.state.selectedTool = selectedTool;
      playToolSelectSound();
    }
  }

  function handleActions() {
    const actions = input.takeActions();

    // Tool selection via number keys
    const toolAction = input.getToolAction(actions);
    if (toolAction >= 0) {
      selectTool(toolAction);
    }

    // Global actions
    if (actions & ACTION.GRAVITY_FLIP) {
      world.state.gravity = world.state.gravity > 0 ? -GRAVITY : GRAVITY;
      playGravityFlipSound();
      announce(`Gravity ${world.state.gravity > 0 ? 'normal' : 'inverted'}`);
    }
    if (actions & ACTION.CLEAR && world.state.mode === MODE.SANDBOX && screen === SCREEN_PLAY) {
      world.setupSandbox();
      announce('Cleared');
    }
    if (actions & ACTION.PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        world.state.paused = true;
        announce('Paused');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        world.state.paused = false;
        announce('Playing');
      }
    }
    if (actions & ACTION.CONFIRM) {
      if (screen === SCREEN_TITLE) {
        screen = SCREEN_MODE_SELECT;
        announce('Select a mode');
      } else if (screen === SCREEN_MODE_SELECT) {
        // Click to select mode handled in mouse handler
      } else if (screen === SCREEN_LEVEL_COMPLETE) {
        // Retry current challenge
        retryChallenge();
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        world.state.paused = false;
        announce('Playing');
      }
    }

    // Slow-mo toggle
    world.state.slowmo = input.isShiftHeld();
  }

  function retryChallenge() {
    switch (world.state.mode) {
      case MODE.BRIDGE: world.setupBridgeChallenge(); break;
      case MODE.TOWER: world.setupTowerChallenge(); break;
      case MODE.DEMOLITION: world.setupDemolitionChallenge(); break;
      default: world.setupSandbox();
    }
    screen = SCREEN_PLAY;
    announce('Retry');
  }

  function handleModeSelectClick(x, y) {
    const modes = [
      { id: MODE.SANDBOX, name: 'Sandbox', y: 200 },
      { id: MODE.BRIDGE, name: 'Bridge the Gap', y: 300 },
      { id: MODE.TOWER, name: 'Tower', y: 400 },
      { id: MODE.DEMOLITION, name: 'Demolition', y: 500 },
    ];
    const btnW = 300, btnH = 80;
    const startX = (FIELD.width - btnW) / 2;
    for (let i = 0; i < modes.length; i++) {
      const m = modes[i];
      const y = m.y;
      if (x >= startX && x <= startX + btnW && y >= m.y && y <= m.y + btnH) {
        switch (m.id) {
          case MODE.SANDBOX: world.setupSandbox(); break;
          case MODE.BRIDGE: world.setupBridgeChallenge(); break;
          case MODE.TOWER: world.setupTowerChallenge(); break;
          case MODE.DEMOLITION: world.setupDemolitionChallenge(); break;
        }
        screen = SCREEN_PLAY;
        announce(m.name);
        break;
      }
    }
  }

  function handleMouse() {
    const mouse = input.getMousePos();
    const justDown = input.isMouseJustDown();
    const justUp = input.isMouseJustUp();
    const down = input.isMouseDown();

    // Update placement preview
    if (placing) {
      world.state.placeCurrent = { x: mouse.x, y: mouse.y };
    }

    if (justDown) {
      if (screen === SCREEN_TITLE) {
        screen = SCREEN_MODE_SELECT;
        announce('Select a mode');
      } else if (screen === SCREEN_MODE_SELECT) {
        handleModeSelectClick(mouse.x, mouse.y);
      } else if (screen === SCREEN_LEVEL_COMPLETE) {
        retryChallenge();
      } else if (screen === SCREEN_PLAY) {
        const tool = world.state.selectedTool;
        if (tool === TOOL.ERASER) {
          handleEraser(mouse.x, mouse.y);
        } else if (tool === TOOL.PIN) {
          world.createPin(mouse.x, mouse.y);
          playPinSound(true);
        } else if (tool === TOOL.BOMB) {
          world.createBomb(mouse.x, mouse.y);
        } else {
          // Drag tools - start placement
          startPlacing(tool, mouse.x, mouse.y);
        }
      }
    } else if (justUp && placing) {
      if (screen === SCREEN_PLAY) {
        finishPlacing(mouse.x, mouse.y);
      }
    } else if (down && !placing) {
      // Eraser hold
      if (world.state.selectedTool === TOOL.ERASER && screen === SCREEN_PLAY) {
        handleEraser(mouse.x, mouse.y);
      }
      // Bomb detonate on click
      if (world.state.selectedTool === TOOL.BOMB && screen === SCREEN_PLAY) {
        // Find bomb under cursor
        for (const [userData, obj] of world.objects) {
          if (obj.type === OBJ_TYPE.BOMB && obj.meta.armed) {
            const dx = obj.meta.x - mouse.x;
            const dy = obj.meta.y - mouse.y;
            if (Math.hypot(dx, dy) < 20) {
              world.detonateBomb(userData);
              playExplosionSound();
              break;
            }
          }
        }
      }
    }
  }

  function step() {
    if (screen === SCREEN_TITLE || screen === SCREEN_MODE_SELECT) {
      // Run simulation in background for title
      world.step(STEP);
      return;
    }
    world.step(STEP);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    accumulator += dt;

    handleActions();
    handleMouse();

    if (screen === SCREEN_TITLE || screen === SCREEN_MODE_SELECT) {
      while (accumulator >= STEP) {
        step();
        accumulator -= STEP;
      }
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }

    renderer.draw(world, screen, input);
  }

  announce('Tumbleworks. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
// Deterministic screenshot scenes for ?shot=start|play|end.
// Each scene steps the real simulation forward from a fresh world (seeded random)
// so the frame is what real play looks like. Kept fast so the page loads quickly.

import { FIELD, STEP, TOOL, CHALLENGE, GRAVITY } from './config.js';
import { MODE } from './world.js';
import { SCREEN_TITLE, SCREEN_PLAY, SCREEN_LEVEL_COMPLETE } from './render.js';

// Keep simulation steps low so the synchronous stageShot finishes fast.
const START_STEPS = 90;    // ~1.5s of settle
const PLAY_STEPS = 120;    // ~2s of action
const END_STEPS = 100;     // ~1.7s to reach a result

function resetWorld(world) {
  world.physics.pool.clear();
  world.objects.clear();
  const s = world.state;
  s.challenge.active = false;
  s.challenge.completed = false;
  s.challenge.type = null;
  s.challenge.ballCrossed = false;
  s.challenge.crateFallen = false;
  s.challenge.towerStableTime = 0;
  s.placing = false;
  s.partCounts = { beam: 0, block: 0, wheel: 0, ball: 0, rope: 0, pin: 0, bomb: 0 };
  s.partLimits = { beam: 100, block: 50, wheel: 20, ball: 30, rope: 30, pin: 40, bomb: 10 };
  s.gravity = GRAVITY;
  s.slowmo = false;
  s.shake.intensity = 0;
  s.dustParticles.length = 0;
  s.sparkParticles.length = 0;
}

// Build a simple truss bridge demo for the play shot.
function buildBridgeDemo(world) {
  const c = CHALLENGE.bridge;
  world.createBeam(c.gapLeft - 60, c.groundY - 30, c.gapRight + 60, c.groundY - 30);
  world.createBeam(c.gapLeft - 20, c.groundY - 30, c.gapLeft + 80, c.groundY - 110);
  world.createBeam(c.gapRight + 20, c.groundY - 30, c.gapRight - 80, c.groundY - 110);
  world.createBeam(c.gapLeft + 80, c.groundY - 110, c.gapRight - 80, c.groundY - 110);
  const ball = world.createBall(c.ballStartX, c.ballStartY, 18);
  if (ball) ball.meta.isChallengeBall = true;
}

// Build a tower demo for the end shot.
function buildTowerDemo(world) {
  const c = CHALLENGE.tower;
  const cx = c.baseX;
  world.createBlock(cx - 60, c.groundY - 24, 120, 24);
  world.createBlock(cx - 50, c.groundY - 64, 100, 40);
  world.createBlock(cx - 45, c.groundY - 120, 90, 56);
  world.createBeam(cx - 60, c.groundY - 24, cx + 60, c.groundY - 120);
  world.createBeam(cx + 60, c.groundY - 24, cx - 60, c.groundY - 120);
  world.createBlock(cx - 40, c.groundY - 160, 80, 40);
  world.createWheel(cx, c.groundY - 210, 22);
}

// Demolition demo: crate on a perch, bomb about to blow.
function buildDemolitionDemo(world) {
  const c = CHALLENGE.demolition;
  world.createBlock(c.perchX, c.perchY, c.perchWidth, c.perchHeight);
  world.createBlock(c.crateX - c.crateSize / 2, c.crateY - c.crateSize, c.crateSize, c.crateSize);
  world.createBlock(0, c.groundY, FIELD.width, FIELD.height - c.groundY);
  const bomb = world.createBomb(c.crateX - 40, c.crateY - c.crateSize - 20);
  if (bomb) { bomb.meta.timer = 3.5; }
}

function runSteps(world, steps) {
  for (let i = 0; i < steps; i++) {
    world.step(STEP);
    // auto-detonate bombs mid-run for demolition drama
    if (world.state.mode === MODE.DEMOLITION) {
      for (const [uid, obj] of world.objects) {
        if (obj.type === 'bomb' && obj.meta.armed && obj.meta.timer > 1.5) {
          world.detonateBomb(uid);
        }
      }
    }
  }
}

export function stageShot(name, world) {
  resetWorld(world);

  if (name !== 'play' && name !== 'end') {
    // Start: title screen over a pre-built structure.
    world.setupSandbox();
    world.createBeam(220, 520, 620, 300);
    world.createBeam(620, 300, 1020, 520);
    world.createBeam(620, 300, 660, 170);
    world.createBlock(320, 420, 100, 90);
    world.createWheel(820, 520, 30);
    world.createRope(660, 170, 660, 70);
    world.createPin(660, 70);
    runSteps(world, START_STEPS);
    world.state.screen = SCREEN_TITLE;
    return { screen: SCREEN_TITLE, best: 0 };
  }

  if (name === 'play') {
    // Play: a structure mid-collapse / mid-flight with toolbar visible.
    world.setupBridgeChallenge();
    buildBridgeDemo(world);
    runSteps(world, PLAY_STEPS);
    world.state.screen = SCREEN_PLAY;
    return { screen: SCREEN_PLAY, best: 0 };
  }

  // End: visible result of the player's construction with score.
  world.setupBridgeChallenge();
  buildBridgeDemo(world);
  runSteps(world, END_STEPS);
  // Force a completed result for the end screen.
  world.state.challenge.ballCrossed = true;
  world.state.challenge.completed = true;
  world.state.challenge.currentScore = 8500;
  world.state.challenge.bestScore = 8500;
  world.state.screen = SCREEN_LEVEL_COMPLETE;
  return { screen: SCREEN_LEVEL_COMPLETE, best: world.state.challenge.bestScore };
}
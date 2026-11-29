// Game world state: levels, scoring, objects, challenge logic, sandbox mode.

import { FIELD, CHALLENGE, PART_LIMITS, LEVEL, TOOL, GRAVITY, GRAVITY_MIN, GRAVITY_MAX, SLOWMO_FACTOR } from './config.js';
import { PhysicsWorld, KIND } from './physics.js';
import { createRandom, randomFloat } from './random.js';

/** Screen states. */
export const SCREEN = {
  TITLE: 'title',
  MODE_SELECT: 'mode_select',
  PLAY: 'play',
  PAUSED: 'paused',
  LEVEL_COMPLETE: 'level_complete',
};

/** Game modes. */
export const MODE = {
  SANDBOX: 'sandbox',
  BRIDGE: 'bridge',
  TOWER: 'tower',
  DEMOLITION: 'demolition',
};

/** Object types for tracking. */
export const OBJ_TYPE = {
  BEAM: 'beam',
  BLOCK: 'block',
  WHEEL: 'wheel',
  BALL: 'ball',
  ROPE: 'rope',
  PIN: 'pin',
  BOMB: 'bomb',
  CHALLENGE_BALL: 'challenge_ball',
  CHALLENGE_CRATE: 'challenge_crate',
  CHALLENGE_PERCH: 'challenge_perch',
};

/** A placed object in the world. */
export class WorldObject {
  constructor(type, userData, particleIndices, constraintIndices, meta = {}) {
    this.type = type;
    this.userData = userData;
    this.particleIndices = particleIndices;
    this.constraintIndices = constraintIndices;
    this.meta = meta; // extra data: { pinned: bool, placementTime, etc. }
    this.createdAt = performance.now();
  }
}

export function createWorld(randomSeed) {
  const random = createRandom(randomSeed);
  const physics = new PhysicsWorld();
  const objects = new Map(); // userData -> WorldObject
  let nextObjectId = 1;

  // State
  const state = {
    mode: MODE.SANDBOX,
    screen: SCREEN.TITLE,
    gravity: GRAVITY,
    slowmo: false,
    paused: false,
    // Part counters per type for current mode
    partCounts: {},
    partLimits: PART_LIMITS.sandbox,
    // Challenge state
    challenge: {
      active: false,
      type: null,
      startTime: 0,
      elapsed: 0,
      completed: false,
      bestScore: 0,
      currentScore: 0,
      // Bridge
      ballCrossed: false,
      ballUserData: null,
      // Tower
      towerHeight: 0,
      towerStableTime: 0,
      towerMaxHeight: 0,
      // Demolition
      bombsUsed: 0,
      ballsUsed: 0,
      crateFallen: false,
      crateUserData: null,
      perchUserData: null,
    },
    // UI
    selectedTool: TOOL.BEAM,
    placing: false,
    placeStart: { x: 0, y: 0 },
    placeCurrent: { x: 0, y: 0 },
    hoverTool: null,
    showGrid: false,
    // Screen shake
    shake: { x: 0, y: 0, intensity: 0, decay: 0.85 },
    // Particles for effects
    dustParticles: [],
    sparkParticles: [],
  };

  // Initialize part counts
  function resetPartCounts() {
    state.partCounts = { beam: 0, block: 0, wheel: 0, ball: 0, rope: 0, pin: 0, bomb: 0 };
  }

  function canPlace(type) {
    const limit = state.partLimits[type] ?? 0;
    const count = state.partCounts[type] ?? 0;
    return count < limit;
  }

  function incrementPartCount(type) {
    state.partCounts[type] = (state.partCounts[type] ?? 0) + 1;
  }

  function decrementPartCount(type) {
    state.partCounts[type] = Math.max(0, (state.partCounts[type] ?? 0) - 1);
  }

  function generateObjectId() {
    return `obj_${nextObjectId++}`;
  }

  // Physics effect callbacks.
  // Impact/break sounds are throttled: a collapsing structure can fire tens of
  // thousands of impacts in one synchronous burst (screenshot staging steps the
  // whole simulation at load), and each sound allocates WebAudio nodes on the
  // (suspended, never-advancing) AudioContext, which OOMs the renderer.
  // At most one effect sound per 50 ms; shake/dust/sparks are unaffected.
  let lastEffectSoundAt = 0;
  function effectSoundAllowed() {
    const now = performance.now();
    if (now - lastEffectSoundAt < 50) return false;
    lastEffectSoundAt = now;
    return true;
  }

  physics.onImpact = (x, y, magnitude) => {
    addScreenShake(magnitude * 4);
    spawnDust(x, y, magnitude * 8);
    spawnSparks(x, y, magnitude * 4);
    if (effectSoundAllowed()) playImpactSound(magnitude);
  };

  physics.onBreak = (x, y) => {
    addScreenShake(3);
    spawnSparks(x, y, 8);
    if (effectSoundAllowed()) playBreakSound();
  };

  // Dust particles
  function spawnDust(x, y, count) {
    const maxDust = 256;
    for (let i = 0; i < count && state.dustParticles.length < maxDust; i++) {
      const angle = randomFloat(random, 0, Math.PI * 2);
      const speed = randomFloat(random, 20, 80);
      state.dustParticles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - randomFloat(random, 0, 50),
        life: randomFloat(random, 0.3, 0.8),
        maxLife: 0,
        size: randomFloat(random, 2, 5),
        color: '#8a7a6a',
      });
    }
    // Trim if over limit
    while (state.dustParticles.length > maxDust) state.dustParticles.shift();
  }

  // Spark particles
  function spawnSparks(x, y, count) {
    const maxSparks = 128;
    for (let i = 0; i < count && state.sparkParticles.length < maxSparks; i++) {
      const angle = randomFloat(random, 0, Math.PI * 2);
      const speed = randomFloat(random, 60, 150);
      state.sparkParticles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - randomFloat(random, 20, 80),
        life: randomFloat(random, 0.2, 0.5),
        maxLife: 0,
        size: randomFloat(random, 1, 3),
        color: '#f8d858',
      });
    }
    while (state.sparkParticles.length > maxSparks) state.sparkParticles.shift();
  }

  function addScreenShake(intensity) {
    state.shake.intensity = Math.min(12, state.shake.intensity + intensity);
  }

  function updateScreenShake(dt) {
    if (state.shake.intensity > 0.1) {
      state.shake.x = (Math.random() - 0.5) * state.shake.intensity * 2;
      state.shake.y = (Math.random() - 0.5) * state.shake.intensity * 2;
      state.shake.intensity *= state.shake.decay;
    } else {
      state.shake.x = 0;
      state.shake.y = 0;
      state.shake.intensity = 0;
    }
  }

  function updateParticles(dt) {
    // Dust
    for (let i = state.dustParticles.length - 1; i >= 0; i--) {
      const p = state.dustParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 100 * dt; // gravity
      p.vx *= 0.98;
      p.vy *= 0.98;
      p.life -= dt;
      if (p.life <= 0) state.dustParticles.splice(i, 1);
    }
    // Sparks
    for (let i = state.sparkParticles.length - 1; i >= 0; i--) {
      const p = state.sparkParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 300 * dt;
      p.vx *= 0.95;
      p.vy *= 0.95;
      p.life -= dt;
      if (p.life <= 0) state.sparkParticles.splice(i, 1);
    }
  }

  // --- Object creation ---

  function createBeam(x1, y1, x2, y2) {
    if (!canPlace('beam')) return null;
    const userData = generateObjectId();
    const result = physics.addBeam(x1, y1, x2, y2, 12, userData);
    if (result.particles.length === 0) return null;
    const obj = new WorldObject(OBJ_TYPE.BEAM, userData, result.particles, result.constraints);
    objects.set(userData, obj);
    incrementPartCount('beam');
    return obj;
  }

  function createBlock(x, y, width, height) {
    if (!canPlace('block')) return null;
    const userData = generateObjectId();
    const result = physics.addBlock(x, y, width, height, userData);
    if (result.particles.length === 0) return null;
    const obj = new WorldObject(OBJ_TYPE.BLOCK, userData, result.particles, result.constraints);
    objects.set(userData, obj);
    incrementPartCount('block');
    return obj;
  }

  function createWheel(cx, cy, radius) {
    if (!canPlace('wheel')) return null;
    const userData = generateObjectId();
    const result = physics.addWheel(cx, cy, radius, userData);
    if (result.particles.length === 0) return null;
    const obj = new WorldObject(OBJ_TYPE.WHEEL, userData, result.particles, result.constraints, { radius });
    objects.set(userData, obj);
    incrementPartCount('wheel');
    return obj;
  }

  function createBall(cx, cy, radius) {
    if (!canPlace('ball')) return null;
    const userData = generateObjectId();
    const result = physics.addBall(cx, cy, radius, userData);
    if (result.particles.length === 0) return null;
    const obj = new WorldObject(OBJ_TYPE.BALL, userData, result.particles, result.constraints, { radius });
    objects.set(userData, obj);
    incrementPartCount('ball');
    return obj;
  }

  function createRope(x1, y1, x2, y2) {
    if (!canPlace('rope')) return null;
    const segments = Math.max(4, Math.floor(Math.hypot(x2 - x1, y2 - y1) / 12));
    const userData = generateObjectId();
    const result = physics.addRope(x1, y1, x2, y2, segments, userData);
    if (result.particles.length === 0) return null;
    const obj = new WorldObject(OBJ_TYPE.ROPE, userData, result.particles, result.constraints);
    objects.set(userData, obj);
    incrementPartCount('rope');
    return obj;
  }

  function createPin(x, y) {
    if (!canPlace('pin')) return null;
    // Find nearest particle
    const hit = physics.raycast(x, y, 30);
    if (!hit) return null;
    const pinIdx = physics.addPin(hit.index, x, y);
    if (pinIdx < 0) return null;
    const userData = generateObjectId();
    const obj = new WorldObject(OBJ_TYPE.PIN, userData, [hit.index], [pinIdx], { anchorX: x, anchorY: y });
    objects.set(userData, obj);
    incrementPartCount('pin');
    return obj;
  }

  function createBomb(x, y) {
    if (!canPlace('bomb')) return null;
    const userData = generateObjectId();
    // Bomb is just a trigger - no physics particles, explodes on click or timer
    const obj = new WorldObject(OBJ_TYPE.BOMB, userData, [], [], { x, y, armed: true, timer: 0 });
    objects.set(userData, obj);
    incrementPartCount('bomb');
    return obj;
  }

  function eraseAt(x, y) {
    const hit = physics.raycast(x, y, 25);
    if (!hit || !hit.particle.userData) return false;
    const userData = hit.particle.userData;
    const obj = objects.get(userData);
    if (!obj) return false;
    // Remove from physics
    physics.removeObject(userData);
    // Remove from objects
    objects.delete(userData);
    // Decrement count
    decrementPartCount(obj.type === OBJ_TYPE.BEAM ? 'beam' :
                      obj.type === OBJ_TYPE.BLOCK ? 'block' :
                      obj.type === OBJ_TYPE.WHEEL ? 'wheel' :
                      obj.type === OBJ_TYPE.BALL ? 'ball' :
                      obj.type === OBJ_TYPE.ROPE ? 'rope' :
                      obj.type === OBJ_TYPE.PIN ? 'pin' : 'bomb');
    return true;
  }

  function detonateBomb(userData) {
    const obj = objects.get(userData);
    if (!obj || obj.type !== OBJ_TYPE.BOMB || !obj.meta.armed) return;
    obj.meta.armed = false;
    physics.explode(obj.meta.x, obj.meta.y, 150, 8000);
    // Remove bomb object
    objects.delete(userData);
    decrementPartCount('bomb');
  }

  // --- Challenge setup ---

  function setupBridgeChallenge() {
    state.mode = MODE.BRIDGE;
    state.partLimits = PART_LIMITS.bridge;
    resetPartCounts();
    physics.pool.clear();
    objects.clear();
    nextObjectId = 1;

    const c = CHALLENGE.bridge;
    // Ground on both sides
    createBlock(0, c.groundY, c.gapLeft, FIELD.height - c.groundY);
    createBlock(c.gapRight, c.groundY, FIELD.width - c.gapRight, FIELD.height - c.groundY);
    // Ball on left side
    const ballData = createBall(c.ballStartX, c.ballStartY, 18);
    if (ballData) {
      ballData.meta.isChallengeBall = true;
      state.challenge.ballUserData = ballData.userData;
      state.challenge.ballCrossed = false;
    }
    state.challenge.active = true;
    state.challenge.type = MODE.BRIDGE;
    state.challenge.completed = false;
    state.challenge.startTime = performance.now();
    state.screen = SCREEN.PLAY;
  }

  function setupTowerChallenge() {
    state.mode = MODE.TOWER;
    state.partLimits = PART_LIMITS.tower;
    resetPartCounts();
    physics.pool.clear();
    objects.clear();
    nextObjectId = 1;

    const c = CHALLENGE.tower;
    // Base platform
    createBlock(c.baseX - c.baseWidth / 2, c.groundY, c.baseWidth, 20);
    state.challenge.active = true;
    state.challenge.type = MODE.TOWER;
    state.challenge.completed = false;
    state.challenge.towerHeight = 0;
    state.challenge.towerStableTime = 0;
    state.challenge.towerMaxHeight = 0;
    state.challenge.startTime = performance.now();
    state.screen = SCREEN.PLAY;
  }

  function setupDemolitionChallenge() {
    state.mode = MODE.DEMOLITION;
    state.partLimits = PART_LIMITS.demolition;
    resetPartCounts();
    physics.pool.clear();
    objects.clear();
    nextObjectId = 1;

    const c = CHALLENGE.demolition;
    // Perch
    const perch = createBlock(c.perchX, c.perchY, c.perchWidth, c.perchHeight);
    if (perch) {
      perch.meta.isPerch = true;
      state.challenge.perchUserData = perch.userData;
    }
    // Crate on perch
    const crate = createBlock(c.crateX - c.crateSize / 2, c.crateY - c.crateSize, c.crateSize, c.crateSize);
    if (crate) {
      crate.meta.isCrate = true;
      state.challenge.crateUserData = crate.userData;
    }
    // Ground
    createBlock(0, c.groundY, FIELD.width, FIELD.height - c.groundY);
    state.challenge.active = true;
    state.challenge.type = MODE.DEMOLITION;
    state.challenge.completed = false;
    state.challenge.bombsUsed = 0;
    state.challenge.ballsUsed = 0;
    state.challenge.crateFallen = false;
    state.challenge.startTime = performance.now();
    state.screen = SCREEN.PLAY;
  }

  function setupSandbox() {
    state.mode = MODE.SANDBOX;
    state.partLimits = PART_LIMITS.sandbox;
    resetPartCounts();
    physics.pool.clear();
    objects.clear();
    nextObjectId = 1;
    // Ground
    createBlock(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    state.challenge.active = false;
    state.screen = SCREEN.PLAY;
  }

  // --- Challenge update logic ---

  function updateChallenges(dt) {
    if (!state.challenge.active || state.challenge.completed) return;
    state.challenge.elapsed = (performance.now() - state.challenge.startTime) / 1000;

    switch (state.challenge.type) {
      case MODE.BRIDGE: updateBridgeChallenge(); break;
      case MODE.TOWER: updateTowerChallenge(dt); break;
      case MODE.DEMOLITION: updateDemolitionChallenge(); break;
    }
  }

  function updateBridgeChallenge() {
    if (state.challenge.ballCrossed) return;
    const ballObj = objects.get(state.challenge.ballUserData);
    if (!ballObj) return;
    const particles = physics.getObjectParticles(state.challenge.ballUserData);
    if (particles.length === 0) return;
    const ball = particles[0].particle;
    // Check if ball crossed to right side
    if (ball.x > CHALLENGE.bridge.targetX && ball.y < FIELD.groundY - 50) {
      state.challenge.ballCrossed = true;
      state.challenge.completed = true;
      state.challenge.currentScore = Math.max(0, Math.floor(10000 - state.challenge.elapsed * 100));
      state.challenge.bestScore = Math.max(state.challenge.bestScore, state.challenge.currentScore);
      state.screen = SCREEN.LEVEL_COMPLETE;
    }
    // Ball fell in gap
    if (ball.y > FIELD.groundY + 50) {
      state.challenge.completed = true; // failed
      state.screen = SCREEN.LEVEL_COMPLETE;
    }
  }

  function updateTowerChallenge(dt) {
    // Find highest particle that's part of a player-built structure (not ground)
    let maxY = FIELD.groundY;
    for (const [userData, obj] of objects) {
      if (obj.type === OBJ_TYPE.BEAM || obj.type === OBJ_TYPE.BLOCK) {
        const bounds = physics.getObjectBounds(userData);
        if (bounds && bounds.minY < maxY) {
          maxY = bounds.minY;
        }
      }
    }
    const height = Math.max(0, FIELD.groundY - maxY);
    state.challenge.towerHeight = height;
    state.challenge.towerMaxHeight = Math.max(state.challenge.towerMaxHeight, height);

    // Check stability: tower stands if height > minHeight and velocity of top particles is low
    if (height >= CHALLENGE.tower.minHeight) {
      let stable = true;
      for (const [userData, obj] of objects) {
        if (obj.type === OBJ_TYPE.BEAM || obj.type === OBJ_TYPE.BLOCK) {
          const particles = physics.getObjectParticles(userData);
          for (const { particle } of particles) {
            const vx = particle.x - particle.oldX;
            const vy = particle.y - particle.oldY;
            const speed = Math.hypot(vx, vy) / STEP;
            if (speed > 10 && particle.y < FIELD.groundY - height + 50) {
              stable = false;
              break;
            }
          }
          if (!stable) break;
        }
      }
      if (stable) {
        state.challenge.towerStableTime += dt;
        if (state.challenge.towerStableTime >= CHALLENGE.tower.timeRequired) {
          state.challenge.completed = true;
          state.challenge.currentScore = Math.floor(state.challenge.towerMaxHeight * 10);
          state.challenge.bestScore = Math.max(state.challenge.bestScore, state.challenge.currentScore);
          state.screen = SCREEN.LEVEL_COMPLETE;
        }
      } else {
        state.challenge.towerStableTime = 0;
      }
    } else {
      state.challenge.towerStableTime = 0;
    }
  }

  function updateDemolitionChallenge() {
    if (state.challenge.crateFallen) return;
    const crateObj = objects.get(state.challenge.crateUserData);
    if (!crateObj) return;
    const particles = physics.getObjectParticles(state.challenge.crateUserData);
    if (particles.length === 0) return;
    const crate = particles[0].particle;
    // Crate fell off perch (below perch level)
    if (crate.y > CHALLENGE.demolition.perchY + 100) {
      state.challenge.crateFallen = true;
      state.challenge.completed = true;
      // Score based on remaining bombs/balls
      const bombsLeft = (state.partLimits.bomb ?? 0) - state.challenge.bombsUsed;
      const ballsLeft = (state.partLimits.ball ?? 0) - state.challenge.ballsUsed;
      state.challenge.currentScore = 1000 + bombsLeft * 500 + ballsLeft * 200;
      state.challenge.bestScore = Math.max(state.challenge.bestScore, state.challenge.currentScore);
      state.screen = SCREEN.LEVEL_COMPLETE;
    }
    // Out of ammo and crate still there
    if (state.challenge.bombsUsed >= (state.partLimits.bomb ?? 0) &&
        state.challenge.ballsUsed >= (state.partLimits.ball ?? 0)) {
      state.challenge.completed = true;
      state.screen = SCREEN.LEVEL_COMPLETE;
    }
  }

  // --- Main step ---

  function step(dt) {
    if (state.paused || state.screen !== SCREEN.PLAY) return;

    const simDt = state.slowmo ? dt * SLOWMO_FACTOR : dt;
    physics.gravity = state.gravity;
    physics.step(simDt);
    updateParticles(simDt);
    updateScreenShake(simDt);
    updateChallenges(simDt);

    // Update bomb timers
    for (const [userData, obj] of objects) {
      if (obj.type === OBJ_TYPE.BOMB && obj.meta.armed) {
        obj.meta.timer += simDt;
        if (obj.meta.timer > 5) { // Auto-detonate after 5s
          detonateBomb(userData);
        }
      }
    }
  }

  // --- Audio stubs (implemented in audio.js) ---
  let playImpactSound = () => {};
  let playBreakSound = () => {};
  let playPlaceSound = () => {};
  let playToolSelectSound = () => {};
  let playLevelCompleteSound = () => {};

  function setAudioCallbacks(callbacks) {
    playImpactSound = callbacks.playImpactSound || playImpactSound;
    playBreakSound = callbacks.playBreakSound || playBreakSound;
    playPlaceSound = callbacks.playPlaceSound || playPlaceSound;
    playToolSelectSound = callbacks.playToolSelectSound || playToolSelectSound;
    playLevelCompleteSound = callbacks.playLevelCompleteSound || playLevelCompleteSound;
  }

  // --- Public API ---
  return {
    state,
    physics,
    objects,
    random,
    step,
    createBeam,
    createBlock,
    createWheel,
    createBall,
    createRope,
    createPin,
    createBomb,
    eraseAt,
    detonateBomb,
    setupSandbox,
    setupBridgeChallenge,
    setupTowerChallenge,
    setupDemolitionChallenge,
    setAudioCallbacks,
    generateObjectId,
    canPlace,
    SCREEN,
    MODE,
    OBJ_TYPE,
  };
}
// Verlet physics engine: particles + distance constraints for beams/ropes, circles (balls, wheels)
// with gravity, collision against ground/walls and each other, breakable joints that snap under
// stress (show stress colour), friction and restitution so weight and impact read true.

import { FIELD, STEP, SOLVER_ITERATIONS, GRAVITY, PARTICLE_RADIUS, BEAM_THICKNESS, MAX_PARTICLES, MAX_CONSTRAINTS, FRICTION_GROUND, FRICTION_AIR, FRICTION_PARTICLE, RESTITUTION, BREAK_THRESHOLD } from './config.js';

/** Particle kinds. */
export const KIND = {
  BEAM: 0,
  BLOCK: 1,
  WHEEL: 2,
  BALL: 3,
  ROPE: 4,
  PIN: 5,
};

/** Constraint kinds. */
export const CONSTRAINT = {
  DISTANCE: 0,  // beam, rope, block edges
  PIN: 1,       // anchor to world
  WHEEL_AXLE: 2, // wheel center to axle particle
};

/** A single physics particle (verlet integration). */
export class Particle {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.oldX = 0;
    this.oldY = 0;
    this.mass = 1;
    this.invMass = 1;
    this.radius = PARTICLE_RADIUS;
    this.kind = KIND.BEAM;
    this.active = false;
    this.pinned = false;
    this.userData = null; // reference to parent object (beam, block, wheel, etc.)
  }

  /** Reset for reuse from pool. */
  reset(x, y, mass, radius, kind) {
    this.x = x;
    this.y = y;
    this.oldX = x;
    this.oldY = y;
    this.mass = mass;
    this.invMass = mass > 0 ? 1 / mass : 0;
    this.radius = radius;
    this.kind = kind;
    this.active = true;
    this.pinned = false;
    this.userData = null;
  }

  /** Apply velocity (used for impulses). */
  addVelocity(vx, vy) {
    this.oldX -= vx * STEP;
    this.oldY -= vy * STEP;
  }

  /** Get current velocity. */
  getVelocity() {
    return { x: (this.x - this.oldX) / STEP, y: (this.y - this.oldY) / STEP };
  }
}

/** A distance constraint between two particles (or particle + world anchor). */
export class Constraint {
  constructor() {
    this.a = -1;
    this.b = -1;
    this.restLength = 0;
    this.stiffness = 1;
    this.kind = CONSTRAINT.DISTANCE;
    this.active = false;
    this.breakable = true;
    this.stress = 0; // 0-1, normalized strain
    this.userData = null;
  }

  reset(a, b, restLength, stiffness, kind, breakable) {
    this.a = a;
    this.b = b;
    this.restLength = restLength;
    this.stiffness = stiffness;
    this.kind = kind;
    this.active = true;
    this.breakable = breakable;
    this.stress = 0;
    this.userData = null;
  }

  /** Pin constraint: b = -1, a is particle index, restLength unused (anchor at particle's initial pos). */
  resetPin(a, anchorX, anchorY, stiffness) {
    this.a = a;
    this.b = -1;
    this.restLength = 0;
    this.stiffness = stiffness;
    this.kind = CONSTRAINT.PIN;
    this.active = true;
    this.breakable = true;
    this.stress = 0;
    this.userData = { anchorX, anchorY };
  }
}

/** Pool of particles and constraints to avoid allocation during simulation. */
export class PhysicsPool {
  constructor() {
    this.particles = [];
    this.constraints = [];
    this.particleCount = 0;
    this.constraintCount = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) this.particles.push(new Particle());
    for (let i = 0; i < MAX_CONSTRAINTS; i++) this.constraints.push(new Constraint());
  }

  allocateParticle(x, y, mass, radius, kind) {
    if (this.particleCount >= MAX_PARTICLES) return -1;
    const p = this.particles[this.particleCount++];
    p.reset(x, y, mass, radius, kind);
    return this.particleCount - 1;
  }

  allocateConstraint(a, b, restLength, stiffness, kind, breakable) {
    if (this.constraintCount >= MAX_CONSTRAINTS) return -1;
    const c = this.constraints[this.constraintCount++];
    c.reset(a, b, restLength, stiffness, kind, breakable);
    return this.constraintCount - 1;
  }

  allocatePin(a, anchorX, anchorY, stiffness) {
    if (this.constraintCount >= MAX_CONSTRAINTS) return -1;
    const c = this.constraints[this.constraintCount++];
    c.resetPin(a, anchorX, anchorY, stiffness);
    return this.constraintCount - 1;
  }

  freeParticle(index) {
    if (index < 0 || index >= this.particleCount) return;
    const p = this.particles[index];
    p.active = false;
    // Swap with last active particle
    if (index !== this.particleCount - 1) {
      this.particles[index] = this.particles[this.particleCount - 1];
      // Update any references to the swapped particle (handled by world)
    }
    this.particleCount--;
  }

  freeConstraint(index) {
    if (index < 0 || index >= this.constraintCount) return;
    const c = this.constraints[index];
    c.active = false;
    if (index !== this.constraintCount - 1) {
      this.constraints[index] = this.constraints[this.constraintCount - 1];
    }
    this.constraintCount--;
  }

  clear() {
    this.particleCount = 0;
    this.constraintCount = 0;
  }
}

/** Physics world: manages particles, constraints, collisions, and stepping. */
export class PhysicsWorld {
  constructor() {
    this.pool = new PhysicsPool();
    this.gravity = GRAVITY;
    this.groundY = FIELD.groundY;
    this.walls = { left: 0, right: FIELD.width, top: 0, bottom: FIELD.groundY };
    // Broad-phase grid for particle-particle collision
    this.gridSize = 64;
    this.gridCols = Math.ceil(FIELD.width / this.gridSize);
    this.gridRows = Math.ceil(FIELD.height / this.gridSize);
    this.grid = new Array(this.gridCols * this.gridRows);
    // Callbacks for effects
    this.onImpact = null; // (x, y, magnitude) => void
    this.onBreak = null;  // (x, y) => void
  }

  /** Add a beam: two parallel particle chains with cross-bracing. */
  addBeam(x1, y1, x2, y2, thickness, userData) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 10) return [];
    const segments = Math.max(2, Math.floor(len / 16));
    const segLen = len / segments;
    const nx = -dy / len;
    const ny = dx / len;
    const halfThick = thickness / 2;
    const particleIndices = [];
    const constraintIndices = [];
    const mass = 2.0;

    // Create two parallel chains
    for (let chain = 0; chain < 2; chain++) {
      const offset = (chain === 0 ? -halfThick : halfThick);
      const startX = x1 + nx * offset;
      const startY = y1 + ny * offset;
      let prevIdx = -1;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const px = startX + dx * t;
        const py = startY + dy * t;
        const idx = this.pool.allocateParticle(px, py, mass, PARTICLE_RADIUS, KIND.BEAM);
        if (idx < 0) break;
        this.pool.particles[idx].userData = userData;
        particleIndices.push(idx);
        if (prevIdx >= 0) {
          const cidx = this.pool.allocateConstraint(prevIdx, idx, segLen, 0.95, CONSTRAINT.DISTANCE, true);
          if (cidx >= 0) constraintIndices.push(cidx);
        }
        prevIdx = idx;
      }
    }

    // Cross-bracing between chains
    const chain1Start = 0;
    const chain2Start = segments + 1;
    for (let i = 0; i <= segments; i++) {
      const idx1 = chain1Start + i;
      const idx2 = chain2Start + i;
      if (idx1 < particleIndices.length && idx2 < particleIndices.length) {
        const cidx = this.pool.allocateConstraint(particleIndices[idx1], particleIndices[idx2], thickness, 0.8, CONSTRAINT.DISTANCE, true);
        if (cidx >= 0) constraintIndices.push(cidx);
      }
      if (i < segments) {
        const idx1 = chain1Start + i;
        const idx2 = chain2Start + i + 1;
        const idx3 = chain1Start + i + 1;
        const idx4 = chain2Start + i;
        const diagLen = Math.hypot(segLen, thickness);
        if (idx1 < particleIndices.length && idx2 < particleIndices.length) {
          const cidx = this.pool.allocateConstraint(particleIndices[idx1], particleIndices[idx2], diagLen, 0.6, CONSTRAINT.DISTANCE, true);
          if (cidx >= 0) constraintIndices.push(cidx);
        }
        if (idx3 < particleIndices.length && idx4 < particleIndices.length) {
          const cidx = this.pool.allocateConstraint(particleIndices[idx3], particleIndices[idx4], diagLen, 0.6, CONSTRAINT.DISTANCE, true);
          if (cidx >= 0) constraintIndices.push(cidx);
        }
      }
    }

    return { particles: particleIndices, constraints: constraintIndices };
  }

  /** Add a block: rectangle of particles with edge and cross constraints. */
  addBlock(x, y, width, height, userData) {
    const cols = Math.max(2, Math.floor(width / 16));
    const rows = Math.max(2, Math.floor(height / 16));
    const cellW = width / cols;
    const cellH = height / rows;
    const particleIndices = [];
    const constraintIndices = [];
    const mass = 3.0;

    // Grid of particles
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col <= cols; col++) {
        const px = x + col * cellW;
        const py = y + row * cellH;
        const idx = this.pool.allocateParticle(px, py, mass, PARTICLE_RADIUS, KIND.BLOCK);
        if (idx < 0) break;
        this.pool.particles[idx].userData = userData;
        particleIndices.push(idx);
      }
    }

    // Horizontal edges
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col < cols; col++) {
        const a = row * (cols + 1) + col;
        const b = row * (cols + 1) + col + 1;
        const cidx = this.pool.allocateConstraint(particleIndices[a], particleIndices[b], cellW, 0.9, CONSTRAINT.DISTANCE, true);
        if (cidx >= 0) constraintIndices.push(cidx);
      }
    }
    // Vertical edges
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col <= cols; col++) {
        const a = row * (cols + 1) + col;
        const b = (row + 1) * (cols + 1) + col;
        const cidx = this.pool.allocateConstraint(particleIndices[a], particleIndices[b], cellH, 0.9, CONSTRAINT.DISTANCE, true);
        if (cidx >= 0) constraintIndices.push(cidx);
      }
    }
    // Cross braces (alternating)
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const a = row * (cols + 1) + col;
        const b = (row + 1) * (cols + 1) + col + 1;
        const c = row * (cols + 1) + col + 1;
        const d = (row + 1) * (cols + 1) + col;
        const diagLen = Math.hypot(cellW, cellH);
        if ((row + col) % 2 === 0) {
          const cidx = this.pool.allocateConstraint(particleIndices[a], particleIndices[b], diagLen, 0.7, CONSTRAINT.DISTANCE, true);
          if (cidx >= 0) constraintIndices.push(cidx);
        } else {
          const cidx = this.pool.allocateConstraint(particleIndices[c], particleIndices[d], diagLen, 0.7, CONSTRAINT.DISTANCE, true);
          if (cidx >= 0) constraintIndices.push(cidx);
        }
      }
    }

    return { particles: particleIndices, constraints: constraintIndices };
  }

  /** Add a wheel: circle of particles with spokes to center axle. */
  addWheel(cx, cy, radius, userData) {
    const segments = 12;
    const particleIndices = [];
    const constraintIndices = [];
    const mass = 1.5;

    // Center axle particle
    const centerIdx = this.pool.allocateParticle(cx, cy, mass * 2, PARTICLE_RADIUS * 1.5, KIND.WHEEL);
    if (centerIdx < 0) return { particles: [], constraints: [] };
    this.pool.particles[centerIdx].userData = userData;
    particleIndices.push(centerIdx);

    // Rim particles
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const px = cx + Math.cos(angle) * radius;
      const py = cy + Math.sin(angle) * radius;
      const idx = this.pool.allocateParticle(px, py, mass, PARTICLE_RADIUS, KIND.WHEEL);
      if (idx < 0) break;
      this.pool.particles[idx].userData = userData;
      particleIndices.push(idx);
      // Spoke to center
      const cidx = this.pool.allocateConstraint(centerIdx, idx, radius, 1.0, CONSTRAINT.WHEEL_AXLE, false);
      if (cidx >= 0) constraintIndices.push(cidx);
    }

    // Rim constraints (circle)
    for (let i = 0; i < segments; i++) {
      const a = 1 + i;
      const b = 1 + (i + 1) % segments;
      const chordLen = 2 * radius * Math.sin(Math.PI / segments);
      const cidx = this.pool.allocateConstraint(particleIndices[a], particleIndices[b], chordLen, 0.95, CONSTRAINT.DISTANCE, true);
      if (cidx >= 0) constraintIndices.push(cidx);
    }

    return { particles: particleIndices, constraints: constraintIndices };
  }

  /** Add a ball: single particle with larger radius. */
  addBall(cx, cy, radius, userData) {
    const mass = Math.PI * radius * radius * 0.008; // mass ~ area
    const idx = this.pool.allocateParticle(cx, cy, mass, radius, KIND.BALL);
    if (idx < 0) return { particles: [], constraints: [] };
    this.pool.particles[idx].userData = userData;
    return { particles: [idx], constraints: [] };
  }

  /** Add a rope: chain of particles. */
  addRope(x1, y1, x2, y2, segments, userData) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 10 || segments < 2) return { particles: [], constraints: [] };
    const segLen = len / (segments - 1);
    const particleIndices = [];
    const constraintIndices = [];
    const mass = 0.8;

    for (let i = 0; i < segments; i++) {
      const t = i / (segments - 1);
      const px = x1 + dx * t;
      const py = y1 + dy * t;
      const idx = this.pool.allocateParticle(px, py, mass, PARTICLE_RADIUS * 0.7, KIND.ROPE);
      if (idx < 0) break;
      this.pool.particles[idx].userData = userData;
      particleIndices.push(idx);
      if (i > 0) {
        const cidx = this.pool.allocateConstraint(particleIndices[i - 1], particleIndices[i], segLen, 0.85, CONSTRAINT.DISTANCE, true);
        if (cidx >= 0) constraintIndices.push(cidx);
      }
    }

    return { particles: particleIndices, constraints: constraintIndices };
  }

  /** Add a pin: anchor a particle to world position. */
  addPin(particleIdx, anchorX, anchorY) {
    const p = this.pool.particles[particleIdx];
    if (!p || !p.active) return -1;
    p.pinned = true;
    return this.pool.allocatePin(particleIdx, anchorX, anchorY, 1.0);
  }

  /** Remove an object (particles + constraints) by userData reference. */
  removeObject(userData) {
    // Mark particles for removal
    for (let i = 0; i < this.pool.particleCount; i++) {
      const p = this.pool.particles[i];
      if (p.active && p.userData === userData) {
        p.active = false;
      }
    }
    // Mark constraints for removal
    for (let i = 0; i < this.pool.constraintCount; i++) {
      const c = this.pool.constraints[i];
      if (c.active) {
        const pa = this.pool.particles[c.a];
        const pb = c.b >= 0 ? this.pool.particles[c.b] : null;
        if ((pa && !pa.active) || (pb && !pb.active)) {
          c.active = false;
        }
      }
    }
    // Compact pools (simple approach: rebuild active lists)
    this.compactPools();
  }

  compactPools() {
    // Compact particles
    let write = 0;
    for (let read = 0; read < this.pool.particleCount; read++) {
      if (this.pool.particles[read].active) {
        if (write !== read) {
          this.pool.particles[write] = this.pool.particles[read];
        }
        write++;
      }
    }
    this.pool.particleCount = write;
    // Compact constraints
    write = 0;
    for (let read = 0; read < this.pool.constraintCount; read++) {
      if (this.pool.constraints[read].active) {
        if (write !== read) {
          this.pool.constraints[write] = this.pool.constraints[read];
        }
        write++;
      }
    }
    this.pool.constraintCount = write;
  }

  /** Step the simulation by dt seconds. */
  step(dt) {
    const subSteps = Math.ceil(dt / STEP);
    const subDt = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      this.stepOnce(subDt);
    }
  }

  stepOnce(dt) {
    // 1. Apply gravity and integrate (verlet)
    for (let i = 0; i < this.pool.particleCount; i++) {
      const p = this.pool.particles[i];
      if (!p.active || p.pinned) continue;
      const vx = p.x - p.oldX;
      const vy = p.y - p.oldY;
      // Air friction
      p.oldX = p.x - vx * (1 - FRICTION_AIR);
      p.oldY = p.y - vy * (1 - FRICTION_AIR);
      // Gravity
      p.y += this.gravity * dt * dt;
    }

    // 2. Solve constraints
    for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
      for (let i = 0; i < this.pool.constraintCount; i++) {
        const c = this.pool.constraints[i];
        if (!c.active) continue;
        const pa = this.pool.particles[c.a];
        if (!pa || !pa.active) continue;
        let pb = null;
        if (c.b >= 0) {
          pb = this.pool.particles[c.b];
          if (!pb || !pb.active) continue;
        }

        if (c.kind === CONSTRAINT.DISTANCE || c.kind === CONSTRAINT.WHEEL_AXLE) {
          if (pb) {
            const dx = pb.x - pa.x;
            const dy = pb.y - pa.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0.001) {
              const diff = (dist - c.restLength) / dist;
              const stiffness = c.stiffness;
              const totalInvMass = pa.invMass + pb.invMass;
              if (totalInvMass > 0) {
                const factor = diff * stiffness / totalInvMass;
                const ox = dx * factor;
                const oy = dy * factor;
                if (!pa.pinned) { pa.x += ox * pa.invMass; pa.y += oy * pa.invMass; }
                if (!pb.pinned) { pb.x -= ox * pb.invMass; pb.y -= oy * pb.invMass; }
              }
              // Track stress for breakable constraints
              if (c.breakable && c.restLength > 0) {
                c.stress = Math.min(1, Math.abs(dist - c.restLength) / (c.restLength * BREAK_THRESHOLD));
              }
            }
          }
        } else if (c.kind === CONSTRAINT.PIN) {
          const anchorX = c.userData.anchorX;
          const anchorY = c.userData.anchorY;
          const dx = anchorX - pa.x;
          const dy = anchorY - pa.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.001 && !pa.pinned) {
            const factor = c.stiffness * pa.invMass;
            pa.x += dx * factor;
            pa.y += dy * factor;
            c.stress = Math.min(1, dist / 50); // stress based on stretch from anchor
          }
        }
      }
    }

    // 3. Break over-stressed constraints
    for (let i = this.pool.constraintCount - 1; i >= 0; i--) {
      const c = this.pool.constraints[i];
      if (c.active && c.breakable && c.stress >= 1.0) {
        const pa = this.pool.particles[c.a];
        const pb = c.b >= 0 ? this.pool.particles[c.b] : null;
        const bx = pa ? pa.x : 0;
        const by = pa ? pa.y : 0;
        c.active = false;
        if (this.onBreak) this.onBreak(bx, by);
      }
    }

    // 4. Collisions: ground, walls, particle-particle
    this.resolveCollisions();

    // 5. Clamp to bounds (safety)
    for (let i = 0; i < this.pool.particleCount; i++) {
      const p = this.pool.particles[i];
      if (!p.active) continue;
      if (p.x < p.radius) { p.x = p.radius; p.oldX = p.x + (p.x - p.oldX) * RESTITUTION; }
      if (p.x > FIELD.width - p.radius) { p.x = FIELD.width - p.radius; p.oldX = p.x + (p.x - p.oldX) * RESTITUTION; }
      if (p.y < p.radius) { p.y = p.radius; p.oldY = p.y + (p.y - p.oldY) * RESTITUTION; }
    }
  }

  /** Build spatial grid for broad-phase collision. */
  buildGrid() {
    this.grid.fill(0);
    for (let i = 0; i < this.pool.particleCount; i++) {
      const p = this.pool.particles[i];
      if (!p.active) continue;
      const col = Math.min(this.gridCols - 1, Math.max(0, Math.floor(p.x / this.gridSize)));
      const row = Math.min(this.gridRows - 1, Math.max(0, Math.floor(p.y / this.gridSize)));
      const idx = row * this.gridCols + col;
      // Use linked list via tempNext stored directly on particle
      p._tempNext = this.grid[idx];
      this.grid[idx] = i + 1; // +1 so 0 means empty
    }
  }

  resolveCollisions() {
    // Ground collision
    for (let i = 0; i < this.pool.particleCount; i++) {
      const p = this.pool.particles[i];
      if (!p.active) continue;
      if (p.y + p.radius > this.groundY) {
        const penetration = p.y + p.radius - this.groundY;
        p.y = this.groundY - p.radius;
        const vy = p.y - p.oldY;
        if (vy > 0) {
          p.oldY = p.y + vy * RESTITUTION;
          // Ground friction
          const vx = p.x - p.oldX;
          p.oldX = p.x - vx * (1 - FRICTION_GROUND);
          // Impact effect
          if (vy * vy > 5000 && this.onImpact) {
            this.onImpact(p.x, this.groundY, Math.min(1, Math.sqrt(vy * vy) / 200));
          }
        }
      }
      // Ceiling
      if (p.y - p.radius < this.walls.top) {
        p.y = this.walls.top + p.radius;
        const vy = p.y - p.oldY;
        p.oldY = p.y + vy * RESTITUTION;
      }
      // Left wall
      if (p.x - p.radius < this.walls.left) {
        p.x = this.walls.left + p.radius;
        const vx = p.x - p.oldX;
        p.oldX = p.x + vx * RESTITUTION;
      }
      // Right wall
      if (p.x + p.radius > this.walls.right) {
        p.x = this.walls.right - p.radius;
        const vx = p.x - p.oldX;
        p.oldX = p.x + vx * RESTITUTION;
      }
    }

    // Particle-particle collision (broad phase via grid)
    this.buildGrid();
    for (let i = 0; i < this.pool.particleCount; i++) {
      const pa = this.pool.particles[i];
      if (!pa.active) continue;
      const col = Math.min(this.gridCols - 1, Math.max(0, Math.floor(pa.x / this.gridSize)));
      const row = Math.min(this.gridRows - 1, Math.max(0, Math.floor(pa.y / this.gridSize)));
      // Check this cell and neighbors
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nc = col + dx;
          const nr = row + dy;
          if (nc < 0 || nc >= this.gridCols || nr < 0 || nr >= this.gridRows) continue;
          let idx = this.grid[nr * this.gridCols + nc];
          while (idx > 0) {
            const j = idx - 1;
            idx = this.pool.particles[j]._tempNext ?? 0;
            if (j <= i) continue; // avoid double-check and self
            const pb = this.pool.particles[j];
            if (!pb.active) continue;
            const dx_ = pb.x - pa.x;
            const dy_ = pb.y - pa.y;
            const dist = Math.hypot(dx_, dy_);
            const minDist = pa.radius + pb.radius;
            if (dist > 0 && dist < minDist) {
              const overlap = minDist - dist;
              const nx = dx_ / dist;
              const ny = dy_ / dist;
              const totalInvMass = pa.invMass + pb.invMass;
              if (totalInvMass > 0) {
                const factor = overlap / totalInvMass;
                if (!pa.pinned) { pa.x -= nx * factor * pa.invMass; pa.y -= ny * factor * pa.invMass; }
                if (!pb.pinned) { pb.x += nx * factor * pb.invMass; pb.y += ny * factor * pb.invMass; }
                // Relative velocity for restitution
                const vax = pa.x - pa.oldX;
                const vay = pa.y - pa.oldY;
                const vbx = pb.x - pb.oldX;
                const vby = pb.y - pb.oldY;
                const rvx = vbx - vax;
                const rvy = vby - vay;
                const rvDotN = rvx * nx + rvy * ny;
                if (rvDotN < 0) {
                  const impulse = -(1 + RESTITUTION) * rvDotN / totalInvMass;
                  if (!pa.pinned) { pa.oldX -= nx * impulse * pa.invMass; pa.oldY -= ny * impulse * pa.invMass; }
                  if (!pb.pinned) { pb.oldX += nx * impulse * pb.invMass; pb.oldY += ny * impulse * pb.invMass; }
                  if (this.onImpact && Math.abs(rvDotN) > 50) {
                    this.onImpact((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, Math.min(1, Math.abs(rvDotN) / 150));
                  }
                }
              }
            }
          }
        }
      }
    }
    // Clear tempNext
    for (let i = 0; i < this.pool.particleCount; i++) {
      const p = this.pool.particles[i];
      p._tempNext = undefined;
    }
  }

  /** Apply an explosive impulse at position with radius and force. */
  explode(x, y, radius, force) {
    for (let i = 0; i < this.pool.particleCount; i++) {
      const p = this.pool.particles[i];
      if (!p.active || p.pinned) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius && dist > 0.1) {
        const factor = force * (1 - dist / radius) / dist;
        p.oldX -= dx * factor * STEP;
        p.oldY -= dy * factor * STEP;
      }
    }
    if (this.onImpact) this.onImpact(x, y, 1.0);
  }

  /** Raycast for tool placement: find nearest particle under point. */
  raycast(x, y, maxDist = 20) {
    let best = null;
    let bestDist = maxDist;
    for (let i = 0; i < this.pool.particleCount; i++) {
      const p = this.pool.particles[i];
      if (!p.active) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const dist = Math.hypot(dx, dy) - p.radius;
      if (dist < bestDist) {
        bestDist = dist;
        best = { particle: p, index: i, distance: dist };
      }
    }
    return best;
  }

  /** Get all particles for an object (by userData). */
  getObjectParticles(userData) {
    const result = [];
    for (let i = 0; i < this.pool.particleCount; i++) {
      const p = this.pool.particles[i];
      if (p.active && p.userData === userData) result.push({ particle: p, index: i });
    }
    return result;
  }

  /** Get bounds of an object. */
  getObjectBounds(userData) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let found = false;
    for (let i = 0; i < this.pool.particleCount; i++) {
      const p = this.pool.particles[i];
      if (p.active && p.userData === userData) {
        found = true;
        minX = Math.min(minX, p.x - p.radius);
        minY = Math.min(minY, p.y - p.radius);
        maxX = Math.max(maxX, p.x + p.radius);
        maxY = Math.max(maxY, p.y + p.radius);
      }
    }
    return found ? { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY } : null;
  }
}
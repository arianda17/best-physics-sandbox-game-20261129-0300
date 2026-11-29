// Canvas drawing: world's state and current screen in, pixels out. The 1280x720 playfield is
// scaled to fit the window and centred. Textured wooden beams, metal pins, painted balls,
// sky gradient, ground with grass/dirt. Particles, HUD, toolbar, panels.

import { FIELD, STEP, PALETTE, FONT, FONT_MONO, TOOL, TOOLS, CHALLENGE, GRAVITY, GRAVITY_MIN, GRAVITY_MAX, STRESS_VISIBLE, SLOWMO_FACTOR } from './config.js';
import { SCREEN, MODE, OBJ_TYPE } from './world.js';

/** Screen states for renderer. */
export const SCREEN_TITLE = 'title';
export const SCREEN_MODE_SELECT = 'mode_select';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_LEVEL_COMPLETE = 'level_complete';

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  let shakeX = 0;
  let shakeY = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, baseline = 'alphabetic') {
    const key = `${size}_${color}`;
    if (!fonts.has(key)) fonts.set(key, `${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = baseline;
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + w - r, y);
    context.quadraticCurveTo(x + w, y, x + w, y + r);
    context.lineTo(x + w, y + h - r);
    context.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    context.lineTo(x + r, y + h);
    context.quadraticCurveTo(x, y + h, x, y + h - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
  }

  function drawSky() {
    const grad = context.createLinearGradient(0, 0, 0, FIELD.groundY);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(1, PALETTE.skyBottom);
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Clouds
    context.fillStyle = 'rgba(200, 180, 160, 0.08)';
    for (let i = 0; i < 5; i++) {
      const cx = 100 + i * 280;
      const cy = 60 + (i % 3) * 40;
      context.beginPath();
      context.arc(cx, cy, 40, 0, Math.PI * 2);
      context.arc(cx + 30, cy - 10, 35, 0, Math.PI * 2);
      context.arc(cx + 60, cy, 40, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawGround() {
    // Dirt base
    context.fillStyle = PALETTE.groundNear;
    context.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    // Dirt texture
    context.fillStyle = PALETTE.groundFar;
    for (let i = 0; i < 20; i++) {
      const x = (i * 71 + 37) % FIELD.width;
      const y = FIELD.groundY + 10 + (i * 31 + 13) % (FIELD.height - FIELD.groundY - 20);
      context.fillRect(x, y, 3, 3);
    }
    // Grass top
    context.fillStyle = PALETTE.grass;
    context.fillRect(0, FIELD.groundY, FIELD.width, 8);
    // Grass blades
    context.strokeStyle = PALETTE.grass;
    context.lineWidth = 1.5;
    for (let i = 0; i < FIELD.width; i += 4) {
      const h = 6 + Math.sin(i * 0.1) * 3;
      context.beginPath();
      context.moveTo(i, FIELD.groundY);
      context.lineTo(i + 2, FIELD.groundY - h);
      context.stroke();
    }
  }

  function drawBeam(particles, constraints) {
    // Draw the beam as a textured wooden plank
    // Find endpoints of the beam (first and last particle of first chain)
    // For simplicity, draw each constraint as a wooden segment
    for (const c of constraints) {
      if (!c.active) continue;
      const pa = particles[c.a];
      const pb = particles[c.b];
      if (!pa || !pb || !pa.active || !pb.active) continue;
      // Draw wooden segment
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const len = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      context.save();
      context.translate(pa.x, pa.y);
      context.rotate(angle);
      // Wood grain texture
      const grad = context.createLinearGradient(0, -6, 0, 6);
      grad.addColorStop(0, PALETTE.woodLight);
      grad.addColorStop(0.3, PALETTE.woodMid);
      grad.addColorStop(0.7, PALETTE.woodDark);
      grad.addColorStop(1, PALETTE.woodGrain);
      context.fillStyle = grad;
      context.fillRect(0, -6, len, 12);
      // Grain lines
      context.strokeStyle = PALETTE.woodGrain;
      context.lineWidth = 0.5;
      for (let i = 0; i < len; i += 8) {
        context.beginPath();
        context.moveTo(i + (i % 16) * 0.3, -5);
        context.lineTo(i + 4 + (i % 12) * 0.2, 5);
        context.stroke();
      }
      // Edges
      context.strokeStyle = PALETTE.woodDark;
      context.lineWidth = 1;
      context.strokeRect(0, -6, len, 12);
      context.restore();
    }
  }

  function drawBlock(particles, constraints) {
    // Draw block as textured rectangle
    // Find bounds
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of particles) {
      if (!p.active) continue;
      minX = Math.min(minX, p.x - p.radius);
      minY = Math.min(minY, p.y - p.radius);
      maxX = Math.max(maxX, p.x + p.radius);
      maxY = Math.max(maxY, p.y + p.radius);
    }
    if (!isFinite(minX)) return;
    const w = maxX - minX;
    const h = maxY - minY;
    // Wood plank texture
    const grad = context.createLinearGradient(minX, minY, minX, maxY);
    grad.addColorStop(0, PALETTE.blockLight);
    grad.addColorStop(0.5, PALETTE.blockMid);
    grad.addColorStop(1, PALETTE.blockDark);
    context.fillStyle = grad;
    context.fillRect(minX, minY, w, h);
    // Grain
    context.strokeStyle = PALETTE.blockDark;
    context.lineWidth = 0.5;
    for (let i = 0; i < h; i += 6) {
      context.beginPath();
      context.moveTo(minX + 2, minY + i);
      context.lineTo(maxX - 2, minY + i + (i % 3));
      context.stroke();
    }
    // Edge
    context.strokeStyle = PALETTE.blockDark;
    context.lineWidth = 1.5;
    context.strokeRect(minX, minY, w, h);
  }

  function drawWheel(particles, constraints, meta) {
    if (particles.length < 2) return;
    const center = particles[0];
    const radius = meta?.radius || 20;
    // Tire
    context.fillStyle = PALETTE.wheelTire;
    context.beginPath();
    context.arc(center.x, center.y, radius, 0, Math.PI * 2);
    context.fill();
    // Rim
    context.fillStyle = PALETTE.wheelRim;
    context.beginPath();
    context.arc(center.x, center.y, radius * 0.6, 0, Math.PI * 2);
    context.fill();
    // Spokes
    context.strokeStyle = PALETTE.wheelSpoke;
    context.lineWidth = 2;
    const spokeCount = 6;
    for (let i = 0; i < spokeCount; i++) {
      const angle = (i / spokeCount) * Math.PI * 2;
      context.beginPath();
      context.moveTo(center.x, center.y);
      context.lineTo(center.x + Math.cos(angle) * radius * 0.9, center.y + Math.sin(angle) * radius * 0.9);
      context.stroke();
    }
    // Center axle
    context.fillStyle = PALETTE.pinLight;
    context.beginPath();
    context.arc(center.x, center.y, radius * 0.15, 0, Math.PI * 2);
    context.fill();
  }

  function drawBall(particles, meta) {
    if (particles.length === 0) return;
    const p = particles[0];
    const radius = meta?.radius || p.radius;
    // Gradient ball
    const grad = context.createRadialGradient(
      p.x - radius * 0.3, p.y - radius * 0.3, radius * 0.1,
      p.x, p.y, radius
    );
    grad.addColorStop(0, PALETTE.ballLight);
    grad.addColorStop(0.5, PALETTE.ballMid);
    grad.addColorStop(1, PALETTE.ballDark);
    context.fillStyle = grad;
    context.beginPath();
    context.arc(p.x, p.y, radius, 0, Math.PI * 2);
    context.fill();
    // Highlight
    context.fillStyle = 'rgba(255, 255, 255, 0.3)';
    context.beginPath();
    context.arc(p.x - radius * 0.25, p.y - radius * 0.25, radius * 0.3, 0, Math.PI * 2);
    context.fill();
    // Edge
    context.strokeStyle = PALETTE.ballDark;
    context.lineWidth = 1;
    context.beginPath();
    context.arc(p.x, p.y, radius, 0, Math.PI * 2);
    context.stroke();
  }

  function drawRope(particles, constraints) {
    // Draw rope as a chain of segments with texture
    context.strokeStyle = PALETTE.ropeMid;
    context.lineWidth = 3;
    context.lineCap = 'round';
    context.beginPath();
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p.active) continue;
      if (i === 0) context.moveTo(p.x, p.y);
      else context.lineTo(p.x, p.y);
    }
    context.stroke();
    // Highlight rope fibers
    context.strokeStyle = PALETTE.ropeLight;
    context.lineWidth = 1;
    context.beginPath();
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p.active) continue;
      if (i === 0) context.moveTo(p.x, p.y);
      else context.lineTo(p.x, p.y);
    }
    context.stroke();
  }

  function drawPin(particles, constraint, anchor) {
    if (!particles || particles.length === 0) return;
    const p = particles[0].particle || particles[0];
    // Draw pin as metal nail
    context.fillStyle = PALETTE.pinLight;
    context.beginPath();
    context.arc(anchor.x, anchor.y, 6, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.pinShine;
    context.beginPath();
    context.arc(anchor.x - 1, anchor.y - 1, 2, 0, Math.PI * 2);
    context.fill();
    // Shaft to particle
    context.strokeStyle = PALETTE.pinMid;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(anchor.x, anchor.y);
    context.lineTo(p.x, p.y);
    context.stroke();
    // Head
    context.fillStyle = PALETTE.pinDark;
    context.beginPath();
    context.arc(anchor.x, anchor.y, 3, 0, Math.PI * 2);
    context.fill();
  }

  function drawBomb(obj) {
    const x = obj.meta.x;
    const y = obj.meta.y;
    // Bomb body
    context.fillStyle = '#1a1a1c';
    context.beginPath();
    context.arc(x, y, 12, 0, Math.PI * 2);
    context.fill();
    // Fuse
    context.strokeStyle = PALETTE.spark;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x, y - 12);
    context.lineTo(x + 4, y - 20);
    context.stroke();
    // Spark at fuse tip
    context.fillStyle = PALETTE.spark;
    context.beginPath();
    context.arc(x + 4, y - 20, 3, 0, Math.PI * 2);
    context.fill();
    // Timer indicator
    if (obj.meta.timer > 0) {
      const progress = obj.meta.timer / 5;
      context.strokeStyle = PALETTE.stressHigh;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(x, y, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      context.stroke();
    }
  }

  function drawStressGlow(constraints, particles) {
    for (const c of constraints) {
      if (!c.active || !c.breakable) continue;
      if (c.stress < STRESS_VISIBLE) continue;
      const pa = particles[c.a];
      const pb = c.b >= 0 ? particles[c.b] : null;
      if (!pa || !pa.active) continue;
      if (!pb && c.kind !== 1) continue; // PIN constraints handled separately
      // Draw stress glow
      const x1 = pa.x;
      const y1 = pa.y;
      const x2 = pb ? pb.x : (c.userData?.anchorX || pa.x);
      const y2 = pb ? pb.y : (c.userData?.anchorY || pa.y);
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      // Color from green to red based on stress
      const stress = c.stress;
      let color;
      if (stress < 0.6) {
        color = PALETTE.stressLow;
      } else if (stress < 0.85) {
        color = PALETTE.stressMid;
      } else {
        color = PALETTE.stressHigh;
      }
      const alpha = (stress - STRESS_VISIBLE) / (1 - STRESS_VISIBLE);
      context.strokeStyle = color;
      context.globalAlpha = alpha * 0.6;
      context.lineWidth = 8;
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
      context.globalAlpha = 1;
    }
  }

  function drawDustParticles(particles) {
    for (const p of particles) {
      const alpha = p.life / (p.maxLife || 0.5);
      context.fillStyle = p.color;
      context.globalAlpha = Math.max(0, alpha);
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawSparkParticles(particles) {
    for (const p of particles) {
      const alpha = p.life / (p.maxLife || 0.3);
      context.fillStyle = p.color;
      context.globalAlpha = Math.max(0, alpha);
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      context.fill();
      // Trail
      context.strokeStyle = p.color;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(p.x, p.y);
      context.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  function drawToolbar(world) {
    const state = world.state;
    const toolCount = TOOLS.length;
    const btnSize = 52;
    const gap = 6;
    const totalWidth = toolCount * btnSize + (toolCount - 1) * gap + 20;
    const startX = (FIELD.width - totalWidth) / 2;
    const y = FIELD.height - 60;

    // Toolbar background
    context.fillStyle = PALETTE.hudBg;
    roundRect(startX - 10, y - 10, totalWidth + 20, btnSize + 20, 12);
    context.fill();
    context.strokeStyle = PALETTE.hudBorder;
    context.lineWidth = 1;
    roundRect(startX - 10, y - 10, totalWidth + 20, btnSize + 20, 12);
    context.stroke();

    for (let i = 0; i < toolCount; i++) {
      const tool = TOOLS[i];
      const x = startX + i * (btnSize + gap);
      const selected = state.selectedTool === tool.id;
      // Button background
      context.fillStyle = selected ? PALETTE.buttonSelected : PALETTE.buttonIdle;
      roundRect(x, y, btnSize, btnSize, 8);
      context.fill();
      if (selected) {
        context.strokeStyle = PALETTE.panelAccent;
        context.lineWidth = 2;
        roundRect(x, y, btnSize, btnSize, 8);
        context.stroke();
      }
      // Tool icon
      context.fillStyle = PALETTE.toolIcon;
      const cx = x + btnSize / 2;
      const cy = y + btnSize / 2;
      drawToolIcon(tool.id, cx, cy);
      // Key label
      context.fillStyle = PALETTE.panelMuted;
      text(tool.key, x + 4, y + 12, 11, PALETTE.panelMuted, 'left', 'top');
    }
  }

  function drawToolIcon(toolId, cx, cy) {
    context.save();
    switch (toolId) {
      case TOOL.BEAM:
        context.fillStyle = PALETTE.woodMid;
        context.fillRect(cx - 18, cy - 3, 36, 6);
        break;
      case TOOL.BLOCK:
        context.fillStyle = PALETTE.blockMid;
        context.fillRect(cx - 12, cy - 12, 24, 24);
        break;
      case TOOL.WHEEL:
        context.strokeStyle = PALETTE.wheelTire;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(cx, cy, 12, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = PALETTE.wheelRim;
        context.beginPath();
        context.arc(cx, cy, 5, 0, Math.PI * 2);
        context.fill();
        break;
      case TOOL.BALL:
        context.fillStyle = PALETTE.ballMid;
        context.beginPath();
        context.arc(cx, cy, 10, 0, Math.PI * 2);
        context.fill();
        break;
      case TOOL.ROPE:
        context.strokeStyle = PALETTE.ropeMid;
        context.lineWidth = 3;
        context.beginPath();
        context.moveTo(cx - 14, cy - 8);
        context.quadraticCurveTo(cx, cy + 8, cx + 14, cy - 8);
        context.stroke();
        break;
      case TOOL.PIN:
        context.fillStyle = PALETTE.pinLight;
        context.beginPath();
        context.arc(cx, cy, 6, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = PALETTE.pinDark;
        context.beginPath();
        context.arc(cx, cy, 3, 0, Math.PI * 2);
        context.fill();
        break;
      case TOOL.BOMB:
        context.fillStyle = '#1a1a1c';
        context.beginPath();
        context.arc(cx, cy, 9, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = PALETTE.spark;
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(cx, cy - 9);
        context.lineTo(cx + 3, cy - 15);
        context.stroke();
        break;
      case TOOL.ERASER:
        context.fillStyle = '#e8e8ec';
        context.fillRect(cx - 8, cy - 10, 16, 12);
        context.fillStyle = '#d4a85a';
        context.fillRect(cx - 8, cy + 2, 16, 4);
        break;
    }
    context.restore();
  }

  function drawHUD(world) {
    const state = world.state;
    const physics = world.physics;
    // Top-left: mode and gravity
    context.fillStyle = PALETTE.hudBg;
    roundRect(10, 10, 200, 60, 8);
    context.fill();
    context.strokeStyle = PALETTE.hudBorder;
    context.lineWidth = 1;
    roundRect(10, 10, 200, 60, 8);
    context.stroke();

    let modeText = 'Sandbox';
    if (state.mode === MODE.BRIDGE) modeText = 'Bridge the Gap';
    else if (state.mode === MODE.TOWER) modeText = 'Tower';
    else if (state.mode === MODE.DEMOLITION) modeText = 'Demolition';
    text(modeText, 20, 28, 16, PALETTE.hudText, 'left', 'middle');
    text(`Gravity: ${Math.round(state.gravity)}`, 20, 52, 14, PALETTE.panelMuted, 'left', 'middle');

    // Part counts (top-right)
    const counts = state.partCounts;
    const limits = state.partLimits;
    let y = 10;
    const rightX = FIELD.width - 10;
    context.fillStyle = PALETTE.hudBg;
    roundRect(rightX - 180, 10, 170, 120, 8);
    context.fill();
    context.strokeStyle = PALETTE.hudBorder;
    context.lineWidth = 1;
    roundRect(rightX - 180, 10, 170, 120, 8);
    context.stroke();
    text('Parts', rightX - 170, 28, 14, PALETTE.hudText, 'left', 'middle');
    const partTypes = ['beam', 'block', 'wheel', 'ball', 'rope', 'pin', 'bomb'];
    let py = 46;
    for (const type of partTypes) {
      const count = counts[type] || 0;
      const limit = limits[type] || 0;
      if (limit === 0) continue;
      const color = count >= limit ? PALETTE.stressHigh : PALETTE.panelMuted;
      text(`${type}: ${count}/${limit}`, rightX - 170, py, 12, color, 'left', 'middle');
      py += 16;
    }

    // Challenge-specific HUD
    if (state.mode === MODE.TOWER && state.challenge.active) {
      // Height meter on left
      const hm = CHALLENGE.tower;
      const meterX = hm.heightMeterX;
      const meterY = hm.heightMeterY;
      const meterH = 200;
      context.fillStyle = PALETTE.hudBg;
      roundRect(meterX, meterY, 30, meterH, 6);
      context.fill();
      context.strokeStyle = PALETTE.hudBorder;
      context.lineWidth = 1;
      roundRect(meterX, meterY, 30, meterH, 6);
      context.stroke();
      const heightRatio = Math.min(1, state.challenge.towerHeight / 400);
      const fillH = meterH * heightRatio;
      context.fillStyle = PALETTE.panelAccent;
      context.fillRect(meterX + 2, meterY + meterH - fillH, 26, fillH);
      // Target line
      const targetRatio = hm.minHeight / 400;
      const targetY = meterY + meterH - meterH * targetRatio;
      context.strokeStyle = PALETTE.stressHigh;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(meterX - 5, targetY);
      context.lineTo(meterX + 35, targetY);
      context.stroke();
      text(`${Math.round(state.challenge.towerHeight)}px`, meterX + 35, meterY + meterH, 12, PALETTE.hudText, 'left', 'middle');
      text(`Stable: ${state.challenge.towerStableTime.toFixed(1)}s/${hm.timeRequired}s`, meterX + 35, meterY + meterH - 16, 12, PALETTE.panelMuted, 'left', 'middle');
    }

    // Stability meter (center top)
    if (state.mode !== MODE.SANDBOX) {
      // Calculate overall stress
      let totalStress = 0;
      let constraintCount = 0;
      for (let i = 0; i < physics.pool.constraintCount; i++) {
        const c = physics.pool.constraints[i];
        if (c.active) {
          totalStress += c.stress;
          constraintCount++;
        }
      }
      const avgStress = constraintCount > 0 ? totalStress / constraintCount : 0;
      const stability = 1 - avgStress;
      context.fillStyle = PALETTE.hudBg;
      roundRect(FIELD.width / 2 - 100, 10, 200, 40, 8);
      context.fill();
      context.strokeStyle = PALETTE.hudBorder;
      context.lineWidth = 1;
      roundRect(FIELD.width / 2 - 100, 10, 200, 40, 8);
      context.stroke();
      text('Stability', FIELD.width / 2, 24, 12, PALETTE.hudText, 'center', 'middle');
      const barWidth = 160;
      const barX = FIELD.width / 2 - 80;
      const barY = 32;
      context.fillStyle = PALETTE.buttonIdle;
      context.fillRect(barX, barY, barWidth, 10);
      const fillWidth = barWidth * stability;
      const fillColor = stability > 0.6 ? PALETTE.stressLow : stability > 0.3 ? PALETTE.stressMid : PALETTE.stressHigh;
      context.fillStyle = fillColor;
      context.fillRect(barX, barY, fillWidth, 10);
      context.strokeStyle = PALETTE.hudBorder;
      context.lineWidth = 1;
      context.strokeRect(barX, barY, barWidth, 10);
    }

    // Slow-mo indicator
    if (state.slowmo) {
      text('SLOW-MO', FIELD.width / 2, FIELD.height - 70, 14, PALETTE.panelAccent, 'center', 'middle');
    }

    // Gravity indicator
    if (state.gravity < 0) {
      text('GRAVITY INVERTED', FIELD.width / 2, 70, 14, PALETTE.stressHigh, 'center', 'middle');
    }
  }

  function drawPlacementPreview(world, input) {
    const state = world.state;
    if (!state.placing) return;
    const start = state.placeStart;
    const cur = state.placeCurrent;
    const tool = state.selectedTool;
    context.globalAlpha = 0.6;
    context.strokeStyle = PALETTE.panelAccent;
    context.lineWidth = 2;
    context.setLineDash([4, 4]);

    switch (tool) {
      case TOOL.BEAM:
      case TOOL.ROPE: {
        const x1 = start.x, y1 = start.y;
        const x2 = cur.x, y2 = cur.y;
        context.beginPath();
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
        context.stroke();
        // endpoints
        context.fillStyle = PALETTE.panelAccent;
        context.beginPath();
        context.arc(x1, y1, 4, 0, Math.PI * 2);
        context.fill();
        context.beginPath();
        context.arc(x2, y2, 4, 0, Math.PI * 2);
        context.fill();
        break;
      }
      case TOOL.BLOCK: {
        const rect = { x: Math.min(start.x, cur.x), y: Math.min(start.y, cur.y),
                      width: Math.abs(cur.x - start.x), height: Math.abs(cur.y - start.y) };
        context.strokeRect(rect.x, rect.y, rect.width, rect.height);
        break;
      }
      case TOOL.WHEEL: {
        const radius = Math.hypot(cur.x - start.x, cur.y - start.y);
        context.beginPath();
        context.arc(start.x, start.y, Math.max(12, radius), 0, Math.PI * 2);
        context.stroke();
        break;
      }
      case TOOL.BALL: {
        const radius = Math.hypot(cur.x - start.x, cur.y - start.y);
        context.beginPath();
        context.arc(start.x, start.y, Math.max(10, radius), 0, Math.PI * 2);
        context.stroke();
        break;
      }
    }
    context.setLineDash([]);
    context.globalAlpha = 1;
  }

  function drawChallengeOverlay(world) {
    const state = world.state;
    if (!state.challenge.active) return;
    // Bridge: draw gap indicator
    if (state.mode === MODE.BRIDGE) {
      const c = CHALLENGE.bridge;
      // Draw chasm marker
      context.strokeStyle = PALETTE.stressHigh;
      context.lineWidth = 2;
      context.setLineDash([8, 4]);
      context.beginPath();
      context.moveTo(c.gapLeft, c.groundY);
      context.lineTo(c.gapLeft, c.groundY + 40);
      context.stroke();
      context.beginPath();
      context.moveTo(c.gapRight, c.groundY);
      context.lineTo(c.gapRight, c.groundY + 40);
      context.stroke();
      context.setLineDash([]);
      text('CHASM - Bridge across!', FIELD.width / 2, FIELD.groundY + 60, 18, PALETTE.stressHigh, 'center', 'middle');
      // Target marker
      context.fillStyle = PALETTE.panelAccent;
      context.beginPath();
      context.arc(c.targetX, c.groundY - 30, 10, 0, Math.PI * 2);
      context.fill();
      text('TARGET', c.targetX, c.groundY - 50, 12, PALETTE.panelAccent, 'center', 'middle');
    }
    // Demolition: draw target crate indicator
    if (state.mode === MODE.DEMOLITION) {
      const c = CHALLENGE.demolition;
      context.strokeStyle = PALETTE.stressHigh;
      context.lineWidth = 2;
      context.setLineDash([4, 4]);
      context.strokeRect(c.crateX - c.crateSize / 2 - 5, c.crateY - c.crateSize - 5, c.crateSize + 10, c.crateSize + 10);
      context.setLineDash([]);
      text('TARGET CRATE', c.crateX, c.crateY - c.crateSize - 20, 12, PALETTE.stressHigh, 'center', 'middle');
      // Ammo counter
      text(`Bombs: ${state.challenge.bombsUsed}/${state.partLimits.bomb || 0}  Balls: ${state.challenge.ballsUsed}/${state.partLimits.ball || 0}`,
        FIELD.width / 2, 70, 14, PALETTE.hudText, 'center', 'middle');
    }
  }

  function drawPanel(title, lines, prompt) {
    const height = 120 + lines.length * 30;
    const x = (FIELD.width - 500) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panelBg;
    roundRect(x, y, 500, height, 16);
    context.fill();
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 2;
    roundRect(x, y, 500, height, 16);
    context.stroke();
    text(title, FIELD.width / 2, y + 50, 32, PALETTE.hudText, 'center', 'middle');
    for (let i = 0; i < lines.length; i++) {
      text(lines[i], FIELD.width / 2, y + 90 + i * 30, 18, PALETTE.panelMuted, 'center', 'middle');
    }
    if (prompt) {
      text(prompt, FIELD.width / 2, y + height - 30, 16, PALETTE.panelAccent, 'center', 'middle');
    }
  }

  function drawTitleScreen(world) {
    drawSky();
    drawGround();
    // Title
    text('TUMBLEWORKS', FIELD.width / 2, 200, 72, PALETTE.panelAccent, 'center', 'middle');
    text('Physics Sandbox', FIELD.width / 2, 280, 28, PALETTE.panelMuted, 'center', 'middle');
    // Pre-built structure behind title
    // (rendered by world state)
    text('Press Space or Click to Start', FIELD.width / 2, 500, 24, PALETTE.panelAccent, 'center', 'middle');
    text('Build, break, and experiment with physics', FIELD.width / 2, 540, 16, PALETTE.panelMuted, 'center', 'middle');
  }

  function drawModeSelect(world) {
    drawSky();
    drawGround();
    text('Select Mode', FIELD.width / 2, 120, 40, PALETTE.hudText, 'center', 'middle');
    const modes = [
      { id: MODE.SANDBOX, name: 'Sandbox', desc: 'Free play with unlimited parts' },
      { id: MODE.BRIDGE, name: 'Bridge the Gap', desc: 'Span a chasm so a ball rolls across' },
      { id: MODE.TOWER, name: 'Tower', desc: 'Build the tallest tower that stands 5 seconds' },
      { id: MODE.DEMOLITION, name: 'Demolition', desc: 'Knock the target crate off its perch' },
    ];
    const btnW = 300, btnH = 80, gap = 20;
    const startX = (FIELD.width - btnW) / 2;
    const startY = 200;
    for (let i = 0; i < modes.length; i++) {
      const m = modes[i];
      const y = startY + i * (btnH + gap);
      context.fillStyle = PALETTE.buttonIdle;
      roundRect(startX, y, btnW, btnH, 12);
      context.fill();
      context.strokeStyle = PALETTE.panelBorder;
      context.lineWidth = 1;
      roundRect(startX, y, btnW, btnH, 12);
      context.stroke();
      text(m.name, FIELD.width / 2, y + 30, 24, PALETTE.hudText, 'center', 'middle');
      text(m.desc, FIELD.width / 2, y + 58, 14, PALETTE.panelMuted, 'center', 'middle');
    }
  }

  function drawLevelComplete(world) {
    const state = world.state;
    const challenge = state.challenge;
    let title = 'Challenge Complete!';
    let lines = [];
    let stars = 1;

    if (state.mode === MODE.BRIDGE) {
      if (challenge.ballCrossed) {
        title = 'Bridge Complete!';
        lines = [`Score: ${challenge.currentScore}`, `Best: ${challenge.bestScore}`, 'The ball rolled across!'];
        stars = 3;
      } else {
        title = 'Bridge Failed';
        lines = ['The ball fell into the chasm.', 'Try a different design.'];
        stars = 0;
      }
    } else if (state.mode === MODE.TOWER) {
      if (challenge.towerStableTime >= CHALLENGE.tower.timeRequired) {
        title = 'Tower Complete!';
        lines = [`Height: ${Math.round(challenge.towerMaxHeight)}px`, `Score: ${challenge.currentScore}`, `Best: ${challenge.bestScore}`];
        stars = challenge.towerMaxHeight > 400 ? 3 : challenge.towerMaxHeight > 300 ? 2 : 1;
      } else {
        title = 'Tower Collapsed';
        lines = [`Max height: ${Math.round(challenge.towerMaxHeight)}px`, 'Need 5 seconds of stability.'];
        stars = 0;
      }
    } else if (state.mode === MODE.DEMOLITION) {
      if (challenge.crateFallen) {
        title = 'Demolition Complete!';
        lines = [`Score: ${challenge.currentScore}`, `Best: ${challenge.bestScore}`, 'The crate was knocked off!'];
        stars = 3;
      } else {
        title = 'Demolition Failed';
        lines = ['The crate stayed on the perch.', 'Try more explosives.'];
        stars = 0;
      }
    }

    // Draw stars
    drawSky();
    drawGround();
    text(title, FIELD.width / 2, 150, 48, PALETTE.hudText, 'center', 'middle');
    for (let i = 0; i < 3; i++) {
      const x = FIELD.width / 2 - 60 + i * 60;
      const y = 220;
      context.fillStyle = i < stars ? PALETTE.panelAccent : PALETTE.buttonIdle;
      context.beginPath();
      // Star shape
      for (let j = 0; j < 5; j++) {
        const angle = (j * 4 * Math.PI) / 5 - Math.PI / 2;
        const r = i < stars ? 20 : 16;
        const px = x + Math.cos(angle) * r;
        const py = y + Math.sin(angle) * r;
        if (j === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
    }
    for (let i = 0; i < lines.length; i++) {
      text(lines[i], FIELD.width / 2, 300 + i * 30, 20, PALETTE.panelMuted, 'center', 'middle');
    }
    text('Press Space to continue', FIELD.width / 2, 450, 18, PALETTE.panelAccent, 'center', 'middle');
    text('Press R to retry', FIELD.width / 2, 480, 14, PALETTE.panelMuted, 'center', 'middle');
  }

  function draw(world, screen, input) {
    // Apply screen shake
    shakeX = world.state.shake.x;
    shakeY = world.state.shake.y;

    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.skyTop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x + shakeX, view.y + shakeY);

    const state = world.state;
    const physics = world.physics;

    // Draw background
    if (screen === SCREEN_TITLE || screen === SCREEN_MODE_SELECT) {
      drawSky();
      drawGround();
    } else if (screen === SCREEN_LEVEL_COMPLETE) {
      // Background drawn in level complete
    } else {
      drawSky();
      drawGround();
    }

    // Draw all objects
    for (const [userData, obj] of world.objects) {
      if (obj.type === OBJ_TYPE.BOMB) {
        drawBomb(obj);
        continue;
      }
      if (obj.type === OBJ_TYPE.PIN) {
        const particles = obj.particleIndices.map(i => physics.pool.particles[i]);
        drawPin(particles, physics.pool.constraints[obj.constraintIndices[0]], obj.meta);
        continue;
      }
      const particles = obj.particleIndices.map(i => physics.pool.particles[i]);
      const constraints = obj.constraintIndices.map(i => physics.pool.constraints[i]);
      switch (obj.type) {
        case OBJ_TYPE.BEAM:
          drawStressGlow(constraints, physics.pool.particles);
          drawBeam(particles, constraints);
          break;
        case OBJ_TYPE.BLOCK:
          drawStressGlow(constraints, physics.pool.particles);
          drawBlock(particles, constraints);
          break;
        case OBJ_TYPE.WHEEL:
          drawWheel(particles, constraints, obj.meta);
          break;
        case OBJ_TYPE.BALL:
          drawBall(particles, obj.meta);
          break;
        case OBJ_TYPE.ROPE:
          drawStressGlow(constraints, physics.pool.particles);
          drawRope(particles, constraints);
          break;
        case OBJ_TYPE.CHALLENGE_BALL:
          drawBall(particles, obj.meta);
          break;
        case OBJ_TYPE.CHALLENGE_CRATE:
          drawBlock(particles, constraints);
          break;
        case OBJ_TYPE.CHALLENGE_PERCH:
          drawBlock(particles, constraints);
          break;
      }
    }

    // Draw particles (dust, sparks)
    drawDustParticles(state.dustParticles);
    drawSparkParticles(state.sparkParticles);

    // Challenge overlay
    if (screen === SCREEN_PLAY) {
      drawChallengeOverlay(world);
    }

    // Placement preview
    if (screen === SCREEN_PLAY && state.placing) {
      drawPlacementPreview(world, input);
    }

    // HUD
    if (screen === SCREEN_PLAY) {
      drawHUD(world);
      drawToolbar(world);
    }

    // Screens
    if (screen === SCREEN_TITLE) {
      drawTitleScreen(world);
    } else if (screen === SCREEN_MODE_SELECT) {
      drawModeSelect(world);
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The simulation is paused.', 'Press P or Space to resume.', 'Press C to clear (sandbox only).'], 'Press P to resume');
    } else if (screen === SCREEN_LEVEL_COMPLETE) {
      drawLevelComplete(world);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, resize };
}
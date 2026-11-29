[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/arianda17/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/arianda17/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

# Tumbleworks

A 2D physics sandbox game where you build structures with wooden beams, blocks, wheels, balls, ropes, pins, and bombs. Test your creations with real physics simulation: gravity, friction, restitution, and breakable joints that snap under stress.

## Modes

- **Sandbox**: Free play with unlimited parts. Build anything you can imagine.
- **Bridge the Gap**: Span a chasm so a ball rolls across. Use limited parts to build a sturdy bridge.
- **Tower**: Build the tallest tower that stands for 5 seconds. Height meter shows your progress.
- **Demolition**: Knock the target crate off its perch with limited bombs and balls.

## Controls

### Keyboard

- **Space**: Play/Pause
- **G**: Gravity flip (toggle gravity direction)
- **R**: Rotate part
- **Delete/Backspace**: Erase tool
- **1-8**: Select tools (Beam, Block, Wheel, Ball, Rope, Pin, Bomb, Eraser)
- **C**: Clear (sandbox only)
- **Shift**: Slow-motion toggle + grid snap during placement

### Mouse

- **Click**: Place part / Start placement
- **Drag**: Size/rotate parts (beams, blocks, wheels, balls)
- **Click**: Place pin on nearest particle
- **Click**: Place bomb (click again to detonate)
- **Click/Drag**: Erase parts (eraser tool)
- **Shift + Drag**: Snap to grid for precision

## Tools

1. **Wood Beam**: Drag between two points to place a structural beam
2. **Block**: Drag to place a solid rectangular block
3. **Wheel**: Drag from center to set radius
4. **Ball**: Drag from center to set radius
5. **Rope**: Drag between two points to create a flexible rope
6. **Pin**: Click to anchor a particle in place
7. **Bomb**: Click to place, click again to detonate (auto-detonates after 5s)
8. **Eraser**: Click to remove parts

## Features

- Custom verlet physics engine with particles and distance constraints
- Breakable joints that snap under stress with stress colour visualization
- Screen shake on hard impacts
- Dust and spark particle effects
- Stability meter showing overall structure health
- Challenge levels with star ratings and score tracking
- Synthesized WebAudio sound effects (no audio files)

## How to Run

Serve the `game/` directory with any static file server:

```bash
node serve.ts
```

Then open http://localhost:8080 in your browser.

## Badge

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/arianda17/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/arianda17/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
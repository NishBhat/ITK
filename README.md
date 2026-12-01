# Snake Game (TypeScript + HTML5 Canvas)

A `25 × 25` grid Snake web application built with **TypeScript**, **HTML5 Canvas**, and **Vite**.

## Features
- `25 × 25` configurable grid with fixed-timestep game loop
- 2-step directional input queue to prevent accidental 180° self-collisions
- Difficulty presets (`easy`, `normal`, `hard`) with progressive speed scaling
- Optional **Wrap Walls** mode vs. classic solid walls
- `localStorage` high-score persistence
- Keyboard (`Arrow` keys, `WASD`, `Space`/`P` to pause, `R` to restart), swipe, and mobile D-pad controls
- Unit tests for all core engine functions in `tests/engine.test.ts`

## Getting Started

```bash
npm install
npm run dev
```

## Scripts
- `npm run dev` — Start local Vite dev server
- `npm run build` — Typecheck and build production bundle
- `npm run typecheck` — Run `tsc --noEmit`
- `npm test` — Run unit tests with Vitest

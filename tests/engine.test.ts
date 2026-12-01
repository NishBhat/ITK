import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRID_SIZE,
  DIFFICULTY_PRESETS,
  createInitialState,
  enqueueDirection,
  isOppositeDirection,
  pointsEqual,
  spawnFood,
  startGame,
  stepGame,
  togglePause,
} from '../src/engine';
import type { GameState, Point } from '../src/types';

describe('isOppositeDirection & pointsEqual', () => {
  it('identifies opposite directions accurately', () => {
    expect(isOppositeDirection('UP', 'DOWN')).toBe(true);
    expect(isOppositeDirection('LEFT', 'RIGHT')).toBe(true);
    expect(isOppositeDirection('UP', 'LEFT')).toBe(false);
    expect(isOppositeDirection('RIGHT', 'RIGHT')).toBe(false);
  });

  it('compares grid points by coordinates', () => {
    expect(pointsEqual({ x: 3, y: 5 }, { x: 3, y: 5 })).toBe(true);
    expect(pointsEqual({ x: 3, y: 5 }, { x: 5, y: 3 })).toBe(false);
  });
});

describe('spawnFood', () => {
  it('spawns food on an unoccupied cell', () => {
    const snake: Point[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ];
    const food = spawnFood(3, snake, () => 0);
    expect(food).toEqual({ x: 2, y: 0 });
  });

  it('returns null when the board is completely full', () => {
    const snake: Point[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
    ];
    expect(spawnFood(2, snake, () => 0)).toBeNull();
  });
});

describe('createInitialState', () => {
  it('defaults to a 25x25 grid with a 3-segment snake and READY status', () => {
    const state = createInitialState({}, () => 0);
    expect(state.config.gridSize).toBe(DEFAULT_GRID_SIZE);
    expect(state.config.gridSize).toBe(25);
    expect(state.snake).toHaveLength(3);
    expect(state.snake[0]).toEqual({ x: 12, y: 12 });
    expect(state.direction).toBe('RIGHT');
    expect(state.score).toBe(0);
    expect(state.status).toBe('READY');
    expect(state.tickIntervalMs).toBe(DIFFICULTY_PRESETS.normal.baseIntervalMs);
    expect(state.food).not.toBeNull();
  });
});

describe('enqueueDirection', () => {
  it('rejects 180-degree reversals and duplicates, but buffers valid 2-step turns', () => {
    let state = startGame(createInitialState({}, () => 0));

    // Reversal from RIGHT -> LEFT should be ignored
    state = enqueueDirection(state, 'LEFT');
    expect(state.directionQueue).toEqual([]);

    // Valid turn UP, then valid quick turn LEFT within same tick
    state = enqueueDirection(state, 'UP');
    state = enqueueDirection(state, 'LEFT');
    expect(state.directionQueue).toEqual(['UP', 'LEFT']);

    // Queue cap (max 2) rejects a 3rd input
    state = enqueueDirection(state, 'DOWN');
    expect(state.directionQueue).toEqual(['UP', 'LEFT']);
  });
});

describe('startGame & togglePause', () => {
  it('transitions READY -> PLAYING -> PAUSED -> PLAYING', () => {
    const ready = createInitialState({}, () => 0);
    const playing = startGame(ready);
    expect(playing.status).toBe('PLAYING');

    const paused = togglePause(playing);
    expect(paused.status).toBe('PAUSED');

    const resumed = togglePause(paused);
    expect(resumed.status).toBe('PLAYING');
  });
});

describe('stepGame', () => {
  it('moves forward without growing when food is not eaten', () => {
    const base = startGame(createInitialState({}, () => 0));
    const state: GameState = { ...base, food: { x: 0, y: 0 } };
    const next = stepGame(state, () => 0);

    expect(next.snake).toEqual([
      { x: 13, y: 12 },
      { x: 12, y: 12 },
      { x: 11, y: 12 },
    ]);
    expect(next.score).toBe(0);
    expect(next.status).toBe('PLAYING');
  });

  it('grows snake, increments score, and speeds up when eating food', () => {
    const base = startGame(createInitialState({}, () => 0));
    const state: GameState = { ...base, food: { x: 13, y: 12 } };
    const next = stepGame(state, () => 0);

    expect(next.snake).toHaveLength(4);
    expect(next.snake[0]).toEqual({ x: 13, y: 12 });
    expect(next.score).toBe(1);
    expect(next.tickIntervalMs).toBe(
      DIFFICULTY_PRESETS.normal.baseIntervalMs - DIFFICULTY_PRESETS.normal.stepMs,
    );
  });

  it('ends the game on wall collision when wrapWalls is false', () => {
    const base = startGame(createInitialState({ gridSize: 5, wrapWalls: false }, () => 0));
    const state: GameState = {
      ...base,
      snake: [
        { x: 4, y: 2 },
        { x: 3, y: 2 },
        { x: 2, y: 2 },
      ],
      direction: 'RIGHT',
    };
    const next = stepGame(state, () => 0);
    expect(next.status).toBe('GAME_OVER');
  });

  it('wraps around edges when wrapWalls is true', () => {
    const base = startGame(createInitialState({ gridSize: 5, wrapWalls: true }, () => 0));
    const state: GameState = {
      ...base,
      snake: [
        { x: 4, y: 2 },
        { x: 3, y: 2 },
        { x: 2, y: 2 },
      ],
      direction: 'RIGHT',
      food: { x: 0, y: 0 },
    };
    const next = stepGame(state, () => 0);
    expect(next.status).toBe('PLAYING');
    expect(next.snake[0]).toEqual({ x: 0, y: 2 });
  });

  it('detects self-collision and allows moving into vacating tail cell', () => {
    const base = startGame(createInitialState({ gridSize: 6 }, () => 0));

    // Moving into vacating tail cell (not eating) should succeed
    const safeState: GameState = {
      ...base,
      snake: [
        { x: 2, y: 1 },
        { x: 3, y: 1 },
        { x: 3, y: 2 },
        { x: 2, y: 2 },
      ],
      direction: 'DOWN',
      food: { x: 0, y: 0 },
    };
    const safeNext = stepGame(safeState, () => 0);
    expect(safeNext.status).toBe('PLAYING');

    // Moving into middle body segment should trigger GAME_OVER
    const crashState: GameState = {
      ...base,
      snake: [
        { x: 2, y: 1 },
        { x: 3, y: 1 },
        { x: 3, y: 2 },
        { x: 2, y: 2 },
        { x: 1, y: 2 },
      ],
      direction: 'DOWN',
      food: { x: 0, y: 0 },
    };
    const crashNext = stepGame(crashState, () => 0);
    expect(crashNext.status).toBe('GAME_OVER');
  });

  it('marks status as WON when eating the last food fills the board', () => {
    const base = startGame(createInitialState({ gridSize: 2 }, () => 0));
    const state: GameState = {
      ...base,
      snake: [
        { x: 0, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
      ],
      direction: 'RIGHT',
      food: { x: 1, y: 0 },
    };
    const next = stepGame(state, () => 0);
    expect(next.status).toBe('WON');
    expect(next.food).toBeNull();
  });
});

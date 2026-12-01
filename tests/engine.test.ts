import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRID_SIZE,
  DIFFICULTY_PRESETS,
  SNAKE_PALETTE,
  SPECIAL_FOOD_INTERVAL_TICKS,
  SPECIAL_FOOD_SPECS,
  addPlayer,
  computeMatchRankings,
  createInitialState,
  createMultiplayerState,
  enqueueDirection,
  enqueuePlayerDirection,
  isOppositeDirection,
  pointsEqual,
  spawnFoodItem,
  startGame,
  startMultiplayerGame,
  stepGame,
  stepMultiplayerGame,
  togglePause,
} from '../src/engine';
import { recordSoloScore } from '../src/rankings';
import type { GameState, MultiplayerState, Point, SoloRankEntry } from '../src/types';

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

describe('spawnFoodItem', () => {
  it('spawns regular and timed special food on unoccupied cells', () => {
    const snake: Point[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ];
    const regular = spawnFoodItem(3, snake, 'regular', 0, () => 0);
    expect(regular).toMatchObject({ x: 2, y: 0, kind: 'regular', points: 1, growth: 1, expiresAtTick: null });

    const golden = spawnFoodItem(3, snake, 'golden', 10, () => 0);
    expect(golden).toMatchObject({
      x: 2,
      y: 0,
      kind: 'golden',
      points: SPECIAL_FOOD_SPECS.golden.points,
      growth: SPECIAL_FOOD_SPECS.golden.growth,
      expiresAtTick: 10 + SPECIAL_FOOD_SPECS.golden.ttlTicks,
    });
  });

  it('returns null when the board is completely full', () => {
    const snake: Point[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
    ];
    expect(spawnFoodItem(2, snake, 'regular', 0, () => 0)).toBeNull();
  });
});

describe('createInitialState (30x30 default)', () => {
  it('defaults to a 30x30 grid with a 3-segment snake and READY status', () => {
    const state = createInitialState({}, () => 0);
    expect(state.config.gridSize).toBe(DEFAULT_GRID_SIZE);
    expect(state.config.gridSize).toBe(30);
    expect(state.snake).toHaveLength(3);
    expect(state.snake[0]).toEqual({ x: 15, y: 15 });
    expect(state.direction).toBe('RIGHT');
    expect(state.score).toBe(0);
    expect(state.status).toBe('READY');
    expect(state.tickIntervalMs).toBe(DIFFICULTY_PRESETS.normal.baseIntervalMs);
    expect(state.food).not.toBeNull();
  });
});

describe('enqueueDirection & lifecycle', () => {
  it('buffers up to 2 valid turns and rejects 180-degree reversals', () => {
    let state = startGame(createInitialState({}, () => 0));
    state = enqueueDirection(state, 'LEFT');
    expect(state.directionQueue).toEqual([]);

    state = enqueueDirection(state, 'UP');
    state = enqueueDirection(state, 'LEFT');
    expect(state.directionQueue).toEqual(['UP', 'LEFT']);

    state = enqueueDirection(state, 'DOWN');
    expect(state.directionQueue).toEqual(['UP', 'LEFT']);
  });

  it('toggles pause and resume cleanly', () => {
    const playing = startGame(createInitialState({}, () => 0));
    expect(togglePause(playing).status).toBe('PAUSED');
    expect(togglePause(togglePause(playing)).status).toBe('PLAYING');
  });
});

describe('stepGame (solo, special foods, expiration, collisions)', () => {
  it('grants bigger score and multi-segment growth for special food and expires uncollected special food', () => {
    const base = startGame(createInitialState({}, () => 0));
    const state: GameState = {
      ...base,
      food: { x: 0, y: 0, kind: 'regular', points: 1, growth: 1, expiresAtTick: null, spawnedAtTick: 0 },
      specialFood: {
        x: 16,
        y: 15,
        kind: 'hyper',
        points: 5,
        growth: 3,
        expiresAtTick: 10,
        spawnedAtTick: 0,
      },
    };

    const tick1 = stepGame(state, () => 0);
    expect(tick1.score).toBe(5);
    expect(tick1.snake).toHaveLength(4);
    expect(tick1.pendingGrowth).toBe(2);

    const tick2 = stepGame(tick1, () => 0);
    expect(tick2.snake).toHaveLength(5);
    expect(tick2.pendingGrowth).toBe(1);

    // Special food expires once tick reaches expiresAtTick
    const expiringState: GameState = {
      ...base,
      tick: 9,
      food: { x: 0, y: 0, kind: 'regular', points: 1, growth: 1, expiresAtTick: null, spawnedAtTick: 0 },
      specialFood: {
        x: 20,
        y: 20,
        kind: 'golden',
        points: 3,
        growth: 2,
        expiresAtTick: 10,
        spawnedAtTick: 0,
      },
    };
    const afterExpiry = stepGame(expiringState, () => 0);
    expect(afterExpiry.specialFood).toBeNull();
  });

  it('spawns a special food periodically when none is active', () => {
    const base = startGame(createInitialState({}, () => 0));
    const state: GameState = {
      ...base,
      tick: SPECIAL_FOOD_INTERVAL_TICKS - 1,
      food: { x: 0, y: 0, kind: 'regular', points: 1, growth: 1, expiresAtTick: null, spawnedAtTick: 0 },
      specialFood: null,
    };
    const next = stepGame(state, () => 0);
    expect(next.specialFood).not.toBeNull();
  });
});

describe('multiplayer engine (colors, collisions, food drop, match rankings)', () => {
  it('assigns distinct colors from the requested palette (Emerald, Gold, Silver, Platinum, Cyan, Red)', () => {
    let mp = createMultiplayerState();
    for (let i = 0; i < 6; i += 1) {
      mp = addPlayer(mp, `p${i}`, `Player ${i}`, () => 0);
    }

    const assignedNames = mp.playerOrder.map((id) => mp.players[id].color.name);
    expect(assignedNames).toEqual(['Emerald', 'Gold', 'Silver', 'Platinum', 'Cyan', 'Red']);
    expect(SNAKE_PALETTE.length).toBeGreaterThanOrEqual(6);
  });

  it('kills a snake that hits another snake body and drops food along its body', () => {
    let mp = createMultiplayerState({ gridSize: 10 });
    mp = addPlayer(mp, 'p1', 'Alice', () => 0);
    mp = addPlayer(mp, 'p2', 'Bob', () => 0);
    mp = startMultiplayerGame(mp);

    const custom: MultiplayerState = {
      ...mp,
      foods: [{ x: 0, y: 0, kind: 'regular', points: 1, growth: 1, expiresAtTick: null, spawnedAtTick: 0 }],
      players: {
        p1: {
          ...mp.players.p1,
          body: [
            { x: 4, y: 5 },
            { x: 3, y: 5 },
            { x: 2, y: 5 },
          ],
          direction: 'RIGHT',
        },
        p2: {
          ...mp.players.p2,
          body: [
            { x: 5, y: 4 },
            { x: 5, y: 5 },
            { x: 5, y: 6 },
          ],
          direction: 'UP',
        },
      },
    };

    const stepped = stepMultiplayerGame(custom, () => 0);
    expect(stepped.players.p1.alive).toBe(false);
    expect(stepped.players.p2.alive).toBe(true);
    expect(stepped.status).toBe('WON');
    expect(stepped.winnerId).toBe('p2');

    // p1's body segments (4,5), (3,5), (2,5) should now exist as food
    const foodCoords = stepped.foods.map((f) => `${f.x},${f.y}`);
    expect(foodCoords).toContain('4,5');
    expect(foodCoords).toContain('3,5');
    expect(foodCoords).toContain('2,5');
  });

  it('supports player direction queueing and computes match rankings accurately', () => {
    let mp = createMultiplayerState({ gridSize: 15 });
    mp = addPlayer(mp, 'p1', 'Alice', () => 0);
    mp = addPlayer(mp, 'p2', 'Bob', () => 0);
    mp = startMultiplayerGame(mp);
    mp = enqueuePlayerDirection(mp, 'p1', 'DOWN');
    expect(mp.players.p1.directionQueue).toEqual(['DOWN']);

    const rankedState: MultiplayerState = {
      ...mp,
      players: {
        p1: { ...mp.players.p1, alive: false, score: 12, eliminatedAtTick: 20 },
        p2: { ...mp.players.p2, alive: true, score: 8, eliminatedAtTick: null },
      },
    };

    const rankings = computeMatchRankings(rankedState);
    expect(rankings[0].playerId).toBe('p2');
    expect(rankings[0].rank).toBe(1);
    expect(rankings[1].playerId).toBe('p1');
    expect(rankings[1].rank).toBe(2);
  });
});

describe('recordSoloScore (Top 10 all-time rankings)', () => {
  it('sorts scores descending and caps leaderboard at top 10', () => {
    let board: SoloRankEntry[] = [];
    for (let i = 1; i <= 12; i += 1) {
      board = recordSoloScore(board, {
        id: `run-${i}`,
        name: `Player ${i}`,
        score: i * 10,
        difficulty: 'normal',
        dateIso: `2026-12-01T10:${String(i).padStart(2, '0')}:00.000Z`,
      });
    }

    expect(board).toHaveLength(10);
    expect(board[0].score).toBe(120);
    expect(board[9].score).toBe(30);
  });
});

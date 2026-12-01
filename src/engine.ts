import type { Difficulty, Direction, GameConfig, GameState, Point } from './types';

export const DEFAULT_GRID_SIZE = 25;
export const MAX_DIRECTION_QUEUE = 2;

export interface DifficultyPreset {
  readonly baseIntervalMs: number;
  readonly minIntervalMs: number;
  readonly stepMs: number;
}

export const DIFFICULTY_PRESETS: Record<Difficulty, DifficultyPreset> = {
  easy: { baseIntervalMs: 160, minIntervalMs: 85, stepMs: 3 },
  normal: { baseIntervalMs: 120, minIntervalMs: 65, stepMs: 3 },
  hard: { baseIntervalMs: 85, minIntervalMs: 48, stepMs: 2 },
};

const DIRECTION_VECTORS: Record<Direction, Point> = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 },
};

const OPPOSITE_DIRECTIONS: Record<Direction, Direction> = {
  UP: 'DOWN',
  DOWN: 'UP',
  LEFT: 'RIGHT',
  RIGHT: 'LEFT',
};

/** Checks whether two directions are 180-degree opposites. */
export function isOppositeDirection(a: Direction, b: Direction): boolean {
  return OPPOSITE_DIRECTIONS[a] === b;
}

/** Checks whether two grid points share the same coordinates. */
export function pointsEqual(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

/** Spawns food on a uniformly random unoccupied cell, or null if the board is full. */
export function spawnFood(
  gridSize: number,
  snake: readonly Point[],
  rng: () => number = Math.random,
): Point | null {
  const occupied = new Set(snake.map((segment) => `${segment.x},${segment.y}`));
  const available: Point[] = [];

  for (let y = 0; y < gridSize; y += 1) {
    for (let x = 0; x < gridSize; x += 1) {
      if (!occupied.has(`${x},${y}`)) {
        available.push({ x, y });
      }
    }
  }

  if (available.length === 0) {
    return null;
  }

  const index = Math.min(available.length - 1, Math.floor(rng() * available.length));
  return available[index];
}

/** Creates a fresh initial GameState centered on the configured grid (default 25x25). */
export function createInitialState(
  configOverrides: Partial<GameConfig> = {},
  rng: () => number = Math.random,
): GameState {
  const config: GameConfig = {
    gridSize: configOverrides.gridSize ?? DEFAULT_GRID_SIZE,
    difficulty: configOverrides.difficulty ?? 'normal',
    wrapWalls: configOverrides.wrapWalls ?? false,
  };

  const centerY = Math.floor(config.gridSize / 2);
  const centerX = Math.floor(config.gridSize / 2);
  const snake: Point[] = [
    { x: centerX, y: centerY },
    { x: centerX - 1, y: centerY },
    { x: centerX - 2, y: centerY },
  ];

  const preset = DIFFICULTY_PRESETS[config.difficulty];

  return {
    config,
    snake,
    direction: 'RIGHT',
    directionQueue: [],
    food: spawnFood(config.gridSize, snake, rng),
    score: 0,
    status: 'READY',
    tickIntervalMs: preset.baseIntervalMs,
  };
}

/** Queues up to 2 directional inputs, rejecting duplicates and 180-degree reversals. */
export function enqueueDirection(state: GameState, nextDirection: Direction): GameState {
  if (state.status !== 'PLAYING' && state.status !== 'READY') {
    return state;
  }

  if (state.directionQueue.length >= MAX_DIRECTION_QUEUE) {
    return state;
  }

  const referenceDirection =
    state.directionQueue.length > 0
      ? state.directionQueue[state.directionQueue.length - 1]
      : state.direction;

  if (nextDirection === referenceDirection || isOppositeDirection(referenceDirection, nextDirection)) {
    return state;
  }

  return {
    ...state,
    directionQueue: [...state.directionQueue, nextDirection],
  };
}

/** Transitions READY state to PLAYING. */
export function startGame(state: GameState): GameState {
  if (state.status !== 'READY') {
    return state;
  }
  return { ...state, status: 'PLAYING' };
}

/** Toggles between PLAYING and PAUSED states. */
export function togglePause(state: GameState): GameState {
  if (state.status === 'PLAYING') {
    return { ...state, status: 'PAUSED' };
  }
  if (state.status === 'PAUSED') {
    return { ...state, status: 'PLAYING' };
  }
  return state;
}

/** Advances the game state by a single fixed-timestep tick. */
export function stepGame(state: GameState, rng: () => number = Math.random): GameState {
  if (state.status !== 'PLAYING') {
    return state;
  }

  const [queuedDir, ...remainingQueue] = state.directionQueue;
  const activeDirection = queuedDir ?? state.direction;
  const delta = DIRECTION_VECTORS[activeDirection];
  const { gridSize, wrapWalls, difficulty } = state.config;

  let nextX = state.snake[0].x + delta.x;
  let nextY = state.snake[0].y + delta.y;

  if (wrapWalls) {
    nextX = (nextX + gridSize) % gridSize;
    nextY = (nextY + gridSize) % gridSize;
  } else if (nextX < 0 || nextX >= gridSize || nextY < 0 || nextY >= gridSize) {
    return {
      ...state,
      direction: activeDirection,
      directionQueue: remainingQueue,
      status: 'GAME_OVER',
    };
  }

  const nextHead: Point = { x: nextX, y: nextY };
  const willEat = state.food !== null && pointsEqual(nextHead, state.food);

  // When not eating, the tail vacates its cell on this tick, so moving onto it is valid.
  const bodyToCheck = willEat ? state.snake : state.snake.slice(0, -1);
  if (bodyToCheck.some((segment) => pointsEqual(segment, nextHead))) {
    return {
      ...state,
      direction: activeDirection,
      directionQueue: remainingQueue,
      status: 'GAME_OVER',
    };
  }

  const nextSnake = willEat
    ? [nextHead, ...state.snake]
    : [nextHead, ...state.snake.slice(0, -1)];

  if (!willEat) {
    return {
      ...state,
      snake: nextSnake,
      direction: activeDirection,
      directionQueue: remainingQueue,
    };
  }

  const nextFood = spawnFood(gridSize, nextSnake, rng);
  const nextScore = state.score + 1;
  const preset = DIFFICULTY_PRESETS[difficulty];
  const nextInterval = Math.max(
    preset.minIntervalMs,
    preset.baseIntervalMs - nextScore * preset.stepMs,
  );

  return {
    ...state,
    snake: nextSnake,
    direction: activeDirection,
    directionQueue: remainingQueue,
    food: nextFood,
    score: nextScore,
    status: nextFood === null ? 'WON' : 'PLAYING',
    tickIntervalMs: nextInterval,
  };
}

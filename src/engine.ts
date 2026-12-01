import type {
  Difficulty,
  Direction,
  FoodItem,
  FoodKind,
  GameConfig,
  GameState,
  GameStatus,
  MatchRankEntry,
  MultiplayerState,
  Point,
  SnakeColor,
  SnakePlayer,
} from './types';

export const DEFAULT_GRID_SIZE = 30;
export const MAX_DIRECTION_QUEUE = 2;
export const SPECIAL_FOOD_INTERVAL_TICKS = 35;

export const SPECIAL_FOOD_SPECS: Record<
  Exclude<FoodKind, 'regular'>,
  { readonly points: number; readonly growth: number; readonly ttlTicks: number }
> = {
  golden: { points: 3, growth: 2, ttlTicks: 65 },
  hyper: { points: 5, growth: 3, ttlTicks: 50 },
};

export const SNAKE_PALETTE: readonly SnakeColor[] = [
  { name: 'Emerald', head: '#4ade80', hue: 142, saturation: 72 },
  { name: 'Gold', head: '#facc15', hue: 46, saturation: 92 },
  { name: 'Silver', head: '#cbd5e1', hue: 215, saturation: 18 },
  { name: 'Platinum', head: '#f1f5f9', hue: 210, saturation: 28 },
  { name: 'Cyan', head: '#22d3ee', hue: 188, saturation: 86 },
  { name: 'Red', head: '#f87171', hue: 0, saturation: 84 },
  { name: 'Violet', head: '#c084fc', hue: 271, saturation: 81 },
  { name: 'Coral', head: '#fb7185', hue: 350, saturation: 89 },
];

export interface DifficultyPreset {
  readonly baseIntervalMs: number;
  readonly minIntervalMs: number;
  readonly stepMs: number;
}

export const DIFFICULTY_PRESETS: Record<Difficulty, DifficultyPreset> = {
  easy: { baseIntervalMs: 155, minIntervalMs: 85, stepMs: 2 },
  normal: { baseIntervalMs: 115, minIntervalMs: 62, stepMs: 2 },
  hard: { baseIntervalMs: 82, minIntervalMs: 45, stepMs: 2 },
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

function pointKey(p: Point): string {
  return `${p.x},${p.y}`;
}

/** Spawns a food item on a uniformly random unoccupied cell, or null if the board is full. */
export function spawnFoodItem(
  gridSize: number,
  occupiedPoints: readonly Point[],
  kind: FoodKind = 'regular',
  currentTick = 0,
  rng: () => number = Math.random,
): FoodItem | null {
  const occupied = new Set(occupiedPoints.map(pointKey));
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
  const pos = available[index];

  if (kind === 'regular') {
    return {
      x: pos.x,
      y: pos.y,
      kind: 'regular',
      points: 1,
      growth: 1,
      expiresAtTick: null,
      spawnedAtTick: currentTick,
    };
  }

  const spec = SPECIAL_FOOD_SPECS[kind];
  return {
    x: pos.x,
    y: pos.y,
    kind,
    points: spec.points,
    growth: spec.growth,
    expiresAtTick: currentTick + spec.ttlTicks,
    spawnedAtTick: currentTick,
  };
}

/** Picks a timed special food kind ('golden' or 'hyper') using rng. */
export function pickSpecialFoodKind(rng: () => number = Math.random): 'golden' | 'hyper' {
  return rng() < 0.7 ? 'golden' : 'hyper';
}

/** Creates a fresh initial solo GameState centered on the configured grid (default 30x30). */
export function createInitialState(
  configOverrides: Partial<GameConfig> = {},
  rng: () => number = Math.random,
): GameState {
  const config: GameConfig = {
    gridSize: configOverrides.gridSize ?? DEFAULT_GRID_SIZE,
    difficulty: configOverrides.difficulty ?? 'normal',
    wrapWalls: configOverrides.wrapWalls ?? false,
  };

  const center = Math.floor(config.gridSize / 2);
  const snake: Point[] = [
    { x: center, y: center },
    { x: center - 1, y: center },
    { x: center - 2, y: center },
  ];

  const preset = DIFFICULTY_PRESETS[config.difficulty];

  return {
    config,
    snake,
    direction: 'RIGHT',
    directionQueue: [],
    food: spawnFoodItem(config.gridSize, snake, 'regular', 0, rng),
    specialFood: null,
    tick: 0,
    score: 0,
    pendingGrowth: 0,
    status: 'READY',
    tickIntervalMs: preset.baseIntervalMs,
  };
}

function appendDirection(
  currentDir: Direction,
  queue: readonly Direction[],
  nextDir: Direction,
): readonly Direction[] {
  if (queue.length >= MAX_DIRECTION_QUEUE) {
    return queue;
  }

  const refDir = queue.length > 0 ? queue[queue.length - 1] : currentDir;
  if (nextDir === refDir || isOppositeDirection(refDir, nextDir)) {
    return queue;
  }

  return [...queue, nextDir];
}

/** Queues up to 2 directional inputs for solo mode, rejecting duplicates and 180-degree reversals. */
export function enqueueDirection(state: GameState, nextDirection: Direction): GameState {
  if (state.status !== 'PLAYING' && state.status !== 'READY') {
    return state;
  }

  const nextQueue = appendDirection(state.direction, state.directionQueue, nextDirection);
  if (nextQueue === state.directionQueue) {
    return state;
  }

  return {
    ...state,
    directionQueue: nextQueue,
  };
}

/** Transitions solo READY state to PLAYING. */
export function startGame(state: GameState): GameState {
  if (state.status !== 'READY') {
    return state;
  }
  return { ...state, status: 'PLAYING' };
}

/** Toggles solo state between PLAYING and PAUSED. */
export function togglePause(state: GameState): GameState {
  if (state.status === 'PLAYING') {
    return { ...state, status: 'PAUSED' };
  }
  if (state.status === 'PAUSED') {
    return { ...state, status: 'PLAYING' };
  }
  return state;
}

/** Advances the solo game state by a single fixed-timestep tick. */
export function stepGame(state: GameState, rng: () => number = Math.random): GameState {
  if (state.status !== 'PLAYING') {
    return state;
  }

  const nextTick = state.tick + 1;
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
      tick: nextTick,
      direction: activeDirection,
      directionQueue: remainingQueue,
      status: 'GAME_OVER',
    };
  }

  const nextHead: Point = { x: nextX, y: nextY };
  const activeSpecial =
    state.specialFood &&
    (state.specialFood.expiresAtTick === null || nextTick < state.specialFood.expiresAtTick)
      ? state.specialFood
      : null;

  const ateRegular = state.food !== null && pointsEqual(nextHead, state.food);
  const ateSpecial = activeSpecial !== null && pointsEqual(nextHead, activeSpecial);
  const eatenFood = ateRegular ? state.food : ateSpecial ? activeSpecial : null;

  const willGrow = state.pendingGrowth > 0 || eatenFood !== null;
  const bodyToCheck = willGrow ? state.snake : state.snake.slice(0, -1);

  if (bodyToCheck.some((segment) => pointsEqual(segment, nextHead))) {
    return {
      ...state,
      tick: nextTick,
      direction: activeDirection,
      directionQueue: remainingQueue,
      status: 'GAME_OVER',
    };
  }

  const nextSnake = willGrow
    ? [nextHead, ...state.snake]
    : [nextHead, ...state.snake.slice(0, -1)];

  const totalGrowth = state.pendingGrowth + (eatenFood ? eatenFood.growth : 0);
  const nextPendingGrowth = Math.max(0, totalGrowth - (willGrow ? 1 : 0));
  const nextScore = state.score + (eatenFood ? eatenFood.points : 0);

  let nextFood = ateRegular ? null : state.food;
  let nextSpecialFood = ateSpecial ? null : activeSpecial;

  const occupiedForSpawn: Point[] = [...nextSnake];
  if (nextFood) occupiedForSpawn.push(nextFood);
  if (nextSpecialFood) occupiedForSpawn.push(nextSpecialFood);

  if (nextFood === null) {
    nextFood = spawnFoodItem(gridSize, occupiedForSpawn, 'regular', nextTick, rng);
    if (nextFood) occupiedForSpawn.push(nextFood);
  }

  if (
    nextSpecialFood === null &&
    nextTick > 0 &&
    nextTick % SPECIAL_FOOD_INTERVAL_TICKS === 0
  ) {
    nextSpecialFood = spawnFoodItem(
      gridSize,
      occupiedForSpawn,
      pickSpecialFoodKind(rng),
      nextTick,
      rng,
    );
  }

  const preset = DIFFICULTY_PRESETS[difficulty];
  const nextInterval = Math.max(
    preset.minIntervalMs,
    preset.baseIntervalMs - nextScore * preset.stepMs,
  );

  const boardFull = nextFood === null && nextSnake.length >= gridSize * gridSize;

  return {
    ...state,
    snake: nextSnake,
    direction: activeDirection,
    directionQueue: remainingQueue,
    food: nextFood,
    specialFood: nextSpecialFood,
    tick: nextTick,
    score: nextScore,
    pendingGrowth: nextPendingGrowth,
    status: boardFull ? 'WON' : 'PLAYING',
    tickIntervalMs: nextInterval,
  };
}

/** Creates an empty multiplayer arena state on a 30x30 grid. */
export function createMultiplayerState(
  configOverrides: Partial<GameConfig> = {},
): MultiplayerState {
  const config: GameConfig = {
    gridSize: configOverrides.gridSize ?? DEFAULT_GRID_SIZE,
    difficulty: configOverrides.difficulty ?? 'normal',
    wrapWalls: configOverrides.wrapWalls ?? false,
  };

  return {
    config,
    players: {},
    playerOrder: [],
    foods: [],
    tick: 0,
    status: 'READY',
    tickIntervalMs: DIFFICULTY_PRESETS[config.difficulty].baseIntervalMs,
    winnerId: null,
  };
}

interface SpawnAnchor {
  readonly head: Point;
  readonly direction: Direction;
}

function getSpawnAnchors(gridSize: number): readonly SpawnAnchor[] {
  const near = Math.max(4, Math.floor(gridSize * 0.2));
  const far = gridSize - 1 - near;
  const mid = Math.floor(gridSize / 2);

  return [
    { head: { x: near, y: near }, direction: 'RIGHT' },
    { head: { x: far, y: far }, direction: 'LEFT' },
    { head: { x: far, y: near }, direction: 'DOWN' },
    { head: { x: near, y: far }, direction: 'UP' },
    { head: { x: mid, y: near }, direction: 'DOWN' },
    { head: { x: mid, y: far }, direction: 'UP' },
    { head: { x: near, y: mid }, direction: 'RIGHT' },
    { head: { x: far, y: mid }, direction: 'LEFT' },
  ];
}

function buildBodyFromAnchor(anchor: SpawnAnchor): Point[] {
  const vec = DIRECTION_VECTORS[anchor.direction];
  return [
    anchor.head,
    { x: anchor.head.x - vec.x, y: anchor.head.y - vec.y },
    { x: anchor.head.x - vec.x * 2, y: anchor.head.y - vec.y * 2 },
  ];
}

/** Adds a player with a unique snake colour and spawns initial food if needed. */
export function addPlayer(
  state: MultiplayerState,
  id: string,
  name: string,
  rng: () => number = Math.random,
): MultiplayerState {
  if (state.players[id]) {
    return state;
  }

  const usedColorNames = new Set(
    Object.values(state.players).map((player) => player.color.name),
  );
  const color =
    SNAKE_PALETTE.find((c) => !usedColorNames.has(c.name)) ??
    SNAKE_PALETTE[state.playerOrder.length % SNAKE_PALETTE.length];

  const occupied = new Set<string>();
  for (const player of Object.values(state.players)) {
    for (const seg of player.body) {
      occupied.add(pointKey(seg));
    }
  }

  const anchors = getSpawnAnchors(state.config.gridSize);
  let chosenAnchor = anchors[state.playerOrder.length % anchors.length];

  for (let i = 0; i < anchors.length; i += 1) {
    const candidate = anchors[(state.playerOrder.length + i) % anchors.length];
    const body = buildBodyFromAnchor(candidate);
    if (body.every((seg) => !occupied.has(pointKey(seg)))) {
      chosenAnchor = candidate;
      break;
    }
  }

  const player: SnakePlayer = {
    id,
    name: name.trim() || `Player ${state.playerOrder.length + 1}`,
    color,
    body: buildBodyFromAnchor(chosenAnchor),
    direction: chosenAnchor.direction,
    directionQueue: [],
    pendingGrowth: 0,
    score: 0,
    alive: true,
    eliminatedAtTick: null,
  };

  const nextPlayers = { ...state.players, [id]: player };
  const nextOrder = [...state.playerOrder, id];

  let nextFoods = [...state.foods];
  if (nextFoods.length === 0) {
    const occupiedPoints = Object.values(nextPlayers).flatMap((p) => p.body);
    const firstFood = spawnFoodItem(
      state.config.gridSize,
      occupiedPoints,
      'regular',
      state.tick,
      rng,
    );
    if (firstFood) {
      nextFoods = [firstFood];
    }
  }

  return {
    ...state,
    players: nextPlayers,
    playerOrder: nextOrder,
    foods: nextFoods,
  };
}

/** Removes a player from the multiplayer arena. */
export function removePlayer(state: MultiplayerState, id: string): MultiplayerState {
  if (!state.players[id]) {
    return state;
  }

  const nextPlayers = { ...state.players };
  delete nextPlayers[id];

  return {
    ...state,
    players: nextPlayers,
    playerOrder: state.playerOrder.filter((pid) => pid !== id),
  };
}

/** Buffers a directional turn for a specific player in multiplayer mode. */
export function enqueuePlayerDirection(
  state: MultiplayerState,
  playerId: string,
  nextDirection: Direction,
): MultiplayerState {
  if (state.status !== 'PLAYING' && state.status !== 'READY') {
    return state;
  }

  const player = state.players[playerId];
  if (!player || !player.alive) {
    return state;
  }

  const nextQueue = appendDirection(player.direction, player.directionQueue, nextDirection);
  if (nextQueue === player.directionQueue) {
    return state;
  }

  return {
    ...state,
    players: {
      ...state.players,
      [playerId]: {
        ...player,
        directionQueue: nextQueue,
      },
    },
  };
}

/** Starts a multiplayer match from READY state. */
export function startMultiplayerGame(state: MultiplayerState): MultiplayerState {
  if (state.status !== 'READY') {
    return state;
  }
  return { ...state, status: 'PLAYING' };
}

/** Toggles pause in multiplayer mode. */
export function toggleMultiplayerPause(state: MultiplayerState): MultiplayerState {
  if (state.status === 'PLAYING') {
    return { ...state, status: 'PAUSED' };
  }
  if (state.status === 'PAUSED') {
    return { ...state, status: 'PLAYING' };
  }
  return state;
}

/** Ranks all players in the current match by survival, score, and survival duration. */
export function computeMatchRankings(state: MultiplayerState): MatchRankEntry[] {
  const orderedPlayers = state.playerOrder
    .map((id) => state.players[id])
    .filter((p): p is SnakePlayer => Boolean(p));

  const sorted = [...orderedPlayers].sort((a, b) => {
    if (a.alive !== b.alive) {
      return a.alive ? -1 : 1;
    }
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    const aElim = a.eliminatedAtTick ?? Number.MAX_SAFE_INTEGER;
    const bElim = b.eliminatedAtTick ?? Number.MAX_SAFE_INTEGER;
    if (bElim !== aElim) {
      return bElim - aElim;
    }
    return state.playerOrder.indexOf(a.id) - state.playerOrder.indexOf(b.id);
  });

  return sorted.map((player, index) => ({
    rank: index + 1,
    playerId: player.id,
    name: player.name,
    color: player.color,
    score: player.score,
    alive: player.alive,
    eliminatedAtTick: player.eliminatedAtTick,
  }));
}

/** Advances the multiplayer match by one tick, handling collisions and food drops on death. */
export function stepMultiplayerGame(
  state: MultiplayerState,
  rng: () => number = Math.random,
): MultiplayerState {
  if (state.status !== 'PLAYING') {
    return state;
  }

  const nextTick = state.tick + 1;
  const { gridSize, wrapWalls } = state.config;

  // Expire timed special foods first.
  const activeFoods = state.foods.filter(
    (food) => food.expiresAtTick === null || nextTick < food.expiresAtTick,
  );
  const foodByKey = new Map<string, FoodItem>();
  for (const food of activeFoods) {
    foodByKey.set(pointKey(food), food);
  }

  interface PendingMove {
    readonly player: SnakePlayer;
    readonly activeDir: Direction;
    readonly remainingQueue: readonly Direction[];
    readonly nextHead: Point;
    readonly outOfBounds: boolean;
    readonly eatenFood: FoodItem | null;
    readonly willGrow: boolean;
  }

  const pendingMoves = new Map<string, PendingMove>();
  const headCounts = new Map<string, number>();

  for (const id of state.playerOrder) {
    const player = state.players[id];
    if (!player || !player.alive) continue;

    const [queuedDir, ...remainingQueue] = player.directionQueue;
    const activeDir = queuedDir ?? player.direction;
    const delta = DIRECTION_VECTORS[activeDir];

    let nextX = player.body[0].x + delta.x;
    let nextY = player.body[0].y + delta.y;
    let outOfBounds = false;

    if (wrapWalls) {
      nextX = (nextX + gridSize) % gridSize;
      nextY = (nextY + gridSize) % gridSize;
    } else if (nextX < 0 || nextX >= gridSize || nextY < 0 || nextY >= gridSize) {
      outOfBounds = true;
    }

    const nextHead: Point = { x: nextX, y: nextY };
    const eatenFood = outOfBounds ? null : foodByKey.get(pointKey(nextHead)) ?? null;
    const willGrow = player.pendingGrowth > 0 || eatenFood !== null;

    if (!outOfBounds) {
      const hKey = pointKey(nextHead);
      headCounts.set(hKey, (headCounts.get(hKey) ?? 0) + 1);
    }

    pendingMoves.set(id, {
      player,
      activeDir,
      remainingQueue,
      nextHead,
      outOfBounds,
      eatenFood,
      willGrow,
    });
  }

  // Evaluate collisions against walls, heads, own body, and every other snake's body.
  const nextPlayers: Record<string, SnakePlayer> = { ...state.players };
  const consumedFoodKeys = new Set<string>();
  const droppedFoods: FoodItem[] = [];

  for (const [id, move] of pendingMoves.entries()) {
    let died = move.outOfBounds;

    if (!died && (headCounts.get(pointKey(move.nextHead)) ?? 0) > 1) {
      died = true;
    }

    if (!died) {
      for (const otherId of state.playerOrder) {
        const other = state.players[otherId];
        if (!other || !other.alive) continue;

        const otherMove = pendingMoves.get(otherId);
        const otherWillGrow = otherMove?.willGrow ?? false;
        const segmentsToCheck = otherWillGrow ? other.body : other.body.slice(0, -1);

        if (segmentsToCheck.some((seg) => pointsEqual(seg, move.nextHead))) {
          died = true;
          break;
        }
      }
    }

    if (died) {
      nextPlayers[id] = {
        ...move.player,
        direction: move.activeDir,
        directionQueue: move.remainingQueue,
        alive: false,
        eliminatedAtTick: nextTick,
      };

      // Drop food along the dead snake's body segments.
      for (const seg of move.player.body) {
        if (seg.x >= 0 && seg.x < gridSize && seg.y >= 0 && seg.y < gridSize) {
          droppedFoods.push({
            x: seg.x,
            y: seg.y,
            kind: 'regular',
            points: 1,
            growth: 1,
            expiresAtTick: null,
            spawnedAtTick: nextTick,
          });
        }
      }
    } else {
      const nextBody = move.willGrow
        ? [move.nextHead, ...move.player.body]
        : [move.nextHead, ...move.player.body.slice(0, -1)];

      const totalGrowth = move.player.pendingGrowth + (move.eatenFood ? move.eatenFood.growth : 0);
      const nextPendingGrowth = Math.max(0, totalGrowth - (move.willGrow ? 1 : 0));

      if (move.eatenFood) {
        consumedFoodKeys.add(pointKey(move.eatenFood));
      }

      nextPlayers[id] = {
        ...move.player,
        body: nextBody,
        direction: move.activeDir,
        directionQueue: move.remainingQueue,
        pendingGrowth: nextPendingGrowth,
        score: move.player.score + (move.eatenFood ? move.eatenFood.points : 0),
      };
    }
  }

  // Merge remaining foods + dropped body foods, excluding surviving snake bodies.
  const survivingOccupied = new Set<string>();
  for (const player of Object.values(nextPlayers)) {
    if (!player.alive) continue;
    for (const seg of player.body) {
      survivingOccupied.add(pointKey(seg));
    }
  }

  const nextFoodMap = new Map<string, FoodItem>();
  for (const food of activeFoods) {
    const k = pointKey(food);
    if (!consumedFoodKeys.has(k) && !survivingOccupied.has(k)) {
      nextFoodMap.set(k, food);
    }
  }

  for (const dropped of droppedFoods) {
    const k = pointKey(dropped);
    if (!survivingOccupied.has(k) && !nextFoodMap.has(k)) {
      nextFoodMap.set(k, dropped);
    }
  }

  // Ensure at least one regular food is present and spawn timed special foods periodically.
  const hasRegular = Array.from(nextFoodMap.values()).some((f) => f.kind === 'regular');
  const hasSpecial = Array.from(nextFoodMap.values()).some((f) => f.kind !== 'regular');

  const occupiedPoints: Point[] = [];
  for (const player of Object.values(nextPlayers)) {
    if (player.alive) occupiedPoints.push(...player.body);
  }
  for (const food of nextFoodMap.values()) {
    occupiedPoints.push(food);
  }

  if (!hasRegular) {
    const spawned = spawnFoodItem(gridSize, occupiedPoints, 'regular', nextTick, rng);
    if (spawned) {
      nextFoodMap.set(pointKey(spawned), spawned);
      occupiedPoints.push(spawned);
    }
  }

  if (!hasSpecial && nextTick % SPECIAL_FOOD_INTERVAL_TICKS === 0) {
    const special = spawnFoodItem(
      gridSize,
      occupiedPoints,
      pickSpecialFoodKind(rng),
      nextTick,
      rng,
    );
    if (special) {
      nextFoodMap.set(pointKey(special), special);
    }
  }

  const alivePlayers = state.playerOrder
    .map((id) => nextPlayers[id])
    .filter((p) => p && p.alive);

  const isMulti = state.playerOrder.length > 1;
  const roundEnded = isMulti ? alivePlayers.length <= 1 : alivePlayers.length === 0;

  let nextStatus: GameStatus = state.status;
  let winnerId: string | null = state.winnerId;

  if (roundEnded) {
    nextStatus = alivePlayers.length === 1 && isMulti ? 'WON' : 'GAME_OVER';
    const interimState: MultiplayerState = {
      ...state,
      players: nextPlayers,
      tick: nextTick,
    };
    const rankings = computeMatchRankings(interimState);
    winnerId = rankings[0]?.playerId ?? null;
  }

  return {
    ...state,
    players: nextPlayers,
    foods: Array.from(nextFoodMap.values()),
    tick: nextTick,
    status: nextStatus,
    winnerId,
  };
}

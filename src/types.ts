export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type GameStatus = 'READY' | 'PLAYING' | 'PAUSED' | 'GAME_OVER' | 'WON';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type GameMode = 'solo' | 'local2p' | 'online';

export type FoodKind = 'regular' | 'golden' | 'hyper';

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface FoodItem extends Point {
  readonly kind: FoodKind;
  readonly points: number;
  readonly growth: number;
  readonly expiresAtTick: number | null;
  readonly spawnedAtTick: number;
}

export interface SnakeColor {
  readonly name: string;
  readonly head: string;
  readonly hue: number;
  readonly saturation: number;
}

export interface GameConfig {
  readonly gridSize: number;
  readonly difficulty: Difficulty;
  readonly wrapWalls: boolean;
}

export interface GameState {
  readonly config: GameConfig;
  readonly snake: readonly Point[];
  readonly direction: Direction;
  readonly directionQueue: readonly Direction[];
  readonly food: FoodItem | null;
  readonly specialFood: FoodItem | null;
  readonly tick: number;
  readonly score: number;
  readonly pendingGrowth: number;
  readonly status: GameStatus;
  readonly tickIntervalMs: number;
}

export interface SnakePlayer {
  readonly id: string;
  readonly name: string;
  readonly color: SnakeColor;
  readonly body: readonly Point[];
  readonly direction: Direction;
  readonly directionQueue: readonly Direction[];
  readonly pendingGrowth: number;
  readonly score: number;
  readonly alive: boolean;
  readonly eliminatedAtTick: number | null;
}

export interface MultiplayerState {
  readonly config: GameConfig;
  readonly players: Readonly<Record<string, SnakePlayer>>;
  readonly playerOrder: readonly string[];
  readonly foods: readonly FoodItem[];
  readonly tick: number;
  readonly status: GameStatus;
  readonly tickIntervalMs: number;
  readonly winnerId: string | null;
}

export interface SoloRankEntry {
  readonly id: string;
  readonly name: string;
  readonly score: number;
  readonly difficulty: Difficulty;
  readonly dateIso: string;
}

export interface MatchRankEntry {
  readonly rank: number;
  readonly playerId: string;
  readonly name: string;
  readonly color: SnakeColor;
  readonly score: number;
  readonly alive: boolean;
  readonly eliminatedAtTick: number | null;
}

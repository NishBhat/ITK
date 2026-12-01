export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type GameStatus = 'READY' | 'PLAYING' | 'PAUSED' | 'GAME_OVER' | 'WON';

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface Point {
  readonly x: number;
  readonly y: number;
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
  readonly food: Point | null;
  readonly score: number;
  readonly status: GameStatus;
  readonly tickIntervalMs: number;
}

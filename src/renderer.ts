import { SNAKE_PALETTE } from './engine';
import type { Direction, FoodItem, GameState, MultiplayerState, Point, SnakeColor } from './types';

const BOARD_BG = '#090e1c';
const GRID_LINE = '#141d35';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fill();
}

function drawGrid(ctx: CanvasRenderingContext2D, gridSize: number): void {
  const { width, height } = ctx.canvas;
  const cellSize = width / gridSize;

  ctx.fillStyle = BOARD_BG;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = GRID_LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < gridSize; i += 1) {
    const pos = Math.round(i * cellSize) + 0.5;
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, height);
    ctx.moveTo(0, pos);
    ctx.lineTo(width, pos);
  }
  ctx.stroke();
}

function drawFoodItem(
  ctx: CanvasRenderingContext2D,
  food: FoodItem,
  cellSize: number,
  currentTick: number,
  nowMs: number,
): void {
  const fx = (food.x + 0.5) * cellSize;
  const fy = (food.y + 0.5) * cellSize;
  const pulse = 1 + Math.sin(nowMs * 0.008) * 0.1;

  if (food.kind === 'regular') {
    const radius = cellSize * 0.34 * pulse;
    ctx.fillStyle = 'rgba(249, 115, 22, 0.3)';
    ctx.beginPath();
    ctx.arc(fx, fy, radius * 1.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(fx, fy, radius, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  const isGolden = food.kind === 'golden';
  const mainColor = isGolden ? '#facc15' : '#e879f9';
  const glowColor = isGolden ? 'rgba(250, 204, 21, 0.38)' : 'rgba(232, 121, 249, 0.42)';
  const radius = cellSize * 0.4 * pulse;

  ctx.fillStyle = glowColor;
  ctx.beginPath();
  ctx.arc(fx, fy, radius * 1.55, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = mainColor;
  ctx.beginPath();
  ctx.arc(fx, fy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Countdown ring showing remaining special-food lifetime
  if (food.expiresAtTick !== null) {
    const totalTicks = Math.max(1, food.expiresAtTick - food.spawnedAtTick);
    const remaining = Math.max(0, food.expiresAtTick - currentTick);
    const ratio = remaining / totalTicks;

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.5, cellSize * 0.1);
    ctx.beginPath();
    ctx.arc(
      fx,
      fy,
      radius * 1.25,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * ratio,
    );
    ctx.stroke();
  }
}

function drawEyes(
  ctx: CanvasRenderingContext2D,
  head: Point,
  cellSize: number,
  direction: Direction,
): void {
  const cx = head.x * cellSize;
  const cy = head.y * cellSize;
  const eyeRadius = Math.max(1.6, cellSize * 0.1);
  const offsetA = cellSize * 0.28;
  const offsetB = cellSize * 0.72;
  const forward = cellSize * 0.72;
  const back = cellSize * 0.28;

  let leftEye: Point;
  let rightEye: Point;

  switch (direction) {
    case 'RIGHT':
      leftEye = { x: cx + forward, y: cy + offsetA };
      rightEye = { x: cx + forward, y: cy + offsetB };
      break;
    case 'LEFT':
      leftEye = { x: cx + back, y: cy + offsetA };
      rightEye = { x: cx + back, y: cy + offsetB };
      break;
    case 'UP':
      leftEye = { x: cx + offsetA, y: cy + back };
      rightEye = { x: cx + offsetB, y: cy + back };
      break;
    case 'DOWN':
      leftEye = { x: cx + offsetA, y: cy + forward };
      rightEye = { x: cx + offsetB, y: cy + forward };
      break;
  }

  ctx.fillStyle = '#090e1c';
  for (const eye of [leftEye, rightEye]) {
    ctx.beginPath();
    ctx.arc(eye.x, eye.y, eyeRadius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSnake(
  ctx: CanvasRenderingContext2D,
  body: readonly Point[],
  direction: Direction,
  color: SnakeColor,
  cellSize: number,
  label?: string,
): void {
  const total = body.length;
  for (let i = total - 1; i >= 0; i -= 1) {
    const segment = body[i];
    const isHead = i === 0;
    const pad = isHead ? cellSize * 0.06 : cellSize * 0.1;
    const size = cellSize - pad * 2;
    const ratio = total > 1 ? 1 - i / (total - 1) : 1;
    const lightness = Math.round(38 + ratio * 22);

    ctx.fillStyle = isHead
      ? color.head
      : `hsl(${color.hue}, ${color.saturation}%, ${lightness}%)`;

    drawRoundedRect(
      ctx,
      segment.x * cellSize + pad,
      segment.y * cellSize + pad,
      size,
      size,
      isHead ? cellSize * 0.28 : cellSize * 0.22,
    );
  }

  if (body.length > 0) {
    drawEyes(ctx, body[0], cellSize, direction);
    if (label) {
      ctx.font = `600 ${Math.max(10, Math.round(cellSize * 0.48))}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#eef2ff';
      ctx.fillText(
        label,
        (body[0].x + 0.5) * cellSize,
        Math.max(12, body[0].y * cellSize - 4),
      );
    }
  }
}

/** Renders single-player state on a 30x30 canvas. */
export function renderGame(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  nowMs: number,
): void {
  const cellSize = ctx.canvas.width / state.config.gridSize;
  drawGrid(ctx, state.config.gridSize);

  if (state.food) {
    drawFoodItem(ctx, state.food, cellSize, state.tick, nowMs);
  }
  if (state.specialFood) {
    drawFoodItem(ctx, state.specialFood, cellSize, state.tick, nowMs);
  }

  drawSnake(ctx, state.snake, state.direction, SNAKE_PALETTE[0], cellSize);
}

/** Renders multiplayer arena state with all distinct-colored snakes and foods. */
export function renderMultiplayerGame(
  ctx: CanvasRenderingContext2D,
  state: MultiplayerState,
  nowMs: number,
): void {
  const cellSize = ctx.canvas.width / state.config.gridSize;
  drawGrid(ctx, state.config.gridSize);

  for (const food of state.foods) {
    drawFoodItem(ctx, food, cellSize, state.tick, nowMs);
  }

  for (const id of state.playerOrder) {
    const player = state.players[id];
    if (!player || !player.alive) continue;
    drawSnake(ctx, player.body, player.direction, player.color, cellSize, player.name);
  }
}

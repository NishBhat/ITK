import type { Direction, GameState, Point } from './types';

const BOARD_BG = '#090e1c';
const GRID_LINE = '#141d35';
const FOOD_COLOR = '#f97316';
const FOOD_GLOW = 'rgba(249, 115, 22, 0.35)';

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

function drawEyes(
  ctx: CanvasRenderingContext2D,
  head: Point,
  cellSize: number,
  direction: Direction,
): void {
  const cx = head.x * cellSize;
  const cy = head.y * cellSize;
  const eyeRadius = Math.max(1.8, cellSize * 0.1);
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

  ctx.fillStyle = '#052e16';
  for (const eye of [leftEye, rightEye]) {
    ctx.beginPath();
    ctx.arc(eye.x, eye.y, eyeRadius, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Renders the 25x25 grid, food, and snake onto the target 2D canvas context. */
export function renderGame(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  nowMs: number,
): void {
  const { width, height } = ctx.canvas;
  const { gridSize } = state.config;
  const cellSize = width / gridSize;

  ctx.fillStyle = BOARD_BG;
  ctx.fillRect(0, 0, width, height);

  // Subtle grid lines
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

  // Pulsing food
  if (state.food !== null) {
    const pulse = 1 + Math.sin(nowMs * 0.007) * 0.08;
    const fx = (state.food.x + 0.5) * cellSize;
    const fy = (state.food.y + 0.5) * cellSize;
    const radius = cellSize * 0.34 * pulse;

    ctx.fillStyle = FOOD_GLOW;
    ctx.beginPath();
    ctx.arc(fx, fy, radius * 1.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = FOOD_COLOR;
    ctx.beginPath();
    ctx.arc(fx, fy, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Snake segments (tail to head)
  const total = state.snake.length;
  for (let i = total - 1; i >= 0; i -= 1) {
    const segment = state.snake[i];
    const isHead = i === 0;
    const pad = isHead ? cellSize * 0.06 : cellSize * 0.1;
    const size = cellSize - pad * 2;
    const ratio = total > 1 ? 1 - i / (total - 1) : 1;
    const lightness = 38 + Math.round(ratio * 16);

    ctx.fillStyle = isHead ? '#4ade80' : `hsl(142, 70%, ${lightness}%)`;
    drawRoundedRect(
      ctx,
      segment.x * cellSize + pad,
      segment.y * cellSize + pad,
      size,
      size,
      isHead ? cellSize * 0.28 : cellSize * 0.22,
    );
  }

  if (state.snake.length > 0) {
    drawEyes(ctx, state.snake[0], cellSize, state.direction);
  }
}

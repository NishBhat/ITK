import './styles.css';
import {
  DIFFICULTY_PRESETS,
  createInitialState,
  enqueueDirection,
  startGame,
  stepGame,
  togglePause,
} from './engine';
import { renderGame } from './renderer';
import type { Difficulty, Direction, GameState } from './types';

const HIGH_SCORE_KEY = 'snake_ts_high_score';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const scoreEl = document.getElementById('score-value') as HTMLElement;
const highScoreEl = document.getElementById('high-score-value') as HTMLElement;
const speedEl = document.getElementById('speed-value') as HTMLElement;
const difficultySelect = document.getElementById('difficulty-select') as HTMLSelectElement;
const wrapWallsToggle = document.getElementById('wrap-walls-toggle') as HTMLInputElement;
const pauseBtn = document.getElementById('pause-btn') as HTMLButtonElement;
const restartBtn = document.getElementById('restart-btn') as HTMLButtonElement;
const overlay = document.getElementById('overlay') as HTMLElement;
const overlayTitle = document.getElementById('overlay-title') as HTMLElement;
const overlaySubtitle = document.getElementById('overlay-subtitle') as HTMLElement;
const overlayActionBtn = document.getElementById('overlay-action-btn') as HTMLButtonElement;

function loadHighScore(): number {
  try {
    const raw = window.localStorage.getItem(HIGH_SCORE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveHighScore(score: number): void {
  try {
    window.localStorage.setItem(HIGH_SCORE_KEY, String(score));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

let highScore = loadHighScore();
let state: GameState = createInitialState({
  difficulty: difficultySelect.value as Difficulty,
  wrapWalls: wrapWallsToggle.checked,
});
let lastFrameTime = performance.now();
let accumulatorMs = 0;
let touchStart: { x: number; y: number } | null = null;

function syncHud(): void {
  if (state.score > highScore) {
    highScore = state.score;
    saveHighScore(highScore);
  }

  scoreEl.textContent = String(state.score);
  highScoreEl.textContent = String(highScore);

  const base = DIFFICULTY_PRESETS[state.config.difficulty].baseIntervalMs;
  const speedMultiplier = (base / state.tickIntervalMs).toFixed(1);
  speedEl.textContent = `${speedMultiplier}x`;

  pauseBtn.textContent = state.status === 'PAUSED' ? 'Resume' : 'Pause';
  pauseBtn.disabled = state.status !== 'PLAYING' && state.status !== 'PAUSED';

  switch (state.status) {
    case 'READY':
      overlay.classList.remove('hidden');
      overlayTitle.textContent = 'Ready to Play';
      overlaySubtitle.textContent = 'Use Arrow Keys or WASD to steer. Eat food to grow.';
      overlayActionBtn.textContent = 'Start Game';
      break;
    case 'PAUSED':
      overlay.classList.remove('hidden');
      overlayTitle.textContent = 'Paused';
      overlaySubtitle.textContent = 'Press Space, P, or Resume to continue.';
      overlayActionBtn.textContent = 'Resume';
      break;
    case 'GAME_OVER':
      overlay.classList.remove('hidden');
      overlayTitle.textContent = 'Game Over';
      overlaySubtitle.textContent = `Final Score: ${state.score} · High Score: ${highScore}`;
      overlayActionBtn.textContent = 'Play Again';
      break;
    case 'WON':
      overlay.classList.remove('hidden');
      overlayTitle.textContent = 'You Won!';
      overlaySubtitle.textContent = `Perfect 25 × 25 clear! Score: ${state.score}`;
      overlayActionBtn.textContent = 'Play Again';
      break;
    case 'PLAYING':
      overlay.classList.add('hidden');
      break;
  }
}

function resetGame(autoStart = false): void {
  const fresh = createInitialState({
    difficulty: difficultySelect.value as Difficulty,
    wrapWalls: wrapWallsToggle.checked,
  });
  state = autoStart ? startGame(fresh) : fresh;
  accumulatorMs = 0;
  syncHud();
}

function handleDirectionInput(direction: Direction): void {
  if (state.status === 'READY') {
    state = startGame(state);
  }
  state = enqueueDirection(state, direction);
  syncHud();
}

const KEY_TO_DIRECTION: Record<string, Direction> = {
  ArrowUp: 'UP',
  KeyW: 'UP',
  ArrowDown: 'DOWN',
  KeyS: 'DOWN',
  ArrowLeft: 'LEFT',
  KeyA: 'LEFT',
  ArrowRight: 'RIGHT',
  KeyD: 'RIGHT',
};

window.addEventListener('keydown', (event) => {
  const dir = KEY_TO_DIRECTION[event.code];
  if (dir) {
    event.preventDefault();
    handleDirectionInput(dir);
    return;
  }

  if (event.code === 'Space' || event.code === 'KeyP') {
    event.preventDefault();
    if (state.status === 'READY') {
      state = startGame(state);
    } else {
      state = togglePause(state);
    }
    syncHud();
    return;
  }

  if (event.code === 'KeyR') {
    event.preventDefault();
    resetGame(true);
    return;
  }

  if (event.code === 'Enter' && (state.status === 'GAME_OVER' || state.status === 'WON' || state.status === 'READY')) {
    event.preventDefault();
    resetGame(true);
  }
});

document.querySelectorAll<HTMLButtonElement>('.dpad-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const dir = btn.dataset.dir as Direction | undefined;
    if (dir) {
      handleDirectionInput(dir);
    }
  });
});

canvas.addEventListener(
  'touchstart',
  (event) => {
    const touch = event.changedTouches[0];
    if (touch) {
      touchStart = { x: touch.clientX, y: touch.clientY };
    }
  },
  { passive: true },
);

canvas.addEventListener(
  'touchend',
  (event) => {
    if (!touchStart) return;
    const touch = event.changedTouches[0];
    if (!touch) return;

    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    touchStart = null;

    if (Math.abs(dx) < 20 && Math.abs(dy) < 20) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      handleDirectionInput(dx > 0 ? 'RIGHT' : 'LEFT');
    } else {
      handleDirectionInput(dy > 0 ? 'DOWN' : 'UP');
    }
  },
  { passive: true },
);

pauseBtn.addEventListener('click', () => {
  state = togglePause(state);
  syncHud();
});

restartBtn.addEventListener('click', () => {
  resetGame(true);
});

overlayActionBtn.addEventListener('click', () => {
  if (state.status === 'READY') {
    state = startGame(state);
    syncHud();
  } else if (state.status === 'PAUSED') {
    state = togglePause(state);
    syncHud();
  } else {
    resetGame(true);
  }
});

difficultySelect.addEventListener('change', () => resetGame(false));
wrapWallsToggle.addEventListener('change', () => resetGame(false));

function frameLoop(nowMs: number): void {
  const deltaMs = Math.min(100, nowMs - lastFrameTime);
  lastFrameTime = nowMs;

  if (state.status === 'PLAYING') {
    accumulatorMs += deltaMs;
    while (accumulatorMs >= state.tickIntervalMs && state.status === 'PLAYING') {
      accumulatorMs -= state.tickIntervalMs;
      state = stepGame(state);
      syncHud();
    }
  }

  renderGame(ctx, state, nowMs);
  window.requestAnimationFrame(frameLoop);
}

syncHud();
window.requestAnimationFrame(frameLoop);

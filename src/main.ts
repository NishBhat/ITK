import './styles.css';
import { SoundManager } from './audio';
import {
  DIFFICULTY_PRESETS,
  addPlayer,
  computeMatchRankings,
  createInitialState,
  createMultiplayerState,
  enqueueDirection,
  enqueuePlayerDirection,
  removePlayer,
  startGame,
  startMultiplayerGame,
  stepGame,
  stepMultiplayerGame,
  toggleMultiplayerPause,
  togglePause,
} from './engine';
import { RoomClient, RoomHost } from './network';
import { loadSoloTopTen, recordSoloScore, saveSoloTopTen } from './rankings';
import { renderGame, renderMultiplayerGame } from './renderer';
import type {
  Difficulty,
  Direction,
  GameMode,
  GameState,
  MultiplayerState,
  SoloRankEntry,
} from './types';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const scoreEl = document.getElementById('score-value') as HTMLElement;
const highScoreEl = document.getElementById('high-score-value') as HTMLElement;
const speedEl = document.getElementById('speed-value') as HTMLElement;
const modeSelect = document.getElementById('mode-select') as HTMLSelectElement;
const playerNameInput = document.getElementById('player-name-input') as HTMLInputElement;
const difficultySelect = document.getElementById('difficulty-select') as HTMLSelectElement;
const wrapWallsToggle = document.getElementById('wrap-walls-toggle') as HTMLInputElement;
const musicBtn = document.getElementById('music-btn') as HTMLButtonElement;
const sfxBtn = document.getElementById('sfx-btn') as HTMLButtonElement;
const pauseBtn = document.getElementById('pause-btn') as HTMLButtonElement;
const restartBtn = document.getElementById('restart-btn') as HTMLButtonElement;
const overlay = document.getElementById('overlay') as HTMLElement;
const overlayTitle = document.getElementById('overlay-title') as HTMLElement;
const overlaySubtitle = document.getElementById('overlay-subtitle') as HTMLElement;
const overlayActionBtn = document.getElementById('overlay-action-btn') as HTMLButtonElement;
const onlinePanel = document.getElementById('online-panel') as HTMLElement;
const hostRoomBtn = document.getElementById('host-room-btn') as HTMLButtonElement;
const roomCodeInput = document.getElementById('room-code-input') as HTMLInputElement;
const joinRoomBtn = document.getElementById('join-room-btn') as HTMLButtonElement;
const copyLinkBtn = document.getElementById('copy-link-btn') as HTMLButtonElement;
const startMatchBtn = document.getElementById('start-match-btn') as HTMLButtonElement;
const networkStatusEl = document.getElementById('network-status') as HTMLElement;
const rankingsTitleEl = document.getElementById('rankings-title') as HTMLElement;
const rankingsListEl = document.getElementById('rankings-list') as HTMLOListElement;

const sound = new SoundManager();
let musicMuted = false;
let sfxMuted = false;

let mode: GameMode = 'solo';
let soloTopTen: SoloRankEntry[] = loadSoloTopTen();
let soloScoreRecorded = false;

let soloState: GameState = createInitialState({
  difficulty: difficultySelect.value as Difficulty,
  wrapWalls: wrapWallsToggle.checked,
});

let mpState: MultiplayerState = createMultiplayerState({
  difficulty: difficultySelect.value as Difficulty,
  wrapWalls: wrapWallsToggle.checked,
});

let roomHost: RoomHost | null = null;
let roomClient: RoomClient | null = null;
let onlineRole: 'none' | 'host' | 'client' = 'none';

let lastFrameTime = performance.now();
let accumulatorMs = 0;
let touchStart: { x: number; y: number } | null = null;

function getPlayerName(): string {
  return playerNameInput.value.trim() || 'Player 1';
}

function renderRankingsPanel(): void {
  rankingsListEl.innerHTML = '';

  if (mode === 'solo') {
    rankingsTitleEl.textContent = 'Top 10 All-Time';
    if (soloTopTen.length === 0) {
      const li = document.createElement('li');
      li.className = 'rank-item';
      li.textContent = 'No scores yet. Play a round!';
      rankingsListEl.appendChild(li);
      return;
    }

    soloTopTen.forEach((entry, idx) => {
      const li = document.createElement('li');
      li.className = 'rank-item';
      li.innerHTML = `
        <span class="rank-left">
          <span>#${idx + 1}</span>
          <span class="rank-name"></span>
        </span>
        <span class="rank-meta">${entry.score}</span>
      `;
      (li.querySelector('.rank-name') as HTMLElement).textContent = entry.name;
      rankingsListEl.appendChild(li);
    });
    return;
  }

  rankingsTitleEl.textContent = 'Match Rankings';
  const rankings = computeMatchRankings(mpState);
  if (rankings.length === 0) {
    const li = document.createElement('li');
    li.className = 'rank-item';
    li.textContent = 'Waiting for players...';
    rankingsListEl.appendChild(li);
    return;
  }

  for (const item of rankings) {
    const li = document.createElement('li');
    li.className = `rank-item${item.alive ? '' : ' rank-dead'}`;
    li.innerHTML = `
      <span class="rank-left">
        <span>#${item.rank}</span>
        <span class="rank-badge" style="background:${item.color.head}"></span>
        <span class="rank-name"></span>
      </span>
      <span class="rank-meta">${item.score}${item.alive ? '' : ' (KO)'}</span>
    `;
    (li.querySelector('.rank-name') as HTMLElement).textContent = item.name;
    rankingsListEl.appendChild(li);
  }
}

function syncHud(): void {
  if (mode === 'solo') {
    const best = soloTopTen[0]?.score ?? 0;
    scoreEl.textContent = String(soloState.score);
    highScoreEl.textContent = String(Math.max(best, soloState.score));

    const base = DIFFICULTY_PRESETS[soloState.config.difficulty].baseIntervalMs;
    speedEl.textContent = `${(base / soloState.tickIntervalMs).toFixed(1)}x`;

    pauseBtn.textContent = soloState.status === 'PAUSED' ? 'Resume' : 'Pause';
    pauseBtn.disabled = soloState.status !== 'PLAYING' && soloState.status !== 'PAUSED';

    if ((soloState.status === 'GAME_OVER' || soloState.status === 'WON') && !soloScoreRecorded) {
      soloScoreRecorded = true;
      if (soloState.score > 0) {
        soloTopTen = recordSoloScore(soloTopTen, {
          id: `${Date.now()}`,
          name: getPlayerName(),
          score: soloState.score,
          difficulty: soloState.config.difficulty,
          dateIso: new Date().toISOString(),
        });
        saveSoloTopTen(soloTopTen);
      }
    }

    switch (soloState.status) {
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
        overlaySubtitle.textContent = `Final Score: ${soloState.score}`;
        overlayActionBtn.textContent = 'Play Again';
        break;
      case 'WON':
        overlay.classList.remove('hidden');
        overlayTitle.textContent = 'You Won!';
        overlaySubtitle.textContent = `Board cleared! Score: ${soloState.score}`;
        overlayActionBtn.textContent = 'Play Again';
        break;
      case 'PLAYING':
        overlay.classList.add('hidden');
        break;
    }
  } else {
    const rankings = computeMatchRankings(mpState);
    const localPlayer = mpState.players['host'] ?? mpState.players['p1'];
    scoreEl.textContent = String(localPlayer?.score ?? 0);
    highScoreEl.textContent = String(rankings[0]?.score ?? 0);

    const base = DIFFICULTY_PRESETS[mpState.config.difficulty].baseIntervalMs;
    speedEl.textContent = `${(base / mpState.tickIntervalMs).toFixed(1)}x`;

    const isClient = mode === 'online' && onlineRole === 'client';
    pauseBtn.textContent = mpState.status === 'PAUSED' ? 'Resume' : 'Pause';
    pauseBtn.disabled =
      isClient || (mpState.status !== 'PLAYING' && mpState.status !== 'PAUSED');

    switch (mpState.status) {
      case 'READY':
        overlay.classList.remove('hidden');
        overlayTitle.textContent = mode === 'local2p' ? 'Local 2P Ready' : 'Online Arena Ready';
        overlaySubtitle.textContent =
          mode === 'local2p'
            ? 'P1: WASD · P2: Arrow Keys. Dead snakes drop food!'
            : onlineRole === 'host'
              ? 'Share your room link, then click Start Match.'
              : onlineRole === 'client'
                ? 'Connected! Waiting for host to start the match.'
                : 'Host or join a room above to play online.';
        overlayActionBtn.textContent = isClient ? 'Waiting...' : 'Start Match';
        overlayActionBtn.disabled = isClient || (mode === 'online' && onlineRole === 'none');
        break;
      case 'PAUSED':
        overlay.classList.remove('hidden');
        overlayTitle.textContent = 'Paused';
        overlaySubtitle.textContent = 'Press Space, P, or Resume to continue.';
        overlayActionBtn.textContent = 'Resume';
        overlayActionBtn.disabled = isClient;
        break;
      case 'GAME_OVER':
      case 'WON': {
        overlay.classList.remove('hidden');
        const winner = rankings[0];
        overlayTitle.textContent = winner ? `${winner.name} Wins!` : 'Round Over';
        overlaySubtitle.textContent = rankings
          .map((r) => `#${r.rank} ${r.name} (${r.score})`)
          .join(' · ');
        overlayActionBtn.textContent = isClient ? 'Waiting for Host...' : 'Rematch';
        overlayActionBtn.disabled = isClient;
        break;
      }
      case 'PLAYING':
        overlay.classList.add('hidden');
        overlayActionBtn.disabled = false;
        break;
    }
  }

  renderRankingsPanel();
}

function cleanupNetwork(): void {
  roomHost?.destroy();
  roomHost = null;
  roomClient?.destroy();
  roomClient = null;
  onlineRole = 'none';
  copyLinkBtn.classList.add('hidden');
  startMatchBtn.classList.add('hidden');
}

function initLocal2P(autoStart = false): void {
  let fresh = createMultiplayerState({
    difficulty: difficultySelect.value as Difficulty,
    wrapWalls: wrapWallsToggle.checked,
  });
  fresh = addPlayer(fresh, 'p1', getPlayerName());
  fresh = addPlayer(fresh, 'p2', 'Player 2');
  mpState = autoStart ? startMultiplayerGame(fresh) : fresh;
}

function resetCurrentMode(autoStart = false): void {
  accumulatorMs = 0;

  if (mode === 'solo') {
    soloScoreRecorded = false;
    const fresh = createInitialState({
      difficulty: difficultySelect.value as Difficulty,
      wrapWalls: wrapWallsToggle.checked,
    });
    soloState = autoStart ? startGame(fresh) : fresh;
  } else if (mode === 'local2p') {
    initLocal2P(autoStart);
  } else if (mode === 'online' && onlineRole === 'host') {
    const existingPlayers = mpState.playerOrder.map((id) => ({
      id,
      name: mpState.players[id]?.name ?? id,
    }));
    let fresh = createMultiplayerState({
      difficulty: difficultySelect.value as Difficulty,
      wrapWalls: wrapWallsToggle.checked,
    });
    for (const p of existingPlayers) {
      fresh = addPlayer(fresh, p.id, p.name);
    }
    mpState = autoStart ? startMultiplayerGame(fresh) : fresh;
    roomHost?.broadcastState(mpState);
  }

  syncHud();
}

function startHostingRoom(): void {
  cleanupNetwork();
  mode = 'online';
  modeSelect.value = 'online';
  onlinePanel.classList.remove('hidden');
  onlineRole = 'host';

  mpState = createMultiplayerState({
    difficulty: difficultySelect.value as Difficulty,
    wrapWalls: wrapWallsToggle.checked,
  });
  mpState = addPlayer(mpState, 'host', getPlayerName());

  roomHost = new RoomHost();
  networkStatusEl.textContent = 'Opening room...';

  roomHost.start({
    onReady: (code) => {
      networkStatusEl.textContent = `Hosting Room: ${code}`;
      roomCodeInput.value = code;
      copyLinkBtn.classList.remove('hidden');
      startMatchBtn.classList.remove('hidden');
      syncHud();
    },
    onPlayerJoin: (peerId, name) => {
      mpState = addPlayer(mpState, peerId, name);
      networkStatusEl.textContent = `Hosting Room ${roomHost?.roomCode} · ${mpState.playerOrder.length} player(s)`;
      roomHost?.broadcastState(mpState);
      syncHud();
    },
    onPlayerDirection: (peerId, dir) => {
      mpState = enqueuePlayerDirection(mpState, peerId, dir);
    },
    onPlayerLeave: (peerId) => {
      mpState = removePlayer(mpState, peerId);
      roomHost?.broadcastState(mpState);
      syncHud();
    },
    onError: (msg) => {
      networkStatusEl.textContent = `Room error: ${msg}`;
    },
  });

  syncHud();
}

function joinOnlineRoom(code: string): void {
  if (!code.trim()) return;
  cleanupNetwork();
  mode = 'online';
  modeSelect.value = 'online';
  onlinePanel.classList.remove('hidden');
  onlineRole = 'client';
  networkStatusEl.textContent = `Connecting to room ${code.toUpperCase()}...`;

  roomClient = new RoomClient();
  roomClient.connect(code, getPlayerName(), {
    onConnected: () => {
      networkStatusEl.textContent = `Joined room ${code.toUpperCase()}!`;
      syncHud();
    },
    onState: (incoming) => {
      const prevAlive = Object.values(mpState.players).filter((p) => p.alive).length;
      const nextAlive = Object.values(incoming.players).filter((p) => p.alive).length;
      const prevScore = Object.values(mpState.players).reduce((s, p) => s + p.score, 0);
      const nextScore = Object.values(incoming.players).reduce((s, p) => s + p.score, 0);

      if (nextAlive < prevAlive) {
        sound.playCollision();
      } else if (nextScore - prevScore >= 3) {
        sound.playEatSpecial();
      } else if (nextScore > prevScore) {
        sound.playEatRegular();
      }

      mpState = incoming;
      syncHud();
    },
    onDisconnect: () => {
      networkStatusEl.textContent = 'Disconnected from host.';
      onlineRole = 'none';
      syncHud();
    },
    onError: (msg) => {
      networkStatusEl.textContent = `Connection error: ${msg}`;
    },
  });

  syncHud();
}

const WASD_TO_DIR: Record<string, Direction> = {
  KeyW: 'UP',
  KeyS: 'DOWN',
  KeyA: 'LEFT',
  KeyD: 'RIGHT',
};

const ARROW_TO_DIR: Record<string, Direction> = {
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
};

function handleUniversalDirection(dir: Direction): void {
  sound.unlock();
  sound.startMusic();

  if (mode === 'solo') {
    if (soloState.status === 'READY') soloState = startGame(soloState);
    soloState = enqueueDirection(soloState, dir);
    syncHud();
  } else if (mode === 'online') {
    if (onlineRole === 'host') {
      if (mpState.status === 'READY') mpState = startMultiplayerGame(mpState);
      mpState = enqueuePlayerDirection(mpState, 'host', dir);
      syncHud();
    } else if (onlineRole === 'client') {
      roomClient?.sendDirection(dir);
    }
  }
}

window.addEventListener('keydown', (event) => {
  if (document.activeElement === playerNameInput || document.activeElement === roomCodeInput) {
    return;
  }

  const wasdDir = WASD_TO_DIR[event.code];
  const arrowDir = ARROW_TO_DIR[event.code];

  if (mode === 'local2p') {
    if (wasdDir) {
      event.preventDefault();
      sound.unlock();
      sound.startMusic();
      if (mpState.status === 'READY') mpState = startMultiplayerGame(mpState);
      mpState = enqueuePlayerDirection(mpState, 'p1', wasdDir);
      syncHud();
      return;
    }
    if (arrowDir) {
      event.preventDefault();
      sound.unlock();
      sound.startMusic();
      if (mpState.status === 'READY') mpState = startMultiplayerGame(mpState);
      mpState = enqueuePlayerDirection(mpState, 'p2', arrowDir);
      syncHud();
      return;
    }
  } else if (wasdDir || arrowDir) {
    event.preventDefault();
    handleUniversalDirection((wasdDir ?? arrowDir)!);
    return;
  }

  if (event.code === 'Space' || event.code === 'KeyP') {
    event.preventDefault();
    if (mode === 'solo') {
      soloState = soloState.status === 'READY' ? startGame(soloState) : togglePause(soloState);
    } else if (mode === 'local2p' || onlineRole === 'host') {
      mpState =
        mpState.status === 'READY' ? startMultiplayerGame(mpState) : toggleMultiplayerPause(mpState);
      roomHost?.broadcastState(mpState);
    }
    syncHud();
    return;
  }

  if (event.code === 'KeyR') {
    event.preventDefault();
    resetCurrentMode(true);
  }
});

document.querySelectorAll<HTMLButtonElement>('.dpad-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const dir = btn.dataset.dir as Direction | undefined;
    if (dir) handleUniversalDirection(dir);
  });
});

canvas.addEventListener(
  'touchstart',
  (event) => {
    const touch = event.changedTouches[0];
    if (touch) touchStart = { x: touch.clientX, y: touch.clientY };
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
    handleUniversalDirection(
      Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'RIGHT' : 'LEFT') : dy > 0 ? 'DOWN' : 'UP',
    );
  },
  { passive: true },
);

modeSelect.addEventListener('change', () => {
  cleanupNetwork();
  mode = modeSelect.value as GameMode;
  onlinePanel.classList.toggle('hidden', mode !== 'online');
  if (mode === 'online') {
    mpState = createMultiplayerState({
      difficulty: difficultySelect.value as Difficulty,
      wrapWalls: wrapWallsToggle.checked,
    });
  }
  resetCurrentMode(false);
});

difficultySelect.addEventListener('change', () => resetCurrentMode(false));
wrapWallsToggle.addEventListener('change', () => resetCurrentMode(false));

musicBtn.addEventListener('click', () => {
  sound.unlock();
  musicMuted = !musicMuted;
  sound.setMusicMuted(musicMuted);
  musicBtn.textContent = musicMuted ? 'Music: Off' : 'Music: On';
});

sfxBtn.addEventListener('click', () => {
  sound.unlock();
  sfxMuted = !sfxMuted;
  sound.setSfxMuted(sfxMuted);
  sfxBtn.textContent = sfxMuted ? 'SFX: Off' : 'SFX: On';
});

pauseBtn.addEventListener('click', () => {
  if (mode === 'solo') {
    soloState = togglePause(soloState);
  } else if (mode === 'local2p' || onlineRole === 'host') {
    mpState = toggleMultiplayerPause(mpState);
    roomHost?.broadcastState(mpState);
  }
  syncHud();
});

restartBtn.addEventListener('click', () => {
  sound.unlock();
  sound.startMusic();
  resetCurrentMode(true);
});

overlayActionBtn.addEventListener('click', () => {
  sound.unlock();
  sound.startMusic();

  if (mode === 'solo') {
    if (soloState.status === 'READY') soloState = startGame(soloState);
    else if (soloState.status === 'PAUSED') soloState = togglePause(soloState);
    else resetCurrentMode(true);
  } else if (mode === 'local2p' || onlineRole === 'host') {
    if (mpState.status === 'READY') mpState = startMultiplayerGame(mpState);
    else if (mpState.status === 'PAUSED') mpState = toggleMultiplayerPause(mpState);
    else resetCurrentMode(true);
    roomHost?.broadcastState(mpState);
  }
  syncHud();
});

hostRoomBtn.addEventListener('click', () => {
  sound.unlock();
  startHostingRoom();
});

joinRoomBtn.addEventListener('click', () => {
  sound.unlock();
  joinOnlineRoom(roomCodeInput.value);
});

copyLinkBtn.addEventListener('click', () => {
  if (!roomHost) return;
  const url = `${window.location.origin}${window.location.pathname}?room=${roomHost.roomCode}`;
  void navigator.clipboard?.writeText(url);
  networkStatusEl.textContent = `Copied invite link for room ${roomHost.roomCode}!`;
});

startMatchBtn.addEventListener('click', () => {
  sound.unlock();
  sound.startMusic();
  if (onlineRole === 'host') {
    if (mpState.status === 'READY') {
      mpState = startMultiplayerGame(mpState);
    } else {
      resetCurrentMode(true);
    }
    roomHost?.broadcastState(mpState);
    syncHud();
  }
});

function frameLoop(nowMs: number): void {
  const deltaMs = Math.min(100, nowMs - lastFrameTime);
  lastFrameTime = nowMs;

  if (mode === 'solo' && soloState.status === 'PLAYING') {
    accumulatorMs += deltaMs;
    while (accumulatorMs >= soloState.tickIntervalMs && soloState.status === 'PLAYING') {
      accumulatorMs -= soloState.tickIntervalMs;
      const prevScore = soloState.score;
      const next = stepGame(soloState);

      if (next.status === 'GAME_OVER') {
        sound.playCollision();
      } else if (next.score - prevScore >= 3) {
        sound.playEatSpecial();
      } else if (next.score > prevScore) {
        sound.playEatRegular();
      }

      soloState = next;
      syncHud();
    }
  } else if (
    (mode === 'local2p' || (mode === 'online' && onlineRole === 'host')) &&
    mpState.status === 'PLAYING'
  ) {
    accumulatorMs += deltaMs;
    while (accumulatorMs >= mpState.tickIntervalMs && mpState.status === 'PLAYING') {
      accumulatorMs -= mpState.tickIntervalMs;
      const prevAlive = Object.values(mpState.players).filter((p) => p.alive).length;
      const prevScore = Object.values(mpState.players).reduce((s, p) => s + p.score, 0);

      const next = stepMultiplayerGame(mpState);
      const nextAlive = Object.values(next.players).filter((p) => p.alive).length;
      const nextScore = Object.values(next.players).reduce((s, p) => s + p.score, 0);

      if (nextAlive < prevAlive) {
        sound.playCollision();
      } else if (nextScore - prevScore >= 3) {
        sound.playEatSpecial();
      } else if (nextScore > prevScore) {
        sound.playEatRegular();
      }

      mpState = next;
      roomHost?.broadcastState(mpState);
      syncHud();
    }
  }

  if (mode === 'solo') {
    renderGame(ctx, soloState, nowMs);
  } else {
    renderMultiplayerGame(ctx, mpState, nowMs);
  }

  window.requestAnimationFrame(frameLoop);
}

// Auto-join if ?room=CODE is present in URL
const initialRoom = new URLSearchParams(window.location.search).get('room');
if (initialRoom) {
  roomCodeInput.value = initialRoom.toUpperCase();
  joinOnlineRoom(initialRoom);
}

syncHud();
window.requestAnimationFrame(frameLoop);

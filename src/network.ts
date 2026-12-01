import Peer, { type DataConnection } from 'peerjs';
import type { Direction, MultiplayerState } from './types';

const ROOM_PREFIX = 'itk-snake-room-';

const PEER_CONFIG = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  },
};

export type NetMessage =
  | { readonly type: 'join'; readonly name: string }
  | { readonly type: 'dir'; readonly direction: Direction }
  | { readonly type: 'state'; readonly state: MultiplayerState };

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export class RoomHost {
  private peer: Peer | null = null;
  private connections = new Map<string, DataConnection>();
  public readonly roomCode: string;

  constructor(roomCode = generateRoomCode()) {
    this.roomCode = roomCode;
  }

  public start(handlers: {
    onReady: (code: string) => void;
    onPlayerJoin: (peerId: string, name: string) => void;
    onPlayerDirection: (peerId: string, direction: Direction) => void;
    onPlayerLeave: (peerId: string) => void;
    onError: (message: string) => void;
  }): void {
    this.destroy();
    const peer = new Peer(`${ROOM_PREFIX}${this.roomCode}`, PEER_CONFIG);
    this.peer = peer;

    peer.on('open', () => {
      handlers.onReady(this.roomCode);
    });

    peer.on('connection', (conn) => {
      this.connections.set(conn.peer, conn);

      conn.on('data', (raw) => {
        const msg = raw as NetMessage;
        if (msg?.type === 'join') {
          this.connections.set(conn.peer, conn);
          handlers.onPlayerJoin(conn.peer, msg.name);
        } else if (msg?.type === 'dir') {
          handlers.onPlayerDirection(conn.peer, msg.direction);
        }
      });

      conn.on('close', () => {
        this.connections.delete(conn.peer);
        handlers.onPlayerLeave(conn.peer);
      });
    });

    peer.on('error', (err) => {
      handlers.onError(err.message || 'PeerJS host error');
    });
  }

  public broadcastState(state: MultiplayerState): void {
    const msg: NetMessage = { type: 'state', state };
    for (const conn of this.connections.values()) {
      if (conn.open) {
        conn.send(msg);
      }
    }
  }

  public destroy(): void {
    for (const conn of this.connections.values()) {
      conn.close();
    }
    this.connections.clear();
    this.peer?.destroy();
    this.peer = null;
  }
}

export class RoomClient {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;

  public connect(
    roomCode: string,
    playerName: string,
    handlers: {
      onConnected: () => void;
      onState: (state: MultiplayerState) => void;
      onDisconnect: () => void;
      onError: (message: string) => void;
    },
  ): void {
    this.destroy();
    const cleanCode = roomCode.trim().toUpperCase();
    const peer = new Peer(PEER_CONFIG);
    this.peer = peer;

    peer.on('open', () => {
      const conn = peer.connect(`${ROOM_PREFIX}${cleanCode}`);
      this.conn = conn;

      conn.on('open', () => {
        conn.send({ type: 'join', name: playerName } satisfies NetMessage);
        handlers.onConnected();
      });

      conn.on('data', (raw) => {
        const msg = raw as NetMessage;
        if (msg?.type === 'state') {
          handlers.onState(msg.state);
        }
      });

      conn.on('close', () => {
        handlers.onDisconnect();
      });
    });

    peer.on('error', (err) => {
      handlers.onError(err.message || 'Could not connect to room');
    });
  }

  public sendDirection(direction: Direction): void {
    if (this.conn?.open) {
      this.conn.send({ type: 'dir', direction } satisfies NetMessage);
    }
  }

  public destroy(): void {
    this.conn?.close();
    this.conn = null;
    this.peer?.destroy();
    this.peer = null;
  }
}

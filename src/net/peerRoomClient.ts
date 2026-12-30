import Peer, { type DataConnection } from 'peerjs';
import type {
  ChatMessage,
  MultiplayerStatus,
  PeerRoomRole,
  RemotePlayerState,
  VehicleId,
} from '../types';
import {
  DEFAULT_DOORS,
  generateRoomCode,
  isValidRoomCode,
  isValidVehicleId,
  normalizeRoomCode,
  PLAYER_COLORS,
  roomCodeToPeerId,
  sanitizeChatText,
  sanitizeDriverName,
  sanitizePlayerSync,
  type PeerWireMessage,
  type PlayerSyncPayload,
} from '../sim/multiplayerProtocol';

const PEER_CONFIG = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
    ],
  },
};

export interface PeerRoomCallbacks {
  onStatus: (status: MultiplayerStatus, role: PeerRoomRole, roomCode: string | null) => void;
  onWelcome: (payload: {
    selfId: string;
    selfName: string;
    selfColor: string;
    roomCode: string;
    role: PeerRoomRole;
    roomStarted: boolean;
    players: RemotePlayerState[];
    messages: ChatMessage[];
  }) => void;
  onPlayerJoined: (player: RemotePlayerState) => void;
  onPlayerLeft: (id: string) => void;
  onPlayerState: (player: RemotePlayerState) => void;
  onPlayerProfile: (info: { id: string; name: string; vehicleId: VehicleId; level: number }) => void;
  onChatMessage: (message: ChatMessage) => void;
  onRoomStarted: () => void;
  onPing: (rttMs: number) => void;
  onError: (msg: string) => void;
}

export interface RoomStartOptions {
  name: string;
  vehicleId: VehicleId;
  level: number;
  initialState: PlayerSyncPayload;
}

const MAX_CHAT_HISTORY = 60;
const JOIN_TIMEOUT_MS = 10000;

export class PeerRoomClient {
  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private guestConns = new Map<string, DataConnection>();
  private roster = new Map<string, RemotePlayerState>();
  private chatHistory: ChatMessage[] = [];
  private callbacks: PeerRoomCallbacks;

  private role: PeerRoomRole = 'none';
  private status: MultiplayerStatus = 'disconnected';
  private roomCode: string | null = null;
  private selfId: string | null = null;
  private selfName = 'Driver';
  private selfColor = PLAYER_COLORS[0];
  private selfVehicleId: VehicleId = 'scorpio-black';
  private selfLevel = 1;
  private selfState: PlayerSyncPayload | null = null;
  private roomStarted = false;
  private colorCursor = 1;

  private pingTimer: number | null = null;
  private joinTimeoutTimer: number | null = null;
  private sessionSeq = 0;

  constructor(callbacks: PeerRoomCallbacks) {
    this.callbacks = callbacks;
  }

  public getStatus(): MultiplayerStatus {
    return this.status;
  }

  public getRole(): PeerRoomRole {
    return this.role;
  }

  public getRoomCode(): string | null {
    return this.roomCode;
  }

  private setStatus(next: MultiplayerStatus): void {
    this.status = next;
    this.callbacks.onStatus(next, this.role, this.roomCode);
  }

  private clearTimers(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.joinTimeoutTimer !== null) {
      window.clearTimeout(this.joinTimeoutTimer);
      this.joinTimeoutTimer = null;
    }
  }

  private teardownPeer(): void {
    this.sessionSeq++;
    this.clearTimers();
    if (this.hostConn) {
      this.hostConn.removeAllListeners();
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    for (const conn of this.guestConns.values()) {
      conn.removeAllListeners();
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.guestConns.clear();
    this.roster.clear();
    this.chatHistory = [];
    this.roomStarted = false;
    this.colorCursor = 1;
    if (this.peer) {
      this.peer.removeAllListeners();
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }

  public leaveRoom(): void {
    this.teardownPeer();
    this.role = 'none';
    this.roomCode = null;
    this.selfId = null;
    this.setStatus('disconnected');
  }

  public createRoom(opts: RoomStartOptions, attempt = 0): void {
    this.teardownPeer();
    const mySeq = this.sessionSeq;
    this.role = 'host';
    this.selfName = sanitizeDriverName(opts.name);
    this.selfVehicleId = opts.vehicleId;
    this.selfLevel = opts.level;
    this.selfState = { ...opts.initialState, doors: { ...opts.initialState.doors } };
    this.selfColor = PLAYER_COLORS[0];

    const code = generateRoomCode();
    this.roomCode = code;
    this.setStatus('connecting');

    let peer: Peer;
    try {
      peer = new Peer(roomCodeToPeerId(code), PEER_CONFIG);
    } catch {
      this.role = 'none';
      this.roomCode = null;
      this.setStatus('error');
      this.callbacks.onError('WebRTC is unavailable in this browser.');
      return;
    }
    this.peer = peer;

    peer.on('open', (peerId) => {
      if (this.sessionSeq !== mySeq) return;
      this.selfId = peerId;
      this.roomCode = code;
      this.setStatus('connected');

      const hostPlayer = this.makeLocalRemoteState(peerId);
      this.roster.set(peerId, hostPlayer);

      this.pushSystemMessage(`Room ${code} created. Share the code with friends!`);
      this.callbacks.onWelcome({
        selfId: peerId,
        selfName: this.selfName,
        selfColor: this.selfColor,
        roomCode: code,
        role: 'host',
        roomStarted: this.roomStarted,
        players: [],
        messages: [...this.chatHistory],
      });
    });

    peer.on('connection', (conn) => {
      if (this.sessionSeq !== mySeq) return;
      this.attachGuestConnection(conn, mySeq);
    });

    peer.on('error', (err) => {
      if (this.sessionSeq !== mySeq) return;
      if (err.type === 'unavailable-id' && attempt < 4) {
        this.createRoom(opts, attempt + 1);
        return;
      }
      const message =
        err.type === 'network'
          ? 'Network error reaching signaling server. Check your internet.'
          : err.type === 'server-error'
            ? 'Multiplayer signaling server is busy. Please try again.'
            : err.type === 'unavailable-id'
              ? 'Could not reserve a unique room code. Try again.'
              : `Connection error: ${err.message || err.type}`;
      this.teardownPeer();
      this.role = 'none';
      this.roomCode = null;
      this.setStatus('error');
      this.callbacks.onError(message);
    });

    peer.on('disconnected', () => {
      if (this.sessionSeq !== mySeq) return;
      if (this.peer && !this.peer.destroyed) {
        try {
          this.peer.reconnect();
        } catch {
          // ignore
        }
      }
    });
  }

  public joinRoom(rawCode: string, opts: RoomStartOptions): void {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      this.callbacks.onError('Enter a valid Room Code (e.g. SKR482).');
      return;
    }

    this.teardownPeer();
    const mySeq = this.sessionSeq;
    this.role = 'guest';
    this.roomCode = code;
    this.selfName = sanitizeDriverName(opts.name);
    this.selfVehicleId = opts.vehicleId;
    this.selfLevel = opts.level;
    this.selfState = { ...opts.initialState, doors: { ...opts.initialState.doors } };
    this.setStatus('connecting');

    this.joinTimeoutTimer = window.setTimeout(() => {
      if (this.sessionSeq !== mySeq || this.status === 'connected') return;
      this.teardownPeer();
      this.role = 'none';
      this.roomCode = null;
      this.setStatus('error');
      this.callbacks.onError(`Room ${code} timed out. Check the code and host connection.`);
    }, JOIN_TIMEOUT_MS);

    let peer: Peer;
    try {
      peer = new Peer(PEER_CONFIG);
    } catch {
      this.clearTimers();
      this.role = 'none';
      this.roomCode = null;
      this.setStatus('error');
      this.callbacks.onError('WebRTC is unavailable in this browser.');
      return;
    }
    this.peer = peer;

    peer.on('open', (myId) => {
      if (this.sessionSeq !== mySeq) return;
      this.selfId = myId;

      const conn = peer.connect(roomCodeToPeerId(code), {
        serialization: 'json',
        reliable: true,
      });
      this.hostConn = conn;

      conn.on('open', () => {
        if (this.sessionSeq !== mySeq || this.hostConn !== conn) return;
        const payload = this.selfState ?? opts.initialState;
        this.sendToConn(conn, {
          type: 'hello',
          id: myId,
          name: this.selfName,
          vehicleId: this.selfVehicleId,
          level: this.selfLevel,
          state: payload,
        });
      });

      conn.on('data', (raw) => {
        if (this.sessionSeq !== mySeq) return;
        this.handleGuestData(raw as PeerWireMessage);
      });

      conn.on('close', () => {
        if (this.sessionSeq !== mySeq || this.hostConn !== conn) return;
        this.teardownPeer();
        this.role = 'none';
        this.roomCode = null;
        this.selfId = null;
        this.setStatus('error');
        this.callbacks.onError('Disconnected: host closed the room.');
      });

      conn.on('error', () => {
        if (this.sessionSeq !== mySeq || this.hostConn !== conn) return;
        this.teardownPeer();
        this.role = 'none';
        this.roomCode = null;
        this.selfId = null;
        this.setStatus('error');
        this.callbacks.onError(`Could not connect to Room ${code}.`);
      });
    });

    peer.on('error', (err) => {
      if (this.sessionSeq !== mySeq) return;
      const message =
        err.type === 'peer-unavailable'
          ? `Room ${code} not found. Verify the code and ensure host is open.`
          : err.type === 'network'
            ? 'Network error while joining. Check your internet connection.'
            : `Could not join room: ${err.message || err.type}`;
      this.teardownPeer();
      this.role = 'none';
      this.roomCode = null;
      this.selfId = null;
      this.setStatus('error');
      this.callbacks.onError(message);
    });
  }

  private attachGuestConnection(conn: DataConnection, mySeq: number): void {
    const guestId = conn.peer;

    conn.on('data', (raw) => {
      if (this.sessionSeq !== mySeq) return;
      this.handleHostData(guestId, conn, raw as PeerWireMessage);
    });

    const handleDisconnect = () => {
      if (this.sessionSeq !== mySeq) return;
      if (!this.guestConns.has(guestId)) return;
      this.guestConns.delete(guestId);
      const removed = this.roster.get(guestId);
      this.roster.delete(guestId);
      if (removed) {
        this.broadcastFromHost({ type: 'player:left', id: guestId });
        this.callbacks.onPlayerLeft(guestId);
        this.pushSystemMessage(`${removed.name} left the room.`);
      }
    };

    conn.on('close', handleDisconnect);
    conn.on('error', handleDisconnect);
  }

  private handleHostData(guestId: string, conn: DataConnection, msg: PeerWireMessage): void {
    if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

    switch (msg.type) {
      case 'hello': {
        // Idempotent guard against duplicate hello frames
        if (this.guestConns.has(guestId) && this.roster.has(guestId)) return;
        this.guestConns.set(guestId, conn);

        const assignedColor = PLAYER_COLORS[this.colorCursor % PLAYER_COLORS.length];
        this.colorCursor++;
        const cleanName = sanitizeDriverName(msg.name);
        const cleanVehicle: VehicleId = isValidVehicleId(msg.vehicleId) ? msg.vehicleId : 'scorpio-black';

        const basePlayer: RemotePlayerState = {
          id: guestId,
          name: cleanName,
          color: assignedColor,
          roomId: this.roomCode ?? 'room',
          vehicleId: cleanVehicle,
          x: -4.2,
          y: 0,
          z: 46,
          vx: 0,
          vz: 0,
          yaw: 0.06,
          steerAngle: 0,
          wheelSpin: 0,
          bodyRoll: 0,
          bodyPitch: 0,
          speedKmh: 0,
          headlightMode: 1,
          brakeOn: false,
          reverseOn: false,
          leftBlink: false,
          rightBlink: false,
          engineOn: true,
          doors: { ...DEFAULT_DOORS },
          level: Math.max(1, Math.min(50, Math.round(msg.level || 1))),
          updatedAt: Date.now(),
        };
        const cleanSync = sanitizePlayerSync(msg.state, basePlayer);
        const joinedPlayer: RemotePlayerState = {
          ...basePlayer,
          ...cleanSync,
          updatedAt: Date.now(),
        };

        const existingOthers = Array.from(this.roster.values());
        this.roster.set(guestId, joinedPlayer);

        this.sendToConn(conn, {
          type: 'welcome',
          selfId: guestId,
          selfColor: assignedColor,
          roomCode: this.roomCode ?? '',
          hostId: this.selfId ?? '',
          roomStarted: this.roomStarted,
          players: existingOthers,
          messages: [...this.chatHistory],
        });

        this.broadcastFromHost({ type: 'player:joined', player: joinedPlayer }, guestId);
        this.callbacks.onPlayerJoined(joinedPlayer);
        this.pushSystemMessage(`${cleanName} joined the room.`);
        break;
      }

      case 'player:state': {
        const current = this.roster.get(guestId);
        if (!current) return;
        const clean = sanitizePlayerSync(msg.state, current);
        const now = Date.now();
        const updated: RemotePlayerState = {
          ...current,
          ...clean,
          updatedAt: now,
        };
        this.roster.set(guestId, updated);
        this.callbacks.onPlayerState(updated);
        this.broadcastFromHost({ type: 'player:state', id: guestId, state: clean, updatedAt: now }, guestId);
        break;
      }

      case 'player:profile': {
        const current = this.roster.get(guestId);
        if (!current) return;
        const name = msg.name !== undefined ? sanitizeDriverName(msg.name) : current.name;
        const vehicleId = isValidVehicleId(msg.vehicleId) ? msg.vehicleId : current.vehicleId;
        const level = Math.max(1, Math.min(50, Math.round(msg.level || current.level)));
        const updated: RemotePlayerState = { ...current, name, vehicleId, level };
        this.roster.set(guestId, updated);
        this.callbacks.onPlayerProfile({ id: guestId, name, vehicleId, level });
        this.broadcastFromHost({ type: 'player:profile', id: guestId, name, vehicleId, level }, guestId);
        break;
      }

      case 'chat:send': {
        const sender = this.roster.get(guestId);
        if (!sender) return;
        const cleanText = sanitizeChatText(msg.text);
        if (!cleanText) return;
        const chatMsg: ChatMessage = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          roomId: this.roomCode ?? 'room',
          kind: 'chat',
          senderId: guestId,
          senderName: sender.name,
          senderColor: sender.color,
          text: cleanText,
          timestamp: Date.now(),
        };
        this.appendChat(chatMsg);
        this.callbacks.onChatMessage(chatMsg);
        this.broadcastFromHost({ type: 'chat:message', message: chatMsg });
        break;
      }

      case 'ping': {
        this.sendToConn(conn, { type: 'pong', t: msg.t });
        break;
      }
    }
  }

  private handleGuestData(msg: PeerWireMessage): void {
    if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

    switch (msg.type) {
      case 'welcome': {
        if (this.joinTimeoutTimer !== null) {
          window.clearTimeout(this.joinTimeoutTimer);
          this.joinTimeoutTimer = null;
        }
        this.selfId = msg.selfId;
        this.selfColor = msg.selfColor;
        this.roomCode = msg.roomCode;
        this.roomStarted = msg.roomStarted;
        this.roster.clear();
        for (const p of msg.players) {
          this.roster.set(p.id, p);
        }
        this.chatHistory = msg.messages.slice(-MAX_CHAT_HISTORY);
        this.setStatus('connected');

        this.callbacks.onWelcome({
          selfId: msg.selfId,
          selfName: this.selfName,
          selfColor: msg.selfColor,
          roomCode: msg.roomCode,
          role: 'guest',
          roomStarted: msg.roomStarted,
          players: msg.players,
          messages: msg.messages,
        });

        // Start ping loop for live latency readout
        if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          if (this.hostConn?.open) {
            this.sendToConn(this.hostConn, { type: 'ping', t: Date.now() });
          }
        }, 4000);
        if (this.hostConn?.open) {
          this.sendToConn(this.hostConn, { type: 'ping', t: Date.now() });
        }
        break;
      }

      case 'player:joined': {
        if (msg.player.id === this.selfId) return;
        this.roster.set(msg.player.id, msg.player);
        this.callbacks.onPlayerJoined(msg.player);
        break;
      }

      case 'player:left': {
        this.roster.delete(msg.id);
        this.callbacks.onPlayerLeft(msg.id);
        break;
      }

      case 'player:state': {
        if (msg.id === this.selfId) return;
        const current = this.roster.get(msg.id);
        if (!current) return;
        const clean = sanitizePlayerSync(msg.state, current);
        const updated: RemotePlayerState = {
          ...current,
          ...clean,
          updatedAt: Date.now(),
        };
        this.roster.set(msg.id, updated);
        this.callbacks.onPlayerState(updated);
        break;
      }

      case 'player:profile': {
        if (msg.id === this.selfId) return;
        const current = this.roster.get(msg.id);
        if (!current) return;
        const updated: RemotePlayerState = {
          ...current,
          name: msg.name,
          vehicleId: msg.vehicleId,
          level: msg.level,
        };
        this.roster.set(msg.id, updated);
        this.callbacks.onPlayerProfile({
          id: msg.id,
          name: msg.name,
          vehicleId: msg.vehicleId,
          level: msg.level,
        });
        break;
      }

      case 'chat:message': {
        this.appendChat(msg.message);
        this.callbacks.onChatMessage(msg.message);
        break;
      }

      case 'room:started': {
        this.roomStarted = true;
        this.callbacks.onRoomStarted();
        break;
      }

      case 'pong': {
        this.callbacks.onPing(Math.max(1, Math.round(Date.now() - msg.t)));
        break;
      }
    }
  }

  private makeLocalRemoteState(id: string): RemotePlayerState {
    const s = this.selfState;
    return {
      id,
      name: this.selfName,
      color: this.selfColor,
      roomId: this.roomCode ?? 'room',
      vehicleId: this.selfVehicleId,
      x: s?.x ?? -4.2,
      y: s?.y ?? 0,
      z: s?.z ?? 46,
      vx: s?.vx ?? 0,
      vz: s?.vz ?? 0,
      yaw: s?.yaw ?? 0.06,
      steerAngle: s?.steerAngle ?? 0,
      wheelSpin: s?.wheelSpin ?? 0,
      bodyRoll: s?.bodyRoll ?? 0,
      bodyPitch: s?.bodyPitch ?? 0,
      speedKmh: s?.speedKmh ?? 0,
      headlightMode: s?.headlightMode ?? 1,
      brakeOn: s?.brakeOn ?? false,
      reverseOn: s?.reverseOn ?? false,
      leftBlink: s?.leftBlink ?? false,
      rightBlink: s?.rightBlink ?? false,
      engineOn: s?.engineOn ?? true,
      doors: s ? { ...s.doors } : { ...DEFAULT_DOORS },
      level: this.selfLevel,
      updatedAt: Date.now(),
    };
  }

  private appendChat(msg: ChatMessage): void {
    if (this.chatHistory.some((m) => m.id === msg.id)) return;
    this.chatHistory.push(msg);
    if (this.chatHistory.length > MAX_CHAT_HISTORY) {
      this.chatHistory.splice(0, this.chatHistory.length - MAX_CHAT_HISTORY);
    }
  }

  private pushSystemMessage(text: string): void {
    const msg: ChatMessage = {
      id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roomId: this.roomCode ?? 'room',
      kind: 'system',
      senderId: 'system',
      senderName: 'Room',
      senderColor: '#94a3b8',
      text,
      timestamp: Date.now(),
    };
    this.appendChat(msg);
    this.callbacks.onChatMessage(msg);
    if (this.role === 'host') {
      this.broadcastFromHost({ type: 'chat:message', message: msg });
    }
  }

  private sendToConn(conn: DataConnection, msg: PeerWireMessage): void {
    if (!conn.open) return;
    try {
      conn.send(msg);
    } catch {
      // ignore transient channel write errors
    }
  }

  private broadcastFromHost(msg: PeerWireMessage, excludeId?: string): void {
    for (const [id, conn] of this.guestConns) {
      if (id === excludeId) continue;
      this.sendToConn(conn, msg);
    }
  }

  public notifyHostStarted(): void {
    if (this.role === 'host') {
      this.roomStarted = true;
      this.broadcastFromHost({ type: 'room:started' });
    }
  }

  public sendState(state: PlayerSyncPayload): void {
    this.selfState = state;
    if (this.status !== 'connected' || !this.selfId) return;

    if (this.role === 'host') {
      const current = this.roster.get(this.selfId);
      const now = Date.now();
      if (current) {
        this.roster.set(this.selfId, { ...current, ...state, updatedAt: now });
      }
      this.broadcastFromHost({ type: 'player:state', id: this.selfId, state, updatedAt: now });
    } else if (this.role === 'guest' && this.hostConn?.open) {
      this.sendToConn(this.hostConn, { type: 'player:state', id: this.selfId, state, updatedAt: Date.now() });
    }
  }

  public updateProfile(opts: { name?: string; vehicleId?: VehicleId; level?: number }): void {
    if (opts.name !== undefined) this.selfName = sanitizeDriverName(opts.name);
    if (opts.vehicleId !== undefined) this.selfVehicleId = opts.vehicleId;
    if (opts.level !== undefined) this.selfLevel = opts.level;
    if (this.status !== 'connected' || !this.selfId) return;

    if (this.role === 'host') {
      const current = this.roster.get(this.selfId);
      if (current) {
        this.roster.set(this.selfId, {
          ...current,
          name: this.selfName,
          vehicleId: this.selfVehicleId,
          level: this.selfLevel,
        });
      }
      this.broadcastFromHost({
        type: 'player:profile',
        id: this.selfId,
        name: this.selfName,
        vehicleId: this.selfVehicleId,
        level: this.selfLevel,
      });
    } else if (this.role === 'guest' && this.hostConn?.open) {
      this.sendToConn(this.hostConn, {
        type: 'player:profile',
        id: this.selfId,
        name: this.selfName,
        vehicleId: this.selfVehicleId,
        level: this.selfLevel,
      });
    }
  }

  public sendChat(text: string): void {
    const cleanText = sanitizeChatText(text);
    if (!cleanText || this.status !== 'connected' || !this.selfId) return;

    if (this.role === 'host') {
      const chatMsg: ChatMessage = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        roomId: this.roomCode ?? 'room',
        kind: 'chat',
        senderId: this.selfId,
        senderName: this.selfName,
        senderColor: this.selfColor,
        text: cleanText,
        timestamp: Date.now(),
      };
      this.appendChat(chatMsg);
      this.callbacks.onChatMessage(chatMsg);
      this.broadcastFromHost({ type: 'chat:message', message: chatMsg });
    } else if (this.role === 'guest' && this.hostConn?.open) {
      this.sendToConn(this.hostConn, { type: 'chat:send', text: cleanText });
    }
  }

  public dispose(): void {
    this.leaveRoom();
  }
}

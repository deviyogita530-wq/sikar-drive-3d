import type {
  ChatMessage,
  MultiplayerStatus,
  RemotePlayerState,
  RoomSummary,
  VehicleId,
} from '../types';
import {
  AVAILABLE_ROOMS,
  sanitizeDriverName,
  sanitizeRoomId,
  type ClientToServerMessage,
  type PlayerSyncPayload,
  type ServerToClientMessage,
} from '../sim/multiplayerProtocol';

export interface MultiplayerCallbacks {
  onStatus: (status: MultiplayerStatus) => void;
  onWelcome: (payload: {
    selfId: string;
    name: string;
    color: string;
    roomId: string;
    players: RemotePlayerState[];
    messages: ChatMessage[];
    rooms: RoomSummary[];
  }) => void;
  onPlayerJoined: (player: RemotePlayerState) => void;
  onPlayerLeft: (id: string) => void;
  onPlayerState: (player: RemotePlayerState) => void;
  onPlayerProfile: (info: { id: string; name: string; vehicleId: VehicleId; level: number }) => void;
  onChatMessage: (message: ChatMessage) => void;
  onRoomsUpdate: (rooms: RoomSummary[]) => void;
  onPing: (rttMs: number) => void;
  onError: (msg: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks;
  private status: MultiplayerStatus = 'disconnected';
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private disposed = false;

  private name = 'Driver';
  private roomId = AVAILABLE_ROOMS[0].id;
  private vehicleId: VehicleId = 'scorpio-black';
  private level = 1;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  public connect(opts: { name: string; roomId: string; vehicleId: VehicleId; level: number }): void {
    this.name = sanitizeDriverName(opts.name);
    this.roomId = sanitizeRoomId(opts.roomId);
    this.vehicleId = opts.vehicleId;
    this.level = opts.level;
    this.disposed = false;
    this.openSocket();
  }

  public reconnectNow(): void {
    if (this.disposed) return;
    this.reconnectAttempts = 0;
    this.clearTimers();
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.openSocket();
  }

  private setStatus(next: MultiplayerStatus): void {
    this.status = next;
    this.callbacks.onStatus(next);
  }

  private getWsUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }

  private openSocket(): void {
    if (this.disposed) return;
    this.clearTimers();
    this.setStatus(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.getWsUrl());
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      if (this.disposed || this.ws !== socket) return;
      this.reconnectAttempts = 0;
      this.setStatus('connected');
      this.send({
        type: 'hello',
        name: this.name,
        roomId: this.roomId,
        vehicleId: this.vehicleId,
        level: this.level,
      });
      this.send({ type: 'ping', t: Date.now() });
      this.pingTimer = window.setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.send({ type: 'ping', t: Date.now() });
        }
      }, 6000);
    };

    socket.onmessage = (event) => {
      if (this.disposed || typeof event.data !== 'string') return;
      let msg: ServerToClientMessage;
      try {
        msg = JSON.parse(event.data) as ServerToClientMessage;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'welcome':
          this.callbacks.onWelcome({
            selfId: msg.id,
            name: msg.name,
            color: msg.color,
            roomId: msg.roomId,
            players: msg.players,
            messages: msg.messages,
            rooms: msg.rooms,
          });
          break;
        case 'player:joined':
          this.callbacks.onPlayerJoined(msg.player);
          break;
        case 'player:left':
          this.callbacks.onPlayerLeft(msg.id);
          break;
        case 'player:state':
          this.callbacks.onPlayerState(msg.player);
          break;
        case 'player:profile':
          this.callbacks.onPlayerProfile({
            id: msg.id,
            name: msg.name,
            vehicleId: msg.vehicleId,
            level: msg.level,
          });
          break;
        case 'chat:message':
          this.callbacks.onChatMessage(msg.message);
          break;
        case 'rooms:update':
          this.callbacks.onRoomsUpdate(msg.rooms);
          break;
        case 'pong':
          this.callbacks.onPing(Math.max(1, Math.round(Date.now() - msg.t)));
          break;
        case 'error':
          this.callbacks.onError(msg.message);
          break;
      }
    };

    socket.onclose = () => {
      if (this.disposed || this.ws !== socket) return;
      this.ws = null;
      this.clearPing();
      this.scheduleReconnect();
    };

    socket.onerror = () => {
      // onclose handles reconnect cleanly
    };
  }

  private scheduleReconnect(): void {
    if (this.disposed) return;
    this.setStatus('reconnecting');
    const delay = Math.min(6000, 1000 * Math.pow(1.6, this.reconnectAttempts++));
    this.reconnectTimer = window.setTimeout(() => this.openSocket(), delay);
  }

  private clearPing(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearPing();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private send(msg: ClientToServerMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public sendState(state: PlayerSyncPayload): void {
    this.send({ type: 'player:state', state });
  }

  public updateProfile(opts: { name?: string; vehicleId?: VehicleId; level?: number }): void {
    if (opts.name !== undefined) this.name = sanitizeDriverName(opts.name);
    if (opts.vehicleId !== undefined) this.vehicleId = opts.vehicleId;
    if (opts.level !== undefined) this.level = opts.level;
    this.send({
      type: 'player:profile',
      name: opts.name !== undefined ? this.name : undefined,
      vehicleId: opts.vehicleId,
      level: opts.level,
    });
  }

  public switchRoom(roomId: string): void {
    const clean = sanitizeRoomId(roomId);
    this.roomId = clean;
    this.send({ type: 'room:switch', roomId: clean });
  }

  public sendChat(text: string): void {
    this.send({ type: 'chat:send', text });
  }

  public getStatus(): MultiplayerStatus {
    return this.status;
  }

  public dispose(): void {
    this.disposed = true;
    this.clearTimers();
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.status = 'disconnected';
  }
}

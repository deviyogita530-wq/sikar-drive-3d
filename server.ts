import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type { ChatMessage, RemotePlayerState, RoomSummary } from './src/types.ts';
import {
  AVAILABLE_ROOMS,
  clampFinite,
  DEFAULT_DOORS,
  isValidVehicleId,
  sanitizeChatText,
  sanitizeDriverName,
  sanitizePlayerSync,
  sanitizeRoomId,
  type ClientToServerMessage,
  type ServerToClientMessage,
} from './src/sim/multiplayerProtocol.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const MAX_CHAT_HISTORY = 32;
const MAX_PLAYERS_PER_ROOM = 32;

const PLAYER_COLORS = [
  '#f59e0b',
  '#38bdf8',
  '#34d399',
  '#fb7185',
  '#a78bfa',
  '#fb923c',
  '#2dd4bf',
  '#facc15',
  '#60a5fa',
  '#f472b6',
];

interface ConnectedClient {
  socket: WebSocket;
  player: RemotePlayerState;
  isAlive: boolean;
  lastStateAt: number;
  chatTimestamps: number[];
}

const rooms = new Map<string, Map<string, ConnectedClient>>();
const roomChatHistory = new Map<string, ChatMessage[]>();

for (const room of AVAILABLE_ROOMS) {
  rooms.set(room.id, new Map());
  roomChatHistory.set(room.id, []);
}

let colorCursor = 0;

function getRoomSummaries(): RoomSummary[] {
  return AVAILABLE_ROOMS.map((r) => ({
    ...r,
    players: rooms.get(r.id)?.size ?? 0,
  }));
}

function sendJson(socket: WebSocket, msg: ServerToClientMessage): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(msg));
  }
}

function broadcastRoom(roomId: string, msg: ServerToClientMessage, excludeId?: string): void {
  const members = rooms.get(roomId);
  if (!members) return;
  const raw = JSON.stringify(msg);
  for (const [id, client] of members) {
    if (excludeId && id === excludeId) continue;
    if (client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(raw);
    }
  }
}

function broadcastAllRoomsSummary(): void {
  const payload = JSON.stringify({
    type: 'rooms:update',
    rooms: getRoomSummaries(),
  } satisfies ServerToClientMessage);
  for (const members of rooms.values()) {
    for (const client of members.values()) {
      if (client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(payload);
      }
    }
  }
}

function pushSystemMessage(roomId: string, text: string): void {
  const history = roomChatHistory.get(roomId);
  if (!history) return;
  const msg: ChatMessage = {
    id: crypto.randomUUID().slice(0, 10),
    roomId,
    kind: 'system',
    senderId: 'system',
    senderName: 'System',
    senderColor: '#94a3b8',
    text,
    timestamp: Date.now(),
  };
  history.push(msg);
  if (history.length > MAX_CHAT_HISTORY) {
    history.shift();
  }
  broadcastRoom(roomId, { type: 'chat:message', message: msg });
}

function removeClientFromRoom(client: ConnectedClient, announce = true): void {
  const room = rooms.get(client.player.roomId);
  if (!room || !room.has(client.player.id)) return;
  room.delete(client.player.id);
  broadcastRoom(client.player.roomId, { type: 'player:left', id: client.player.id });
  if (announce) {
    pushSystemMessage(client.player.roomId, `${client.player.name} left the road.`);
  }
}

function joinRoom(client: ConnectedClient, roomId: string, announce = true): boolean {
  const targetRoom = rooms.get(roomId);
  if (!targetRoom) return false;
  if (targetRoom.size >= MAX_PLAYERS_PER_ROOM) {
    sendJson(client.socket, { type: 'error', message: 'This room is currently full.' });
    return false;
  }

  client.player.roomId = roomId;
  targetRoom.set(client.player.id, client);

  const others: RemotePlayerState[] = [];
  for (const [id, peer] of targetRoom) {
    if (id !== client.player.id) {
      others.push(peer.player);
    }
  }

  sendJson(client.socket, {
    type: 'welcome',
    id: client.player.id,
    name: client.player.name,
    color: client.player.color,
    roomId,
    players: others,
    messages: roomChatHistory.get(roomId) ?? [],
    rooms: getRoomSummaries(),
  });

  broadcastRoom(roomId, { type: 'player:joined', player: client.player }, client.player.id);
  if (announce) {
    pushSystemMessage(roomId, `${client.player.name} joined ${AVAILABLE_ROOMS.find((r) => r.id === roomId)?.name ?? roomId}.`);
  }
  broadcastAllRoomsSummary();
  return true;
}

async function createAppServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.get('/api/health', (_req, res) => {
    let totalPlayers = 0;
    for (const members of rooms.values()) totalPlayers += members.size;
    res.json({ ok: true, players: totalPlayers, rooms: getRoomSummaries().length });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getRoomSummaries() });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 8192,
  });

  wss.on('connection', (socket) => {
    const id = crypto.randomUUID().slice(0, 8);
    const color = PLAYER_COLORS[colorCursor++ % PLAYER_COLORS.length];
    const defaultRoom = AVAILABLE_ROOMS[0].id;

    const client: ConnectedClient = {
      socket,
      isAlive: true,
      lastStateAt: 0,
      chatTimestamps: [],
      player: {
        id,
        name: `Driver-${id.slice(0, 4).toUpperCase()}`,
        color,
        roomId: defaultRoom,
        vehicleId: 'scorpio-black',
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
        level: 1,
        updatedAt: Date.now(),
      },
    };

    let joined = false;

    socket.on('pong', () => {
      client.isAlive = true;
    });

    socket.on('message', (data) => {
      let parsed: ClientToServerMessage;
      try {
        const text = typeof data === 'string' ? data : data.toString('utf8');
        const raw = JSON.parse(text);
        if (!raw || typeof raw !== 'object' || typeof raw.type !== 'string') return;
        parsed = raw as ClientToServerMessage;
      } catch {
        return;
      }

      const now = Date.now();

      switch (parsed.type) {
        case 'hello': {
          client.player.name = sanitizeDriverName(parsed.name);
          if (isValidVehicleId(parsed.vehicleId)) {
            client.player.vehicleId = parsed.vehicleId;
          }
          client.player.level = Math.round(clampFinite(parsed.level, 1, 50, 1));
          const targetRoom = sanitizeRoomId(parsed.roomId);
          if (joined) {
            if (targetRoom !== client.player.roomId) {
              removeClientFromRoom(client, true);
              joinRoom(client, targetRoom, true);
            } else {
              broadcastRoom(
                client.player.roomId,
                {
                  type: 'player:profile',
                  id: client.player.id,
                  name: client.player.name,
                  vehicleId: client.player.vehicleId,
                  level: client.player.level,
                },
                client.player.id,
              );
            }
          } else {
            joined = joinRoom(client, targetRoom, true);
          }
          break;
        }

        case 'player:state': {
          if (!joined) return;
          if (now - client.lastStateAt < 25) return; // guard against state floods
          client.lastStateAt = now;
          const synced = sanitizePlayerSync(parsed.state, client.player);
          Object.assign(client.player, synced, { updatedAt: now });
          broadcastRoom(
            client.player.roomId,
            { type: 'player:state', player: client.player },
            client.player.id,
          );
          break;
        }

        case 'player:profile': {
          if (!joined) return;
          if (parsed.name !== undefined) {
            client.player.name = sanitizeDriverName(parsed.name);
          }
          if (parsed.vehicleId !== undefined && isValidVehicleId(parsed.vehicleId)) {
            client.player.vehicleId = parsed.vehicleId;
          }
          if (parsed.level !== undefined) {
            client.player.level = Math.round(clampFinite(parsed.level, 1, 50, client.player.level));
          }
          broadcastRoom(
            client.player.roomId,
            {
              type: 'player:profile',
              id: client.player.id,
              name: client.player.name,
              vehicleId: client.player.vehicleId,
              level: client.player.level,
            },
            client.player.id,
          );
          break;
        }

        case 'room:switch': {
          if (!joined) return;
          const nextRoom = sanitizeRoomId(parsed.roomId);
          if (nextRoom === client.player.roomId) return;
          const targetRoom = rooms.get(nextRoom);
          if (!targetRoom || targetRoom.size >= MAX_PLAYERS_PER_ROOM) {
            sendJson(socket, { type: 'error', message: 'Selected room is full.' });
            return;
          }
          removeClientFromRoom(client, true);
          joinRoom(client, nextRoom, true);
          break;
        }

        case 'chat:send': {
          if (!joined) return;
          const cleanText = sanitizeChatText(parsed.text);
          if (!cleanText) return;

          // Per-socket rate limit: max 5 messages per 4s, min 300ms gap
          client.chatTimestamps = client.chatTimestamps.filter((ts) => now - ts < 4000);
          const last = client.chatTimestamps[client.chatTimestamps.length - 1] ?? 0;
          if (now - last < 300 || client.chatTimestamps.length >= 5) {
            sendJson(socket, { type: 'error', message: 'Slow down a moment before sending another message.' });
            return;
          }
          client.chatTimestamps.push(now);

          const msg: ChatMessage = {
            id: crypto.randomUUID().slice(0, 10),
            roomId: client.player.roomId,
            kind: 'chat',
            senderId: client.player.id,
            senderName: client.player.name,
            senderColor: client.player.color,
            text: cleanText,
            timestamp: now,
          };
          const history = roomChatHistory.get(client.player.roomId);
          if (history) {
            history.push(msg);
            if (history.length > MAX_CHAT_HISTORY) history.shift();
          }
          broadcastRoom(client.player.roomId, { type: 'chat:message', message: msg });
          break;
        }

        case 'ping': {
          const clientTime = clampFinite(parsed.t, 0, Number.MAX_SAFE_INTEGER, now);
          sendJson(socket, { type: 'pong', t: clientTime, serverTime: now });
          break;
        }
      }
    });

    socket.on('close', () => {
      if (joined) {
        removeClientFromRoom(client, true);
        broadcastAllRoomsSummary();
      }
    });

    socket.on('error', () => {
      if (joined) {
        removeClientFromRoom(client, false);
        broadcastAllRoomsSummary();
      }
    });
  });

  // Periodic heartbeat to clear stale/half-open connections
  const heartbeat = setInterval(() => {
    for (const members of rooms.values()) {
      for (const client of members.values()) {
        if (!client.isAlive) {
          removeClientFromRoom(client, false);
          client.socket.terminate();
          continue;
        }
        client.isAlive = false;
        if (client.socket.readyState === WebSocket.OPEN) {
          client.socket.ping();
        }
      }
    }
  }, 25000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  // Frontend mounting (Vite middleware in dev, dist/ in production)
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.use((req, res) => {
        if (req.path.startsWith('/api/') || req.path === '/ws') {
          res.status(404).json({ error: 'Not found' });
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Sikar Drive 3D server running on http://localhost:${PORT} (ws path /ws)`);
  });
}

createAppServer().catch((err) => {
  console.error('Failed to start Sikar Drive server:', err);
  process.exit(1);
});

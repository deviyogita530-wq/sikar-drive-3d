import type {
  ChatMessage,
  DoorState,
  HeadlightMode,
  RemotePlayerState,
  RoomSummary,
  VehicleId,
} from '../types';

export const MAX_CHAT_LENGTH = 180;
export const MAX_NAME_LENGTH = 18;
export const MAX_UPGRADE_TIER = 3;
export const PEER_ID_PREFIX = 'sikar-drive-';

export const PLAYER_COLORS: readonly string[] = [
  '#f59e0b',
  '#38bdf8',
  '#34d399',
  '#f472b6',
  '#fb923c',
  '#a78bfa',
  '#2dd4bf',
  '#facc15',
];

export const VALID_VEHICLE_IDS: readonly VehicleId[] = [
  'scorpio-black',
  'scorpio-white',
  'fortuner',
  'thar',
  'creta',
];

export const AVAILABLE_ROOMS: RoomSummary[] = [
  { id: 'sikar-main', name: 'Sikar City', description: 'Kalyan Circle & Piprali free-roam', players: 0 },
  { id: 'nh52-cruise', name: 'NH-52 Highway', description: 'High-speed dhaba convoy runs', players: 0 },
  { id: 'desert-rally', name: 'Harsh Nath Dunes', description: 'Off-road 4x4 trails & time trials', players: 0 },
];

export const DEFAULT_DOORS: DoorState = {
  fl: false,
  fr: false,
  rl: false,
  rr: false,
  hood: false,
  tailgate: false,
};

export interface PlayerSyncPayload {
  vehicleId: VehicleId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  steerAngle: number;
  wheelSpin: number;
  bodyRoll: number;
  bodyPitch: number;
  speedKmh: number;
  headlightMode: HeadlightMode;
  brakeOn: boolean;
  reverseOn: boolean;
  leftBlink: boolean;
  rightBlink: boolean;
  engineOn: boolean;
  doors: DoorState;
  level: number;
}

export type ClientToServerMessage =
  | { type: 'hello'; name: string; roomId: string; vehicleId: VehicleId; level: number }
  | { type: 'player:state'; state: PlayerSyncPayload }
  | { type: 'player:profile'; name?: string; vehicleId?: VehicleId; level?: number }
  | { type: 'room:switch'; roomId: string }
  | { type: 'chat:send'; text: string }
  | { type: 'ping'; t: number };

export type ServerToClientMessage =
  | {
      type: 'welcome';
      id: string;
      name: string;
      color: string;
      roomId: string;
      players: RemotePlayerState[];
      messages: ChatMessage[];
      rooms: RoomSummary[];
    }
  | { type: 'player:joined'; player: RemotePlayerState }
  | { type: 'player:left'; id: string }
  | { type: 'player:state'; player: RemotePlayerState }
  | { type: 'player:profile'; id: string; name: string; vehicleId: VehicleId; level: number }
  | { type: 'chat:message'; message: ChatMessage }
  | { type: 'rooms:update'; rooms: RoomSummary[] }
  | { type: 'error'; message: string }
  | { type: 'pong'; t: number; serverTime: number };

export type PeerWireMessage =
  | { type: 'hello'; id: string; name: string; vehicleId: VehicleId; level: number; state: PlayerSyncPayload }
  | {
      type: 'welcome';
      selfId: string;
      selfColor: string;
      roomCode: string;
      hostId: string;
      roomStarted: boolean;
      players: RemotePlayerState[];
      messages: ChatMessage[];
    }
  | { type: 'player:joined'; player: RemotePlayerState }
  | { type: 'player:left'; id: string }
  | { type: 'player:state'; id: string; state: PlayerSyncPayload; updatedAt: number }
  | { type: 'player:profile'; id: string; name: string; vehicleId: VehicleId; level: number }
  | { type: 'chat:send'; text: string }
  | { type: 'chat:message'; message: ChatMessage }
  | { type: 'room:started' }
  | { type: 'ping'; t: number }
  | { type: 'pong'; t: number };

export function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function isValidVehicleId(value: unknown): value is VehicleId {
  return typeof value === 'string' && (VALID_VEHICLE_IDS as readonly string[]).includes(value);
}

export function sanitizeRoomId(value: unknown): string {
  if (typeof value !== 'string') return AVAILABLE_ROOMS[0].id;
  const trimmed = value.trim().toLowerCase();
  const matched = AVAILABLE_ROOMS.find((r) => r.id === trimmed);
  return matched ? matched.id : AVAILABLE_ROOMS[0].id;
}

export function sanitizeDriverName(value: unknown): string {
  if (typeof value !== 'string') return 'Driver';
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
  return cleaned.length >= 2 ? cleaned : 'Driver';
}

export function sanitizeChatText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CHAT_LENGTH);
}

export function sanitizeDoors(raw: unknown): DoorState {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_DOORS };
  const d = raw as Record<string, unknown>;
  return {
    fl: Boolean(d.fl),
    fr: Boolean(d.fr),
    rl: Boolean(d.rl),
    rr: Boolean(d.rr),
    hood: Boolean(d.hood),
    tailgate: Boolean(d.tailgate),
  };
}

export function sanitizePlayerSync(raw: unknown, fallback: RemotePlayerState): PlayerSyncPayload {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawLight = clampFinite(s.headlightMode, 0, 3, fallback.headlightMode);
  return {
    vehicleId: isValidVehicleId(s.vehicleId) ? s.vehicleId : fallback.vehicleId,
    x: clampFinite(s.x, -700, 700, fallback.x),
    y: clampFinite(s.y, -2, 30, fallback.y),
    z: clampFinite(s.z, -700, 700, fallback.z),
    vx: clampFinite(s.vx, -120, 120, 0),
    vz: clampFinite(s.vz, -120, 120, 0),
    yaw: clampFinite(s.yaw, -Math.PI * 100, Math.PI * 100, fallback.yaw),
    steerAngle: clampFinite(s.steerAngle, -0.9, 0.9, 0),
    wheelSpin: clampFinite(s.wheelSpin, -1e6, 1e6, fallback.wheelSpin),
    bodyRoll: clampFinite(s.bodyRoll, -0.25, 0.25, 0),
    bodyPitch: clampFinite(s.bodyPitch, -0.2, 0.2, 0),
    speedKmh: clampFinite(s.speedKmh, 0, 320, 0),
    headlightMode: Math.round(rawLight) as HeadlightMode,
    brakeOn: Boolean(s.brakeOn),
    reverseOn: Boolean(s.reverseOn),
    leftBlink: Boolean(s.leftBlink),
    rightBlink: Boolean(s.rightBlink),
    engineOn: s.engineOn === undefined ? true : Boolean(s.engineOn),
    doors: sanitizeDoors(s.doors),
    level: Math.round(clampFinite(s.level, 1, 50, fallback.level)),
  };
}

/**
 * Shortest-arc angular interpolation so vehicle headings never spin 350° across ±π.
 */
export function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export function formatTimeSec(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function generateRoomCode(rng: () => number = Math.random): string {
  const num = Math.floor(100 + Math.min(0.999999, Math.max(0, rng())) * 900);
  return `SKR${num}`;
}

export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z0-9]{4,10}$/.test(code);
}

export function roomCodeToPeerId(code: string): string {
  return `${PEER_ID_PREFIX}${normalizeRoomCode(code)}`;
}

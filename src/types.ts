export type GameState = 'title' | 'playing' | 'paused';

export type VehicleId = 'scorpio-black' | 'scorpio-white' | 'fortuner' | 'thar' | 'creta';

export type Gear = 'P' | 'R' | 'N' | 'D' | 'S';

export type HeadlightMode = 0 | 1 | 2 | 3; // 0: Off, 1: DRL, 2: Low Beam, 3: High Beam + Fog

export type CameraMode = 'chase' | 'cockpit' | 'hood' | 'orbit';

export type TimeOfDay = 'morning' | 'noon' | 'golden' | 'night';

export type GraphicsQuality = 'low' | 'high' | 'ultra';

export type SteeringStyle = 'buttons' | 'wheel';

export type DoorId = 'fl' | 'fr' | 'rl' | 'rr' | 'hood' | 'tailgate';

export type SurfaceType = 'asphalt' | 'dirt' | 'plaza' | 'speed_breaker' | 'offroad';

export interface DoorState {
  fl: boolean; // Front Left (passenger side in RHD India)
  fr: boolean; // Front Right (driver side in RHD India)
  rl: boolean;
  rr: boolean;
  hood: boolean;
  tailgate: boolean;
}

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  shortName: string;
  category: string;
  paintColor: number;
  paintHex: string;
  secondaryColor: number;
  interiorColor: number;
  metalness: number;
  roughness: number;
  clearcoat: number;
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  trackWidth: number;
  wheelRadius: number;
  wheelWidth: number;
  groundClearance: number;
  maxSpeedKmh: number;
  enginePower: number; // acceleration factor m/s^2 baseline
  brakePower: number;
  mass: number;
  stiffness: number;
  damping: number;
  maxSteerDeg: number;
  gripLateral: number;
  bodyRollFactor: number;
  pitchFactor: number;
  rpmIdle: number;
  rpmRedline: number;
  driverSeatOffset: { x: number; y: number; z: number };
  cockpitCameraOffset: { x: number; y: number; z: number };
  hoodCameraOffset: { x: number; y: number; z: number };
}

export type MissionType = 'delivery' | 'time-trial' | 'checkpoint';

export type MissionDifficulty = 'easy' | 'medium' | 'hard';

export interface MissionCheckpoint {
  x: number;
  z: number;
  label: string;
}

export interface MissionDef {
  id: string;
  title: string;
  description: string;
  type: MissionType;
  difficulty: MissionDifficulty;
  startLandmarkId: string;
  startName: string;
  startX: number;
  startZ: number;
  checkpoints: MissionCheckpoint[];
  timeLimitSec: number;
  rewardCash: number;
  bonusTimeSec: number;
  bonusCash: number;
  xpReward: number;
  accentColor: string;
}

export type UpgradeCategory = 'engine' | 'turbo' | 'brakes' | 'suspension' | 'tires';

export type UpgradeState = Record<UpgradeCategory, number>;

export interface MissionRecord {
  count: number;
  bestTimeSec: number;
}

export interface CareerState {
  cash: number;
  xp: number;
  totalEarned: number;
  completedMissions: Record<string, MissionRecord>;
  upgrades: UpgradeState;
}

export interface ActiveMissionState {
  missionId: string;
  checkpointIndex: number;
  elapsedSec: number;
  remainingSec: number;
  totalCheckpoints: number;
  distanceToTarget: number;
  targetLabel: string;
  targetX: number;
  targetZ: number;
}

export interface MissionOutcome {
  status: 'completed' | 'failed';
  missionId: string;
  missionTitle: string;
  baseReward: number;
  timeBonus: number;
  totalReward: number;
  xpEarned: number;
  elapsedSec: number;
  newBest: boolean;
}

export type MultiplayerStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export type PeerRoomRole = 'none' | 'host' | 'guest';

export interface RemotePlayerState {
  id: string;
  name: string;
  color: string;
  roomId: string;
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
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  kind: 'chat' | 'system';
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  timestamp: number;
}

export interface RoomSummary {
  id: string;
  name: string;
  description: string;
  players: number;
}

export interface HudTelemetry {
  speedKmh: number;
  rpm: number;
  rpmRatio: number; // 0..1
  gear: Gear;
  autoGearNum: number; // 1..6 when in D/S
  engineOn: boolean;
  headlightMode: HeadlightMode;
  leftIndicator: boolean;
  rightIndicator: boolean;
  hazards: boolean;
  indicatorBlinkOn: boolean;
  handbrake: boolean;
  surface: SurfaceType;
  zoneName: string;
  onFoot: boolean;
  nearDriverDoor: boolean;
  transitioningEntry: boolean;
  hoveredDoor: DoorId | null;
  doors: DoorState;
  vehicleId: VehicleId;
  cameraMode: CameraMode;
  timeOfDay: TimeOfDay;
  quality: GraphicsQuality;
  motionBlur: boolean;
  muted: boolean;
  hornActive: boolean;
  x: number;
  z: number;
  yaw: number;
  driftFactor: number;
  nearbyMissionId: string | null;
  nearbyMissionName: string | null;
  customModelName: string | null;
  customModelLoading: boolean;
  customModelError: string | null;
  customModelFlipped: boolean;
}

export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
  walkX: number; // -1..1
  walkY: number; // -1..1 (forward positive)
}

export interface MapCollider {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  kind: 'building' | 'monument' | 'pillar';
  radius?: number;
}

export interface MapLandmark {
  id: string;
  name: string;
  shortName: string;
  x: number;
  z: number;
  color: string;
}

export interface SpeedBreakerDef {
  id: string;
  x: number;
  z: number;
  width: number; // perpendicular to road
  depth: number; // along road
  height: number;
  axis: 'x' | 'z'; // direction of travel across it
}

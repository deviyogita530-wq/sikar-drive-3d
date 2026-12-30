import type { ControlInput, Gear, SurfaceType, VehicleId, VehicleSpec } from '../types';
import { getGroundHeightAt, getSurfaceAt, resolveWorldCollision } from './mapData';

export const VEHICLE_SPECS: Record<VehicleId, VehicleSpec> = {
  'scorpio-black': {
    id: 'scorpio-black',
    name: 'Mahindra Scorpio-N',
    shortName: 'Scorpio-N Black',
    category: 'SUV · Napoli Black',
    paintColor: 0x101318,
    paintHex: '#151921',
    secondaryColor: 0x262b34,
    interiorColor: 0x3b261c,
    metalness: 0.72,
    roughness: 0.16,
    clearcoat: 1.0,
    length: 4.66,
    width: 1.92,
    height: 1.86,
    wheelbase: 2.75,
    trackWidth: 1.62,
    wheelRadius: 0.39,
    wheelWidth: 0.26,
    groundClearance: 0.24,
    maxSpeedKmh: 168,
    enginePower: 11.4,
    brakePower: 18.0,
    mass: 2100,
    stiffness: 42,
    damping: 7.4,
    maxSteerDeg: 33,
    gripLateral: 8.6,
    bodyRollFactor: 0.055,
    pitchFactor: 0.032,
    rpmIdle: 820,
    rpmRedline: 4800,
    driverSeatOffset: { x: 0.43, y: 0.96, z: -0.18 },
    cockpitCameraOffset: { x: 0.43, y: 1.32, z: 0.30 },
    hoodCameraOffset: { x: 0, y: 1.34, z: -1.35 },
  },
  'scorpio-white': {
    id: 'scorpio-white',
    name: 'Mahindra Scorpio Classic',
    shortName: 'Scorpio White',
    category: 'SUV · Everest White',
    paintColor: 0xf1f3f6,
    paintHex: '#eceff3',
    secondaryColor: 0x252a32,
    interiorColor: 0x2c2825,
    metalness: 0.24,
    roughness: 0.2,
    clearcoat: 1.0,
    length: 4.55,
    width: 1.86,
    height: 1.92,
    wheelbase: 2.68,
    trackWidth: 1.58,
    wheelRadius: 0.39,
    wheelWidth: 0.25,
    groundClearance: 0.26,
    maxSpeedKmh: 160,
    enginePower: 10.6,
    brakePower: 17.5,
    mass: 2050,
    stiffness: 38,
    damping: 7.0,
    maxSteerDeg: 34,
    gripLateral: 8.2,
    bodyRollFactor: 0.068,
    pitchFactor: 0.036,
    rpmIdle: 850,
    rpmRedline: 4600,
    driverSeatOffset: { x: 0.42, y: 0.98, z: -0.15 },
    cockpitCameraOffset: { x: 0.42, y: 1.36, z: 0.30 },
    hoodCameraOffset: { x: 0, y: 1.38, z: -1.28 },
  },
  fortuner: {
    id: 'fortuner',
    name: 'Toyota Fortuner Legender',
    shortName: 'Fortuner Legender',
    category: 'Flagship SUV · Pearl White',
    paintColor: 0xeaecef,
    paintHex: '#e6e8ec',
    secondaryColor: 0x111318,
    interiorColor: 0x2e1b1d,
    metalness: 0.35,
    roughness: 0.16,
    clearcoat: 1.0,
    length: 4.80,
    width: 1.90,
    height: 1.84,
    wheelbase: 2.75,
    trackWidth: 1.62,
    wheelRadius: 0.40,
    wheelWidth: 0.27,
    groundClearance: 0.26,
    maxSpeedKmh: 185,
    enginePower: 13.0,
    brakePower: 19.5,
    mass: 2210,
    stiffness: 46,
    damping: 8.0,
    maxSteerDeg: 32,
    gripLateral: 9.2,
    bodyRollFactor: 0.048,
    pitchFactor: 0.028,
    rpmIdle: 780,
    rpmRedline: 4600,
    driverSeatOffset: { x: 0.44, y: 0.95, z: -0.16 },
    cockpitCameraOffset: { x: 0.44, y: 1.30, z: 0.28 },
    hoodCameraOffset: { x: 0, y: 1.34, z: -1.42 },
  },
  thar: {
    id: 'thar',
    name: 'Mahindra Thar 4x4',
    shortName: 'Thar 4x4',
    category: 'Off-Roader · Napoli Red',
    paintColor: 0x991b1b,
    paintHex: '#9f1d22',
    secondaryColor: 0x181b20,
    interiorColor: 0x1e2026,
    metalness: 0.45,
    roughness: 0.22,
    clearcoat: 0.95,
    length: 4.02,
    width: 1.86,
    height: 1.88,
    wheelbase: 2.45,
    trackWidth: 1.62,
    wheelRadius: 0.42,
    wheelWidth: 0.29,
    groundClearance: 0.30,
    maxSpeedKmh: 152,
    enginePower: 11.2,
    brakePower: 16.5,
    mass: 1880,
    stiffness: 36,
    damping: 6.4,
    maxSteerDeg: 36,
    gripLateral: 8.0,
    bodyRollFactor: 0.072,
    pitchFactor: 0.040,
    rpmIdle: 860,
    rpmRedline: 5000,
    driverSeatOffset: { x: 0.41, y: 1.0, z: 0.04 },
    cockpitCameraOffset: { x: 0.41, y: 1.38, z: 0.42 },
    hoodCameraOffset: { x: 0, y: 1.38, z: -1.12 },
  },
  creta: {
    id: 'creta',
    name: 'Hyundai Creta SX',
    shortName: 'Creta SX',
    category: 'City SUV · Titan Grey',
    paintColor: 0x3b4859,
    paintHex: '#3f4f63',
    secondaryColor: 0x16191f,
    interiorColor: 0x262930,
    metalness: 0.62,
    roughness: 0.18,
    clearcoat: 1.0,
    length: 4.33,
    width: 1.80,
    height: 1.64,
    wheelbase: 2.61,
    trackWidth: 1.56,
    wheelRadius: 0.34,
    wheelWidth: 0.22,
    groundClearance: 0.20,
    maxSpeedKmh: 174,
    enginePower: 12.0,
    brakePower: 18.8,
    mass: 1460,
    stiffness: 48,
    damping: 8.6,
    maxSteerDeg: 35,
    gripLateral: 9.8,
    bodyRollFactor: 0.036,
    pitchFactor: 0.025,
    rpmIdle: 760,
    rpmRedline: 6200,
    driverSeatOffset: { x: 0.39, y: 0.78, z: -0.14 },
    cockpitCameraOffset: { x: 0.39, y: 1.14, z: 0.28 },
    hoodCameraOffset: { x: 0, y: 1.12, z: -1.22 },
  },
};

export const VEHICLE_LIST: VehicleSpec[] = [
  VEHICLE_SPECS['scorpio-black'],
  VEHICLE_SPECS['scorpio-white'],
  VEHICLE_SPECS.fortuner,
  VEHICLE_SPECS.thar,
  VEHICLE_SPECS.creta,
];

export interface VehicleState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number; // radians; 0 faces -Z (North)
  yawRate: number;
  steerAngle: number; // current front wheel angle (rad)
  wheelSpin: number; // cumulative rotation (rad)
  rpm: number;
  gear: Gear;
  autoGearNum: number; // 1..6
  engineOn: boolean;
  bodyRoll: number; // rad around forward axis
  bodyPitch: number; // rad around right axis
  suspHeave: number; // vertical bounce offset
  suspVel: number;
  speedKmh: number;
  signedSpeedMs: number;
  driftFactor: number; // 0..1
  brakeLightsOn: boolean;
  reverseLightsOn: boolean;
  surface: SurfaceType;
  collisionImpulse: number;
}

export function createInitialVehicleState(x = -4.5, z = 48, yaw = 0): VehicleState {
  const y = getGroundHeightAt(x, z);
  return {
    x,
    y,
    z,
    vx: 0,
    vz: 0,
    yaw,
    yawRate: 0,
    steerAngle: 0,
    wheelSpin: 0,
    rpm: 820,
    gear: 'D',
    autoGearNum: 1,
    engineOn: true,
    bodyRoll: 0,
    bodyPitch: 0,
    suspHeave: 0,
    suspVel: 0,
    speedKmh: 0,
    signedSpeedMs: 0,
    driftFactor: 0,
    brakeLightsOn: false,
    reverseLightsOn: false,
    surface: getSurfaceAt(x, z),
    collisionImpulse: 0,
  };
}

// 6-speed automatic gear thresholds (km/h)
const GEAR_MAX_SPEEDS = [0, 26, 52, 82, 114, 148, 210];

export function computeAutoGearAndRpm(
  absSpeedKmh: number,
  gear: Gear,
  throttle: number,
  engineOn: boolean,
  spec: VehicleSpec,
  prevRpm: number,
  dt: number,
): { gearNum: number; rpm: number } {
  if (!engineOn) {
    const decayed = prevRpm + (0 - prevRpm) * Math.min(1, dt * 6);
    return { gearNum: 1, rpm: Math.max(0, decayed) };
  }

  if (gear === 'P' || gear === 'N') {
    const targetRpm = spec.rpmIdle + throttle * (spec.rpmRedline - spec.rpmIdle) * 0.72;
    return {
      gearNum: 1,
      rpm: prevRpm + (targetRpm - prevRpm) * Math.min(1, dt * 9),
    };
  }

  if (gear === 'R') {
    const ratio = Math.min(1, absSpeedKmh / 42);
    const targetRpm = spec.rpmIdle + ratio * (spec.rpmRedline - spec.rpmIdle) * 0.75 + throttle * 450;
    return {
      gearNum: 1,
      rpm: prevRpm + (Math.min(spec.rpmRedline, targetRpm) - prevRpm) * Math.min(1, dt * 8),
    };
  }

  // Sport mode shifts later for higher RPM & sound
  const shiftScale = gear === 'S' ? 1.18 : 1.0;
  let gearNum = 1;
  for (let g = 1; g <= 6; g++) {
    if (absSpeedKmh <= GEAR_MAX_SPEEDS[g] * shiftScale || g === 6) {
      gearNum = g;
      break;
    }
  }
  const minG = GEAR_MAX_SPEEDS[gearNum - 1] * shiftScale;
  const maxG = Math.max(minG + 18, GEAR_MAX_SPEEDS[gearNum] * shiftScale);
  const ratio = Math.max(0, Math.min(1.05, (absSpeedKmh - minG) / (maxG - minG)));
  const minRpmFactor = gearNum === 1 ? 0 : 0.36;
  const targetRpm = Math.min(
    spec.rpmRedline,
    spec.rpmIdle + (minRpmFactor + ratio * (0.94 - minRpmFactor)) * (spec.rpmRedline - spec.rpmIdle) * (gear === 'S' ? 1.05 : 0.92) +
      throttle * 280,
  );
  return {
    gearNum,
    rpm: prevRpm + (targetRpm - prevRpm) * Math.min(1, dt * 8.5),
  };
}

/**
 * Step the vehicle physics simulation with pure deterministic math (no Three.js dependency).
 */
export function stepVehiclePhysics(
  state: VehicleState,
  spec: VehicleSpec,
  input: ControlInput,
  rawDt: number,
): VehicleState {
  const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
  state.collisionImpulse = 0;

  // Forward & Right basis in XZ plane (yaw=0 -> forward = (0, -1), right = (1, 0))
  const fwdX = Math.sin(state.yaw);
  const fwdZ = -Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = Math.sin(state.yaw);

  // Decompose current velocity into local longitudinal & lateral components
  let vLong = state.vx * fwdX + state.vz * fwdZ;
  let vLat = state.vx * rightX + state.vz * rightZ;

  // Surface detection & grip/drag tuning
  const surface = getSurfaceAt(state.x, state.z);
  state.surface = surface;
  const onLooseSurface = surface === 'dirt' || surface === 'offroad';
  const surfaceGrip = surface === 'asphalt' || surface === 'plaza' || surface === 'speed_breaker' ? 1.0 : 0.68;
  const rollingDrag = surface === 'asphalt' ? 0.42 : surface === 'dirt' ? 1.05 : 1.55;

  // Steering angle with speed-sensitive narrowing & smooth return
  const speedMs = Math.abs(vLong);
  const maxSteerRad = (spec.maxSteerDeg * Math.PI) / 180;
  const speedFactor = 1 / (1 + speedMs * 0.042);
  const targetSteer = -input.steer * maxSteerRad * Math.max(0.32, speedFactor);
  const steerLerp = input.steer !== 0 ? 7.5 : 10.5;
  state.steerAngle += (targetSteer - state.steerAngle) * Math.min(1, dt * steerLerp);

  // Engine drive & gear handling
  const sportBoost = state.gear === 'S' ? 1.24 : 1.0;
  const throttle = state.engineOn ? Math.max(0, Math.min(1, input.throttle)) : 0;
  const brake = Math.max(0, Math.min(1, input.brake));
  const handbrake = input.handbrake;

  let accelLong = 0;
  let brakeActive = brake > 0.05 || handbrake;

  if (state.gear === 'P') {
    // Park lock holds car firmly
    vLong *= Math.max(0, 1 - dt * 10);
    vLat *= Math.max(0, 1 - dt * 12);
    if (Math.abs(vLong) < 0.05) vLong = 0;
  } else if (state.gear === 'N') {
    if (brake > 0) {
      const decel = spec.brakePower * brake;
      if (Math.abs(vLong) <= decel * dt) vLong = 0;
      else vLong -= Math.sign(vLong) * decel * dt;
    }
  } else if (state.gear === 'R') {
    if (throttle > 0) {
      const maxRevMs = 42 / 3.6;
      if (vLong > 0.2) {
        accelLong = -spec.brakePower * throttle;
        brakeActive = true;
      } else if (Math.abs(vLong) < maxRevMs) {
        accelLong = -spec.enginePower * 0.65 * throttle;
      }
    }
    if (brake > 0) {
      const decel = spec.brakePower * brake;
      if (Math.abs(vLong) <= decel * dt) vLong = 0;
      else vLong -= Math.sign(vLong) * decel * dt;
    }
  } else {
    // D or S mode
    const maxFwdMs = (spec.maxSpeedKmh * (state.gear === 'S' ? 1.08 : 1.0)) / 3.6;
    if (throttle > 0) {
      if (vLong < -0.2) {
        accelLong = spec.brakePower * throttle;
        brakeActive = true;
      } else {
        // Taper torque near top speed for realistic highway pull
        const speedFrac = Math.max(0, Math.min(1, vLong / maxFwdMs));
        accelLong = spec.enginePower * sportBoost * throttle * (1.0 - speedFrac * speedFrac * 0.72);
      }
    }
    if (brake > 0) {
      if (vLong > 0.35) {
        const decel = spec.brakePower * brake;
        vLong = Math.max(0, vLong - decel * dt);
      } else if (state.engineOn && vLong >= -11) {
        // Seamless reverse when holding brake/S while stopped in D
        accelLong = -spec.enginePower * 0.45 * brake;
        brakeActive = false;
      }
    }
  }

  // Handbrake decel + rear slip
  if (handbrake) {
    const decel = spec.brakePower * 0.58;
    if (Math.abs(vLong) <= decel * dt) vLong = 0;
    else vLong -= Math.sign(vLong) * decel * dt;
  }

  // Apply longitudinal acceleration & aerodynamic/rolling drag
  vLong += accelLong * dt;
  const aeroDrag = 0.0048 * vLong * Math.abs(vLong);
  const dragDecel = (rollingDrag + Math.abs(aeroDrag)) * dt;
  if (Math.abs(vLong) > 0.01) {
    const nextV = vLong - Math.sign(vLong) * Math.min(Math.abs(vLong), dragDecel * (throttle < 0.05 ? 1.3 : 0.6));
    vLong = nextV;
  } else if (throttle < 0.02 && brake < 0.02) {
    vLong = 0;
  }

  // Yaw / steering dynamics
  // Note: steerAngle > 0 turns front wheels LEFT (-X) and steering wheel CCW (left).
  // In world XZ (yaw=0 faces -Z North, +X is Right/East), turning LEFT requires negative yawRate.
  const turnSpeed = Math.abs(vLong);
  const dirSign = vLong >= -0.05 ? 1 : -1;
  const lowSpeedRamp = Math.min(1, turnSpeed / 3.0);
  const driftSlipBoost = handbrake && turnSpeed > 4 ? 1.48 : onLooseSurface && turnSpeed > 5 ? 1.18 : 1.0;
  const targetYawRate =
    -((vLong / spec.wheelbase) * Math.tan(state.steerAngle) * 1.12) * driftSlipBoost * lowSpeedRamp;

  // Smooth yaw damping
  const yawRateMax = handbrake ? 2.4 : 1.95;
  const clampedYawRate = Math.max(-yawRateMax, Math.min(yawRateMax, targetYawRate));
  const effectiveYawRate = turnSpeed > 0.15 ? clampedYawRate : 0;
  state.yawRate += (effectiveYawRate - state.yawRate) * Math.min(1, dt * 10);
  state.yaw += state.yawRate * dt;

  // Lateral grip vs handbrake drift
  const lateralGrip = spec.gripLateral * surfaceGrip * (handbrake ? 0.22 : onLooseSurface ? 0.62 : 1.0);
  // Centrifugal throw when turning adds authentic rear kick on drift
  if (handbrake && turnSpeed > 3) {
    vLat += Math.sin(state.steerAngle) * turnSpeed * 0.42 * dirSign * dt * 4.5;
  }
  vLat *= Math.max(0, 1 - Math.min(1, lateralGrip * dt));

  // Recombine into world velocity using updated yaw
  const nFwdX = Math.sin(state.yaw);
  const nFwdZ = -Math.cos(state.yaw);
  const nRightX = Math.cos(state.yaw);
  const nRightZ = Math.sin(state.yaw);
  state.vx = nFwdX * vLong + nRightX * vLat;
  state.vz = nFwdZ * vLong + nRightZ * vLat;

  // Integrate position
  const nextX = state.x + state.vx * dt;
  const nextZ = state.z + state.vz * dt;
  const col = resolveWorldCollision(nextX, nextZ, Math.max(spec.width * 0.56, 1.05));
  state.x = col.x;
  state.z = col.z;

  if (col.hit) {
    const vn = state.vx * col.nx + state.vz * col.nz;
    if (vn < 0) {
      state.collisionImpulse = Math.min(1, Math.abs(vn) / 14);
      // Slide along wall with slight bounce
      state.vx -= 1.25 * vn * col.nx;
      state.vz -= 1.25 * vn * col.nz;
      state.vx *= 0.78;
      state.vz *= 0.78;
    }
  }

  // Terrain / speed breaker vertical spring-damper suspension
  const prevY = state.y;
  const groundY = getGroundHeightAt(state.x, state.z);
  const groundDelta = groundY - prevY;
  // Speed breaker vertical impulse
  if (Math.abs(groundDelta) > 0.015 && speedMs > 1.5) {
    state.suspVel -= Math.min(2.2, Math.abs(groundDelta) * speedMs * 0.48) * (groundDelta > 0 ? 1 : -0.45);
  }
  // Roughness micro-bounce on dirt/offroad
  if (onLooseSurface && speedMs > 3) {
    const jitter = Math.sin(state.x * 3.1 + state.z * 2.3) * 0.06 * Math.min(1, speedMs / 12);
    state.suspVel += jitter * dt * 28;
  }

  const suspForce = -spec.stiffness * state.suspHeave - spec.damping * state.suspVel;
  state.suspVel += suspForce * dt;
  state.suspHeave = Math.max(-0.18, Math.min(0.22, state.suspHeave + state.suspVel * dt));
  state.y = groundY;

  // Weight transfer pitch & body roll
  const targetPitch = Math.max(
    -0.065,
    Math.min(0.065, -accelLong * spec.pitchFactor * 0.09 + (brakeActive && vLong > 1 ? spec.pitchFactor * 0.95 : 0)),
  );
  const lateralAccel = vLong * state.yawRate;
  const targetRoll = Math.max(-0.11, Math.min(0.11, lateralAccel * spec.bodyRollFactor * 0.095));
  state.bodyPitch += (targetPitch - state.bodyPitch) * Math.min(1, dt * 8.5);
  state.bodyRoll += (targetRoll - state.bodyRoll) * Math.min(1, dt * 8.0);

  // Wheel rotation
  state.wheelSpin += (vLong / spec.wheelRadius) * dt;

  // Speed, drift, lights, RPM
  state.signedSpeedMs = vLong;
  state.speedKmh = Math.abs(vLong) * 3.6;
  const slipRatio = Math.min(1, Math.abs(vLat) / Math.max(3.5, speedMs * 0.55));
  state.driftFactor = Math.max(
    handbrake && speedMs > 4.5 ? 0.65 : 0,
    Math.min(1, slipRatio * (speedMs > 4 ? 1.25 : 0)),
  );
  state.brakeLightsOn = brakeActive && state.engineOn;
  state.reverseLightsOn = (state.gear === 'R' || vLong < -0.45) && state.engineOn;

  const { gearNum, rpm } = computeAutoGearAndRpm(
    state.speedKmh,
    state.gear,
    throttle,
    state.engineOn,
    spec,
    state.rpm,
    dt,
  );
  state.autoGearNum = gearNum;
  state.rpm = rpm;

  return state;
}

export interface WalkState {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  bobPhase: number;
}

export function stepWalkPhysics(
  walk: WalkState,
  inputX: number,
  inputY: number,
  vehicle: VehicleState,
  spec: VehicleSpec,
  rawDt: number,
): WalkState {
  const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
  const speed = 5.4;
  const fwdX = -Math.sin(walk.yaw);
  const fwdZ = -Math.cos(walk.yaw);
  const rightX = Math.cos(walk.yaw);
  const rightZ = -Math.sin(walk.yaw);

  let mx = fwdX * inputY + rightX * inputX;
  let mz = fwdZ * inputY + rightZ * inputX;
  const len = Math.hypot(mx, mz);
  if (len > 1) {
    mx /= len;
    mz /= len;
  }

  const nx = walk.x + mx * speed * dt;
  const nz = walk.z + mz * speed * dt;

  // World collision
  const worldCol = resolveWorldCollision(nx, nz, 0.45);
  walk.x = worldCol.x;
  walk.z = worldCol.z;

  // Simple circle keep-out around parked vehicle body
  const dx = walk.x - vehicle.x;
  const dz = walk.z - vehicle.z;
  const vFwdX = Math.sin(vehicle.yaw);
  const vFwdZ = -Math.cos(vehicle.yaw);
  const vRightX = Math.cos(vehicle.yaw);
  const vRightZ = Math.sin(vehicle.yaw);
  const lx = dx * vRightX + dz * vRightZ;
  const lz = dx * vFwdX + dz * vFwdZ;
  const hw = spec.width * 0.5 + 0.42;
  const hl = spec.length * 0.5 + 0.42;
  if (Math.abs(lx) < hw && Math.abs(lz) < hl) {
    const px = hw - Math.abs(lx);
    const pz = hl - Math.abs(lz);
    let clx = lx;
    let clz = lz;
    if (px < pz) clx = (lx >= 0 ? 1 : -1) * hw;
    else clz = (lz >= 0 ? 1 : -1) * hl;
    walk.x = vehicle.x + vRightX * clx + vFwdX * clz;
    walk.z = vehicle.z + vRightZ * clx + vFwdZ * clz;
  }

  if (len > 0.08) {
    walk.bobPhase += dt * speed * 2.1;
  }

  return walk;
}

export function getDriverDoorWorldPosition(
  vehicle: VehicleState,
  spec: VehicleSpec,
): { x: number; z: number } {
  // Indian RHD: driver door is on the right side (+right vector)
  const rightX = Math.cos(vehicle.yaw);
  const rightZ = Math.sin(vehicle.yaw);
  const fwdX = Math.sin(vehicle.yaw);
  const fwdZ = -Math.cos(vehicle.yaw);
  return {
    x: vehicle.x + rightX * (spec.width * 0.5 + 0.95) - fwdX * 0.15,
    z: vehicle.z + rightZ * (spec.width * 0.5 + 0.95) - fwdZ * 0.15,
  };
}

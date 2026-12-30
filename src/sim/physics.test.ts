import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialVehicleState,
  getDriverDoorWorldPosition,
  stepVehiclePhysics,
  stepWalkPhysics,
  VEHICLE_SPECS,
} from './physics';

test('vehicle accelerates forward in D and shifts up with speed', () => {
  const spec = VEHICLE_SPECS['scorpio-black'];
  const state = createInitialVehicleState(120, 0, Math.PI / 2); // NH-52 facing east
  state.gear = 'D';
  for (let i = 0; i < 180; i++) {
    stepVehiclePhysics(state, spec, { throttle: 1, brake: 0, steer: 0, handbrake: false, walkX: 0, walkY: 0 }, 0.03);
  }
  assert.ok(state.speedKmh > 65, `expected speed > 65 km/h, got ${state.speedKmh}`);
  assert.ok(state.autoGearNum >= 3, `expected gear >= 3, got ${state.autoGearNum}`);
  assert.ok(state.x > 160, `expected vehicle to travel east on NH-52, got x=${state.x}`);
});

test('park gear locks vehicle against throttle', () => {
  const spec = VEHICLE_SPECS.fortuner;
  const state = createInitialVehicleState(120, 0, Math.PI / 2);
  state.gear = 'P';
  for (let i = 0; i < 40; i++) {
    stepVehiclePhysics(state, spec, { throttle: 1, brake: 0, steer: 0, handbrake: false, walkX: 0, walkY: 0 }, 0.03);
  }
  assert.ok(state.speedKmh < 0.5, `expected vehicle parked, got ${state.speedKmh}`);
  assert.ok(state.rpm > spec.rpmIdle + 800, 'engine revs in Park');
});

test('reverse gear moves backward and lights reverse lamps', () => {
  const spec = VEHICLE_SPECS.thar;
  const state = createInitialVehicleState(0, 60, 0);
  state.gear = 'R';
  for (let i = 0; i < 50; i++) {
    stepVehiclePhysics(state, spec, { throttle: 1, brake: 0, steer: 0, handbrake: false, walkX: 0, walkY: 0 }, 0.03);
  }
  assert.ok(state.signedSpeedMs < -2, `expected reverse velocity, got ${state.signedSpeedMs}`);
  assert.equal(state.reverseLightsOn, true);
});

test('handbrake drift produces lateral slip and drift factor', () => {
  const spec = VEHICLE_SPECS['scorpio-white'];
  const state = createInitialVehicleState(120, 0, Math.PI / 2);
  state.gear = 'S';
  // Get up to speed first
  for (let i = 0; i < 90; i++) {
    stepVehiclePhysics(state, spec, { throttle: 1, brake: 0, steer: 0, handbrake: false, walkX: 0, walkY: 0 }, 0.03);
  }
  // Initiate turn + handbrake
  for (let i = 0; i < 15; i++) {
    stepVehiclePhysics(state, spec, { throttle: 0.4, brake: 0, steer: 1, handbrake: true, walkX: 0, walkY: 0 }, 0.03);
  }
  assert.ok(state.driftFactor > 0.5, `expected driftFactor > 0.5, got ${state.driftFactor}`);
});

test('walk physics respects parked vehicle boundary and exposes driver door on right (RHD)', () => {
  const spec = VEHICLE_SPECS.creta;
  const vehicle = createInitialVehicleState(0, 48, 0);
  const doorPos = getDriverDoorWorldPosition(vehicle, spec);
  assert.ok(doorPos.x > vehicle.x, 'RHD driver door should be on right (+X) side when facing North');

  const walk = { x: vehicle.x + 2.2, z: vehicle.z, yaw: Math.PI / 2, pitch: 0, bobPhase: 0 };
  for (let i = 0; i < 30; i++) {
    stepWalkPhysics(walk, 0, 1, vehicle, spec, 0.03);
  }
  assert.ok(walk.x >= vehicle.x + spec.width * 0.5 + 0.3, 'pedestrian cannot clip inside vehicle body');
});

test('steering left turns left (-X) and right turns right (+X) when driving forward, matching wheel angles', () => {
  const spec = VEHICLE_SPECS['scorpio-black'];
  // Left turn (input.steer = -1) while facing North (yaw = 0 -> forward = -Z, left = -X)
  const leftState = createInitialVehicleState(0, -80, 0);
  leftState.gear = 'D';
  for (let i = 0; i < 40; i++) {
    stepVehiclePhysics(leftState, spec, { throttle: 1, brake: 0, steer: 0, handbrake: false, walkX: 0, walkY: 0 }, 0.03);
  }
  for (let i = 0; i < 20; i++) {
    stepVehiclePhysics(leftState, spec, { throttle: 1, brake: 0, steer: -1, handbrake: false, walkX: 0, walkY: 0 }, 0.03);
  }
  assert.ok(leftState.steerAngle > 0, 'pressing Left must steer front wheels CCW (+Y)');
  assert.ok(leftState.yaw < -0.05, `pressing Left forward must decrease yaw, got ${leftState.yaw}`);
  assert.ok(leftState.x < -0.2, `pressing Left forward must move car to -X (Left), got x=${leftState.x}`);

  // Right turn (input.steer = +1)
  const rightState = createInitialVehicleState(0, -80, 0);
  rightState.gear = 'D';
  for (let i = 0; i < 40; i++) {
    stepVehiclePhysics(rightState, spec, { throttle: 1, brake: 0, steer: 0, handbrake: false, walkX: 0, walkY: 0 }, 0.03);
  }
  for (let i = 0; i < 20; i++) {
    stepVehiclePhysics(rightState, spec, { throttle: 1, brake: 0, steer: 1, handbrake: false, walkX: 0, walkY: 0 }, 0.03);
  }
  assert.ok(rightState.steerAngle < 0, 'pressing Right must steer front wheels CW (-Y)');
  assert.ok(rightState.yaw > 0.05, `pressing Right forward must increase yaw, got ${rightState.yaw}`);
  assert.ok(rightState.x > 0.2, `pressing Right forward must move car to +X (Right), got x=${rightState.x}`);
});

test('reversing naturally inverts turn yaw compared to driving forward', () => {
  const spec = VEHICLE_SPECS['scorpio-black'];
  const revLeft = createInitialVehicleState(0, 60, 0);
  revLeft.gear = 'R';
  for (let i = 0; i < 40; i++) {
    stepVehiclePhysics(revLeft, spec, { throttle: 1, brake: 0, steer: -1, handbrake: false, walkX: 0, walkY: 0 }, 0.03);
  }
  assert.ok(revLeft.signedSpeedMs < -1, 'expected reversing');
  assert.ok(revLeft.yaw > 0.05, `reversing with Left wheel swings nose Right (+yaw), got ${revLeft.yaw}`);
  assert.ok(revLeft.x < -0.1, `reversing with Left wheel backs rear toward Left (-X), got x=${revLeft.x}`);
});

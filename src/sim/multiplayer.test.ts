import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DOORS,
  formatTimeSec,
  generateRoomCode,
  isValidRoomCode,
  lerpAngle,
  MAX_CHAT_LENGTH,
  MAX_NAME_LENGTH,
  normalizeRoomCode,
  PEER_ID_PREFIX,
  roomCodeToPeerId,
  sanitizeChatText,
  sanitizeDriverName,
  sanitizePlayerSync,
  sanitizeRoomId,
} from './multiplayerProtocol';
import type { RemotePlayerState } from '../types';

const SAMPLE_PLAYER: RemotePlayerState = {
  id: 'abc12345',
  name: 'Amit',
  color: '#f59e0b',
  roomId: 'sikar-main',
  vehicleId: 'scorpio-black',
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vz: 0,
  yaw: 0,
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
  updatedAt: 0,
};

test('sanitizeDriverName strips angle brackets/control chars and limits length', () => {
  assert.equal(sanitizeDriverName('  <b>Raju\nJi</b>  '), 'bRaju Ji/b');
  assert.equal(sanitizeDriverName('x'), 'Driver');
  assert.ok(sanitizeDriverName('A'.repeat(40)).length <= MAX_NAME_LENGTH);
});

test('sanitizeChatText trims control characters and enforces max length', () => {
  assert.equal(sanitizeChatText('  Ram Ram\u0007 bhai  '), 'Ram Ram bhai');
  assert.equal(sanitizeChatText('   '), '');
  assert.equal(sanitizeChatText('x'.repeat(250)).length, MAX_CHAT_LENGTH);
});

test('sanitizeRoomId falls back to default room for unknown rooms', () => {
  assert.equal(sanitizeRoomId('nh52-cruise'), 'nh52-cruise');
  assert.equal(sanitizeRoomId('invalid-room'), 'sikar-main');
});

test('sanitizePlayerSync clamps out-of-bounds coordinates and invalid vehicle ids', () => {
  const clean = sanitizePlayerSync(
    {
      vehicleId: 'flying-saucer',
      x: 9999,
      z: -9999,
      speedKmh: 999,
      headlightMode: 8,
      steerAngle: -5,
    },
    SAMPLE_PLAYER,
  );
  assert.equal(clean.vehicleId, 'scorpio-black');
  assert.equal(clean.x, 700);
  assert.equal(clean.z, -700);
  assert.equal(clean.speedKmh, 320);
  assert.equal(clean.headlightMode, 3);
  assert.equal(clean.steerAngle, -0.9);
});

test('lerpAngle wraps cleanly across the -pi / +pi seam', () => {
  const start = Math.PI - 0.1;
  const target = -Math.PI + 0.1;
  const mid = lerpAngle(start, target, 0.5);
  assert.ok(Math.abs(Math.abs(mid) - Math.PI) < 0.02);
  assert.equal(formatTimeSec(75), '01:15');
});

test('PeerJS room code helpers generate, normalize, validate, and prefix IDs', () => {
  const code = generateRoomCode(() => 0.42);
  assert.equal(code, 'SKR478');
  assert.equal(normalizeRoomCode('  skr-482 '), 'SKR482');
  assert.equal(isValidRoomCode('SKR482'), true);
  assert.equal(isValidRoomCode('AB'), false);
  assert.equal(roomCodeToPeerId('skr 482'), `${PEER_ID_PREFIX}SKR482`);
});

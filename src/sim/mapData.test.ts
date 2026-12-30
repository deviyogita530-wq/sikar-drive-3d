import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getGroundHeightAt,
  getSurfaceAt,
  getZoneNameAt,
  resolveWorldCollision,
  ROUNDABOUT_INNER_RADIUS,
} from './mapData';

test('identifies Sikar road surfaces accurately', () => {
  assert.equal(getSurfaceAt(0, 0), 'plaza');
  assert.equal(getSurfaceAt(0, 20), 'asphalt'); // Kalyan Circle road ring
  assert.equal(getSurfaceAt(0, -100), 'asphalt'); // Piprali Road
  assert.equal(getSurfaceAt(150, 0), 'asphalt'); // NH-52 Highway
  assert.equal(getSurfaceAt(0, 68), 'speed_breaker'); // Station Road speed breaker
  assert.equal(getSurfaceAt(-200, 0), 'dirt'); // Harsh Nath Trail
  assert.equal(getSurfaceAt(320, 260), 'offroad'); // Open Rajasthan desert
});

test('maps zones to recognizable Sikar landmarks', () => {
  assert.match(getZoneNameAt(0, 10), /Kalyan Circle/i);
  assert.match(getZoneNameAt(0, -110), /Piprali Road/i);
  assert.match(getZoneNameAt(0, -212), /Piprali Circle/i);
  assert.match(getZoneNameAt(38, -296), /Bagiya Hotel/i);
  assert.match(getZoneNameAt(0, -270), /Nawalgarh Road/i);
  assert.match(getZoneNameAt(-24, 98), /Sabzi Mandi/i);
  assert.match(getZoneNameAt(0, 100), /Station Road/i);
  assert.match(getZoneNameAt(0, 212), /Sikar Junction/i);
  assert.match(getZoneNameAt(0, -372), /Katrathal/i);
  assert.match(getZoneNameAt(74, -428), /Shekhawati University/i);
  assert.match(getZoneNameAt(-195, -542), /Kudan Village/i);
  assert.match(getZoneNameAt(-195, -372), /SIKAR GRAMIN/i);
  assert.match(getZoneNameAt(180, 0), /NH-52/i);
  assert.match(getZoneNameAt(-210, 0), /Harsh Nath/i);
});

test('raises terrain height on speed breakers and stays flat on asphalt, railway, and new hubs', () => {
  assert.equal(getGroundHeightAt(0, 20), 0);
  assert.equal(getGroundHeightAt(0, -212), 0); // Piprali Circle
  assert.equal(getGroundHeightAt(38, -296), 0); // Bagiya Hotel lawn
  assert.equal(getGroundHeightAt(120, 0), 0);
  assert.equal(getGroundHeightAt(80, 212), 0); // Sikar Junction railway corridor
  assert.equal(getGroundHeightAt(96, -428), 0); // Shekhawati University lawn
  assert.equal(getGroundHeightAt(-195, -542), 0); // Kudan Village
  assert.equal(getGroundHeightAt(-195, -372), 0); // Home Village
  const bumpH = getGroundHeightAt(0, 68);
  assert.ok(bumpH > 0.14, `expected speed breaker bump height > 0.14, got ${bumpH}`);
});

test('pushes entities out of Ghanta Ghar monument collider', () => {
  const res = resolveWorldCollision(0, 5, 1.2);
  assert.equal(res.hit, true);
  assert.ok(Math.hypot(res.x, res.z) >= ROUNDABOUT_INNER_RADIUS - 0.5);
});

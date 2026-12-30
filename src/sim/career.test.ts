import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMissionOutcome,
  createInitialCareer,
  findNearbyMission,
  getDriverLevel,
  getUpgradedVehicleSpec,
  parseCareerState,
  purchaseUpgrade,
  SIKAR_MISSIONS,
  startMissionState,
  stepActiveMission,
} from './career';
import { VEHICLE_SPECS } from './physics';

test('mission definitions cover dhaba deliveries and harsh nath desert trial', () => {
  assert.ok(SIKAR_MISSIONS.length >= 5);
  assert.ok(SIKAR_MISSIONS.some((m) => m.id === 'nh52-to-kalyan' && m.type === 'delivery'));
  assert.ok(SIKAR_MISSIONS.some((m) => m.id === 'harsh-nath-trial' && m.type === 'time-trial'));
  for (const m of SIKAR_MISSIONS) {
    assert.ok(m.checkpoints.length >= 2);
    assert.ok(m.rewardCash > 0 && m.timeLimitSec > 10);
  }
});

test('findNearbyMission detects mission starts near dhabas', () => {
  const nh52 = SIKAR_MISSIONS.find((m) => m.id === 'nh52-to-kalyan')!;
  const near = findNearbyMission(nh52.startX + 4, nh52.startZ - 2);
  assert.equal(near?.id, 'nh52-to-kalyan');
  assert.equal(findNearbyMission(320, 320), null);
});

test('mission completes through checkpoints and awards time bonus', () => {
  const mission = SIKAR_MISSIONS[0];
  let career = createInitialCareer();
  let active = startMissionState(mission);

  for (let i = 0; i < mission.checkpoints.length; i++) {
    const cp = mission.checkpoints[i];
    const res = stepActiveMission(active, cp.x, cp.z, 5, career);
    assert.equal(res.checkpointReached, true);
    if (i < mission.checkpoints.length - 1) {
      assert.ok(res.active !== null);
      assert.equal(res.active.checkpointIndex, i + 1);
      active = res.active;
    } else {
      assert.equal(res.active, null);
      assert.equal(res.outcome?.status, 'completed');
      assert.equal(res.outcome?.timeBonus, mission.bonusCash);
      assert.equal(res.outcome?.newBest, true);
      const updated = applyMissionOutcome(career, res.outcome!);
      assert.equal(updated.cash, career.cash + mission.rewardCash + mission.bonusCash);
      assert.equal(updated.completedMissions[mission.id]?.count, 1);
      career = updated;
    }
  }
});

test('mission fails cleanly when timer hits zero', () => {
  const mission = SIKAR_MISSIONS[0];
  const active = startMissionState(mission);
  const res = stepActiveMission(active, mission.startX, mission.startZ, mission.timeLimitSec + 1, createInitialCareer());
  assert.equal(res.active, null);
  assert.equal(res.outcome?.status, 'failed');
  assert.equal(res.outcome?.totalReward, 0);
});

test('upgrade purchase validates funds, max tier, and boosts physics specs', () => {
  let career = createInitialCareer();
  career.cash = 10000;
  const tooExpensive = purchaseUpgrade(career, 'turbo');
  assert.equal(tooExpensive.ok, false);

  const bought = purchaseUpgrade(career, 'engine');
  assert.equal(bought.ok, true);
  assert.equal(bought.career.upgrades.engine, 1);
  assert.equal(bought.career.cash, 0);

  const maxedCareer = {
    ...career,
    cash: 500000,
    upgrades: { engine: 3, turbo: 3, brakes: 3, suspension: 3, tires: 3 },
  };
  assert.equal(purchaseUpgrade(maxedCareer, 'engine').ok, false);

  const base = VEHICLE_SPECS['scorpio-black'];
  const tuned = getUpgradedVehicleSpec(base, maxedCareer.upgrades);
  assert.ok(tuned.enginePower > base.enginePower);
  assert.ok(tuned.maxSpeedKmh > base.maxSpeedKmh);
  assert.ok(tuned.brakePower > base.brakePower);
  assert.ok(tuned.gripLateral > base.gripLateral);
  assert.ok(tuned.bodyRollFactor < base.bodyRollFactor);
});

test('parseCareerState safely recovers from corrupted input and clamps tiers', () => {
  assert.equal(parseCareerState('not-json').cash, 12000);
  const recovered = parseCareerState(
    JSON.stringify({
      cash: -50,
      xp: 600,
      totalEarned: 25000,
      upgrades: { engine: 9, turbo: -2, brakes: 2 },
    }),
  );
  assert.equal(recovered.cash, 0);
  assert.equal(recovered.upgrades.engine, 3);
  assert.equal(recovered.upgrades.turbo, 0);
  assert.equal(recovered.upgrades.brakes, 2);
  assert.ok(getDriverLevel(recovered.xp).level >= 3);
});

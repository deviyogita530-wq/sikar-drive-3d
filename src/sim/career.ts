import type {
  ActiveMissionState,
  CareerState,
  MissionDef,
  MissionOutcome,
  UpgradeCategory,
  UpgradeState,
  VehicleSpec,
} from '../types';

export const CAREER_STORAGE_KEY = 'sikar_drive_career_v1';
export const MISSION_PICKUP_RADIUS = 18;
export const CHECKPOINT_RADIUS = 13.5;

export const UPGRADE_CATEGORIES: UpgradeCategory[] = ['engine', 'turbo', 'brakes', 'suspension', 'tires'];

export interface UpgradeTrackDef {
  id: UpgradeCategory;
  name: string;
  shortLabel: string;
  description: string;
  statLabel: string;
  tierCosts: [number, number, number];
  bonusLabels: [string, string, string];
}

export const UPGRADE_TRACKS: Record<UpgradeCategory, UpgradeTrackDef> = {
  engine: {
    id: 'engine',
    name: 'Engine Tune',
    shortLabel: 'Engine',
    description: 'Remapped ECU & intake flow for stronger pull.',
    statLabel: 'Acceleration',
    tierCosts: [10000, 22000, 42000],
    bonusLabels: ['+10% Torque', '+21% Torque', '+34% Torque'],
  },
  turbo: {
    id: 'turbo',
    name: 'Turbo & Top End',
    shortLabel: 'Turbo',
    description: 'Higher boost pressure for NH-52 highway speed.',
    statLabel: 'Top Speed',
    tierCosts: [14000, 28000, 50000],
    bonusLabels: ['+12 km/h', '+24 km/h', '+38 km/h'],
  },
  brakes: {
    id: 'brakes',
    name: 'Ceramic Brakes',
    shortLabel: 'Brakes',
    description: 'Ventilated rotors & sharper stopping power.',
    statLabel: 'Stopping',
    tierCosts: [8000, 18000, 34000],
    bonusLabels: ['+12% Bite', '+25% Bite', '+38% Bite'],
  },
  suspension: {
    id: 'suspension',
    name: 'Rally Suspension',
    shortLabel: 'Susp.',
    description: 'Tighter body control across dunes & speed breakers.',
    statLabel: 'Stability',
    tierCosts: [9000, 20000, 38000],
    bonusLabels: ['+14% Control', '+28% Control', '+42% Control'],
  },
  tires: {
    id: 'tires',
    name: 'All-Terrain Tires',
    shortLabel: 'Tires',
    description: 'Deeper tread compound for asphalt & desert grip.',
    statLabel: 'Corner Grip',
    tierCosts: [9500, 21000, 40000],
    bonusLabels: ['+9% Grip', '+19% Grip', '+30% Grip'],
  },
};

export const SIKAR_MISSIONS: MissionDef[] = [
  {
    id: 'nh52-to-kalyan',
    title: 'NH-52 to Kalyan Circle Run',
    description: 'Haul fresh spice crates from Rajputana Dhaba on NH-52 straight to Ghanta Ghar before closing time.',
    type: 'delivery',
    difficulty: 'easy',
    startLandmarkId: 'dhaba',
    startName: 'Rajputana Dhaba (NH-52)',
    startX: 256,
    startZ: -6,
    checkpoints: [
      { x: 148, z: 0, label: 'NH-52 Checkpoint' },
      { x: 58, z: 0, label: 'Jaipur Gate Entry' },
      { x: 0, z: 22, label: 'Kalyan Circle Drop-off' },
    ],
    timeLimitSec: 65,
    rewardCash: 18000,
    bonusTimeSec: 25,
    bonusCash: 6000,
    xpReward: 140,
    accentColor: '#f59e0b',
  },
  {
    id: 'station-to-piprali',
    title: 'Station Rd Express Supply',
    description: 'Deliver books & chai canisters from Old Market past Ghanta Ghar to Piprali Road Coaching Hub.',
    type: 'delivery',
    difficulty: 'easy',
    startLandmarkId: 'station',
    startName: 'Station Road Market',
    startX: 0,
    startZ: 112,
    checkpoints: [
      { x: 20, z: 0, label: 'Roundabout East Exit' },
      { x: 0, z: -56, label: 'Piprali Entry' },
      { x: 0, z: -138, label: 'Coaching Hub Gate' },
    ],
    timeLimitSec: 60,
    rewardCash: 15000,
    bonusTimeSec: 24,
    bonusCash: 5000,
    xpReward: 120,
    accentColor: '#fb7185',
  },
  {
    id: 'harsh-nath-trial',
    title: 'Harsh Nath Desert Time Trial',
    description: 'Flat-out sandy rally sprint down the Harsh Nath Trail toward the Aravalli foothills.',
    type: 'time-trial',
    difficulty: 'medium',
    startLandmarkId: 'harsh-nath',
    startName: 'Fatehpur Trailhead',
    startX: -116,
    startZ: 0,
    checkpoints: [
      { x: -176, z: 0, label: 'Dune Gate 1' },
      { x: -236, z: 0, label: 'Acacia Ridge' },
      { x: -292, z: 0, label: 'Harsh Nath Base Finish' },
    ],
    timeLimitSec: 46,
    rewardCash: 22000,
    bonusTimeSec: 18,
    bonusCash: 8000,
    xpReward: 180,
    accentColor: '#f97316',
  },
  {
    id: 'dhaba-bypass-run',
    title: 'Shekhawati Dhaba Freight',
    description: 'Sweep around the Jaipur Bypass from Shekhawati Dhaba to Piprali Bypass North.',
    type: 'delivery',
    difficulty: 'medium',
    startLandmarkId: 'nh52',
    startName: 'Shekhawati Dhaba',
    startX: 118,
    startZ: 6,
    checkpoints: [
      { x: 207, z: 0, label: 'Jaipur Bypass Turn' },
      { x: 207, z: -120, label: 'East Highway Straight' },
      { x: 180, z: -207, label: 'North Corner' },
      { x: 0, z: -195, label: 'Piprali Depot' },
    ],
    timeLimitSec: 76,
    rewardCash: 26000,
    bonusTimeSec: 26,
    bonusCash: 9000,
    xpReward: 220,
    accentColor: '#34d399',
  },
  {
    id: 'shekhawati-dunes-loop',
    title: 'Shekhawati Dunes Off-Road Trial',
    description: 'Conquer the loose sand trail running north-south past Fatehpur Chai Dhaba without losing momentum.',
    type: 'time-trial',
    difficulty: 'hard',
    startLandmarkId: 'harsh-nath',
    startName: 'Fatehpur Chai Dhaba',
    startX: -82,
    startZ: 5,
    checkpoints: [
      { x: -127, z: -84, label: 'North Dune Bend' },
      { x: -127, z: -200, label: 'Fatehpur Dunes Crest' },
      { x: -127, z: 68, label: 'Desert Straight' },
      { x: -127, z: 175, label: 'Dune Track Finish' },
    ],
    timeLimitSec: 84,
    rewardCash: 32000,
    bonusTimeSec: 24,
    bonusCash: 11000,
    xpReward: 260,
    accentColor: '#eab308',
  },
  {
    id: 'sikar-grand-ring',
    title: 'Sikar Grand Ring Sprint',
    description: 'Full-city championship loop linking Ghanta Ghar, NH-52, Jaipur Bypass, Salasar Link, and the Desert Trail.',
    type: 'checkpoint',
    difficulty: 'hard',
    startLandmarkId: 'ghanta-ghar',
    startName: 'Kalyan Circle · Ghanta Ghar',
    startX: 0,
    startZ: -22,
    checkpoints: [
      { x: 115, z: 0, label: 'NH-52 Speed Trap' },
      { x: 207, z: 175, label: 'Salasar Corner' },
      { x: 0, z: 175, label: 'Station South Gate' },
      { x: -127, z: 0, label: 'Fatehpur Crossing' },
      { x: 0, z: -22, label: 'Ghanta Ghar Finish' },
    ],
    timeLimitSec: 110,
    rewardCash: 45000,
    bonusTimeSec: 32,
    bonusCash: 15000,
    xpReward: 340,
    accentColor: '#38bdf8',
  },
  {
    id: 'kalyan-to-university',
    title: 'Shekhawati University Express',
    description: 'Drive north from Kalyan Circle past Piprali Road and Katrathal Chowk straight to the grand Shekhawati University Gate.',
    type: 'delivery',
    difficulty: 'medium',
    startLandmarkId: 'ghanta-ghar',
    startName: 'Kalyan Circle North Gate',
    startX: 0,
    startZ: -26,
    checkpoints: [
      { x: 0, z: -135, label: 'Piprali Coaching Hub' },
      { x: 0, z: -260, label: 'Katrathal Road Entry' },
      { x: 0, z: -372, label: 'Katrathal Chowk' },
      { x: 64, z: -428, label: 'Shekhawati University Gate' },
    ],
    timeLimitSec: 92,
    rewardCash: 30000,
    bonusTimeSec: 28,
    bonusCash: 10000,
    xpReward: 250,
    accentColor: '#06b6d4',
  },
  {
    id: 'katrathal-to-junction',
    title: 'Katrathal to Sikar Junction',
    description: 'Rush parcels from Katrathal Chowk through Sabzi Mandi down to the Sikar Junction railway crossing before the train passes.',
    type: 'delivery',
    difficulty: 'hard',
    startLandmarkId: 'katrathal',
    startName: 'Katrathal (Karathal) Chowk',
    startX: 0,
    startZ: -368,
    checkpoints: [
      { x: 0, z: -210, label: 'Piprali Bypass' },
      { x: 20, z: 0, label: 'Kalyan Circle Pass' },
      { x: -16, z: 98, label: 'Sabzi Mandi Pickup' },
      { x: 0, z: 212, label: 'Sikar Junction Crossing' },
    ],
    timeLimitSec: 118,
    rewardCash: 38000,
    bonusTimeSec: 32,
    bonusCash: 12000,
    xpReward: 300,
    accentColor: '#a78bfa',
  },
];

export const DEFAULT_UPGRADES: UpgradeState = {
  engine: 0,
  turbo: 0,
  brakes: 0,
  suspension: 0,
  tires: 0,
};

export function createInitialCareer(): CareerState {
  return {
    cash: 12000,
    xp: 0,
    totalEarned: 0,
    completedMissions: {},
    upgrades: { ...DEFAULT_UPGRADES },
  };
}

export function getMissionById(id: string | null | undefined): MissionDef | undefined {
  if (!id) return undefined;
  return SIKAR_MISSIONS.find((m) => m.id === id);
}

export function findNearbyMission(x: number, z: number, radius = MISSION_PICKUP_RADIUS): MissionDef | null {
  let closest: MissionDef | null = null;
  let bestDist = radius;
  for (let i = 0; i < SIKAR_MISSIONS.length; i++) {
    const m = SIKAR_MISSIONS[i];
    const d = Math.hypot(x - m.startX, z - m.startZ);
    if (d <= bestDist) {
      bestDist = d;
      closest = m;
    }
  }
  return closest;
}

export function startMissionState(mission: MissionDef): ActiveMissionState {
  const cp = mission.checkpoints[0];
  return {
    missionId: mission.id,
    checkpointIndex: 0,
    elapsedSec: 0,
    remainingSec: mission.timeLimitSec,
    totalCheckpoints: mission.checkpoints.length,
    distanceToTarget: Math.hypot(cp.x - mission.startX, cp.z - mission.startZ),
    targetLabel: cp.label,
    targetX: cp.x,
    targetZ: cp.z,
  };
}

export interface MissionStepResult {
  active: ActiveMissionState | null;
  checkpointReached: boolean;
  outcome: MissionOutcome | null;
}

export function stepActiveMission(
  active: ActiveMissionState,
  playerX: number,
  playerZ: number,
  dt: number,
  career: CareerState,
): MissionStepResult {
  const mission = getMissionById(active.missionId);
  if (!mission) {
    return { active: null, checkpointReached: false, outcome: null };
  }

  const nextElapsed = active.elapsedSec + dt;
  const nextRemaining = Math.max(0, active.remainingSec - dt);

  if (nextRemaining <= 0) {
    return {
      active: null,
      checkpointReached: false,
      outcome: {
        status: 'failed',
        missionId: mission.id,
        missionTitle: mission.title,
        baseReward: 0,
        timeBonus: 0,
        totalReward: 0,
        xpEarned: 0,
        elapsedSec: nextElapsed,
        newBest: false,
      },
    };
  }

  const cp = mission.checkpoints[active.checkpointIndex];
  const dist = Math.hypot(playerX - cp.x, playerZ - cp.z);

  if (dist <= CHECKPOINT_RADIUS) {
    const nextIdx = active.checkpointIndex + 1;
    if (nextIdx >= mission.checkpoints.length) {
      const timeBonus = nextRemaining >= mission.bonusTimeSec ? mission.bonusCash : 0;
      const totalReward = mission.rewardCash + timeBonus;
      const prev = career.completedMissions[mission.id];
      const newBest = !prev || nextElapsed < prev.bestTimeSec;
      return {
        active: null,
        checkpointReached: true,
        outcome: {
          status: 'completed',
          missionId: mission.id,
          missionTitle: mission.title,
          baseReward: mission.rewardCash,
          timeBonus,
          totalReward,
          xpEarned: mission.xpReward,
          elapsedSec: nextElapsed,
          newBest,
        },
      };
    }

    const nextCp = mission.checkpoints[nextIdx];
    return {
      active: {
        missionId: mission.id,
        checkpointIndex: nextIdx,
        elapsedSec: nextElapsed,
        remainingSec: nextRemaining,
        totalCheckpoints: mission.checkpoints.length,
        distanceToTarget: Math.hypot(playerX - nextCp.x, playerZ - nextCp.z),
        targetLabel: nextCp.label,
        targetX: nextCp.x,
        targetZ: nextCp.z,
      },
      checkpointReached: true,
      outcome: null,
    };
  }

  return {
    active: {
      ...active,
      elapsedSec: nextElapsed,
      remainingSec: nextRemaining,
      distanceToTarget: dist,
    },
    checkpointReached: false,
    outcome: null,
  };
}

export function applyMissionOutcome(career: CareerState, outcome: MissionOutcome): CareerState {
  if (outcome.status !== 'completed') return career;
  const prev = career.completedMissions[outcome.missionId];
  return {
    ...career,
    cash: career.cash + outcome.totalReward,
    xp: career.xp + outcome.xpEarned,
    totalEarned: career.totalEarned + outcome.totalReward,
    completedMissions: {
      ...career.completedMissions,
      [outcome.missionId]: {
        count: (prev?.count ?? 0) + 1,
        bestTimeSec: prev ? Math.min(prev.bestTimeSec, outcome.elapsedSec) : outcome.elapsedSec,
      },
    },
  };
}

export function getUpgradeCost(category: UpgradeCategory, currentTier: number): number | null {
  if (currentTier < 0 || currentTier >= 3) return null;
  return UPGRADE_TRACKS[category].tierCosts[currentTier];
}

export function purchaseUpgrade(
  career: CareerState,
  category: UpgradeCategory,
): { ok: boolean; career: CareerState; reason?: string } {
  const tier = career.upgrades[category] ?? 0;
  if (tier >= 3) {
    return { ok: false, career, reason: 'Already at max level.' };
  }
  const cost = UPGRADE_TRACKS[category].tierCosts[tier];
  if (career.cash < cost) {
    return { ok: false, career, reason: 'Not enough cash.' };
  }
  return {
    ok: true,
    career: {
      ...career,
      cash: career.cash - cost,
      xp: career.xp + 60,
      upgrades: {
        ...career.upgrades,
        [category]: tier + 1,
      },
    },
  };
}

export function getUpgradedVehicleSpec(base: VehicleSpec, upgrades: UpgradeState): VehicleSpec {
  const engMult = [1, 1.1, 1.21, 1.34][upgrades.engine] ?? 1;
  const turboAdd = [0, 12, 24, 38][upgrades.turbo] ?? 0;
  const brakeMult = [1, 1.12, 1.25, 1.38][upgrades.brakes] ?? 1;
  const suspMult = [1, 1.14, 1.28, 1.42][upgrades.suspension] ?? 1;
  const gripMult = [1, 1.09, 1.19, 1.3][upgrades.tires] ?? 1;
  const rollMult = [1, 0.88, 0.78, 0.68][upgrades.suspension] ?? 1;

  return {
    ...base,
    enginePower: base.enginePower * engMult,
    maxSpeedKmh: Math.round(base.maxSpeedKmh + turboAdd),
    brakePower: base.brakePower * brakeMult,
    stiffness: base.stiffness * suspMult,
    damping: base.damping * (1 + (suspMult - 1) * 0.75),
    gripLateral: base.gripLateral * gripMult,
    bodyRollFactor: base.bodyRollFactor * rollMult,
    pitchFactor: base.pitchFactor * rollMult,
  };
}

export function getDriverLevel(xp: number): { level: number; title: string; progressRatio: number } {
  const safeXp = Math.max(0, Math.floor(xp));
  const perLevel = 220;
  const level = Math.min(20, 1 + Math.floor(safeXp / perLevel));
  const progressRatio = level >= 20 ? 1 : (safeXp % perLevel) / perLevel;
  const title =
    level >= 12
      ? 'Shekhawati Legend'
      : level >= 8
        ? 'Desert Rallyist'
        : level >= 5
          ? 'NH-52 Hauler'
          : level >= 3
            ? 'City Cruiser'
            : 'Rookie Driver';
  return { level, title, progressRatio };
}

export function formatINR(amount: number): string {
  const safe = Math.max(0, Math.round(amount));
  return `₹${safe.toLocaleString('en-IN')}`;
}

function clampTier(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(3, Math.floor(v)));
}

export function parseCareerState(raw: string | null): CareerState {
  if (!raw) return createInitialCareer();
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const cash = typeof parsed.cash === 'number' && Number.isFinite(parsed.cash) ? Math.max(0, Math.round(parsed.cash)) : 12000;
    const xp = typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) ? Math.max(0, Math.round(parsed.xp)) : 0;
    const totalEarned =
      typeof parsed.totalEarned === 'number' && Number.isFinite(parsed.totalEarned)
        ? Math.max(0, Math.round(parsed.totalEarned))
        : 0;

    const rawUpgrades = (parsed.upgrades && typeof parsed.upgrades === 'object'
      ? parsed.upgrades
      : {}) as Record<string, unknown>;
    const upgrades: UpgradeState = {
      engine: clampTier(rawUpgrades.engine),
      turbo: clampTier(rawUpgrades.turbo),
      brakes: clampTier(rawUpgrades.brakes),
      suspension: clampTier(rawUpgrades.suspension),
      tires: clampTier(rawUpgrades.tires),
    };

    const completedMissions: CareerState['completedMissions'] = {};
    if (parsed.completedMissions && typeof parsed.completedMissions === 'object') {
      for (const [k, v] of Object.entries(parsed.completedMissions as Record<string, unknown>)) {
        if (!v || typeof v !== 'object') continue;
        const rec = v as Record<string, unknown>;
        if (typeof rec.count === 'number' && rec.count > 0 && typeof rec.bestTimeSec === 'number' && Number.isFinite(rec.bestTimeSec)) {
          completedMissions[k] = {
            count: Math.floor(rec.count),
            bestTimeSec: Math.max(1, rec.bestTimeSec),
          };
        }
      }
    }

    return { cash, xp, totalEarned, completedMissions, upgrades };
  } catch {
    return createInitialCareer();
  }
}

export function loadCareerState(): CareerState {
  try {
    return parseCareerState(window.localStorage.getItem(CAREER_STORAGE_KEY));
  } catch {
    return createInitialCareer();
  }
}

export function saveCareerState(career: CareerState): void {
  try {
    window.localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(career));
  } catch {
    // ignore storage quota or privacy-mode errors
  }
}

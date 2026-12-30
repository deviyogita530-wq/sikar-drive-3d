import { Briefcase, Check, Flag, Gauge, MapPin, Timer, Wrench, X } from 'lucide-react';
import {
  formatINR,
  getDriverLevel,
  getUpgradeCost,
  SIKAR_MISSIONS,
  UPGRADE_CATEGORIES,
  UPGRADE_TRACKS,
} from '../sim/career';
import { formatTimeSec } from '../sim/multiplayerProtocol';
import type { ActiveMissionState, CareerState, UpgradeCategory } from '../types';

interface CareerPanelProps {
  tab: 'jobs' | 'garage';
  onTabChange: (tab: 'jobs' | 'garage') => void;
  career: CareerState;
  playerX: number;
  playerZ: number;
  activeMission: ActiveMissionState | null;
  onStartMission: (missionId: string, warpToStart: boolean) => void;
  onAbandonMission: () => void;
  onBuyUpgrade: (category: UpgradeCategory) => void;
  onClose: () => void;
}

const DIFF_STYLES = {
  easy: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35',
  medium: 'bg-amber-500/20 text-amber-200 border-amber-400/35',
  hard: 'bg-rose-500/20 text-rose-300 border-rose-400/35',
};

export function CareerPanel({
  tab,
  onTabChange,
  career,
  playerX,
  playerZ,
  activeMission,
  onStartMission,
  onAbandonMission,
  onBuyUpgrade,
  onClose,
}: CareerPanelProps) {
  const rank = getDriverLevel(career.xp);
  const completedCount = Object.values(career.completedMissions).reduce((sum, r) => sum + r.count, 0);

  return (
    <div
      className="hud-glass rounded-2xl w-[92vw] max-w-md max-h-[68vh] flex flex-col overflow-hidden text-xs text-white pointer-events-auto"
      role="dialog"
      aria-label="Career Missions and Garage"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="flex bg-black/35 rounded-lg p-0.5 border border-white/10">
            <button
              type="button"
              onClick={() => onTabChange('jobs')}
              className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1.5 cursor-pointer ${
                tab === 'jobs' ? 'bg-amber-500 text-slate-950' : 'text-white/70 hover:text-white'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5" />
              Jobs
            </button>
            <button
              type="button"
              onClick={() => onTabChange('garage')}
              className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1.5 cursor-pointer ${
                tab === 'garage' ? 'bg-amber-500 text-slate-950' : 'text-white/70 hover:text-white'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              Garage
            </button>
          </div>
          <span className="font-mono-num font-bold text-emerald-300 text-[13px]">
            {formatINR(career.cash)}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Career Panel"
          className="w-7 h-7 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Rank summary strip */}
      <div className="px-3.5 py-2 bg-black/25 border-b border-white/10 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="font-semibold text-amber-200 truncate">
              Lv.{rank.level} · {rank.title}
            </span>
            <span className="text-white/55 font-mono-num">{completedCount} jobs</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-amber-400 rounded-full transition-all duration-300"
              style={{ width: `${Math.round(rank.progressRatio * 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="p-3 overflow-y-auto flex flex-col gap-2">
        {tab === 'jobs' ? (
          SIKAR_MISSIONS.map((m) => {
            const dist = Math.round(Math.hypot(m.startX - playerX, m.startZ - playerZ));
            const record = career.completedMissions[m.id];
            const isActive = activeMission?.missionId === m.id;
            return (
              <div
                key={m.id}
                className={`rounded-xl p-2.5 border transition-colors ${
                  isActive
                    ? 'bg-sky-500/15 border-sky-400/45'
                    : 'bg-white/5 border-white/10 hover:border-white/20'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: m.accentColor }}
                      />
                      <span className="font-display font-bold text-[13px] text-white leading-tight">
                        {m.title}
                      </span>
                      <span
                        className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${DIFF_STYLES[m.difficulty]}`}
                      >
                        {m.difficulty}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 text-[10px] text-white/60 mt-1">
                      <span className="flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 text-amber-300 shrink-0" />
                        {m.startName} ({dist}m)
                      </span>
                      <span className="flex items-center gap-1 shrink-0 font-mono-num">
                        <Timer className="w-3 h-3" />
                        {formatTimeSec(m.timeLimitSec)}
                      </span>
                    </div>
                    <p className="text-[11px] text-white/75 mt-1 leading-snug">{m.description}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/8">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-mono-num font-bold text-emerald-300">
                      {formatINR(m.rewardCash)}
                    </span>
                    <span className="text-white/50 text-[10px]">
                      +{formatINR(m.bonusCash)} fast
                    </span>
                    {record && (
                      <span className="flex items-center gap-0.5 text-amber-200/90 text-[10px] font-mono-num">
                        <Check className="w-3 h-3" />
                        {formatTimeSec(record.bestTimeSec)}
                      </span>
                    )}
                  </div>
                  {isActive ? (
                    <button
                      type="button"
                      onClick={onAbandonMission}
                      className="hud-btn px-2.5 py-1 rounded-lg bg-rose-500/25 border border-rose-400/40 text-rose-200 font-semibold text-[11px] cursor-pointer"
                    >
                      Abandon
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onStartMission(m.id, true);
                        onClose();
                      }}
                      className="hud-btn px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Flag className="w-3 h-3" />
                      Start
                    </button>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          <div className="flex flex-col gap-2">
            {UPGRADE_CATEGORIES.map((cat) => {
              const def = UPGRADE_TRACKS[cat];
              const tier = career.upgrades[cat] ?? 0;
              const nextCost = getUpgradeCost(cat, tier);
              const canAfford = nextCost !== null && career.cash >= nextCost;
              const isMax = tier >= 3;

              return (
                <div
                  key={cat}
                  className="rounded-xl p-2.5 bg-white/5 border border-white/10 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <Gauge className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span className="font-display font-bold text-[13px] text-white">
                        {def.name}
                      </span>
                      <span className="text-[10px] font-mono-num text-white/55">
                        Lv.{tier}/3
                      </span>
                    </div>
                    <p className="text-[10px] text-white/65 mt-0.5 leading-snug">
                      {def.description}
                    </p>
                    <div className="flex items-center gap-1 mt-1.5">
                      {[0, 1, 2].map((i) => (
                        <div
                          key={i}
                          className={`h-1.5 flex-1 rounded-full ${
                            i < tier ? 'bg-amber-400' : 'bg-white/12'
                          }`}
                        />
                      ))}
                      <span className="ml-2 text-[10px] font-semibold text-sky-300 shrink-0">
                        {tier > 0 ? def.bonusLabels[tier - 1] : 'Stock'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isMax || !canAfford}
                    onClick={() => onBuyUpgrade(cat)}
                    className={`hud-btn px-2.5 py-2 rounded-lg font-mono-num font-bold text-[11px] min-w-[78px] shrink-0 text-center ${
                      isMax
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35 cursor-default'
                        : canAfford
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                          : 'bg-white/8 text-white/40 border border-white/10 cursor-not-allowed'
                    }`}
                  >
                    {isMax ? 'MAXED' : formatINR(nextCost ?? 0)}
                  </button>
                </div>
              );
            })}
            <p className="text-[10px] text-white/50 px-1 pt-0.5">
              Upgrades apply across your entire Sikar fleet and save automatically.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

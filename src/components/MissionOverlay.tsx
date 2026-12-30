import { CheckCircle2, Flag, MapPin, Timer, X, XCircle } from 'lucide-react';
import { formatINR, getMissionById } from '../sim/career';
import { formatTimeSec } from '../sim/multiplayerProtocol';
import type { ActiveMissionState, MissionOutcome } from '../types';

interface MissionOverlayProps {
  activeMission: ActiveMissionState | null;
  nearbyMissionId: string | null;
  nearbyMissionName: string | null;
  outcome: MissionOutcome | null;
  onAcceptNearby: (missionId: string) => void;
  onAbandon: () => void;
  onDismissOutcome: () => void;
  onRetryOutcome: (missionId: string) => void;
}

export function MissionOverlay({
  activeMission,
  nearbyMissionId,
  nearbyMissionName,
  outcome,
  onAcceptNearby,
  onAbandon,
  onDismissOutcome,
  onRetryOutcome,
}: MissionOverlayProps) {
  const activeDef = activeMission ? getMissionById(activeMission.missionId) : undefined;
  const urgent = activeMission ? activeMission.remainingSec <= 12 : false;

  return (
    <>
      {/* Active Mission Compact Tracker Strip */}
      {activeMission && activeDef && (
        <div className="self-center hud-glass rounded-xl px-3 py-1.5 flex items-center gap-3 pointer-events-auto max-w-[92vw]">
          <div className="flex items-center gap-2 min-w-0">
            <Flag className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white truncate max-w-[165px] sm:max-w-[230px]">
                {activeMission.targetLabel}
              </div>
              <div className="flex items-center gap-2 text-[10px] text-white/65 font-mono-num">
                <span>
                  CP {activeMission.checkpointIndex + 1}/{activeMission.totalCheckpoints}
                </span>
                <span>{Math.round(activeMission.distanceToTarget)}m</span>
              </div>
            </div>
          </div>

          <div
            className={`font-mono-num font-extrabold text-sm flex items-center gap-1 px-2 py-0.5 rounded-lg ${
              urgent ? 'bg-rose-500/30 text-rose-200 border border-rose-400/50' : 'bg-white/8 text-amber-300'
            }`}
          >
            <Timer className="w-3.5 h-3.5" />
            {formatTimeSec(activeMission.remainingSec)}
          </div>

          <button
            type="button"
            onClick={onAbandon}
            aria-label="Abandon Mission"
            className="w-6 h-6 rounded-md bg-white/8 hover:bg-rose-500/30 text-white/75 hover:text-rose-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Nearby Dhaba / Landmark Pickup Prompt */}
      {!activeMission && !outcome && nearbyMissionId && nearbyMissionName && (
        <div className="self-center hud-glass rounded-xl px-3 py-1.5 flex items-center gap-2.5 pointer-events-auto border border-amber-400/40">
          <MapPin className="w-4 h-4 text-amber-300 shrink-0" />
          <div className="text-[11px]">
            <div className="font-bold text-white leading-tight">{nearbyMissionName}</div>
            <div className="text-[10px] text-amber-200/80">Press J or tap Accept</div>
          </div>
          <button
            type="button"
            onClick={() => onAcceptNearby(nearbyMissionId)}
            className="hud-btn px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] cursor-pointer"
          >
            Accept
          </button>
        </div>
      )}

      {/* Mission Completed / Failed Outcome Card */}
      {outcome && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4 pointer-events-auto">
          <div className="hud-glass rounded-2xl p-5 w-full max-w-xs text-center flex flex-col gap-3">
            <div className="flex flex-col items-center gap-1.5">
              {outcome.status === 'completed' ? (
                <CheckCircle2 className="w-10 h-10 text-emerald-400" />
              ) : (
                <XCircle className="w-10 h-10 text-rose-400" />
              )}
              <h2 className="font-display text-xl font-extrabold text-white">
                {outcome.status === 'completed' ? 'Mission Complete!' : 'Time Expired'}
              </h2>
              <p className="text-xs text-white/70">{outcome.missionTitle}</p>
            </div>

            {outcome.status === 'completed' && (
              <div className="rounded-xl bg-black/35 border border-white/10 p-3 flex flex-col gap-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-white/65">Job Payout</span>
                  <span className="font-mono-num font-semibold text-white">
                    {formatINR(outcome.baseReward)}
                  </span>
                </div>
                {outcome.timeBonus > 0 && (
                  <div className="flex justify-between">
                    <span className="text-amber-300">Speed Bonus</span>
                    <span className="font-mono-num font-semibold text-amber-300">
                      +{formatINR(outcome.timeBonus)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-1.5 border-t border-white/10 font-bold">
                  <span className="text-emerald-300">Total Earned</span>
                  <span className="font-mono-num text-emerald-300">
                    +{formatINR(outcome.totalReward)}
                  </span>
                </div>
                <div className="flex justify-between text-[10px] text-white/60 pt-0.5">
                  <span>Time {formatTimeSec(outcome.elapsedSec)}{outcome.newBest ? ' · Best!' : ''}</span>
                  <span>+{outcome.xpEarned} XP</span>
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onRetryOutcome(outcome.missionId)}
                className="hud-btn flex-1 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs cursor-pointer"
              >
                {outcome.status === 'completed' ? 'Run Again' : 'Retry'}
              </button>
              <button
                type="button"
                onClick={onDismissOutcome}
                className="hud-btn flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs cursor-pointer"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

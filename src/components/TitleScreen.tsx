import { Play, Users } from 'lucide-react';
import { VEHICLE_LIST } from '../sim/physics';
import { MAX_NAME_LENGTH } from '../sim/multiplayerProtocol';
import type { VehicleId } from '../types';

interface TitleScreenProps {
  playerName: string;
  selectedVehicle: VehicleId;
  activeRoomCode: string | null;
  roomPlayerCount: number;
  onNameChange: (name: string) => void;
  onSelectVehicle: (id: VehicleId) => void;
  onPlaySolo: () => void;
  onOpenMultiplayer: () => void;
}

export function TitleScreen({
  playerName,
  selectedVehicle,
  activeRoomCode,
  roomPlayerCount,
  onNameChange,
  onSelectVehicle,
  onPlaySolo,
  onOpenMultiplayer,
}: TitleScreenProps) {
  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-30 flex flex-col justify-between p-5 md:p-9 pointer-events-none select-none"
    >
      {/* Subtle scrims for clean legibility over live golden-hour 3D Sikar world */}
      <div className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-black/68 via-black/28 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-black/84 via-black/42 to-transparent pointer-events-none" />

      {/* Top Left Title Lockup */}
      <div className="relative flex items-center gap-3.5 max-w-md pointer-events-auto">
        <svg
          viewBox="0 0 48 48"
          className="w-11 h-11 md:w-13 md:h-13 shrink-0 drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)]"
          aria-hidden="true"
        >
          <rect x="4" y="4" width="40" height="40" rx="10" fill="#141923" stroke="#f59e0b" strokeWidth="2.5" />
          <path d="M24 10 L30 16 L30 34 L18 34 L18 16 Z" fill="#c88c62" stroke="#fde68a" strokeWidth="1.2" />
          <circle cx="24" cy="21" r="3.6" fill="#fef3c7" stroke="#5c3318" strokeWidth="1.4" />
          <path d="M24 19 L24 21 L25.6 22" stroke="#23160c" strokeWidth="1.2" strokeLinecap="round" fill="none" />
          <path d="M13 36 L35 36" stroke="#f59e0b" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M24 7 L24 10" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <div>
          <h1 className="font-display text-3xl md:text-5xl font-extrabold tracking-tight text-white leading-none drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)]">
            SIKAR DRIVE
          </h1>
          <p className="text-xs md:text-sm font-medium tracking-wide text-amber-200/95 mt-1 drop-shadow">
            Rajasthan Open-World Simulator
            {activeRoomCode && (
              <span className="text-sky-300 font-semibold">
                {' '}· Room {activeRoomCode} ({roomPlayerCount})
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Bottom Menu Overlay */}
      <div className="relative flex flex-col xl:flex-row xl:items-end justify-between gap-4 pointer-events-auto">
        <div className="flex flex-col gap-2.5 min-w-0 flex-1">
          {/* Player Name + Vehicle Quick-Select */}
          <div className="flex flex-col md:flex-row md:items-center gap-2.5">
            <div className="flex items-center gap-2 hud-glass rounded-xl px-3 py-1.5 w-full md:w-48 shrink-0">
              <label htmlFor="title-player-name" className="text-[11px] font-medium text-white/60 whitespace-nowrap">
                Name
              </label>
              <input
                id="title-player-name"
                type="text"
                maxLength={MAX_NAME_LENGTH}
                value={playerName}
                onChange={(e) => onNameChange(e.target.value)}
                placeholder="Driver"
                aria-label="Player Name"
                className="flex-1 min-w-0 bg-transparent text-sm font-semibold text-white placeholder:text-white/40 focus:outline-none"
              />
            </div>

            {/* Quick Vehicle Picker */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {VEHICLE_LIST.map((v) => {
                const active = v.id === selectedVehicle;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onSelectVehicle(v.id)}
                    className={`hud-btn px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-slate-950 shadow-lg'
                        : 'hud-glass-subtle text-white/85 hover:text-white hover:border-white/30'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
                      style={{ backgroundColor: v.paintHex }}
                    />
                    {v.shortName}
                  </button>
                );
              })}
            </div>
          </div>

          <p className="text-[11px] md:text-xs text-white/75 tracking-wide">
            WASD / Arrows Drive · Space Drift · E Walk & Doors · C Camera · L Lights · H Horn
          </p>
        </div>

        {/* Two Main Mode Buttons */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenMultiplayer}
            className="hud-btn font-display px-6 py-3.5 rounded-xl hud-glass hover:border-sky-400/60 text-white font-bold text-sm md:text-base tracking-wide flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Users className="w-4 h-4 text-sky-300" />
            MULTIPLAYER
          </button>
          <button
            type="button"
            data-start="true"
            onClick={onPlaySolo}
            className="hud-btn font-display px-8 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm md:text-base tracking-wide shadow-[0_8px_28px_rgba(245,158,11,0.42)] flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            PLAY
          </button>
        </div>
      </div>
    </div>
  );
}

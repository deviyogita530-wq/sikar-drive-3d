import { useState } from 'react';
import { Check, Copy, LogOut, Plus, Users, X } from 'lucide-react';
import { VEHICLE_SPECS } from '../sim/physics';
import { MAX_NAME_LENGTH, normalizeRoomCode } from '../sim/multiplayerProtocol';
import type { MultiplayerStatus, PeerRoomRole, RemotePlayerState } from '../types';

interface MultiplayerPanelProps {
  status: MultiplayerStatus;
  role: PeerRoomRole;
  roomCode: string | null;
  selfName: string;
  selfColor: string;
  players: RemotePlayerState[];
  pingMs: number | null;
  errorText: string | null;
  playerX: number;
  playerZ: number;
  onNameChange: (name: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onInputFocusChange: (focused: boolean) => void;
  onClose: () => void;
}

const STATUS_LABEL: Record<MultiplayerStatus, string> = {
  connected: 'Live',
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  disconnected: 'Solo',
  error: 'Disconnected',
};

export function MultiplayerPanel({
  status,
  role,
  roomCode,
  selfName,
  selfColor,
  players,
  pingMs,
  errorText,
  playerX,
  playerZ,
  onNameChange,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onInputFocusChange,
  onClose,
}: MultiplayerPanelProps) {
  const [draftName, setDraftName] = useState(selfName);
  const [joinInput, setJoinInput] = useState('');
  const [copied, setCopied] = useState(false);

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    onNameChange(draftName);
  };

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="hud-glass rounded-2xl w-[90vw] max-w-sm max-h-[68vh] flex flex-col overflow-hidden text-xs text-white pointer-events-auto"
      role="dialog"
      aria-label="Multiplayer Lobby"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-sky-300" />
          <span className="font-display font-bold text-sm">Multiplayer</span>
          <span className="text-[10px] font-medium text-white/70">
            · {STATUS_LABEL[status]}
            {pingMs !== null && status === 'connected' ? ` · ${pingMs}ms` : ''}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Multiplayer Panel"
          className="w-7 h-7 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 overflow-y-auto flex flex-col gap-3">
        {/* Driver name */}
        <form onSubmit={handleSaveName} className="flex flex-col gap-1">
          <label htmlFor="mp-driver-name" className="text-[10px] font-semibold text-white/65">
            Player Name
          </label>
          <div className="flex gap-1.5">
            <input
              id="mp-driver-name"
              type="text"
              maxLength={MAX_NAME_LENGTH}
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onFocus={() => onInputFocusChange(true)}
              onBlur={() => onInputFocusChange(false)}
              placeholder="Driver"
              className="flex-1 bg-black/40 border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              className="hud-btn px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-[11px] cursor-pointer"
            >
              Set
            </button>
          </div>
        </form>

        {errorText && (
          <div className="rounded-lg px-2.5 py-1.5 text-[11px] text-rose-200 bg-rose-500/15 border border-rose-400/30">
            {errorText}
          </div>
        )}

        {/* Active Room Section OR Quick Create/Join */}
        {roomCode ? (
          <>
            <div className="rounded-xl p-2.5 bg-black/35 border border-white/12 flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] text-white/60">
                  {role === 'host' ? 'Hosting Room' : 'Connected Room'}
                </div>
                <div className="font-mono-num text-base font-bold text-amber-300 tracking-wider">
                  {roomCode}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="hud-btn px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="hud-btn px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  Leave
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="text-[10px] font-semibold text-white/65">
                Players in Room ({players.length + 1})
              </div>
              <div className="rounded-lg px-2.5 py-1.5 bg-amber-500/12 border border-amber-400/30 flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: selfColor }} />
                  <span className="font-semibold truncate">{selfName} (You)</span>
                </div>
                <span className="text-[10px] text-amber-200/80 shrink-0">
                  {role === 'host' ? 'Host' : 'Guest'}
                </span>
              </div>

              {players.length === 0 ? (
                <p className="text-[11px] text-white/50 py-1.5 text-center">
                  Share room code {roomCode} for friends to join.
                </p>
              ) : (
                players.map((p) => {
                  const dist = Math.round(Math.hypot(p.x - playerX, p.z - playerZ));
                  const vName = VEHICLE_SPECS[p.vehicleId]?.shortName ?? p.vehicleId;
                  return (
                    <div
                      key={p.id}
                      className="rounded-lg px-2.5 py-1.5 bg-white/5 border border-white/10 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                        <div className="min-w-0">
                          <div className="font-semibold truncate leading-tight">{p.name}</div>
                          <div className="text-[10px] text-white/55 truncate">{vName}</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono-num text-white/70 shrink-0 ml-2">
                        {dist}m
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onCreateRoom}
              className="hud-btn w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Room
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onJoinRoom(normalizeRoomCode(joinInput));
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                maxLength={10}
                value={joinInput}
                onChange={(e) => setJoinInput(normalizeRoomCode(e.target.value))}
                onFocus={() => onInputFocusChange(true)}
                onBlur={() => onInputFocusChange(false)}
                placeholder="SKR482"
                aria-label="Join room code"
                className="flex-1 bg-black/40 border border-white/15 rounded-lg px-2.5 py-1.5 font-mono-num text-xs font-bold tracking-wider uppercase text-white focus:outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                disabled={normalizeRoomCode(joinInput).length < 4}
                className="hud-btn px-3 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 disabled:bg-white/10 disabled:text-white/40 text-slate-950 font-bold text-[11px] cursor-pointer disabled:cursor-not-allowed"
              >
                Join
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Check, Copy, Loader2, LogOut, Play, Plus, Users, X } from 'lucide-react';
import { normalizeRoomCode, MAX_NAME_LENGTH } from '../sim/multiplayerProtocol';
import { VEHICLE_SPECS } from '../sim/physics';
import type { MultiplayerStatus, PeerRoomRole, RemotePlayerState, VehicleId } from '../types';

interface MultiplayerRoomModalProps {
  status: MultiplayerStatus;
  role: PeerRoomRole;
  roomCode: string | null;
  selfName: string;
  selfColor: string;
  selectedVehicle: VehicleId;
  players: RemotePlayerState[];
  errorText: string | null;
  onNameChange: (name: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onStartDriving: () => void;
  onClose: () => void;
}

function copyTextSafe(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => false);
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return Promise.resolve(ok);
  } catch {
    return Promise.resolve(false);
  }
}

export function MultiplayerRoomModal({
  status,
  role,
  roomCode,
  selfName,
  selfColor,
  selectedVehicle,
  players,
  errorText,
  onNameChange,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onStartDriving,
  onClose,
}: MultiplayerRoomModalProps) {
  const [tab, setTab] = useState<'create' | 'join'>(role === 'guest' ? 'join' : 'create');
  const [joinInput, setJoinInput] = useState('');
  const [nameDraft, setNameDraft] = useState(selfName);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setNameDraft(selfName);
  }, [selfName]);

  const inActiveRoom = Boolean(roomCode) && (status === 'connected' || status === 'connecting');
  const isConnected = Boolean(roomCode) && status === 'connected';
  const myVehicleName = VEHICLE_SPECS[selectedVehicle]?.shortName ?? selectedVehicle;

  const handleCopy = async () => {
    if (!roomCode) return;
    const ok = await copyTextSafe(roomCode);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleNameBlur = () => {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== selfName) {
      onNameChange(trimmed);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (nameDraft.trim() && nameDraft.trim() !== selfName) {
      onNameChange(nameDraft.trim());
    }
    onJoinRoom(normalizeRoomCode(joinInput));
  };

  const handleCreateClick = () => {
    if (nameDraft.trim() && nameDraft.trim() !== selfName) {
      onNameChange(nameDraft.trim());
    }
    onCreateRoom();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/55 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Multiplayer Room"
    >
      <div className="hud-glass rounded-2xl w-full max-w-md overflow-hidden text-white flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-sky-300" />
            <h2 className="font-display text-lg font-bold tracking-tight">Multiplayer</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Multiplayer Menu"
            className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex flex-col gap-4 overflow-y-auto">
          {/* Player Name */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="modal-player-name" className="text-xs font-medium text-white/75">
              Player Name
            </label>
            <input
              id="modal-player-name"
              type="text"
              maxLength={MAX_NAME_LENGTH}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={handleNameBlur}
              placeholder="Driver"
              className="w-full bg-black/45 border border-white/15 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* Mode Tabs */}
          {!inActiveRoom && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/35 border border-white/10">
              <button
                type="button"
                onClick={() => setTab('create')}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  tab === 'create'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                Create Room
              </button>
              <button
                type="button"
                onClick={() => setTab('join')}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  tab === 'join'
                    ? 'bg-sky-400 text-slate-950'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                Join Room
              </button>
            </div>
          )}

          {/* Error Banner */}
          {errorText && (
            <div className="rounded-lg px-3 py-2 text-xs text-rose-200 bg-rose-500/15 border border-rose-400/30">
              {errorText}
            </div>
          )}

          {/* Active Room Lobby View (shared by Host & Guest once created/connected) */}
          {inActiveRoom && roomCode ? (
            <div className="flex flex-col gap-3.5">
              {/* Room Code Box */}
              <div className="rounded-xl p-3.5 bg-black/40 border border-white/12 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] text-white/60">
                    {role === 'host' ? 'Room Code · Host' : 'Room Code · Joined'}
                  </div>
                  <div className="font-mono-num text-2xl font-bold tracking-wider text-amber-300 leading-tight mt-0.5">
                    {roomCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="hud-btn px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Code
                    </>
                  )}
                </button>
              </div>

              {/* Connection Status */}
              <div className="flex items-center gap-2 text-xs font-medium">
                {status === 'connecting' ? (
                  <>
                    <Loader2 className="w-4 h-4 text-amber-300 animate-spin" />
                    <span className="text-amber-200">
                      {role === 'host' ? 'Creating room...' : 'Connecting...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 text-emerald-300" />
                    <span className="text-emerald-200">
                      {role === 'host'
                        ? 'Room ready · Share code with friends'
                        : 'Connected! Ready to drive together'}
                    </span>
                  </>
                )}
              </div>

              {/* Lobby Players List */}
              <div className="flex flex-col gap-1.5">
                <div className="text-xs text-white/65 font-medium">
                  Players in Room ({players.length + 1})
                </div>
                <div className="flex flex-col gap-1.5 max-h-44 overflow-y-auto">
                  <div className="rounded-lg px-3 py-2 bg-amber-500/12 border border-amber-400/25 flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: selfColor }}
                      />
                      <span className="font-semibold text-sm truncate">
                        {selfName}
                      </span>
                    </div>
                    <span className="text-[11px] text-amber-200/90 shrink-0">
                      {myVehicleName} · {role === 'host' ? 'Host' : 'You'}
                    </span>
                  </div>

                  {players.map((p) => {
                    const vName = VEHICLE_SPECS[p.vehicleId]?.shortName ?? p.vehicleId;
                    return (
                      <div
                        key={p.id}
                        className="rounded-lg px-3 py-2 bg-white/5 border border-white/10 flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: p.color }}
                          />
                          <span className="font-semibold text-sm truncate">{p.name}</span>
                        </div>
                        <span className="text-[11px] text-white/65 shrink-0">{vName}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="hud-btn px-3.5 py-2.5 rounded-xl bg-white/8 hover:bg-rose-500/25 text-white/85 hover:text-rose-100 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Leave
                </button>
                <button
                  type="button"
                  onClick={onStartDriving}
                  disabled={!isConnected}
                  className="hud-btn flex-1 font-display py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-white/10 disabled:text-white/40 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Start Driving
                </button>
              </div>
            </div>
          ) : tab === 'create' ? (
            /* Create Room Setup */
            <div className="flex flex-col gap-3">
              <p className="text-xs text-white/70 leading-relaxed">
                Start a private room and share the generated code with friends on phone or PC to cruise Sikar together.
              </p>
              <button
                type="button"
                onClick={handleCreateClick}
                className="hud-btn font-display w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                Host New Room
              </button>
            </div>
          ) : (
            /* Join Room Form */
            <form onSubmit={handleJoinSubmit} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="join-room-code" className="text-xs font-medium text-white/75">
                  Enter Room Code
                </label>
                <input
                  id="join-room-code"
                  type="text"
                  maxLength={10}
                  value={joinInput}
                  onChange={(e) => setJoinInput(normalizeRoomCode(e.target.value))}
                  placeholder="SKR482"
                  className="w-full bg-black/45 border border-white/15 rounded-lg px-3 py-2.5 font-mono-num text-base font-bold tracking-widest text-white uppercase focus:outline-none focus:border-sky-400"
                />
              </div>
              <button
                type="submit"
                disabled={normalizeRoomCode(joinInput).length < 4}
                className="hud-btn font-display w-full py-3 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:bg-white/10 disabled:text-white/40 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                <Users className="w-4 h-4" />
                Join Room
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

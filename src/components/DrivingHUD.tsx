import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Camera,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  DoorOpen,
  Footprints,
  Lightbulb,
  LogOut,
  Pause,
  Power,
  RotateCcw,
  Settings,
  Users,
  Volume2,
  VolumeX,
  AlertTriangle,
} from 'lucide-react';
import { VEHICLE_LIST, VEHICLE_SPECS } from '../sim/physics';
import { formatINR } from '../sim/career';
import type {
  ActiveMissionState,
  CameraMode,
  CareerState,
  ChatMessage,
  ControlInput,
  DoorId,
  GameState,
  Gear,
  GraphicsQuality,
  HudTelemetry,
  MissionOutcome,
  MultiplayerStatus,
  PeerRoomRole,
  RemotePlayerState,
  SteeringStyle,
  TimeOfDay,
  UpgradeCategory,
  VehicleId,
} from '../types';
import { CareerPanel } from './CareerPanel';
import { ChatOverlay } from './ChatOverlay';
import { MissionOverlay } from './MissionOverlay';
import { MultiplayerPanel } from './MultiplayerPanel';
import { Radar } from './Radar';

interface DrivingHUDProps {
  telemetry: HudTelemetry;
  gameState: GameState;
  getTraffic: () => { x: number; z: number }[];
  getRemotePlayers: () => { x: number; z: number; color: string; name: string }[];
  getTrain: () => { x: number; z: number };
  career: CareerState;
  activeMission: ActiveMissionState | null;
  missionOutcome: MissionOutcome | null;
  openCareerSignal: number;
  mpStatus: MultiplayerStatus;
  mpRole: PeerRoomRole;
  mpRoomCode: string | null;
  mpSelfName: string;
  mpSelfColor: string;
  mpPlayers: RemotePlayerState[];
  mpPingMs: number | null;
  mpError: string | null;
  chatMessages: ChatMessage[];
  onStartMission: (missionId: string, warpToStart: boolean) => void;
  onAbandonMission: () => void;
  onDismissOutcome: () => void;
  onRetryOutcome: (missionId: string) => void;
  onBuyUpgrade: (category: UpgradeCategory) => void;
  onNameChange: (name: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onSendChat: (text: string) => void;
  onInputFocusChange: (focused: boolean) => void;
  onTouchInput: (partial: Partial<ControlInput>) => void;
  onHorn: (active: boolean) => void;
  onGear: (gear: Gear) => void;
  onToggleEngine: () => void;
  onCycleLights: () => void;
  onToggleLeftInd: () => void;
  onToggleRightInd: () => void;
  onToggleHazards: () => void;
  onCycleCamera: () => void;
  onSetCamera: (m: CameraMode) => void;
  onToggleDoor: (d: DoorId) => void;
  onSetAllDoors: (open: boolean) => void;
  onToggleOnFoot: () => void;
  onSelectVehicle: (id: VehicleId) => void;
  onTimeOfDay: (t: TimeOfDay) => void;
  onQuality: (q: GraphicsQuality) => void;
  onMotionBlur: (b: boolean) => void;
  onToggleMute: () => void;
  onReset: () => void;
  onPauseToggle: () => void;
  onReturnTitle: () => void;
}

type OpenPanel = null | 'doors' | 'vehicles' | 'settings' | 'career' | 'multiplayer';

const LIGHT_LABELS = ['Off', 'DRL', 'Low', 'High'];
const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  cockpit: 'Cockpit',
  hood: 'Hood',
  orbit: 'Orbit',
};
const DOOR_LABELS: { id: DoorId; label: string }[] = [
  { id: 'fr', label: 'Driver (FR)' },
  { id: 'fl', label: 'Pass. (FL)' },
  { id: 'rr', label: 'Rear R' },
  { id: 'rl', label: 'Rear L' },
  { id: 'hood', label: 'Bonnet' },
  { id: 'tailgate', label: 'Tailgate' },
];

export function DrivingHUD(props: DrivingHUDProps) {
  const { telemetry: t, gameState } = props;
  const [panel, setPanel] = useState<OpenPanel>(null);
  const [careerTab, setCareerTab] = useState<'jobs' | 'garage'>('jobs');
  const [chatOpen, setChatOpen] = useState(false);
  const [lastReadChatCount, setLastReadChatCount] = useState(0);
  const [steeringStyle, setSteeringStyle] = useState<SteeringStyle>('buttons');
  const [wheelAngleDeg, setWheelAngleDeg] = useState(0);
  const wheelCenterRef = useRef<{ x: number; y: number } | null>(null);
  const joyRef = useRef<HTMLDivElement | null>(null);
  const [joyOffset, setJoyOffset] = useState({ x: 0, y: 0 });
  const [copiedRoom, setCopiedRoom] = useState(false);

  const handleCopyRoomPill = async () => {
    if (!props.mpRoomCode) return;
    try {
      await navigator.clipboard.writeText(props.mpRoomCode);
      setCopiedRoom(true);
      window.setTimeout(() => setCopiedRoom(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  useEffect(() => {
    if (props.openCareerSignal > 0) {
      setCareerTab('jobs');
      setPanel('career');
    }
  }, [props.openCareerSignal]);

  useEffect(() => {
    if (chatOpen) {
      setLastReadChatCount(props.chatMessages.length);
    }
  }, [chatOpen, props.chatMessages.length]);

  const unreadChat = chatOpen ? 0 : Math.max(0, props.chatMessages.length - lastReadChatCount);

  const currentSpec = VEHICLE_SPECS[t.vehicleId];
  const gearDisplay = t.gear === 'D' || t.gear === 'S' ? `${t.gear}${t.autoGearNum}` : t.gear;

  // Virtual Steering Wheel drag handler
  const handleWheelStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    wheelCenterRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    handleWheelMove(e);
  };
  const handleWheelMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!wheelCenterRef.current) return;
    e.stopPropagation();
    const dx = e.clientX - wheelCenterRef.current.x;
    const clamped = Math.max(-1, Math.min(1, dx / 52));
    setWheelAngleDeg(clamped * 115);
    props.onTouchInput({ steer: clamped });
  };
  const handleWheelEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    wheelCenterRef.current = null;
    setWheelAngleDeg(0);
    props.onTouchInput({ steer: 0 });
  };

  // Walk-mode virtual joystick
  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    handleJoyMove(e);
  };
  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyRef.current) return;
    if (e.buttons === 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    const rect = joyRef.current.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const maxR = 36;
    const dist = Math.hypot(dx, dy);
    const nx = dist > maxR ? (dx / dist) * maxR : dx;
    const ny = dist > maxR ? (dy / dist) * maxR : dy;
    setJoyOffset({ x: nx, y: ny });
    props.onTouchInput({ walkX: nx / maxR, walkY: -ny / maxR });
  };
  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setJoyOffset({ x: 0, y: 0 });
    props.onTouchInput({ walkX: 0, walkY: 0 });
  };

  const togglePanel = (p: OpenPanel) => setPanel((prev) => (prev === p ? null : p));

  const rpmArcLen = 188;
  const rpmDashOffset = rpmArcLen * (1 - Math.max(0, Math.min(1, t.rpmRatio)));
  const leftLit = (t.leftIndicator || t.hazards) && t.indicatorBlinkOn;
  const rightLit = (t.rightIndicator || t.hazards) && t.indicatorBlinkOn;

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 md:p-4 select-none"
    >
      {/* Mobile Portrait Rotate Prompt (CSS media orientation only) */}
      <div className="hidden max-sm:portrait:flex fixed inset-0 z-50 bg-[#0b0e14]/96 flex-col items-center justify-center p-6 text-center pointer-events-auto">
        <div className="w-16 h-10 rounded-lg border-2 border-amber-400 mb-4 flex items-center justify-center">
          <Car className="w-5 h-5 text-amber-400" />
        </div>
        <h2 className="font-display text-xl font-bold text-white">Rotate to Landscape</h2>
        <p className="text-sm text-white/70 mt-2 max-w-xs">
          Sikar Drive 3D is built for wide landscape driving with touch pedals and steering.
        </p>
      </div>

      {/* TOP ROW: Radar | Console Bar | Utility Icons */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col items-start gap-1.5">
          <Radar
            x={t.x}
            z={t.z}
            yaw={t.yaw}
            zoneName={t.zoneName}
            getTraffic={props.getTraffic}
            getRemotePlayers={props.getRemotePlayers}
            getTrain={props.getTrain}
            targetX={props.activeMission?.targetX ?? null}
            targetZ={props.activeMission?.targetZ ?? null}
          />
          <div className="hud-glass-subtle rounded-lg px-2 py-0.5 text-[10px] font-mono-num font-bold text-emerald-300 pointer-events-none">
            {formatINR(props.career.cash)}
          </div>
        </div>

        {/* Sleek Top-Center Console Bar */}
        <div className="flex flex-col items-center gap-2 pointer-events-auto">
          <div className="hud-glass rounded-xl px-1.5 py-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar max-w-[66vw]">
            <button
              type="button"
              onClick={props.onToggleEngine}
              aria-label="Toggle Engine"
              className={`hud-btn px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                t.engineOn ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40' : 'text-white/75 hover:bg-white/10'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.engineOn ? 'On' : 'Start'}</span>
            </button>

            <button
              type="button"
              onClick={props.onCycleLights}
              aria-label="Cycle Headlights"
              className={`hud-btn px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                t.headlightMode >= 2 ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40' : t.headlightMode === 1 ? 'bg-white/10 text-amber-200' : 'text-white/75 hover:bg-white/10'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{LIGHT_LABELS[t.headlightMode]}</span>
            </button>

            <button
              type="button"
              draggable={false}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                props.onHorn(true);
              }}
              onPointerUp={() => props.onHorn(false)}
              onPointerCancel={() => props.onHorn(false)}
              onLostPointerCapture={() => props.onHorn(false)}
              aria-label="Dual-tone Horn"
              className={`hud-btn touch-control px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                t.hornActive ? 'bg-amber-500 text-slate-950' : 'text-white/85 hover:bg-white/10'
              }`}
            >
              Horn
            </button>

            <button
              type="button"
              onClick={props.onCycleCamera}
              aria-label="Switch Camera"
              className="hud-btn px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-white/85 hover:bg-white/10 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{CAMERA_LABELS[t.cameraMode]}</span>
            </button>

            <button
              type="button"
              onClick={props.onToggleOnFoot}
              aria-label={t.onFoot ? 'Enter Car' : 'Exit Car'}
              className={`hud-btn px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                t.onFoot ? 'bg-amber-500 text-slate-950' : 'text-white/85 hover:bg-white/10'
              }`}
            >
              <Footprints className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.onFoot ? 'Enter' : 'Walk'}</span>
            </button>

            <button
              type="button"
              onClick={() => togglePanel('doors')}
              aria-label="Doors Control"
              className={`hud-btn px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                panel === 'doors' ? 'bg-white/20 text-white' : 'text-white/85 hover:bg-white/10'
              }`}
            >
              <DoorOpen className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Doors</span>
            </button>

            <button
              type="button"
              onClick={() => togglePanel('vehicles')}
              aria-label="Select Vehicle"
              className={`hud-btn px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                panel === 'vehicles' ? 'bg-white/20 text-white' : 'text-white/85 hover:bg-white/10'
              }`}
            >
              <Car className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Cars</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCareerTab('jobs');
                togglePanel('career');
              }}
              aria-label="Missions and Career Upgrades"
              className={`hud-btn px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                panel === 'career' ? 'bg-amber-500 text-slate-950' : 'text-amber-200 hover:bg-white/10'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Jobs</span>
            </button>

            <button
              type="button"
              onClick={() => togglePanel('multiplayer')}
              aria-label="Multiplayer Lobby"
              className={`hud-btn px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                panel === 'multiplayer'
                  ? 'bg-sky-400 text-slate-950'
                  : props.mpRoomCode
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                    : 'text-sky-200 hover:bg-white/10'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span className="font-mono-num text-[10px]">
                {props.mpRoomCode ? props.mpPlayers.length + 1 : 'MP'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => togglePanel('settings')}
              aria-label="Environment & Graphics Settings"
              className={`hud-btn px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                panel === 'settings' ? 'bg-white/20 text-white' : 'text-white/85 hover:bg-white/10'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="capitalize">{t.quality}</span>
            </button>
          </div>

          {/* Popover: Doors */}
          {panel === 'doors' && (
            <div className="hud-glass rounded-xl p-3 w-64 text-xs flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">Doors & Panels</span>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => props.onSetAllDoors(true)} className="px-2 py-0.5 rounded bg-amber-500/25 text-amber-200 cursor-pointer">Open All</button>
                  <button type="button" onClick={() => props.onSetAllDoors(false)} className="px-2 py-0.5 rounded bg-white/10 text-white/80 cursor-pointer">Close</button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {DOOR_LABELS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => props.onToggleDoor(d.id)}
                    className={`hud-btn px-2.5 py-1.5 rounded-lg text-left font-medium cursor-pointer ${
                      t.doors[d.id] ? 'bg-amber-500 text-slate-950' : 'bg-white/8 text-white/85 hover:bg-white/15'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-white/60">Tip: In Walk or Orbit mode, click any car door directly.</p>
            </div>
          )}

          {/* Popover: Vehicle Selector */}
          {panel === 'vehicles' && (
            <div className="hud-glass rounded-xl p-3 w-72 text-xs flex flex-col gap-1.5">
              <span className="font-semibold text-white mb-0.5">Select Indian Vehicle</span>
              {VEHICLE_LIST.map((v) => {
                const active = v.id === t.vehicleId;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      props.onSelectVehicle(v.id);
                      setPanel(null);
                    }}
                    className={`hud-btn flex items-center justify-between px-3 py-2 rounded-lg text-left cursor-pointer ${
                      active ? 'bg-amber-500 text-slate-950 font-semibold' : 'bg-white/8 text-white/90 hover:bg-white/15'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-3 h-3 rounded-full border border-black/30" style={{ backgroundColor: v.paintHex }} />
                      <div>
                        <div className="leading-tight">{v.shortName}</div>
                        <div className={`text-[10px] ${active ? 'text-slate-900/75' : 'text-white/55'}`}>{v.category}</div>
                      </div>
                    </div>
                    <span className="font-mono-num text-[10px]">{v.maxSpeedKmh}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Popover: Environment & Graphics Settings */}
          {panel === 'settings' && (
            <div className="hud-glass rounded-xl p-3 w-72 text-xs flex flex-col gap-2.5">
              <div>
                <div className="text-[11px] font-semibold text-white/80 mb-1.5">Time of Day</div>
                <div className="grid grid-cols-4 gap-1">
                  {(['morning', 'noon', 'golden', 'night'] as TimeOfDay[]).map((tod) => (
                    <button
                      key={tod}
                      type="button"
                      onClick={() => props.onTimeOfDay(tod)}
                      className={`hud-btn py-1.5 rounded-lg capitalize font-medium cursor-pointer ${
                        t.timeOfDay === tod ? 'bg-amber-500 text-slate-950' : 'bg-white/8 text-white/80 hover:bg-white/15'
                      }`}
                    >
                      {tod}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-white/80 mb-1.5">Graphics Quality</div>
                <div className="grid grid-cols-3 gap-1">
                  {(['low', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => props.onQuality(q)}
                      className={`hud-btn py-1.5 rounded-lg capitalize font-medium cursor-pointer ${
                        t.quality === q ? 'bg-sky-400 text-slate-950' : 'bg-white/8 text-white/80 hover:bg-white/15'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-white/80">Steering Style</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setSteeringStyle('buttons')}
                    className={`px-2.5 py-1 rounded cursor-pointer ${steeringStyle === 'buttons' ? 'bg-white text-slate-950 font-semibold' : 'bg-white/10 text-white/80'}`}
                  >
                    Arrows
                  </button>
                  <button
                    type="button"
                    onClick={() => setSteeringStyle('wheel')}
                    className={`px-2.5 py-1 rounded cursor-pointer ${steeringStyle === 'wheel' ? 'bg-white text-slate-950 font-semibold' : 'bg-white/10 text-white/80'}`}
                  >
                    Wheel
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-white/80">Motion Blur</span>
                <button
                  type="button"
                  onClick={() => props.onMotionBlur(!t.motionBlur)}
                  className={`px-3 py-1 rounded font-semibold cursor-pointer ${t.motionBlur ? 'bg-emerald-400 text-slate-950' : 'bg-white/10 text-white/80'}`}
                >
                  {t.motionBlur ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          )}
          {/* Popover: Career Jobs & Garage Upgrades */}
          {panel === 'career' && (
            <CareerPanel
              tab={careerTab}
              onTabChange={setCareerTab}
              career={props.career}
              playerX={t.x}
              playerZ={t.z}
              activeMission={props.activeMission}
              onStartMission={props.onStartMission}
              onAbandonMission={props.onAbandonMission}
              onBuyUpgrade={props.onBuyUpgrade}
              onClose={() => setPanel(null)}
            />
          )}

          {/* Popover: Multiplayer Lobby & Rooms */}
          {panel === 'multiplayer' && (
            <MultiplayerPanel
              status={props.mpStatus}
              role={props.mpRole}
              roomCode={props.mpRoomCode}
              selfName={props.mpSelfName}
              selfColor={props.mpSelfColor}
              players={props.mpPlayers}
              pingMs={props.mpPingMs}
              errorText={props.mpError}
              playerX={t.x}
              playerZ={t.z}
              onNameChange={props.onNameChange}
              onCreateRoom={props.onCreateRoom}
              onJoinRoom={props.onJoinRoom}
              onLeaveRoom={props.onLeaveRoom}
              onInputFocusChange={props.onInputFocusChange}
              onClose={() => setPanel(null)}
            />
          )}

          {/* Active Mission Tracker & Nearby Dhaba Pickup Banner */}
          {panel === null && (
            <MissionOverlay
              activeMission={props.activeMission}
              nearbyMissionId={t.nearbyMissionId}
              nearbyMissionName={t.nearbyMissionName}
              outcome={props.missionOutcome}
              onAcceptNearby={(id) => props.onStartMission(id, false)}
              onAbandon={props.onAbandonMission}
              onDismissOutcome={props.onDismissOutcome}
              onRetryOutcome={props.onRetryOutcome}
            />
          )}
        </div>

        {/* Top-Right Compact Utility Icons + Collapsible Chat */}
        <div className="flex flex-col items-end gap-2 pointer-events-none">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                props.onToggleMute();
              }}
              aria-label={t.muted ? 'Unmute Audio' : 'Mute Audio'}
              className="hud-glass hud-btn w-9 h-9 rounded-lg flex items-center justify-center text-white/90 hover:text-white cursor-pointer"
            >
              {t.muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                props.onReset();
              }}
              aria-label="Reset Vehicle Position"
              className="hud-glass hud-btn w-9 h-9 rounded-lg flex items-center justify-center text-white/90 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                props.onPauseToggle();
              }}
              aria-label="Pause Game"
              className="hud-glass hud-btn w-9 h-9 rounded-lg flex items-center justify-center text-white/90 hover:text-white cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
          {props.mpRoomCode && (
            <div className="hud-glass rounded-xl px-2.5 py-1.5 flex items-center gap-2 text-[11px] pointer-events-auto">
              <button
                type="button"
                onClick={handleCopyRoomPill}
                aria-label="Copy Room Code"
                className="flex items-center gap-1 font-mono-num font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
              >
                <span>{props.mpRoomCode}</span>
                {copiedRoom ? (
                  <Check className="w-3 h-3 text-emerald-300" />
                ) : (
                  <Copy className="w-3 h-3 opacity-70" />
                )}
              </button>
              <span className="text-white/30">·</span>
              <span className="flex items-center gap-1 text-white/90 font-mono-num font-semibold">
                <Users className="w-3 h-3 text-sky-300" />
                {props.mpPlayers.length + 1}
              </span>
              <button
                type="button"
                onClick={props.onLeaveRoom}
                aria-label="Leave Room"
                className="ml-0.5 px-1.5 py-0.5 rounded-md bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <LogOut className="w-3 h-3" />
                <span className="hidden sm:inline">Leave</span>
              </button>
            </div>
          )}
          {props.mpRoomCode && (
            <ChatOverlay
              open={chatOpen}
              onToggleOpen={() => setChatOpen((o) => !o)}
              messages={props.chatMessages}
              unreadCount={unreadChat}
              connected={props.mpStatus === 'connected'}
              errorText={props.mpError}
              onSend={props.onSendChat}
              onInputFocusChange={props.onInputFocusChange}
            />
          )}
        </div>
      </div>

      {/* Subtle Door Hover Prompt */}
      {t.hoveredDoor && (
        <div className="self-center hud-glass-subtle rounded-lg px-3 py-1.5 text-xs font-medium text-amber-200 pointer-events-none">
          Click to {t.doors[t.hoveredDoor] ? 'Close' : 'Open'} {DOOR_LABELS.find((d) => d.id === t.hoveredDoor)?.label}
        </div>
      )}

      {/* BOTTOM ROW: Steering/Walk Left | Digital Instrument Cluster Center | Pedals & Shifter Right */}
      <div className="flex items-end justify-between gap-2">
        {/* LEFT CONTROLS: Indicators + Steering / Walk Joystick */}
        <div className="flex flex-col gap-2 pointer-events-auto">
          {!t.onFoot ? (
            <>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={props.onToggleLeftInd}
                  aria-label="Left Indicator"
                  className={`hud-glass hud-btn w-10 h-9 rounded-lg flex items-center justify-center cursor-pointer ${
                    t.leftIndicator ? 'border-emerald-400 text-emerald-300 bg-emerald-500/20' : 'text-white/80'
                  }`}
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={props.onToggleHazards}
                  aria-label="Hazard Lights"
                  className={`hud-glass hud-btn w-10 h-9 rounded-lg flex items-center justify-center cursor-pointer ${
                    t.hazards ? 'border-amber-400 text-amber-300 bg-amber-500/25' : 'text-white/80'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={props.onToggleRightInd}
                  aria-label="Right Indicator"
                  className={`hud-glass hud-btn w-10 h-9 rounded-lg flex items-center justify-center cursor-pointer ${
                    t.rightIndicator ? 'border-emerald-400 text-emerald-300 bg-emerald-500/20' : 'text-white/80'
                  }`}
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>

              {steeringStyle === 'buttons' ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    draggable={false}
                    aria-label="Steer Left"
                    onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      props.onTouchInput({ steer: -1 });
                    }}
                    onPointerUp={() => props.onTouchInput({ steer: 0 })}
                    onPointerCancel={() => props.onTouchInput({ steer: 0 })}
                    onLostPointerCapture={() => props.onTouchInput({ steer: 0 })}
                    className="hud-glass hud-btn touch-control w-14 h-14 md:w-16 md:h-14 rounded-xl flex items-center justify-center text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-7 h-7 pointer-events-none" />
                  </button>
                  <button
                    type="button"
                    draggable={false}
                    aria-label="Steer Right"
                    onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      props.onTouchInput({ steer: 1 });
                    }}
                    onPointerUp={() => props.onTouchInput({ steer: 0 })}
                    onPointerCancel={() => props.onTouchInput({ steer: 0 })}
                    onLostPointerCapture={() => props.onTouchInput({ steer: 0 })}
                    className="hud-glass hud-btn touch-control w-14 h-14 md:w-16 md:h-14 rounded-xl flex items-center justify-center text-white cursor-pointer"
                  >
                    <ChevronRight className="w-7 h-7 pointer-events-none" />
                  </button>
                </div>
              ) : (
                <div
                  role="slider"
                  aria-label="Virtual Steering Wheel"
                  aria-valuemin={-100}
                  aria-valuemax={100}
                  aria-valuenow={Math.round((wheelAngleDeg / 115) * 100)}
                  tabIndex={0}
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={handleWheelStart}
                  onPointerMove={handleWheelMove}
                  onPointerUp={handleWheelEnd}
                  onPointerCancel={handleWheelEnd}
                  onLostPointerCapture={handleWheelEnd}
                  className="hud-glass touch-control w-28 h-28 rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing"
                >
                  <svg
                    viewBox="0 0 100 100"
                    className="w-24 h-24 pointer-events-none"
                    style={{ transform: `rotate(${wheelAngleDeg}deg)` }}
                  >
                    <circle cx="50" cy="50" r="39" fill="none" stroke="#e2e8f0" strokeWidth="8" />
                    <path d="M12 50 L88 50" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" />
                    <path d="M50 50 L50 88" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" />
                    <circle cx="50" cy="50" r="12" fill="#1e293b" stroke="#f59e0b" strokeWidth="2.5" />
                  </svg>
                </div>
              )}
            </>
          ) : (
            <div
              ref={joyRef}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={handleJoyStart}
              onPointerMove={handleJoyMove}
              onPointerUp={handleJoyEnd}
              onPointerCancel={handleJoyEnd}
              onLostPointerCapture={handleJoyEnd}
              className="hud-glass touch-control w-24 h-24 rounded-full relative flex items-center justify-center cursor-pointer"
              aria-label="Walk Joystick"
            >
              <div
                className="w-10 h-10 rounded-full bg-amber-400/90 border border-white/60 shadow-lg pointer-events-none"
                style={{ transform: `translate(${joyOffset.x}px, ${joyOffset.y}px)` }}
              />
            </div>
          )}
        </div>

        {/* CENTER DIGITAL INSTRUMENT CLUSTER */}
        <div className="hud-glass rounded-2xl px-4 py-2 flex items-center gap-3 md:gap-5 pointer-events-none">
          <div className="flex flex-col items-center">
            <span className={`text-sm font-bold ${leftLit ? 'text-emerald-400' : 'text-white/15'}`}>◀</span>
            <span className="text-[9px] text-white/45 tracking-wide mt-0.5">
              {t.surface === 'dirt' || t.surface === 'offroad' ? 'SAND' : 'ROAD'}
            </span>
          </div>

          <div className="relative flex flex-col items-center min-w-[76px]">
            <svg viewBox="0 0 120 72" className="w-[96px] h-[54px] md:w-[116px] md:h-[62px] overflow-visible">
              <path
                d="M12 62 A 48 48 0 0 1 108 62"
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <path
                d="M12 62 A 48 48 0 0 1 108 62"
                fill="none"
                stroke={t.rpmRatio > 0.82 ? '#ef4444' : '#f59e0b'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={rpmArcLen}
                strokeDashoffset={rpmDashOffset}
              />
            </svg>
            <div className="absolute bottom-0.5 flex flex-col items-center leading-none">
              <span className="font-display font-mono-num text-2xl md:text-3xl font-extrabold text-white">
                {t.speedKmh}
              </span>
              <span className="text-[9px] font-semibold text-white/60 tracking-widest">KM/H</span>
            </div>
          </div>

          <div className="flex flex-col items-center min-w-[44px]">
            <span className="font-display text-2xl md:text-3xl font-extrabold text-amber-400 leading-none">
              {gearDisplay}
            </span>
            <span className="text-[9px] text-white/55 tracking-wide mt-1 truncate max-w-[82px]">
              {currentSpec.shortName.split(' ')[0]}
            </span>
          </div>

          <div className="flex flex-col items-center">
            <span className={`text-sm font-bold ${rightLit ? 'text-emerald-400' : 'text-white/15'}`}>▶</span>
            <span className={`text-[9px] font-bold tracking-wide mt-0.5 ${t.headlightMode === 3 ? 'text-sky-400' : 'text-white/25'}`}>
              HI
            </span>
          </div>
        </div>

        {/* RIGHT CONTROLS: Gear Shifter + Gas / Brake / Handbrake Pedals */}
        <div className="flex items-end gap-2 pointer-events-auto">
          {t.onFoot ? (
            <button
              type="button"
              onClick={props.onToggleOnFoot}
              className="hud-btn px-5 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-extrabold text-sm shadow-lg cursor-pointer"
            >
              Enter Car
            </button>
          ) : (
            <>
              {/* P / R / N / D / S Interactive Shifter */}
              <div className="hud-glass rounded-xl p-1 flex flex-col gap-0.5">
                {(['P', 'R', 'N', 'D', 'S'] as Gear[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => props.onGear(g)}
                    aria-label={`Gear ${g}`}
                    className={`hud-btn w-7 h-6 md:w-8 md:h-7 rounded-md font-display text-[11px] font-bold cursor-pointer ${
                      t.gear === g
                        ? g === 'S'
                          ? 'bg-rose-500 text-white'
                          : 'bg-amber-500 text-slate-950'
                        : 'text-white/65 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>

              {/* Handbrake + Brake + Gas Pedals */}
              <div className="flex flex-col gap-1.5 items-end">
                <button
                  type="button"
                  draggable={false}
                  aria-label="Handbrake Drift"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    props.onTouchInput({ handbrake: true });
                  }}
                  onPointerUp={() => props.onTouchInput({ handbrake: false })}
                  onPointerCancel={() => props.onTouchInput({ handbrake: false })}
                  onLostPointerCapture={() => props.onTouchInput({ handbrake: false })}
                  className={`hud-btn touch-control px-3 py-1.5 rounded-lg text-[10px] font-bold tracking-wide cursor-pointer ${
                    t.handbrake
                      ? 'bg-rose-500 text-white border border-rose-300'
                      : 'hud-glass text-rose-200/90'
                  }`}
                >
                  DRIFT (P)
                </button>
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    draggable={false}
                    aria-label="Brake Reverse Pedal"
                    onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      props.onTouchInput({ brake: 1 });
                    }}
                    onPointerUp={() => props.onTouchInput({ brake: 0 })}
                    onPointerCancel={() => props.onTouchInput({ brake: 0 })}
                    onLostPointerCapture={() => props.onTouchInput({ brake: 0 })}
                    className="hud-glass hud-btn touch-control w-12 h-16 md:w-14 md:h-18 rounded-xl border-rose-400/35 flex flex-col items-center justify-end pb-2 text-[10px] font-bold text-rose-200 cursor-pointer"
                  >
                    BRK
                  </button>
                  <button
                    type="button"
                    draggable={false}
                    aria-label="Accelerator Gas Pedal"
                    onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      props.onTouchInput({ throttle: 1 });
                    }}
                    onPointerUp={() => props.onTouchInput({ throttle: 0 })}
                    onPointerCancel={() => props.onTouchInput({ throttle: 0 })}
                    onLostPointerCapture={() => props.onTouchInput({ throttle: 0 })}
                    className="hud-glass hud-btn touch-control w-14 h-20 md:w-16 md:h-24 rounded-xl border-emerald-400/40 bg-emerald-950/55 flex flex-col items-center justify-end pb-2 text-[11px] font-bold text-emerald-200 cursor-pointer"
                  >
                    GAS
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* PAUSE MODAL */}
      {gameState === 'paused' && (
        <div className="fixed inset-0 z-40 bg-black/62 flex items-center justify-center p-4 pointer-events-auto">
          <div className="hud-glass rounded-2xl p-6 w-full max-w-xs text-center flex flex-col gap-4">
            <div>
              <h2 className="font-display text-2xl font-extrabold text-white">Paused</h2>
              <p className="text-xs text-white/65 mt-1">{t.zoneName} · {currentSpec.shortName}</p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={props.onPauseToggle}
                className="hud-btn w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold cursor-pointer"
              >
                Resume Driving
              </button>
              <button
                type="button"
                onClick={() => {
                  props.onReset();
                  props.onPauseToggle();
                }}
                className="hud-btn w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm cursor-pointer"
              >
                Reset to Kalyan Circle
              </button>
              <button
                type="button"
                onClick={props.onReturnTitle}
                className="hud-btn w-full py-2.5 rounded-xl bg-transparent hover:bg-white/10 text-white/75 text-sm cursor-pointer"
              >
                Main Title
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

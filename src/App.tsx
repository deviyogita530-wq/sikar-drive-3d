import { useCallback, useEffect, useRef, useState } from 'react';
import { DrivingHUD } from './components/DrivingHUD';
import { MultiplayerRoomModal } from './components/MultiplayerRoomModal';
import { TitleScreen } from './components/TitleScreen';
import { SikarDrivingEngine } from './engine/Engine';
import { PeerRoomClient } from './net/peerRoomClient';
import {
  applyMissionOutcome,
  getDriverLevel,
  loadCareerState,
  purchaseUpgrade,
  saveCareerState,
} from './sim/career';
import { sanitizeDriverName } from './sim/multiplayerProtocol';
import type {
  ActiveMissionState,
  CareerState,
  ChatMessage,
  GameState,
  HudTelemetry,
  MissionOutcome,
  MultiplayerStatus,
  PeerRoomRole,
  RemotePlayerState,
  UpgradeCategory,
} from './types';

const DRIVER_NAME_KEY = 'sikar_drive_driver_name_v1';

const INITIAL_TELEMETRY: HudTelemetry = {
  speedKmh: 0,
  rpm: 820,
  rpmRatio: 0.17,
  gear: 'D',
  autoGearNum: 1,
  engineOn: true,
  headlightMode: 1,
  leftIndicator: false,
  rightIndicator: false,
  hazards: false,
  indicatorBlinkOn: false,
  handbrake: false,
  surface: 'asphalt',
  zoneName: 'Kalyan Circle · Ghanta Ghar',
  onFoot: false,
  nearDriverDoor: false,
  transitioningEntry: false,
  hoveredDoor: null,
  doors: { fl: false, fr: false, rl: false, rr: false, hood: false, tailgate: false },
  vehicleId: 'scorpio-black',
  cameraMode: 'chase',
  timeOfDay: 'golden',
  quality: 'high',
  motionBlur: false,
  muted: false,
  hornActive: false,
  x: -4.2,
  z: 46,
  yaw: 0.06,
  driftFactor: 0,
  nearbyMissionId: null,
  nearbyMissionName: null,
  customModelName: null,
  customModelLoading: false,
  customModelError: null,
  customModelFlipped: false,
};

function loadDriverName(): string {
  try {
    const saved = window.localStorage.getItem(DRIVER_NAME_KEY);
    if (saved && saved.trim()) return saved.trim().slice(0, 18);
  } catch {
    // ignore
  }
  return 'Driver';
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SikarDrivingEngine | null>(null);
  const peerClientRef = useRef<PeerRoomClient | null>(null);
  const careerRef = useRef<CareerState>(loadCareerState());

  const [gameState, setGameState] = useState<GameState>('title');
  const [telemetry, setTelemetry] = useState<HudTelemetry>(INITIAL_TELEMETRY);
  const [showMpModal, setShowMpModal] = useState(false);

  // Career & Missions
  const [career, setCareer] = useState<CareerState>(() => careerRef.current);
  const [activeMission, setActiveMission] = useState<ActiveMissionState | null>(null);
  const [missionOutcome, setMissionOutcome] = useState<MissionOutcome | null>(null);
  const [openCareerSignal, setOpenCareerSignal] = useState(0);

  // Cross-Device PeerJS Room Multiplayer & Chat
  const [mpStatus, setMpStatus] = useState<MultiplayerStatus>('disconnected');
  const [mpRole, setMpRole] = useState<PeerRoomRole>('none');
  const [mpRoomCode, setMpRoomCode] = useState<string | null>(null);
  const [mpSelfName, setMpSelfName] = useState<string>(() => loadDriverName());
  const [mpSelfColor, setMpSelfColor] = useState<string>('#f59e0b');
  const [mpPlayers, setMpPlayers] = useState<RemotePlayerState[]>([]);
  const [mpPingMs, setMpPingMs] = useState<number | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  const applyCareerUpdate = useCallback((next: CareerState) => {
    careerRef.current = next;
    setCareer(next);
    saveCareerState(next);
    engineRef.current?.setCareerState(next);
    const level = getDriverLevel(next.xp).level;
    peerClientRef.current?.updateProfile({ level });
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new SikarDrivingEngine(
      el,
      (next) => setTelemetry(next),
      (state) => setGameState(state),
    );
    engineRef.current = engine;
    engine.setCareerState(careerRef.current);
    engine.setLocalIdentity(mpSelfName, '#f59e0b');
    engine.setMissionCallbacks({
      onMissionUpdate: (m) => setActiveMission(m),
      onMissionOutcome: (outcome) => {
        setMissionOutcome(outcome);
        if (outcome.status === 'completed') {
          const updated = applyMissionOutcome(careerRef.current, outcome);
          applyCareerUpdate(updated);
        }
      },
      onOpenMissionsRequest: () => setOpenCareerSignal((n) => n + 1),
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startGame();
    }

    // Real-time PeerJS WebRTC DataChannel room client (no backend required)
    const peerClient = new PeerRoomClient({
      onStatus: (status, role, roomCode) => {
        setMpStatus(status);
        setMpRole(role);
        setMpRoomCode(roomCode);
        if (status !== 'connected') {
          setMpPingMs(null);
        }
      },
      onWelcome: (payload) => {
        setMpSelfColor(payload.selfColor);
        setMpRoomCode(payload.roomCode);
        setMpRole(payload.role);
        setMpPlayers(payload.players);
        setChatMessages(payload.messages);
        setMpError(null);
        engine.setLocalIdentity(payload.selfName, payload.selfColor);
        engine.syncRemoteRoster(payload.players);
        // If joining a host who is already driving in Sikar, spawn directly into the world!
        if (payload.role === 'guest' && payload.roomStarted) {
          setShowMpModal(false);
          engine.startGame();
        }
      },
      onPlayerJoined: (player) => {
        setMpPlayers((prev) => (prev.some((p) => p.id === player.id) ? prev : [...prev, player]));
        engine.upsertRemotePlayer(player);
      },
      onPlayerLeft: (id) => {
        setMpPlayers((prev) => prev.filter((p) => p.id !== id));
        engine.removeRemotePlayer(id);
      },
      onPlayerState: (player) => {
        setMpPlayers((prev) => {
          const idx = prev.findIndex((p) => p.id === player.id);
          if (idx === -1) return [...prev, player];
          const next = prev.slice();
          next[idx] = player;
          return next;
        });
        engine.upsertRemotePlayer(player);
      },
      onPlayerProfile: ({ id, name, vehicleId, level }) => {
        setMpPlayers((prev) =>
          prev.map((p) => (p.id === id ? { ...p, name, vehicleId, level } : p)),
        );
        engine.updateRemoteProfile(id, name, vehicleId, level);
      },
      onChatMessage: (message) => {
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === message.id)) return prev;
          const next = [...prev, message];
          return next.length > 60 ? next.slice(next.length - 60) : next;
        });
      },
      onRoomStarted: () => {
        setShowMpModal(false);
        engine.startGame();
      },
      onPing: (rttMs) => setMpPingMs(rttMs),
      onError: (msg) => {
        setMpError(msg);
      },
    });
    peerClientRef.current = peerClient;

    // 20 Hz real-time vehicle sync over WebRTC DataChannel (50ms interval)
    let tickCount = 0;
    const syncTimer = window.setInterval(() => {
      tickCount++;
      const e = engineRef.current;
      const c = peerClientRef.current;
      if (!e || !c || c.getStatus() !== 'connected') return;
      const level = getDriverLevel(careerRef.current.xp).level;
      const payload = e.getLocalSyncPayload(level);
      // Send at full 20 Hz while driving; send heartbeat at ~2 Hz while parked
      if (payload.speedKmh > 0.4 || tickCount % 10 === 0) {
        c.sendState(payload);
      }
    }, 50);

    return () => {
      window.clearInterval(syncTimer);
      peerClient.dispose();
      peerClientRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
    // Intentionally initialize WebGL engine & PeerJS client once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getTraffic = useCallback(() => engineRef.current?.getTrafficSnapshot() ?? [], []);
  const getRemotePlayers = useCallback(() => engineRef.current?.getRemoteRadarDots() ?? [], []);
  const getTrain = useCallback(() => engineRef.current?.getTrainSnapshot() ?? { x: -190, z: 212 }, []);

  const handleStartMission = useCallback((missionId: string, warpToStart: boolean) => {
    setMissionOutcome(null);
    engineRef.current?.startMission(missionId, warpToStart);
  }, []);

  const handleBuyUpgrade = useCallback(
    (category: UpgradeCategory) => {
      const res = purchaseUpgrade(careerRef.current, category);
      if (res.ok) {
        applyCareerUpdate(res.career);
      }
    },
    [applyCareerUpdate],
  );

  const handleNameChange = useCallback((rawName: string) => {
    const trimmed = rawName.slice(0, 18);
    setMpSelfName(trimmed);
    const clean = sanitizeDriverName(trimmed);
    try {
      window.localStorage.setItem(DRIVER_NAME_KEY, clean);
    } catch {
      // ignore
    }
    engineRef.current?.setLocalIdentity(clean);
    peerClientRef.current?.updateProfile({ name: clean });
  }, []);

  const handleSelectVehicle = useCallback((id: HudTelemetry['vehicleId']) => {
    engineRef.current?.selectVehicle(id);
    peerClientRef.current?.updateProfile({ vehicleId: id });
  }, []);

  const handleCreateRoom = useCallback(() => {
    const engine = engineRef.current;
    const client = peerClientRef.current;
    if (!engine || !client) return;
    setMpError(null);
    setChatMessages([]);
    setMpPlayers([]);
    engine.clearRemotePlayers();
    const cleanName = sanitizeDriverName(mpSelfName);
    setMpSelfName(cleanName);
    try {
      window.localStorage.setItem(DRIVER_NAME_KEY, cleanName);
    } catch {
      // ignore
    }
    engine.setLocalIdentity(cleanName);
    const level = getDriverLevel(careerRef.current.xp).level;
    client.createRoom({
      name: cleanName,
      vehicleId: telemetry.vehicleId,
      level,
      initialState: engine.getLocalSyncPayload(level),
    });
  }, [mpSelfName, telemetry.vehicleId]);

  const handleJoinRoom = useCallback(
    (code: string) => {
      const engine = engineRef.current;
      const client = peerClientRef.current;
      if (!engine || !client) return;
      setMpError(null);
      setChatMessages([]);
      setMpPlayers([]);
      engine.clearRemotePlayers();
      const cleanName = sanitizeDriverName(mpSelfName);
      setMpSelfName(cleanName);
      try {
        window.localStorage.setItem(DRIVER_NAME_KEY, cleanName);
      } catch {
        // ignore
      }
      engine.setLocalIdentity(cleanName);
      const level = getDriverLevel(careerRef.current.xp).level;
      client.joinRoom(code, {
        name: cleanName,
        vehicleId: telemetry.vehicleId,
        level,
        initialState: engine.getLocalSyncPayload(level),
      });
    },
    [mpSelfName, telemetry.vehicleId],
  );

  const handleLeaveRoom = useCallback(() => {
    peerClientRef.current?.leaveRoom();
    engineRef.current?.clearRemotePlayers();
    setMpPlayers([]);
    setChatMessages([]);
    setMpRoomCode(null);
    setMpRole('none');
    setMpError(null);
  }, []);

  const handlePlaySolo = useCallback(() => {
    const cleanName = sanitizeDriverName(mpSelfName);
    setMpSelfName(cleanName);
    try {
      window.localStorage.setItem(DRIVER_NAME_KEY, cleanName);
    } catch {
      // ignore
    }
    engineRef.current?.setLocalIdentity(cleanName);
    setShowMpModal(false);
    engineRef.current?.startGame();
  }, [mpSelfName]);

  const handleStartRoomDriving = useCallback(() => {
    const cleanName = sanitizeDriverName(mpSelfName);
    setMpSelfName(cleanName);
    engineRef.current?.setLocalIdentity(cleanName);
    peerClientRef.current?.notifyHostStarted();
    setShowMpModal(false);
    engineRef.current?.startGame();
  }, [mpSelfName]);

  const handleInputFocusChange = useCallback((focused: boolean) => {
    engineRef.current?.setInputBlocked(focused);
  }, []);

  const handleSendChat = useCallback((text: string) => {
    peerClientRef.current?.sendChat(text);
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0b0e14]">
      {/* Isolated WebGL Canvas Container (never torn down by React HUD updates) */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full z-0" />

      {gameState === 'title' && (
        <TitleScreen
          playerName={mpSelfName}
          selectedVehicle={telemetry.vehicleId}
          activeRoomCode={mpRoomCode}
          roomPlayerCount={mpPlayers.length + 1}
          onNameChange={handleNameChange}
          onSelectVehicle={handleSelectVehicle}
          onPlaySolo={handlePlaySolo}
          onOpenMultiplayer={() => {
            setMpError(null);
            setShowMpModal(true);
          }}
        />
      )}

      {gameState === 'title' && showMpModal && (
        <MultiplayerRoomModal
          status={mpStatus}
          role={mpRole}
          roomCode={mpRoomCode}
          selfName={sanitizeDriverName(mpSelfName)}
          selfColor={mpSelfColor}
          selectedVehicle={telemetry.vehicleId}
          players={mpPlayers}
          errorText={mpError}
          onNameChange={handleNameChange}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onStartDriving={handleStartRoomDriving}
          onClose={() => setShowMpModal(false)}
        />
      )}

      {gameState !== 'title' && (
        <DrivingHUD
          telemetry={telemetry}
          gameState={gameState}
          getTraffic={getTraffic}
          getRemotePlayers={getRemotePlayers}
          getTrain={getTrain}
          career={career}
          activeMission={activeMission}
          missionOutcome={missionOutcome}
          openCareerSignal={openCareerSignal}
          mpStatus={mpStatus}
          mpRole={mpRole}
          mpRoomCode={mpRoomCode}
          mpSelfName={sanitizeDriverName(mpSelfName)}
          mpSelfColor={mpSelfColor}
          mpPlayers={mpPlayers}
          mpPingMs={mpPingMs}
          mpError={mpError}
          chatMessages={chatMessages}
          onStartMission={handleStartMission}
          onAbandonMission={() => engineRef.current?.abandonMission()}
          onDismissOutcome={() => setMissionOutcome(null)}
          onRetryOutcome={(id) => handleStartMission(id, true)}
          onBuyUpgrade={handleBuyUpgrade}
          onNameChange={handleNameChange}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onSendChat={handleSendChat}
          onInputFocusChange={handleInputFocusChange}
          onTouchInput={(p) => engineRef.current?.setTouchInput(p)}
          onHorn={(a) => engineRef.current?.setHorn(a)}
          onGear={(g) => engineRef.current?.setGear(g)}
          onToggleEngine={() => engineRef.current?.toggleEngine()}
          onCycleLights={() => engineRef.current?.cycleHeadlights()}
          onToggleLeftInd={() => engineRef.current?.toggleLeftIndicator()}
          onToggleRightInd={() => engineRef.current?.toggleRightIndicator()}
          onToggleHazards={() => engineRef.current?.toggleHazards()}
          onCycleCamera={() => engineRef.current?.cycleCamera()}
          onSetCamera={(m) => engineRef.current?.setCameraMode(m)}
          onToggleDoor={(d) => engineRef.current?.toggleDoor(d)}
          onSetAllDoors={(o) => engineRef.current?.setAllDoors(o)}
          onToggleOnFoot={() => engineRef.current?.toggleOnFoot()}
          onSelectVehicle={handleSelectVehicle}
          onTimeOfDay={(tod) => engineRef.current?.setTimeOfDay(tod)}
          onQuality={(q) => engineRef.current?.setQuality(q)}
          onMotionBlur={(b) => engineRef.current?.setMotionBlur(b)}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onReset={() => engineRef.current?.resetPosition()}
          onPauseToggle={() => engineRef.current?.setGameState(gameState === 'paused' ? 'playing' : 'paused')}
          onReturnTitle={() => engineRef.current?.setGameState('title')}
        />
      )}
    </main>
  );
}

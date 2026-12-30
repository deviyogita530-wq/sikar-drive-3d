import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { getGroundHeightAt, getZoneNameAt, KATRATHAL_POS, SABZI_MANDI_POS } from '../sim/mapData';
import {
  createInitialVehicleState,
  getDriverDoorWorldPosition,
  stepVehiclePhysics,
  stepWalkPhysics,
  VEHICLE_SPECS,
  type VehicleState,
  type WalkState,
} from '../sim/physics';
import type {
  ActiveMissionState,
  CameraMode,
  CareerState,
  ControlInput,
  DoorId,
  DoorState,
  GameState,
  Gear,
  GraphicsQuality,
  HeadlightMode,
  HudTelemetry,
  MissionOutcome,
  RemotePlayerState,
  TimeOfDay,
  UpgradeState,
  VehicleId,
} from '../types';
import {
  DEFAULT_UPGRADES,
  findNearbyMission,
  getMissionById,
  getUpgradedVehicleSpec,
  startMissionState,
  stepActiveMission,
  createInitialCareer,
} from '../sim/career';
import type { PlayerSyncPayload } from '../sim/multiplayerProtocol';
import { ProceduralAudioEngine } from './audio';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { buildVehicleRig, updateVehicleVisuals, type VehicleRig } from './vehicles';
import {
  loadCustomGltfRig,
  updateCustomVehicleVisuals,
  type LoadedCustomVehicle,
} from './customGltf';
import { MissionMarkerSystem } from './missionMarkers';
import { createNameplateTexture, RemotePlayerManager } from './remotePlayers';
import { buildSikarWorld, SKY_PALETTES, type WorldHandles } from './world';

// Custom cinematic velocity-based radial motion blur + color grading + vignette shader
const CinematicPostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlurAmount: { value: 0.0 },
    uWarmth: { value: 0.08 },
    uContrast: { value: 1.06 },
    uSaturation: { value: 1.1 },
    uVignette: { value: 0.36 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uBlurAmount;
    uniform float uWarmth;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec2 center = vec2(0.5, 0.48);
      vec2 dir = vUv - center;
      float dist = length(dir);

      vec3 col = texture2D(tDiffuse, vUv).rgb;
      if (uBlurAmount > 0.001) {
        vec2 stepUv = dir * uBlurAmount * dist * 0.045;
        vec3 acc = col * 0.32;
        acc += texture2D(tDiffuse, vUv - stepUv * 1.0).rgb * 0.24;
        acc += texture2D(tDiffuse, vUv - stepUv * 2.0).rgb * 0.18;
        acc += texture2D(tDiffuse, vUv - stepUv * 3.0).rgb * 0.14;
        acc += texture2D(tDiffuse, vUv - stepUv * 4.0).rgb * 0.12;
        col = acc;
      }

      // Warm Rajasthan golden-hour / crisp night grading
      col.r *= (1.0 + uWarmth * 0.65);
      col.b *= (1.0 - uWarmth * 0.55);

      // Contrast & saturation
      col = (col - 0.5) * uContrast + 0.5;
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, uSaturation);

      // Subtle vignette
      float vig = 1.0 - smoothstep(0.38, 0.96, dist) * uVignette;
      col *= vig;

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

function isSoftwareRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class SikarDrivingEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private cinematicPass: ShaderPass | null = null;

  private textures: ProceduralTextureSet;
  private world: WorldHandles;
  private missionMarkers: MissionMarkerSystem;
  private remotePlayers: RemotePlayerManager;
  private localNameplate: THREE.Sprite | null = null;
  private localNameTex: THREE.CanvasTexture | null = null;
  private localPlayerName = 'Driver';
  private localPlayerColor = '#f59e0b';
  private pmremGenerator: THREE.PMREMGenerator;
  private skyEnvTex: THREE.Texture | null = null;
  private ambientLight: THREE.AmbientLight;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private audio = new ProceduralAudioEngine();
  private _sunDir = new THREE.Vector3();

  private isSoftwareGl: boolean;
  private gameState: GameState = 'title';
  private vehicleId: VehicleId = 'scorpio-black';
  private vehicleState: VehicleState = createInitialVehicleState(-4.2, 46, 0.06);
  private upgrades: UpgradeState = { ...DEFAULT_UPGRADES };
  private careerSnapshot: CareerState = createInitialCareer();
  private activeMission: ActiveMissionState | null = null;
  private nearbyMissionId: string | null = null;
  private nearbyMissionName: string | null = null;
  private missionEmitTimer = 0;
  private inputBlocked = false;
  private rig: VehicleRig;
  private customVehicle: LoadedCustomVehicle | null = null;
  private customModelLoading = false;
  private customModelError: string | null = null;
  private customModelFlipped = false;

  private doors: DoorState = { fl: false, fr: false, rl: false, rr: false, hood: false, tailgate: false };
  private hoveredDoor: DoorId | null = null;
  private headlightMode: HeadlightMode = 1;
  private leftIndicator = false;
  private rightIndicator = false;
  private hazards = false;
  private indicatorTimer = 0;
  private indicatorBlinkOn = false;

  private cameraMode: CameraMode = 'chase';
  private timeOfDay: TimeOfDay = 'golden';
  private quality: GraphicsQuality = 'high';
  private motionBlur = false;

  private onFoot = false;
  private walkState: WalkState = { x: -1.8, z: 46, yaw: 0, pitch: 0, bobPhase: 0 };
  private entryTransition: { active: boolean; kind: 'enter' | 'exit'; t: number } = { active: false, kind: 'enter', t: 0 };

  private orbitYaw = 0.42;
  private orbitPitch = 0.24;
  private orbitDist = 8.4;
  private isDraggingView = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;

  private keys = new Set<string>();
  private touchInput: ControlInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, walkX: 0, walkY: 0 };
  private hornTouch = false;
  private hornKey = false;

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private camPosCurr = new THREE.Vector3(-4, 4, 56);
  private camLookCurr = new THREE.Vector3(0, 2, 0);
  private _targetPos = new THREE.Vector3();
  private _targetLook = new THREE.Vector3();
  private _vecA = new THREE.Vector3();
  private _vecB = new THREE.Vector3();

  private shakeTrauma = 0;
  private elapsed = 0;
  private lastTime = 0;
  private frameId = 0;
  private hudEmitTimer = 0;
  private clusterEmitTimer = 0;
  private cullTimer = 0;
  private avgFrameMs = 16.6;
  private slowFrameTimer = 0;
  private adaptiveDprCap = 1.5;
  private bloomScale = 0;
  private contextLost = false;
  private disposed = false;

  private onTelemetry: (t: HudTelemetry) => void;
  private onGameStateChange: (s: GameState) => void;
  private onMissionUpdate: ((m: ActiveMissionState | null) => void) | null = null;
  private onMissionOutcome: ((o: MissionOutcome) => void) | null = null;
  private onOpenMissionsRequest: (() => void) | null = null;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    onTelemetry: (t: HudTelemetry) => void,
    onGameStateChange: (s: GameState) => void,
  ) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.onGameStateChange = onGameStateChange;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.isSoftwareGl = isSoftwareRenderer(this.renderer.getContext());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = SKY_PALETTES.golden.exposure;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'sikar-canvas');

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(SKY_PALETTES.golden.fogColor, SKY_PALETTES.golden.fogDensity);
    this.scene.background = new THREE.Color(SKY_PALETTES.golden.fogColor);
    this.scene.environmentIntensity = 0.42;

    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.12, 4200);
    this.camera.position.copy(this.camPosCurr);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);

    // High-contrast outdoor Rajasthan lighting rig (low AmbientLight <= 0.12 for rich shadow depth)
    this.ambientLight = new THREE.AmbientLight(0xfff4e6, SKY_PALETTES.golden.ambientIntensity);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(
      SKY_PALETTES.golden.hemiSky,
      SKY_PALETTES.golden.hemiGround,
      SKY_PALETTES.golden.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(
      SKY_PALETTES.golden.sunColor,
      SKY_PALETTES.golden.sunIntensity,
    );
    this.sunLight.position.set(-80, 32, -80);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      const d = 40;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 260;
      this.sunLight.shadow.bias = -0.0004;
      this.sunLight.shadow.normalBias = 0.025;
    }
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Procedural PBR textures & Sikar World
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.world = buildSikarWorld(this.scene, this.textures, maxAniso, this.isSoftwareGl);

    // 3D Dhaba/Landmark Mission Beacons & Remote Multiplayer Players
    this.missionMarkers = new MissionMarkerSystem();
    this.scene.add(this.missionMarkers.root);
    this.remotePlayers = new RemotePlayerManager(this.textures);
    this.scene.add(this.remotePlayers.root);

    // Hero Indian Vehicle
    this.rig = buildVehicleRig(VEHICLE_SPECS[this.vehicleId], this.textures, this.isSoftwareGl);
    this.scene.add(this.rig.root);

    // Floating local player name tag (visible in chase/orbit/walk modes during gameplay)
    this.refreshLocalNameplate();

    // EffectComposer is created lazily only when Ultra preset or Motion Blur is enabled.
    this.applyTimeOfDay(this.timeOfDay);
    this.applyQuality(this.quality);

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastTime = performance.now();
    this.emitTelemetry();
    this.tick();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibility);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('contextmenu', this.onCanvasContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private onCanvasContextMenu = (e: Event) => {
    e.preventDefault();
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };

  private onContextRestored = () => {
    if (this.disposed) return;
    this.contextLost = false;
    this.applyTimeOfDay(this.timeOfDay);
    this.applyQuality(this.quality);
    this.lastTime = performance.now();
    this.tick();
  };

  private ensureComposer(): void {
    if (this.composer || this.isSoftwareGl || this.contextLost || this.renderer.getContext().isContextLost()) {
      return;
    }
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const tod = this.timeOfDay;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(w * 0.35)), Math.max(1, Math.floor(h * 0.35))),
      tod === 'night' ? 0.35 : tod === 'golden' ? 0.16 : 0.12,
      0.38,
      tod === 'night' ? 0.88 : 0.96,
    );
    this.bloomPass.enabled = this.quality === 'ultra';
    this.composer.addPass(this.bloomPass);
    this.cinematicPass = new ShaderPass(CinematicPostShader);
    this.cinematicPass.uniforms.uWarmth.value = tod === 'golden' ? 0.04 : tod === 'morning' ? 0.02 : tod === 'night' ? -0.06 : 0.0;
    this.cinematicPass.uniforms.uContrast.value = tod === 'night' ? 1.08 : 1.03;
    this.cinematicPass.uniforms.uSaturation.value = tod === 'golden' ? 1.05 : 1.03;
    this.cinematicPass.uniforms.uVignette.value = 0.18;
    this.composer.addPass(this.cinematicPass);
    this.composer.setSize(w, h);
  }

  private onBlur = () => {
    this.keys.clear();
    this.hornKey = false;
  };

  private onVisibility = () => {
    if (document.hidden) {
      this.keys.clear();
      this.hornKey = false;
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    // Allow typing freely in chat or player name inputs without triggering vehicle hotkeys
    const target = e.target as HTMLElement | null;
    if (
      this.inputBlocked ||
      (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable))
    ) {
      return;
    }

    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.audio.unlock();

    if (this.gameState === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.audio.unlock();
        this.startGame();
      }
      return;
    }

    if (code === 'KeyP' || code === 'Escape') {
      if (!e.repeat) {
        this.setGameState(this.gameState === 'paused' ? 'playing' : 'paused');
      }
      return;
    }

    if (this.gameState !== 'playing') return;

    const wasDown = this.keys.has(code);
    this.keys.add(code);

    if (code === 'KeyH') this.hornKey = true;

    if (!wasDown) {
      if (code === 'KeyL') this.cycleHeadlights();
      else if (code === 'KeyC') this.cycleCamera();
      else if (code === 'KeyE') this.toggleOnFoot();
      else if (code === 'KeyQ') this.toggleLeftIndicator();
      else if (code === 'KeyZ') this.toggleRightIndicator();
      else if (code === 'KeyX') this.toggleHazards();
      else if (code === 'KeyM') this.toggleMute();
      else if (code === 'KeyF') this.toggleDoor('fr');
      else if (code === 'KeyJ') {
        if (this.nearbyMissionId && !this.activeMission) {
          this.startMission(this.nearbyMissionId, false);
        } else {
          this.onOpenMissionsRequest?.();
        }
      } else if (code === 'Digit1') this.setGear('P');
      else if (code === 'Digit2') this.setGear('R');
      else if (code === 'Digit3') this.setGear('N');
      else if (code === 'Digit4') this.setGear('D');
      else if (code === 'Digit5') this.setGear('S');
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'KeyH') this.hornKey = false;
  };

  private onPointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    this.isDraggingView = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.gameState !== 'playing') return;

    if (this.isDraggingView) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      if (this.onFoot) {
        this.walkState.yaw -= dx * 0.0045;
        this.walkState.pitch = Math.max(-0.65, Math.min(0.65, this.walkState.pitch - dy * 0.004));
      } else {
        this.orbitYaw -= dx * 0.006;
        this.orbitPitch = Math.max(0.08, Math.min(0.9, this.orbitPitch + dy * 0.005));
      }
      return;
    }

    // Hover raycast for car door handles when close or in orbit/walk mode
    if (this.onFoot || this.cameraMode === 'orbit') {
      this.updatePointerDoorHover(e.clientX, e.clientY);
    } else if (this.hoveredDoor) {
      this.hoveredDoor = null;
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.isDraggingView) return;
    this.isDraggingView = false;
    const moved = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
    // Tap / Click on a 3D car door, bonnet, or tailgate to swing it open/closed!
    if (moved < 8 && this.gameState === 'playing') {
      const hitDoor = this.raycastDoor(e.clientX, e.clientY);
      if (hitDoor) {
        this.toggleDoor(hitDoor);
      }
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.cameraMode === 'orbit') {
      this.orbitDist = Math.max(4.5, Math.min(18, this.orbitDist + e.deltaY * 0.006));
    }
  };

  private updatePointerDoorHover(clientX: number, clientY: number): void {
    const door = this.raycastDoor(clientX, clientY);
    this.hoveredDoor = door;
    this.renderer.domElement.style.cursor = door ? 'pointer' : 'grab';
  }

  private raycastDoor(clientX: number, clientY: number): DoorId | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.rig.interactables, false);
    if (hits.length > 0) {
      const doorId = hits[0].object.userData.doorId as DoorId | undefined;
      return doorId ?? null;
    }
    return null;
  }

  private handleResize(): void {
    if (this.disposed || this.contextLost || this.renderer.getContext().isContextLost()) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) this.composer.setSize(w, h);
    if (this.bloomPass && this.bloomScale > 0) {
      this.bloomPass.resolution.set(
        Math.max(1, Math.floor(w * this.bloomScale)),
        Math.max(1, Math.floor(h * this.bloomScale)),
      );
    }
  }

  // --- Public Control API called by React HUD ---

  public startGame(): void {
    this.audio.unlock();
    this.keys.clear();
    this.setGameState('playing');
    // Snap chase camera gracefully behind car overlooking Ghanta Ghar
    const spec = VEHICLE_SPECS[this.vehicleId];
    const fwdX = Math.sin(this.vehicleState.yaw);
    const fwdZ = -Math.cos(this.vehicleState.yaw);
    this.camPosCurr.set(
      this.vehicleState.x - fwdX * (spec.length * 1.65),
      this.vehicleState.y + spec.height + 1.55,
      this.vehicleState.z - fwdZ * (spec.length * 1.65),
    );
    this.camLookCurr.set(
      this.vehicleState.x + fwdX * 6,
      this.vehicleState.y + 1.4,
      this.vehicleState.z + fwdZ * 6,
    );
  }

  public setGameState(state: GameState): void {
    this.gameState = state;
    document.body.dataset.state = state;
    if (state !== 'playing') {
      this.keys.clear();
      this.hornKey = false;
      this.hornTouch = false;
    }
    this.onGameStateChange(state);
    this.emitTelemetry();
  }

  public resetPosition(): void {
    this.vehicleState = createInitialVehicleState(-4.2, 46, 0.06);
    this.onFoot = false;
    this.entryTransition.active = false;
    this.emitTelemetry();
  }

  public setTouchInput(partial: Partial<ControlInput>): void {
    Object.assign(this.touchInput, partial);
  }

  public setHorn(active: boolean): void {
    this.audio.unlock();
    this.hornTouch = active;
  }

  public setGear(gear: Gear): void {
    this.vehicleState.gear = gear;
    this.emitTelemetry();
  }

  public toggleEngine(): void {
    this.audio.unlock();
    this.vehicleState.engineOn = !this.vehicleState.engineOn;
    if (this.vehicleState.engineOn) {
      this.audio.playIgnitionCrank();
      this.vehicleState.rpm = 300;
    }
    this.emitTelemetry();
  }

  public cycleHeadlights(): void {
    this.headlightMode = ((this.headlightMode + 1) % 4) as HeadlightMode;
    this.emitTelemetry();
  }

  public toggleLeftIndicator(): void {
    this.hazards = false;
    this.leftIndicator = !this.leftIndicator;
    if (this.leftIndicator) this.rightIndicator = false;
    this.emitTelemetry();
  }

  public toggleRightIndicator(): void {
    this.hazards = false;
    this.rightIndicator = !this.rightIndicator;
    if (this.rightIndicator) this.leftIndicator = false;
    this.emitTelemetry();
  }

  public toggleHazards(): void {
    this.hazards = !this.hazards;
    if (this.hazards) {
      this.leftIndicator = false;
      this.rightIndicator = false;
    }
    this.emitTelemetry();
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'cockpit', 'hood', 'orbit'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    if (this.onFoot) this.onFoot = false;
    this.emitTelemetry();
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    if (this.onFoot) this.onFoot = false;
    this.emitTelemetry();
  }

  public toggleDoor(id: DoorId): void {
    this.audio.unlock();
    this.doors[id] = !this.doors[id];
    this.audio.playDoorLatch(this.doors[id]);
    this.emitTelemetry();
  }

  public setAllDoors(open: boolean): void {
    this.audio.unlock();
    this.doors = { fl: open, fr: open, rl: open, rr: open, hood: open, tailgate: open };
    this.audio.playDoorLatch(open);
    this.emitTelemetry();
  }

  public toggleOnFoot(): void {
    this.audio.unlock();
    if (this.entryTransition.active) return;

    if (!this.onFoot) {
      // Trigger smooth door-open + step-out animation
      this.doors.fr = true;
      this.audio.playDoorLatch(true);
      this.vehicleState.gear = 'P';
      const doorPos = getDriverDoorWorldPosition(this.vehicleState, VEHICLE_SPECS[this.vehicleId]);
      this.walkState = {
        x: doorPos.x,
        z: doorPos.z,
        yaw: this.vehicleState.yaw - Math.PI * 0.48,
        pitch: -0.05,
        bobPhase: 0,
      };
      this.onFoot = true;
      this.entryTransition = { active: true, kind: 'exit', t: 0 };
    } else {
      // Check if near driver door (still allow quick entry if within 8m, or teleport smoothly)
      this.doors.fr = true;
      this.audio.playDoorLatch(true);
      this.entryTransition = { active: true, kind: 'enter', t: 0 };
    }
    this.emitTelemetry();
  }

  public selectVehicle(id: VehicleId): void {
    if (this.vehicleId === id && !this.customVehicle) return;
    this.vehicleId = id;
    this.customModelError = null;
    this.scene.remove(this.rig.root);
    if (this.customVehicle) {
      this.customVehicle.dispose();
      this.customVehicle = null;
      this.customModelFlipped = false;
    } else {
      this.rig.dispose();
    }
    this.rig = buildVehicleRig(VEHICLE_SPECS[id], this.textures, this.isSoftwareGl);
    this.scene.add(this.rig.root);
    this.doors = { fl: false, fr: false, rl: false, rr: false, hood: false, tailgate: false };
    this.refreshLocalNameplate();
    this.emitTelemetry();
  }

  public async loadCustomGltf(files: File[] | FileList): Promise<void> {
    this.customModelLoading = true;
    this.customModelError = null;
    this.emitTelemetry();
    try {
      const targetLength = VEHICLE_SPECS[this.vehicleId].length;
      const loaded = await loadCustomGltfRig(files, this.textures, this.isSoftwareGl, targetLength);
      if (this.disposed) {
        loaded.dispose();
        return;
      }
      this.scene.remove(this.rig.root);
      if (this.customVehicle) {
        this.customVehicle.dispose();
      } else {
        this.rig.dispose();
      }
      this.customVehicle = loaded;
      this.customModelFlipped = false;
      this.rig = loaded.rig;
      this.scene.add(this.rig.root);
      this.doors = { fl: false, fr: false, rl: false, rr: false, hood: false, tailgate: false };
    } catch (err) {
      this.customModelError = err instanceof Error ? err.message : 'Failed to load 3D model.';
    } finally {
      this.customModelLoading = false;
      this.emitTelemetry();
    }
  }

  public flipCustomVehicle(): void {
    if (!this.customVehicle) return;
    this.customModelFlipped = !this.customModelFlipped;
    this.customVehicle.modelPivot.rotation.y = this.customModelFlipped ? Math.PI : 0;
    this.emitTelemetry();
  }

  public clearCustomVehicle(): void {
    if (!this.customVehicle) return;
    const id = this.vehicleId;
    this.scene.remove(this.rig.root);
    this.customVehicle.dispose();
    this.customVehicle = null;
    this.customModelFlipped = false;
    this.customModelError = null;
    this.rig = buildVehicleRig(VEHICLE_SPECS[id], this.textures, this.isSoftwareGl);
    this.scene.add(this.rig.root);
    this.emitTelemetry();
  }

  public clearCustomError(): void {
    this.customModelError = null;
    this.emitTelemetry();
  }

  public setTimeOfDay(tod: TimeOfDay): void {
    this.timeOfDay = tod;
    this.applyTimeOfDay(tod);
    this.emitTelemetry();
  }

  private applyTimeOfDay(tod: TimeOfDay): void {
    const pal = SKY_PALETTES[tod];
    this.scene.background = new THREE.Color(pal.fogColor);
    (this.scene.fog as THREE.FogExp2).color.setHex(pal.fogColor);
    (this.scene.fog as THREE.FogExp2).density = pal.fogDensity;

    this.ambientLight.intensity = pal.ambientIntensity;
    this.hemiLight.color.setHex(pal.hemiSky);
    this.hemiLight.groundColor.setHex(pal.hemiGround);
    this.hemiLight.intensity = pal.hemiIntensity;

    this.sunLight.color.setHex(pal.sunColor);
    this.sunLight.intensity = pal.sunIntensity;
    this.renderer.toneMappingExposure = pal.exposure;

    if (tod === 'night' && this.headlightMode < 2) {
      this.headlightMode = 2;
    }

    if (this.cinematicPass) {
      // Subtle, natural color grading (no heavy wash)
      this.cinematicPass.uniforms.uWarmth.value = tod === 'golden' ? 0.04 : tod === 'morning' ? 0.02 : tod === 'night' ? -0.06 : 0.0;
      this.cinematicPass.uniforms.uContrast.value = tod === 'night' ? 1.08 : 1.03;
      this.cinematicPass.uniforms.uSaturation.value = tod === 'golden' ? 1.05 : 1.03;
      this.cinematicPass.uniforms.uVignette.value = 0.18;
    }
    if (this.bloomPass) {
      this.bloomPass.strength = tod === 'night' ? 0.35 : tod === 'golden' ? 0.16 : 0.12;
      this.bloomPass.threshold = tod === 'night' ? 0.88 : 0.96;
    }
    this.world.updateSky(tod, this.elapsed);

    // Bake PMREM environment map from the atmospheric sky ONCE per Time-of-Day change
    if (!this.contextLost && !this.renderer.getContext().isContextLost()) {
      const nextEnv = this.world.bakeSkyEnv(this.pmremGenerator, tod);
      this.scene.environment = nextEnv;
      this.skyEnvTex?.dispose();
      this.skyEnvTex = nextEnv;
    }
    this.rig.paintMaterial.envMap = null;
    this.rig.glassMaterial.envMap = null;
    this.world.starsPoints.visible = tod === 'night';
  }

  public setQuality(q: GraphicsQuality): void {
    this.quality = q;
    this.applyQuality(q);
    this.emitTelemetry();
  }

  private applyQuality(q: GraphicsQuality): void {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    if (q === 'low') {
      this.adaptiveDprCap = 1.0;
      this.bloomScale = 0;
      this.renderer.setPixelRatio(1.0);
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      if (this.sunLight.shadow.mapSize.x !== 512) {
        this.sunLight.shadow.mapSize.set(512, 512);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
        this.sunLight.shadow.needsUpdate = true;
      }
      this.camera.far = 1900;
      this.camera.updateProjectionMatrix();
      this.world.dustPoints.visible = false;
      if (this.bloomPass) this.bloomPass.enabled = false;
    } else if (q === 'high') {
      this.adaptiveDprCap = Math.min(dpr, 1.5);
      this.bloomScale = 0;
      this.renderer.setPixelRatio(this.adaptiveDprCap);
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      if (this.sunLight.shadow.mapSize.x !== 1024) {
        this.sunLight.shadow.mapSize.set(1024, 1024);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
        this.sunLight.shadow.needsUpdate = true;
      }
      this.camera.far = 2400;
      this.camera.updateProjectionMatrix();
      this.world.dustPoints.visible = true;
      if (this.bloomPass) this.bloomPass.enabled = false;
    } else {
      this.adaptiveDprCap = Math.min(dpr, 1.5);
      this.bloomScale = 0.35;
      this.renderer.setPixelRatio(this.adaptiveDprCap);
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      if (this.sunLight.shadow.mapSize.x !== 2048) {
        this.sunLight.shadow.mapSize.set(2048, 2048);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
        this.sunLight.shadow.needsUpdate = true;
      }
      this.camera.far = 3000;
      this.camera.updateProjectionMatrix();
      this.world.dustPoints.visible = true;
      this.ensureComposer();
      if (this.bloomPass) this.bloomPass.enabled = true;
    }
    this.rig.paintMaterial.envMap = null;
    this.rig.glassMaterial.envMap = null;
    this.handleResize();
  }

  public setMotionBlur(enabled: boolean): void {
    this.motionBlur = enabled;
    if (enabled && this.quality === 'high') {
      this.ensureComposer();
    }
    this.emitTelemetry();
  }

  public toggleMute(): void {
    this.audio.setMuted(!this.audio.isMuted());
    this.emitTelemetry();
  }

  public getTrafficSnapshot(): { x: number; z: number }[] {
    return this.world.aiCars.map((c) => ({ x: c.mesh.position.x, z: c.mesh.position.z }));
  }

  public getRemoteRadarDots(): { x: number; z: number; color: string; name: string }[] {
    return this.remotePlayers.getRadarDots();
  }

  public getTrainSnapshot(): { x: number; z: number } {
    const tr = this.world.getTrainPosition();
    return { x: tr.x, z: tr.z };
  }

  public setMissionCallbacks(cbs: {
    onMissionUpdate?: (m: ActiveMissionState | null) => void;
    onMissionOutcome?: (o: MissionOutcome) => void;
    onOpenMissionsRequest?: () => void;
  }): void {
    this.onMissionUpdate = cbs.onMissionUpdate ?? null;
    this.onMissionOutcome = cbs.onMissionOutcome ?? null;
    this.onOpenMissionsRequest = cbs.onOpenMissionsRequest ?? null;
  }

  public setCareerState(career: CareerState): void {
    this.careerSnapshot = career;
    this.upgrades = { ...career.upgrades };
  }

  public setInputBlocked(blocked: boolean): void {
    this.inputBlocked = blocked;
    if (blocked) {
      this.keys.clear();
      this.hornKey = false;
    }
  }

  public startMission(missionId: string, warpToStart = true): boolean {
    const mission = getMissionById(missionId);
    if (!mission) return false;
    if (warpToStart) {
      const cp0 = mission.checkpoints[0];
      // Orient player directly toward the first checkpoint so launch feels crisp
      const yaw = Math.atan2(cp0.x - mission.startX, -(cp0.z - mission.startZ));
      this.vehicleState = createInitialVehicleState(mission.startX, mission.startZ, yaw);
      this.onFoot = false;
      this.entryTransition.active = false;
      this.cameraMode = 'chase';
      const fwdX = Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const spec = VEHICLE_SPECS[this.vehicleId];
      this.camPosCurr.set(
        mission.startX - fwdX * (spec.length * 1.65),
        this.vehicleState.y + spec.height + 1.55,
        mission.startZ - fwdZ * (spec.length * 1.65),
      );
      this.camLookCurr.set(mission.startX + fwdX * 8, this.vehicleState.y + 1.2, mission.startZ + fwdZ * 8);
    }
    this.activeMission = startMissionState(mission);
    this.audio.unlock();
    this.audio.playDoorLatch(true);
    this.onMissionUpdate?.({ ...this.activeMission });
    this.emitTelemetry();
    return true;
  }

  public abandonMission(): void {
    this.activeMission = null;
    this.onMissionUpdate?.(null);
    this.emitTelemetry();
  }

  public syncRemoteRoster(players: RemotePlayerState[]): void {
    this.remotePlayers.syncRoster(players);
  }

  public upsertRemotePlayer(player: RemotePlayerState): void {
    this.remotePlayers.upsertPlayer(player);
  }

  public removeRemotePlayer(id: string): void {
    this.remotePlayers.removePlayer(id);
  }

  public updateRemoteProfile(id: string, name: string, vehicleId: VehicleId, level: number): void {
    this.remotePlayers.updateProfile(id, name, vehicleId, level);
  }

  public setLocalIdentity(name: string, color?: string): void {
    const clean = name.trim() || 'Driver';
    const nextColor = color ?? this.localPlayerColor;
    if (clean === this.localPlayerName && nextColor === this.localPlayerColor && this.localNameplate) {
      return;
    }
    this.localPlayerName = clean;
    this.localPlayerColor = nextColor;
    this.refreshLocalNameplate();
  }

  private refreshLocalNameplate(): void {
    const spec = VEHICLE_SPECS[this.vehicleId];
    const nextTex = createNameplateTexture(this.localPlayerName, this.localPlayerColor, 1, spec.shortName);
    if (!this.localNameplate) {
      const mat = new THREE.SpriteMaterial({
        map: nextTex,
        transparent: true,
        depthTest: true,
        depthWrite: false,
      });
      this.localNameplate = new THREE.Sprite(mat);
      this.localNameplate.scale.set(2.3, 0.55, 1);
      this.localNameplate.visible = false;
      this.scene.add(this.localNameplate);
    } else {
      const mat = this.localNameplate.material as THREE.SpriteMaterial;
      mat.map = nextTex;
      mat.needsUpdate = true;
    }
    this.localNameTex?.dispose();
    this.localNameTex = nextTex;
  }

  public clearRemotePlayers(): void {
    this.remotePlayers.clearAll();
  }

  public getLocalSyncPayload(level: number): PlayerSyncPayload {
    const leftBlink = (this.leftIndicator || this.hazards) && this.indicatorBlinkOn;
    const rightBlink = (this.rightIndicator || this.hazards) && this.indicatorBlinkOn;
    return {
      vehicleId: this.vehicleId,
      x: this.vehicleState.x,
      y: this.vehicleState.y,
      z: this.vehicleState.z,
      vx: this.vehicleState.vx,
      vz: this.vehicleState.vz,
      yaw: this.vehicleState.yaw,
      steerAngle: this.vehicleState.steerAngle,
      wheelSpin: this.vehicleState.wheelSpin,
      bodyRoll: this.vehicleState.bodyRoll,
      bodyPitch: this.vehicleState.bodyPitch,
      speedKmh: this.vehicleState.speedKmh,
      headlightMode: this.headlightMode,
      brakeOn: this.vehicleState.brakeLightsOn,
      reverseOn: this.vehicleState.reverseLightsOn,
      leftBlink,
      rightBlink,
      engineOn: this.vehicleState.engineOn,
      doors: { ...this.doors },
      level,
    };
  }

  private gatherInput(): ControlInput {
    let throttle = this.touchInput.throttle;
    let brake = this.touchInput.brake;
    let steer = this.touchInput.steer;
    let handbrake = this.touchInput.handbrake;
    let walkX = this.touchInput.walkX;
    let walkY = this.touchInput.walkY;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
      throttle = 1;
      walkY = 1;
    }
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
      brake = 1;
      walkY = -1;
    }
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
      steer = -1;
      walkX = -1;
    }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
      steer = 1;
      walkX = 1;
    }
    if (this.keys.has('Space')) {
      handbrake = true;
    }

    return { throttle, brake, steer, handbrake, walkX, walkY };
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed || this.contextLost || this.renderer.getContext().isContextLost()) return;

    const now = performance.now();
    const rawFrameMs = Math.max(1, now - this.lastTime);
    const dt = Math.min(Math.max(rawFrameMs / 1000, 0.001), 0.05);
    this.lastTime = now;
    this.elapsed += dt;

    // Silent adaptive resolution & bloom governor to sustain smooth 60+ FPS on mobile & mid-range GPUs
    if (!this.isSoftwareGl && this.gameState === 'playing' && this.quality !== 'low') {
      this.avgFrameMs += (Math.min(rawFrameMs, 100) - this.avgFrameMs) * 0.06;
      if (this.avgFrameMs > 21.0) {
        this.slowFrameTimer += dt;
        if (this.slowFrameTimer > 1.2) {
          this.slowFrameTimer = 0;
          if (this.adaptiveDprCap > 0.75) {
            this.adaptiveDprCap = Math.max(0.75, this.adaptiveDprCap - 0.15);
            this.renderer.setPixelRatio(this.adaptiveDprCap);
          } else if (this.avgFrameMs > 26.0 && this.bloomScale > 0.25 && this.bloomPass) {
            this.bloomScale = 0.25;
            this.bloomPass.resolution.set(
              Math.max(1, Math.floor(this.container.clientWidth * this.bloomScale)),
              Math.max(1, Math.floor(this.container.clientHeight * this.bloomScale)),
            );
          }
        }
      } else {
        this.slowFrameTimer = 0;
      }
    }

    const baseSpec = VEHICLE_SPECS[this.vehicleId];
    const spec = getUpgradedVehicleSpec(baseSpec, this.upgrades);
    const input =
      this.gameState === 'playing' && !this.inputBlocked
        ? this.gatherInput()
        : { throttle: 0, brake: 0, steer: 0, handbrake: false, walkX: 0, walkY: 0 };

    // Indicator blink cadence (1.5 Hz authentic Indian relay click)
    const anyInd = this.leftIndicator || this.rightIndicator || this.hazards;
    if (anyInd && this.gameState === 'playing') {
      this.indicatorTimer += dt;
      if (this.indicatorTimer >= 0.38) {
        this.indicatorTimer = 0;
        this.indicatorBlinkOn = !this.indicatorBlinkOn;
        this.audio.playIndicatorTick(this.indicatorBlinkOn);
      }
    } else {
      this.indicatorBlinkOn = false;
      this.indicatorTimer = 0;
    }

    // Step simulation (freeze when paused)
    if (this.gameState !== 'paused') {
      this.world.updateTraffic(dt);

      if (this.onFoot && !this.entryTransition.active) {
        stepWalkPhysics(this.walkState, input.walkX, input.walkY, this.vehicleState, spec, dt);
        // Idle vehicle physics settles cleanly in Park
        stepVehiclePhysics(this.vehicleState, spec, { throttle: 0, brake: 0, steer: 0, handbrake: true, walkX: 0, walkY: 0 }, dt);
      } else {
        stepVehiclePhysics(this.vehicleState, spec, this.gameState === 'playing' ? input : { throttle: 0, brake: 0, steer: 0, handbrake: true, walkX: 0, walkY: 0 }, dt);
        if (this.vehicleState.collisionImpulse > 0.12) {
          this.shakeTrauma = Math.min(1, this.shakeTrauma + this.vehicleState.collisionImpulse * 0.85);
          this.audio.playImpact(this.vehicleState.collisionImpulse);
        }
      }

      // Entry / Exit seamless camera transition
      if (this.entryTransition.active) {
        this.entryTransition.t += dt * 3.8;
        if (this.entryTransition.t >= 1) {
          this.entryTransition.active = false;
          if (this.entryTransition.kind === 'enter') {
            this.onFoot = false;
            this.doors.fr = false;
            this.audio.playDoorLatch(false);
            this.cameraMode = 'cockpit';
          } else {
            this.doors.fr = true;
          }
        }
      }

      // Place vehicle rig
      this.rig.root.position.set(this.vehicleState.x, this.vehicleState.y, this.vehicleState.z);
      this.rig.root.rotation.y = -this.vehicleState.yaw;

      if (this.localNameplate) {
        const showOwnTag =
          this.gameState === 'playing' &&
          (this.cameraMode === 'chase' || this.cameraMode === 'orbit' || this.onFoot);
        this.localNameplate.visible = showOwnTag;
        if (showOwnTag) {
          this.localNameplate.position.set(
            this.vehicleState.x,
            this.vehicleState.y + spec.height + 0.88,
            this.vehicleState.z,
          );
        }
      }

      const leftBlink = (this.leftIndicator || this.hazards) && this.indicatorBlinkOn;
      const rightBlink = (this.rightIndicator || this.hazards) && this.indicatorBlinkOn;
      const gearLabel = this.vehicleState.gear === 'D' || this.vehicleState.gear === 'S'
        ? `${this.vehicleState.gear}${this.vehicleState.autoGearNum}`
        : this.vehicleState.gear;

      if (this.customVehicle) {
        updateCustomVehicleVisuals(this.customVehicle, {
          doors: this.doors,
          steerAngle: this.vehicleState.steerAngle,
          wheelSpin: this.vehicleState.wheelSpin,
          bodyRoll: this.vehicleState.bodyRoll,
          bodyPitch: this.vehicleState.bodyPitch,
          suspHeave: this.vehicleState.suspHeave,
          headlightMode: this.headlightMode,
          isNight: this.timeOfDay === 'night',
        });
      } else {
        this.clusterEmitTimer += dt;
        const shouldDrawCluster = this.cameraMode === 'cockpit' && this.clusterEmitTimer >= 0.08;
        if (shouldDrawCluster) {
          this.clusterEmitTimer = 0;
        }
        updateVehicleVisuals(this.rig, {
          doors: this.doors,
          hoveredDoor: this.hoveredDoor,
          steerAngle: this.vehicleState.steerAngle,
          wheelSpin: this.vehicleState.wheelSpin,
          bodyRoll: this.vehicleState.bodyRoll,
          bodyPitch: this.vehicleState.bodyPitch,
          suspHeave: this.vehicleState.suspHeave,
          headlightMode: this.headlightMode,
          isNight: this.timeOfDay === 'night',
          brakeOn: this.vehicleState.brakeLightsOn,
          reverseOn: this.vehicleState.reverseLightsOn,
          leftBlink,
          rightBlink,
          speedKmh: this.vehicleState.speedKmh,
          rpmRatio: this.vehicleState.rpm / spec.rpmRedline,
          gearLabel,
          engineOn: this.vehicleState.engineOn,
          dt,
          updateCluster: shouldDrawCluster,
        });
      }

      // Step nearby dhaba/landmark mission detection & active mission progress
      if (this.gameState === 'playing') {
        const px = this.onFoot ? this.walkState.x : this.vehicleState.x;
        const pz = this.onFoot ? this.walkState.z : this.vehicleState.z;
        if (this.activeMission) {
          this.nearbyMissionId = null;
          this.nearbyMissionName = null;
          const step = stepActiveMission(this.activeMission, px, pz, dt, this.careerSnapshot);
          this.activeMission = step.active;
          if (step.checkpointReached) {
            this.audio.playIgnitionCrank();
          }
          if (step.outcome) {
            this.onMissionUpdate?.(null);
            this.onMissionOutcome?.(step.outcome);
          } else {
            this.missionEmitTimer += dt;
            if (this.missionEmitTimer >= 0.1 || step.checkpointReached) {
              this.missionEmitTimer = 0;
              this.onMissionUpdate?.(this.activeMission ? { ...this.activeMission } : null);
            }
          }
        } else {
          const near = findNearbyMission(px, pz);
          this.nearbyMissionId = near?.id ?? null;
          this.nearbyMissionName = near?.title ?? null;
        }
      }

      // Animate 3D mission beacons & smooth remote multiplayer cars
      this.missionMarkers.update(
        this.elapsed,
        this.activeMission,
        this.vehicleState.x,
        this.vehicleState.y,
        this.vehicleState.z,
        this.gameState !== 'title',
      );
      this.remotePlayers.update(dt, this.timeOfDay === 'night');

      // Dynamic particles (dust plumes, tire smoke, exhaust, golden motes)
      const onLoose = this.vehicleState.surface === 'dirt' || this.vehicleState.surface === 'offroad';
      this.world.updateParticles(
        dt,
        this.vehicleState.x,
        this.vehicleState.y,
        this.vehicleState.z,
        this.vehicleState.yaw,
        this.vehicleState.signedSpeedMs,
        this.vehicleState.driftFactor,
        onLoose,
        this.vehicleState.engineOn,
        this.timeOfDay,
      );

      // Compute spatial proximity for Sikar market crowd, sabji wala, and Sikar Junction train
      const px = this.onFoot ? this.walkState.x : this.vehicleState.x;
      const pz = this.onFoot ? this.walkState.z : this.vehicleState.z;
      const distKalyan = Math.hypot(px, pz);
      const distStation = Math.hypot(px, pz - 102);
      const distSabzi = Math.hypot(px - SABZI_MANDI_POS.x, pz - SABZI_MANDI_POS.z);
      const distKatrathal = Math.hypot(px - KATRATHAL_POS.x, pz - KATRATHAL_POS.z);
      const marketDist = Math.min(distKalyan, distStation, distKatrathal);
      const marketProximity = Math.max(0, Math.min(1, 1 - marketDist / 135));
      const sabjiProximity = Math.max(0, Math.min(1, 1 - Math.min(distSabzi, distStation * 1.15) / 115));

      const tr = this.world.getTrainPosition();
      const trainDist = Math.hypot(px - tr.x, pz - tr.z);
      const trainProximity = Math.max(0, Math.min(1, 1 - trainDist / 260));

      // Update Web Audio
      this.audio.update({
        engineOn: this.vehicleState.engineOn,
        rpmRatio: this.vehicleState.rpm / spec.rpmRedline,
        throttle: input.throttle,
        speedKmh: this.vehicleState.speedKmh,
        driftFactor: this.vehicleState.driftFactor,
        onLooseSurface: onLoose,
        hornActive: this.hornKey || this.hornTouch,
        paused: false,
        dt,
        marketProximity,
        sabjiProximity,
        trainProximity,
        trainHornActive: tr.hornActive && trainProximity > 0.05,
        isNight: this.timeOfDay === 'night',
      });

      // Snap shadow camera target to 0.5m texel grid so shadows never shimmer while driving
      const snapX = Math.round(this.vehicleState.x * 2) * 0.5;
      const snapZ = Math.round(this.vehicleState.z * 2) * 0.5;
      this.world.getSunDirection(this.timeOfDay, this._sunDir);
      this.sunLight.position.set(
        snapX + this._sunDir.x * 125,
        this.vehicleState.y + Math.max(0.18, this._sunDir.y) * 125,
        snapZ + this._sunDir.z * 125,
      );
      this.sunLight.target.position.set(snapX, this.vehicleState.y, snapZ);
      this.world.skyMesh.position.set(this.vehicleState.x, 0, this.vehicleState.z);
      if (this.world.starsPoints.visible) {
        this.world.starsPoints.position.set(this.vehicleState.x, 0, this.vehicleState.z);
      }
      this.world.skyMesh.material.uniforms['uTime'].value = this.elapsed;

      // Update camera
      this.updateCamera(dt, spec);

      // Periodic distance culling for distant landmarks/shops/farms (zero per-frame alloc)
      this.cullTimer += dt;
      if (this.cullTimer >= 0.25) {
        this.cullTimer = 0;
        this.world.updateCulling(this.vehicleState.x, this.vehicleState.z);
      }

      // Motion blur intensity scaled by speed (only active when explicitly enabled on Ultra)
      if (this.cinematicPass && (this.quality === 'ultra' || this.motionBlur)) {
        const speedBlur = this.motionBlur && !this.onFoot ? Math.max(0, (this.vehicleState.speedKmh - 55) / 115) : 0;
        this.cinematicPass.uniforms.uBlurAmount.value = speedBlur * speedBlur * 0.7;
      }
    } else {
      this.audio.update({
        engineOn: false,
        rpmRatio: 0,
        throttle: 0,
        speedKmh: 0,
        driftFactor: 0,
        onLooseSurface: false,
        hornActive: false,
        paused: true,
        dt,
        marketProximity: 0,
        sabjiProximity: 0,
        trainProximity: 0,
        trainHornActive: false,
        isNight: this.timeOfDay === 'night',
      });
    }

    // Render frame directly with ACESFilmicToneMapping on Low & High (zero full-screen post-processing stalls!).
    // Composer runs only on Ultra preset or if the player explicitly enables Motion Blur.
    const useComposer =
      Boolean(this.composer) && !this.isSoftwareGl && (this.quality === 'ultra' || (this.quality === 'high' && this.motionBlur));
    if (useComposer && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Throttled HUD telemetry emit (10Hz)
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitTelemetry();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateCamera(dt: number, spec: typeof VEHICLE_SPECS[VehicleId]): void {
    const dampK = (k: number) => 1 - Math.exp(-k * dt);
    const v = this.vehicleState;
    const fwdX = Math.sin(v.yaw);
    const fwdZ = -Math.cos(v.yaw);
    const rightX = Math.cos(v.yaw);
    const rightZ = Math.sin(v.yaw);

    // Subtle FOV kick with speed (only recalculate projection matrix when FOV visibly changed)
    const targetFov = this.gameState === 'title' ? 50 : this.cameraMode === 'cockpit' ? 68 : 56 + Math.min(18, v.speedKmh * 0.11);
    if (Math.abs(targetFov - this.camera.fov) > 0.04) {
      this.camera.fov += (targetFov - this.camera.fov) * dampK(6);
      this.camera.updateProjectionMatrix();
    }

    if (this.gameState === 'title') {
      // Cinematic Live World Camera Tour framing FULL hero SUV cleanly above bottom bar + full Ghanta Ghar spire!
      const angle = 0.6 + Math.sin(this.elapsed * 0.22) * 0.15;
      const dist = 12.8;
      this.camPosCurr.set(
        v.x + Math.sin(angle) * dist,
        v.y + 3.25 + Math.sin(this.elapsed * 0.35) * 0.14,
        v.z + Math.cos(angle) * dist,
      );
      this.camLookCurr.set(v.x * 0.45, v.y + 4.05, v.z - 22);
      this.camera.position.copy(this.camPosCurr);
      this.camera.lookAt(this.camLookCurr);
      return;
    }

    if (this.entryTransition.active) {
      // Smooth entry/exit camera glide between driver door and cockpit seat
      const doorPos = getDriverDoorWorldPosition(v, spec);
      const extPos = this._vecA.set(doorPos.x, v.y + 1.68, doorPos.z);
      const seatPos = this._vecB.set(
        v.x + rightX * spec.cockpitCameraOffset.x + fwdX * (-spec.cockpitCameraOffset.z),
        v.y + spec.cockpitCameraOffset.y + v.suspHeave,
        v.z + rightZ * spec.cockpitCameraOffset.x + fwdZ * (-spec.cockpitCameraOffset.z),
      );
      const t = this.entryTransition.kind === 'enter' ? this.entryTransition.t : 1 - this.entryTransition.t;
      const smooth = t * t * (3 - 2 * t);
      this.camera.position.lerpVectors(extPos, seatPos, smooth);
      this.camera.lookAt(v.x + fwdX * 14, v.y + 1.35, v.z + fwdZ * 14);
      return;
    }

    if (this.onFoot) {
      const gy = getGroundHeightAt(this.walkState.x, this.walkState.z);
      const bob = Math.sin(this.walkState.bobPhase) * 0.045;
      this.camera.position.set(this.walkState.x, gy + 1.68 + bob, this.walkState.z);
      const lookX = this.walkState.x - Math.sin(this.walkState.yaw) * Math.cos(this.walkState.pitch) * 10;
      const lookY = gy + 1.68 + Math.sin(this.walkState.pitch) * 10;
      const lookZ = this.walkState.z - Math.cos(this.walkState.yaw) * Math.cos(this.walkState.pitch) * 10;
      this.camera.lookAt(lookX, lookY, lookZ);
      return;
    }

    if (this.cameraMode === 'cockpit') {
      const off = spec.cockpitCameraOffset;
      this._targetPos.set(
        v.x + rightX * off.x - fwdX * off.z,
        v.y + off.y + v.suspHeave * 0.65,
        v.z + rightZ * off.x - fwdZ * off.z,
      );
      this._targetLook.set(
        v.x + rightX * (off.x * 0.85) + fwdX * 14,
        v.y + off.y - 1.55 + v.bodyPitch * 12,
        v.z + rightZ * (off.x * 0.85) + fwdZ * 14,
      );
      this.camera.position.copy(this._targetPos);
      this.camera.lookAt(this._targetLook);
    } else if (this.cameraMode === 'hood') {
      const off = spec.hoodCameraOffset;
      this._targetPos.set(
        v.x - fwdX * off.z,
        v.y + off.y + v.suspHeave * 0.5,
        v.z - fwdZ * off.z,
      );
      this._targetLook.set(v.x + fwdX * 32, v.y + off.y - 0.15, v.z + fwdZ * 32);
      this.camera.position.copy(this._targetPos);
      this.camera.lookAt(this._targetLook);
    } else if (this.cameraMode === 'orbit') {
      this._targetPos.set(
        v.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
        v.y + 1.2 + Math.sin(this.orbitPitch) * this.orbitDist,
        v.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
      );
      this._targetLook.set(v.x, v.y + 1.05, v.z);
      this.camPosCurr.lerp(this._targetPos, dampK(10));
      this.camLookCurr.lerp(this._targetLook, dampK(12));
      this.camera.position.copy(this.camPosCurr);
      this.camera.lookAt(this.camLookCurr);
    } else {
      // Dynamic Chase Camera lifted slightly so full SUV rear bumper & plate clear bottom HUD cluster
      const dist = 7.4 + Math.min(2.6, v.speedKmh * 0.015);
      const height = 2.68 + Math.min(0.65, v.speedKmh * 0.004);
      this.camera.position.copy(this.camPosCurr);
      this._targetPos.set(
        v.x - fwdX * dist,
        Math.max(getGroundHeightAt(v.x - fwdX * dist, v.z - fwdZ * dist) + 1.2, v.y + height),
        v.z - fwdZ * dist,
      );
      this._targetLook.set(v.x + fwdX * 7.5, v.y + 0.85, v.z + fwdZ * 7.5);
      this.camPosCurr.lerp(this._targetPos, dampK(8.5));
      this.camLookCurr.lerp(this._targetLook, dampK(11.5));
      this.camera.position.copy(this.camPosCurr);
      this.camera.lookAt(this.camLookCurr);
    }

    // Decaying trauma camera shake on collision
    if (this.shakeTrauma > 0.001) {
      const s = this.shakeTrauma * this.shakeTrauma * 0.25;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
    }
  }

  private emitTelemetry(): void {
    const spec = VEHICLE_SPECS[this.vehicleId];
    const doorPos = getDriverDoorWorldPosition(this.vehicleState, spec);
    const distToDoor = Math.hypot(this.walkState.x - doorPos.x, this.walkState.z - doorPos.z);

    this.onTelemetry({
      speedKmh: Math.round(this.vehicleState.speedKmh),
      rpm: Math.round(this.vehicleState.rpm),
      rpmRatio: Math.max(0, Math.min(1, this.vehicleState.rpm / spec.rpmRedline)),
      gear: this.vehicleState.gear,
      autoGearNum: this.vehicleState.autoGearNum,
      engineOn: this.vehicleState.engineOn,
      headlightMode: this.headlightMode,
      leftIndicator: this.leftIndicator,
      rightIndicator: this.rightIndicator,
      hazards: this.hazards,
      indicatorBlinkOn: this.indicatorBlinkOn,
      handbrake: this.touchInput.handbrake || this.keys.has('Space'),
      surface: this.vehicleState.surface,
      zoneName: getZoneNameAt(this.vehicleState.x, this.vehicleState.z),
      onFoot: this.onFoot,
      nearDriverDoor: this.onFoot && distToDoor < 5.5,
      transitioningEntry: this.entryTransition.active,
      hoveredDoor: this.hoveredDoor,
      doors: { ...this.doors },
      vehicleId: this.vehicleId,
      cameraMode: this.cameraMode,
      timeOfDay: this.timeOfDay,
      quality: this.quality,
      motionBlur: this.motionBlur,
      muted: this.audio.isMuted(),
      hornActive: this.hornKey || this.hornTouch,
      x: this.vehicleState.x,
      z: this.vehicleState.z,
      yaw: this.vehicleState.yaw,
      driftFactor: this.vehicleState.driftFactor,
      nearbyMissionId: this.nearbyMissionId,
      nearbyMissionName: this.nearbyMissionName,
      customModelName: this.customVehicle?.modelName ?? null,
      customModelLoading: this.customModelLoading,
      customModelError: this.customModelError,
      customModelFlipped: this.customModelFlipped,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onCanvasContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.audio.dispose();
    this.rig.dispose();
    if (this.localNameplate) {
      this.scene.remove(this.localNameplate);
      this.localNameplate.material.dispose();
      this.localNameplate = null;
    }
    this.localNameTex?.dispose();
    this.localNameTex = null;
    this.missionMarkers.dispose();
    this.remotePlayers.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.skyEnvTex?.dispose();
    this.pmremGenerator.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}

import * as THREE from 'three';
import { lerpAngle, DEFAULT_DOORS } from '../sim/multiplayerProtocol';
import { VEHICLE_SPECS } from '../sim/physics';
import type { RemotePlayerState, VehicleId } from '../types';
import type { ProceduralTextureSet } from './textures';
import { buildVehicleRig, updateVehicleVisuals, type VehicleRig } from './vehicles';

interface RemoteRigEntry {
  id: string;
  name: string;
  color: string;
  level: number;
  vehicleId: VehicleId;
  rig: VehicleRig;
  nameplate: THREE.Sprite;
  nameTexture: THREE.CanvasTexture;
  target: RemotePlayerState;
  currX: number;
  currY: number;
  currZ: number;
  currYaw: number;
  currSteer: number;
  currSpin: number;
  currRoll: number;
  currPitch: number;
}

export function createNameplateTexture(
  name: string,
  color: string,
  _level: number,
  vehicleShort: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 76;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Clean high-contrast floating name tag
  ctx.fillStyle = 'rgba(11, 14, 20, 0.86)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(10, 8, 300, 60, 14);
  ctx.fill();
  ctx.stroke();

  // Colored driver marker dot
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(38, 38, 9, 0, Math.PI * 2);
  ctx.fill();

  // Driver name
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(name.slice(0, 15), 58, 39);

  // Vehicle label
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.font = '600 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(vehicleShort.slice(0, 20), 58, 57);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class RemotePlayerManager {
  public readonly root = new THREE.Group();
  private textures: ProceduralTextureSet;
  private entries = new Map<string, RemoteRigEntry>();

  constructor(textures: ProceduralTextureSet) {
    this.textures = textures;
    this.root.name = 'remote-players';
  }

  public syncRoster(players: RemotePlayerState[]): void {
    const seen = new Set<string>();
    for (const p of players) {
      seen.add(p.id);
      const existing = this.entries.get(p.id);
      if (!existing) {
        this.addEntry(p);
      } else {
        this.updateEntryTarget(existing, p);
      }
    }
    for (const [id] of this.entries) {
      if (!seen.has(id)) {
        this.removePlayer(id);
      }
    }
  }

  public upsertPlayer(p: RemotePlayerState): void {
    const existing = this.entries.get(p.id);
    if (!existing) {
      this.addEntry(p);
    } else {
      this.updateEntryTarget(existing, p);
    }
  }

  public updateProfile(id: string, name: string, vehicleId: VehicleId, level: number): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.target = { ...entry.target, name, vehicleId, level };
    this.refreshVisualIdentity(entry, name, entry.color, vehicleId, level);
  }

  public removePlayer(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.root.remove(entry.rig.root);
    this.root.remove(entry.nameplate);
    entry.rig.dispose();
    entry.nameplate.material.dispose();
    entry.nameTexture.dispose();
    this.entries.delete(id);
  }

  public clearAll(): void {
    for (const id of [...this.entries.keys()]) {
      this.removePlayer(id);
    }
  }

  private addEntry(p: RemotePlayerState): void {
    const spec = VEHICLE_SPECS[p.vehicleId] ?? VEHICLE_SPECS['scorpio-black'];
    // Pass lightweight flag true to avoid multiplying shadow map draw cost across remote cars
    const rig = buildVehicleRig(spec, this.textures, true);
    rig.root.position.set(p.x, p.y, p.z);
    rig.root.rotation.y = -p.yaw;
    this.root.add(rig.root);

    const tex = createNameplateTexture(p.name, p.color, p.level, spec.shortName);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.9, 0.77, 1);
    sprite.position.set(p.x, p.y + spec.height + 0.95, p.z);
    this.root.add(sprite);

    this.entries.set(p.id, {
      id: p.id,
      name: p.name,
      color: p.color,
      level: p.level,
      vehicleId: p.vehicleId,
      rig,
      nameplate: sprite,
      nameTexture: tex,
      target: { ...p, doors: p.doors ? { ...p.doors } : { ...DEFAULT_DOORS } },
      currX: p.x,
      currY: p.y,
      currZ: p.z,
      currYaw: p.yaw,
      currSteer: p.steerAngle,
      currSpin: p.wheelSpin,
      currRoll: p.bodyRoll,
      currPitch: p.bodyPitch,
    });
  }

  private updateEntryTarget(entry: RemoteRigEntry, p: RemotePlayerState): void {
    entry.target = { ...p, doors: p.doors ? { ...p.doors } : { ...DEFAULT_DOORS } };
    if (entry.vehicleId !== p.vehicleId || entry.name !== p.name || entry.level !== p.level || entry.color !== p.color) {
      this.refreshVisualIdentity(entry, p.name, p.color, p.vehicleId, p.level);
    }
  }

  private refreshVisualIdentity(
    entry: RemoteRigEntry,
    name: string,
    color: string,
    vehicleId: VehicleId,
    level: number,
  ): void {
    const spec = VEHICLE_SPECS[vehicleId] ?? VEHICLE_SPECS['scorpio-black'];
    if (entry.vehicleId !== vehicleId) {
      this.root.remove(entry.rig.root);
      entry.rig.dispose();
      entry.rig = buildVehicleRig(spec, this.textures, true);
      entry.rig.root.position.set(entry.currX, entry.currY, entry.currZ);
      entry.rig.root.rotation.y = -entry.currYaw;
      this.root.add(entry.rig.root);
      entry.vehicleId = vehicleId;
    }

    const oldTex = entry.nameTexture;
    entry.nameTexture = createNameplateTexture(name, color, level, spec.shortName);
    (entry.nameplate.material as THREE.SpriteMaterial).map = entry.nameTexture;
    (entry.nameplate.material as THREE.SpriteMaterial).needsUpdate = true;
    oldTex.dispose();

    entry.name = name;
    entry.color = color;
    entry.level = level;
  }

  public update(dt: number, isNight: boolean): void {
    const smoothPos = 1 - Math.exp(-dt * 14);
    const smoothRot = 1 - Math.exp(-dt * 15);

    for (const entry of this.entries.values()) {
      const t = entry.target;

      // Snap if teleported far (e.g. reset to Kalyan Circle)
      const jump = Math.hypot(t.x - entry.currX, t.z - entry.currZ);
      if (jump > 28) {
        entry.currX = t.x;
        entry.currY = t.y;
        entry.currZ = t.z;
        entry.currYaw = t.yaw;
      } else {
        // Gentle velocity extrapolation keeps 20Hz WebRTC motion silky between packets
        const age = Math.min(0.12, Math.max(0, (Date.now() - t.updatedAt) / 1000));
        const predX = t.x + t.vx * age * 0.55;
        const predZ = t.z + t.vz * age * 0.55;
        entry.currX += (predX - entry.currX) * smoothPos;
        entry.currY += (t.y - entry.currY) * smoothPos;
        entry.currZ += (predZ - entry.currZ) * smoothPos;
        entry.currYaw = lerpAngle(entry.currYaw, t.yaw, smoothRot);
      }

      entry.currSteer += (t.steerAngle - entry.currSteer) * smoothRot;
      entry.currSpin += (t.wheelSpin - entry.currSpin) * smoothPos;
      entry.currRoll += (t.bodyRoll - entry.currRoll) * smoothPos;
      entry.currPitch += (t.bodyPitch - entry.currPitch) * smoothPos;

      const spec = VEHICLE_SPECS[entry.vehicleId] ?? VEHICLE_SPECS['scorpio-black'];
      entry.rig.root.position.set(entry.currX, entry.currY, entry.currZ);
      entry.rig.root.rotation.y = -entry.currYaw;
      entry.nameplate.position.set(entry.currX, entry.currY + spec.height + 0.92, entry.currZ);

      updateVehicleVisuals(entry.rig, {
        doors: t.doors,
        hoveredDoor: null,
        steerAngle: entry.currSteer,
        wheelSpin: entry.currSpin,
        bodyRoll: entry.currRoll,
        bodyPitch: entry.currPitch,
        suspHeave: 0,
        headlightMode: t.headlightMode,
        isNight,
        brakeOn: t.brakeOn,
        reverseOn: t.reverseOn,
        leftBlink: t.leftBlink,
        rightBlink: t.rightBlink,
        speedKmh: t.speedKmh,
        rpmRatio: Math.min(1, t.speedKmh / Math.max(1, spec.maxSpeedKmh)),
        gearLabel: t.reverseOn ? 'R' : 'D',
        engineOn: t.engineOn,
        dt,
        updateCluster: false,
      });
    }
  }

  public getRadarDots(): { x: number; z: number; color: string; name: string }[] {
    const out: { x: number; z: number; color: string; name: string }[] = [];
    for (const entry of this.entries.values()) {
      out.push({ x: entry.currX, z: entry.currZ, color: entry.color, name: entry.name });
    }
    return out;
  }

  public dispose(): void {
    this.clearAll();
  }
}

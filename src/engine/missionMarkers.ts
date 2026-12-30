import * as THREE from 'three';
import { getGroundHeightAt } from '../sim/mapData';
import { CHECKPOINT_RADIUS, SIKAR_MISSIONS } from '../sim/career';
import type { ActiveMissionState } from '../types';

interface PickupBeacon {
  missionId: string;
  group: THREE.Group;
  ring: THREE.Mesh;
  diamond: THREE.Mesh;
  beam: THREE.Mesh;
}

export class MissionMarkerSystem {
  public readonly root = new THREE.Group();
  private pickups: PickupBeacon[] = [];
  private targetGroup = new THREE.Group();
  private targetRing: THREE.Mesh;
  private targetOuterRing: THREE.Mesh;
  private targetBeam: THREE.Mesh;
  private targetChevron: THREE.Mesh;
  private guideArrow = new THREE.Group();
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor() {
    this.root.name = 'mission-markers';

    const ringGeo = new THREE.RingGeometry(2.6, 3.3, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const diamondGeo = new THREE.OctahedronGeometry(0.85, 0);
    const beamGeo = new THREE.CylinderGeometry(1.1, 2.5, 16, 20, 1, true);
    this.geometries.push(ringGeo, diamondGeo, beamGeo);

    for (const mission of SIKAR_MISSIONS) {
      const color = new THREE.Color(mission.accentColor);
      const group = new THREE.Group();
      const gy = getGroundHeightAt(mission.startX, mission.startZ);
      group.position.set(mission.startX, gy + 0.08, mission.startZ);

      const ringMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const beamMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const diamondMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.92,
      });
      this.materials.push(ringMat, beamMat, diamondMat);

      const ring = new THREE.Mesh(ringGeo, ringMat);
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 8;
      const diamond = new THREE.Mesh(diamondGeo, diamondMat);
      diamond.position.y = 3.2;

      group.add(ring, beam, diamond);
      this.root.add(group);
      this.pickups.push({ missionId: mission.id, group, ring, diamond, beam });
    }

    // Active Mission Destination / Checkpoint Beacon
    const tRingGeo = new THREE.RingGeometry(CHECKPOINT_RADIUS - 1.1, CHECKPOINT_RADIUS, 48);
    tRingGeo.rotateX(-Math.PI / 2);
    const tOuterGeo = new THREE.RingGeometry(CHECKPOINT_RADIUS * 0.45, CHECKPOINT_RADIUS * 0.52, 40);
    tOuterGeo.rotateX(-Math.PI / 2);
    const tBeamGeo = new THREE.CylinderGeometry(3.2, CHECKPOINT_RADIUS * 0.72, 44, 28, 1, true);
    const tChevGeo = new THREE.ConeGeometry(2.1, 4.2, 4);
    tChevGeo.rotateX(Math.PI);
    this.geometries.push(tRingGeo, tOuterGeo, tBeamGeo, tChevGeo);

    const tRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const tBeamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const tChevMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.95,
    });
    this.materials.push(tRingMat, tBeamMat, tChevMat);

    this.targetRing = new THREE.Mesh(tRingGeo, tRingMat);
    this.targetOuterRing = new THREE.Mesh(tOuterGeo, tRingMat);
    this.targetBeam = new THREE.Mesh(tBeamGeo, tBeamMat);
    this.targetBeam.position.y = 22;
    this.targetChevron = new THREE.Mesh(tChevGeo, tChevMat);
    this.targetChevron.position.y = 8.5;

    this.targetGroup.add(this.targetRing, this.targetOuterRing, this.targetBeam, this.targetChevron);
    this.targetGroup.visible = false;
    this.root.add(this.targetGroup);

    // Subtle floating roof-level GPS guide arrow pointing toward active target
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 1.0);
    arrowShape.lineTo(0.68, -0.5);
    arrowShape.lineTo(0.26, -0.25);
    arrowShape.lineTo(0.26, -0.95);
    arrowShape.lineTo(-0.26, -0.95);
    arrowShape.lineTo(-0.26, -0.25);
    arrowShape.lineTo(-0.68, -0.5);
    arrowShape.closePath();

    const arrowGeo = new THREE.ExtrudeGeometry(arrowShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    arrowGeo.rotateX(-Math.PI / 2);
    arrowGeo.center();
    const arrowMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.88,
      depthTest: true,
    });
    this.geometries.push(arrowGeo);
    this.materials.push(arrowMat);
    const arrowMesh = new THREE.Mesh(arrowGeo, arrowMat);
    this.guideArrow.add(arrowMesh);
    this.guideArrow.visible = false;
    this.root.add(this.guideArrow);
  }

  public update(
    elapsed: number,
    active: ActiveMissionState | null,
    playerX: number,
    playerY: number,
    playerZ: number,
    showPickups: boolean,
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.6);

    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      p.group.visible = showPickups && !active;
      if (!p.group.visible) continue;
      p.diamond.rotation.y = elapsed * 1.4 + i;
      p.diamond.position.y = 3.0 + Math.sin(elapsed * 2.5 + i) * 0.45;
      const s = 0.92 + pulse * 0.18;
      p.ring.scale.set(s, s, 1);
      (p.beam.material as THREE.MeshBasicMaterial).opacity = 0.09 + pulse * 0.09;
    }

    if (active) {
      const gy = getGroundHeightAt(active.targetX, active.targetZ);
      this.targetGroup.visible = true;
      this.targetGroup.position.set(active.targetX, gy + 0.12, active.targetZ);
      this.targetRing.scale.setScalar(0.96 + pulse * 0.08);
      this.targetOuterRing.scale.setScalar(0.8 + pulse * 0.65);
      this.targetChevron.position.y = 8.2 + Math.sin(elapsed * 4.2) * 1.1;
      this.targetChevron.rotation.y = elapsed * 1.8;

      // Floating directional arrow just above the player's car roof
      const dx = active.targetX - playerX;
      const dz = active.targetZ - playerZ;
      const dist = Math.hypot(dx, dz);
      this.guideArrow.visible = dist > CHECKPOINT_RADIUS + 4;
      if (this.guideArrow.visible) {
        this.guideArrow.position.set(playerX, playerY + 3.15 + Math.sin(elapsed * 4) * 0.1, playerZ);
        // Arrow nose points toward -Z when rotation.y = 0
        this.guideArrow.rotation.y = Math.atan2(-dx, -dz);
      }
    } else {
      this.targetGroup.visible = false;
      this.guideArrow.visible = false;
    }
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}

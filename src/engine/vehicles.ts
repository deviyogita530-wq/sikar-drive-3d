import * as THREE from 'three';
import type { DoorId, DoorState, HeadlightMode, VehicleSpec } from '../types';
import {
  createInfotainmentTexture,
  drawCockpitCluster,
  type ProceduralTextureSet,
} from './textures';

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  paintMaterial: THREE.MeshPhysicalMaterial;
  glassMaterial: THREE.MeshPhysicalMaterial;
  steeringWheel: THREE.Group;
  wheels: {
    fl: { steer: THREE.Group; spin: THREE.Group };
    fr: { steer: THREE.Group; spin: THREE.Group };
    rl: { steer: THREE.Group; spin: THREE.Group };
    rr: { steer: THREE.Group; spin: THREE.Group };
  };
  doors: Record<DoorId, { pivot: THREE.Group; openAngle: number; currentAngle: number; handleMat: THREE.MeshStandardMaterial }>;
  interactables: THREE.Object3D[];
  headlightMat: THREE.MeshStandardMaterial;
  drlMat: THREE.MeshStandardMaterial;
  fogMat: THREE.MeshStandardMaterial;
  brakeMat: THREE.MeshStandardMaterial;
  reverseMat: THREE.MeshStandardMaterial;
  leftIndMat: THREE.MeshStandardMaterial;
  rightIndMat: THREE.MeshStandardMaterial;
  headlightBeams: THREE.Mesh[];
  headlightSpot: THREE.SpotLight | null;
  clusterCanvas: HTMLCanvasElement;
  clusterCtx: CanvasRenderingContext2D;
  clusterTex: THREE.CanvasTexture;
  dispose: () => void;
}

function createLicensePlateTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(4, 4, 28, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('IND', 18, 42);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 142, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createVolumetricBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xfff4d6) },
      uIntensity: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        float edge = pow(abs(dot(normalize(vNormalV), normalize(vViewPos))), 1.4);
        float fade = smoothstep(0.0, 0.9, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float alpha = edge * fade * uIntensity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Helper: Extrudes a 2D shape authored in (z, y) side-profile coordinates along world X!
 * Rotating Y by -Math.PI/2 maps local (shapeX, shapeY, localZ) -> world (-localZ, shapeY, shapeX).
 * So shapeX = -halfL is FRONT (-Z), shapeX = +halfL is REAR (+Z), shapeY = Y height!
 */
function extrudeSideProfile(
  shape: THREE.Shape,
  widthX: number,
  bevelThickness = 0.04,
  bevelSize = 0.032,
  bevelSegments = 3,
): THREE.ExtrudeGeometry {
  const innerDepth = Math.max(0.01, widthX - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: bevelThickness > 0 && bevelSize > 0,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments: 16,
  });
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a contoured rubber tire via LatheGeometry with rounded sidewalls,
 * multi-spoke machined alloy rim, ventilated steel brake rotor, and fixed red caliper.
 */
function createWheelAssembly(
  radius: number,
  width: number,
  textures: ProceduralTextureSet,
  spokeStyle: 'suv' | 'offroad' | 'city',
  isLeft: boolean,
): { steer: THREE.Group; spin: THREE.Group } {
  const steer = new THREE.Group();
  const spin = new THREE.Group();
  steer.add(spin);

  const outerSign = isLeft ? -1 : 1;
  const rimR = radius * (spokeStyle === 'offroad' ? 0.56 : 0.65);
  const hw = width * 0.5;

  // Rounded-shoulder realistic tire profile (Lathe revolved around Y, then rotated to axle X)
  const tireProfile: THREE.Vector2[] = [
    new THREE.Vector2(rimR * 0.96, -hw * 0.88),
    new THREE.Vector2(radius * 0.8, -hw),
    new THREE.Vector2(radius * 0.94, -hw * 0.96),
    new THREE.Vector2(radius, -hw * 0.78),
    new THREE.Vector2(radius, hw * 0.78),
    new THREE.Vector2(radius * 0.94, hw * 0.96),
    new THREE.Vector2(radius * 0.8, hw),
    new THREE.Vector2(rimR * 0.96, hw * 0.88),
    new THREE.Vector2(rimR * 0.96, -hw * 0.88),
  ];
  const tireGeo = new THREE.LatheGeometry(tireProfile, 30);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e24,
    map: textures.tireTreadMap,
    bumpMap: textures.tireTreadBump,
    bumpScale: 0.022,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.55,
  });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  spin.add(tire);

  // Dark inner wheel well barrel
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x12151a, roughness: 0.45, metalness: 0.6 });
  const barrelGeo = new THREE.CylinderGeometry(rimR, rimR, width * 0.8, 24, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  spin.add(new THREE.Mesh(barrelGeo, barrelMat));

  // Brushed machined alloy outer lip ring
  const alloyMat = new THREE.MeshPhysicalMaterial({
    color: spokeStyle === 'offroad' ? 0x2c323b : 0xdde3ea,
    metalness: 0.9,
    roughness: 0.16,
    clearcoat: 0.8,
    envMapIntensity: 2.2,
  });
  const darkAlloyMat = new THREE.MeshStandardMaterial({
    color: 0x1b2029,
    metalness: 0.78,
    roughness: 0.3,
    envMapIntensity: 1.4,
  });

  const rimLipGeo = new THREE.TorusGeometry(rimR * 0.97, 0.022, 10, 28);
  rimLipGeo.rotateY(Math.PI / 2);
  const rimLip = new THREE.Mesh(rimLipGeo, alloyMat);
  rimLip.position.x = outerSign * (width * 0.42);
  spin.add(rimLip);

  // Ventilated brushed-steel brake rotor disc (visible through spokes!)
  const discR = rimR * 0.76;
  const discGeo = new THREE.CylinderGeometry(discR, discR, 0.036, 22);
  discGeo.rotateZ(Math.PI / 2);
  const discMat = new THREE.MeshStandardMaterial({
    color: 0x9aa2ad,
    metalness: 0.88,
    roughness: 0.28,
    envMapIntensity: 1.6,
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.x = outerSign * (width * 0.18);
  spin.add(disc);

  // Multi-spoke concave 3D alloy spokes
  const spokeCount = spokeStyle === 'offroad' ? 5 : spokeStyle === 'city' ? 6 : 10;
  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * Math.PI * 2;
    const isPaired = spokeStyle === 'suv' && i % 2 === 1;
    const spokeW = spokeStyle === 'offroad' ? 0.072 : spokeStyle === 'city' ? 0.052 : 0.034;
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, rimR * 0.82, spokeW),
      isPaired ? darkAlloyMat : alloyMat,
    );
    spoke.position.set(
      outerSign * (width * 0.38),
      Math.cos(a) * rimR * 0.47,
      Math.sin(a) * rimR * 0.47,
    );
    spoke.rotation.x = a;
    // Subtle sporty twist on SUV twin-spoke alloys
    spoke.rotation.y = outerSign * (spokeStyle === 'offroad' ? 0.06 : 0.12);
    spin.add(spoke);
  }

  // Sculpted center hub + red/chrome lug cap
  const hubGeo = new THREE.CylinderGeometry(rimR * 0.22, rimR * 0.26, 0.08, 16);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, darkAlloyMat);
  hub.position.x = outerSign * (width * 0.38);
  spin.add(hub);

  const capGeo = new THREE.CylinderGeometry(rimR * 0.1, rimR * 0.11, 0.04, 14);
  capGeo.rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, alloyMat);
  cap.position.x = outerSign * (width * 0.425);
  spin.add(cap);

  // Fixed painted red brake caliper attached to non-spinning steer knuckle
  const calMat = new THREE.MeshPhysicalMaterial({
    color: 0xc81e1e,
    metalness: 0.45,
    roughness: 0.28,
    clearcoat: 0.7,
  });
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.075, radius * 0.28, radius * 0.17), calMat);
  caliper.position.set(outerSign * (width * 0.21), radius * 0.16, -radius * 0.22);
  caliper.rotation.x = 0.45;
  steer.add(caliper);

  return { steer, spin };
}

function createExtrudedFlareArch(
  archR: number,
  thickness: number,
  depthX: number,
  mat: THREE.Material,
): THREE.Mesh {
  const s = new THREE.Shape();
  s.absarc(0, 0, archR + thickness, 0, Math.PI, false);
  s.lineTo(-archR, 0);
  s.absarc(0, 0, archR, Math.PI, 0, true);
  s.closePath();
  const geo = extrudeSideProfile(s, depthX, 0.018, 0.016, 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createCShapedDRL(width: number, height: number, thick: number, mirror: boolean, mat: THREE.Material): THREE.Mesh {
  const sign = mirror ? -1 : 1;
  const s = new THREE.Shape();
  s.moveTo(0, height * 0.5);
  s.lineTo(sign * width, height * 0.5);
  s.lineTo(sign * width, -height * 0.5);
  s.lineTo(0, -height * 0.5);
  s.lineTo(0, -height * 0.5 + thick);
  s.lineTo(sign * (width - thick), -height * 0.5 + thick);
  s.lineTo(sign * (width - thick), height * 0.5 - thick);
  s.lineTo(0, height * 0.5 - thick);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: false });
  geo.translate(0, 0, -0.0125);
  return new THREE.Mesh(geo, mat);
}

function createSculptedORVM(side: -1 | 1, bodyMat: THREE.Material, darkMat: THREE.Material, mirrorGlassMat: THREE.Material, indMat: THREE.Material): THREE.Group {
  const grp = new THREE.Group();

  // Angled mounting stalk
  const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.06), darkMat);
  stalk.position.set(side * 0.04, -0.02, 0.01);
  stalk.rotation.z = side * 0.25;
  grp.add(stalk);

  // Teardrop aerodynamic mirror shell via ExtrudeGeometry
  const shellShape = new THREE.Shape();
  shellShape.moveTo(0, -0.048);
  shellShape.quadraticCurveTo(side * 0.16, -0.056, side * 0.19, 0.0);
  shellShape.quadraticCurveTo(side * 0.18, 0.072, side * 0.03, 0.068);
  shellShape.quadraticCurveTo(-side * 0.01, 0.05, 0, -0.048);
  const shellGeo = new THREE.ExtrudeGeometry(shellShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  shellGeo.translate(0, 0, -0.045);
  const shell = new THREE.Mesh(shellGeo, bodyMat);
  shell.position.set(side * 0.05, 0.01, 0);
  shell.castShadow = true;
  grp.add(shell);

  // Reflective mirror pane facing back (+Z)
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.095), mirrorGlassMat);
  glass.position.set(side * 0.14, 0.012, 0.068);
  grp.add(glass);

  // Thin amber turn-signal LED strip on outer shell edge
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.014, 0.018), indMat);
  led.position.set(side * 0.17, 0.012, -0.06);
  grp.add(led);

  return grp;
}

export function buildVehicleRig(
  spec: VehicleSpec,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): VehicleRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const isThar = spec.id === 'thar';
  const isFortuner = spec.id === 'fortuner';
  const isCreta = spec.id === 'creta';
  const isScorpioClassic = spec.id === 'scorpio-white';
  const isWhitePaint = spec.paintColor > 0xaaaaaa;

  const halfW = spec.width * 0.5;
  const halfL = spec.length * 0.5;
  const gc = spec.groundClearance;
  const wr = spec.wheelRadius;
  const wbHalf = spec.wheelbase * 0.5;
  const archR = wr + (isThar ? 0.11 : 0.085);
  const wheelY = wr;

  // Sculpted proportions per vehicle silhouette
  const hoodFrontY = gc + (isCreta ? 0.58 : isThar ? 0.78 : isFortuner ? 0.68 : 0.72);
  const beltY = gc + (isCreta ? 0.78 : isThar ? 0.88 : isFortuner ? 0.84 : 0.86);
  const roofY = spec.height;
  const hoodEndZ = -halfL + (isThar ? 1.18 : isCreta ? 1.16 : isFortuner ? 1.32 : 1.28);
  const aPillarTopZ = hoodEndZ + (isThar ? 0.24 : isCreta ? 0.68 : isFortuner ? 0.68 : 0.56);
  const cabinBackZ = halfL - (isThar ? 0.22 : isCreta ? 0.42 : 0.34);
  const roofBackZ = cabinBackZ - (isThar ? 0.08 : isCreta ? 0.32 : isFortuner ? 0.26 : 0.22);

  // ---- Physical Materials ----
  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: spec.paintColor,
    metalness: isWhitePaint ? 0.36 : 0.65,
    roughness: isWhitePaint ? 0.17 : 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 2.0,
  });

  const trimMat = new THREE.MeshPhysicalMaterial({
    color: spec.secondaryColor,
    metalness: 0.55,
    roughness: 0.22,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.8,
  });

  const claddingMat = new THREE.MeshStandardMaterial({
    color: 0x16191e,
    roughness: 0.72,
    metalness: 0.08,
    envMapIntensity: 0.55,
  });

  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6ebf2,
    roughness: 0.08,
    metalness: 0.96,
    clearcoat: 0.6,
    envMapIntensity: 2.6,
  });

  const mirrorGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xcbd5e1,
    roughness: 0.04,
    metalness: 0.98,
    envMapIntensity: 2.8,
  });

  const leatherDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d24,
    map: textures.leatherMap,
    bumpMap: textures.leatherBump,
    bumpScale: 0.008,
    roughness: 0.72,
    metalness: 0.06,
    envMapIntensity: 0.45,
  });

  const interiorAccentMat = new THREE.MeshStandardMaterial({
    color: spec.interiorColor,
    map: textures.leatherMap,
    bumpMap: textures.leatherBump,
    bumpScale: 0.008,
    roughness: 0.68,
    metalness: 0.05,
    envMapIntensity: 0.45,
  });

  const silverTrimMat = new THREE.MeshStandardMaterial({
    color: 0xbac3cf,
    metalness: 0.86,
    roughness: 0.24,
    envMapIntensity: 1.6,
  });

  const headlinerMat = new THREE.MeshStandardMaterial({
    color: 0x2b2e35,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.25,
  });

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x0b1526,
    metalness: 0.14,
    roughness: 0.05,
    transparent: true,
    opacity: 0.54,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 2.5,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Emissive lamps
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e7,
    emissive: 0xfff2cc,
    emissiveIntensity: 0.25,
    roughness: 0.12,
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xf0f9ff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 2.4,
    roughness: 0.12,
  });
  const fogMat = new THREE.MeshStandardMaterial({
    color: 0xffedd5,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.45,
    roughness: 0.18,
  });
  const reverseMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.18,
  });
  const leftIndMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });
  const rightIndMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });

  // Soft grounded radial contact shadow directly beneath chassis
  const shadowGeo = new THREE.PlaneGeometry(spec.width * 1.4, spec.length * 1.26);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMesh = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  shadowMesh.position.y = 0.025;
  root.add(shadowMesh);

  // Dark inner chassis floor pan & engine bay bulkhead
  const floorPan = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.84, 0.14, spec.length * 0.88),
    claddingMat,
  );
  floorPan.position.set(0, gc + 0.07, 0);
  floorPan.castShadow = true;
  bodyGroup.add(floorPan);

  // Sculpted Wheel Well Arch Liners (dark inner half-drums behind tires so you never see through the car!)
  [-wbHalf, wbHalf].forEach((wz) => {
    [-1, 1].forEach((side) => {
      const linerGeo = new THREE.CylinderGeometry(archR * 0.99, archR * 0.99, spec.wheelWidth + 0.22, 20, 1, true, 0, Math.PI);
      linerGeo.rotateZ(Math.PI / 2);
      linerGeo.rotateX(-Math.PI / 2);
      const liner = new THREE.Mesh(linerGeo, new THREE.MeshStandardMaterial({ color: 0x0f1116, roughness: 0.92, side: THREE.DoubleSide }));
      liner.position.set(side * (spec.trackWidth * 0.5 - 0.02), wheelY, wz);
      bodyGroup.add(liner);
    });
  });

  // =========================================================================
  // 1. SCULPTED EXTRUDED SUV SIDE FENDER WALLS + WHEEL-ARCH CUTOUTS + FLARES
  // =========================================================================
  const sideThick = 0.19;
  const sidePanelShape = new THREE.Shape();
  // Start at front bumper chin (-halfL) and trace counter-clockwise around wheel-arch cutouts!
  sidePanelShape.moveTo(-halfL + 0.12, gc + 0.08);
  // Front wheel arch bottom-front entry
  sidePanelShape.lineTo(-wbHalf - archR, gc + 0.08);
  // Semicircular front wheel-arch cutout
  sidePanelShape.absarc(-wbHalf, wheelY, archR, Math.PI, 0, true);
  // Rocker sill between wheels
  sidePanelShape.lineTo(wbHalf - archR, gc + 0.08);
  // Semicircular rear wheel-arch cutout
  sidePanelShape.absarc(wbHalf, wheelY, archR, Math.PI, 0, true);
  // Rear lower bumper tail
  sidePanelShape.lineTo(halfL - 0.1, gc + 0.12);
  // Contoured rear bumper corner curving up to beltline
  sidePanelShape.quadraticCurveTo(halfL + 0.02, gc + 0.34, halfL - 0.08, beltY - 0.08);
  // Rear quarter upper edge to rear door cut
  sidePanelShape.lineTo(cabinBackZ - 0.04, beltY);
  // Step down along rear/front door openings? Wait: keep full solid lower shell with chamfered doors!
  // Let's cut doors smoothly as flush outer contoured panels by tracing up over the rear fender only:
  sidePanelShape.lineTo(hoodEndZ, beltY);
  // Sloped aerodynamic hood line toward front grille top
  sidePanelShape.quadraticCurveTo(-halfL + 0.36, hoodFrontY + 0.1, -halfL + 0.08, hoodFrontY);
  // Contoured front grille face & rounded bumper
  sidePanelShape.quadraticCurveTo(-halfL - 0.02, hoodFrontY - 0.24, -halfL + 0.12, gc + 0.08);

  const lowerSideGeo = extrudeSideProfile(sidePanelShape, sideThick, 0.048, 0.036, 4);
  [-1, 1].forEach((side) => {
    // Only render solid front fender + rear quarter around the door zone so articulated doors open cleanly!
    const fFenderShape = new THREE.Shape();
    fFenderShape.moveTo(-halfL + 0.1, gc + 0.08);
    fFenderShape.lineTo(-wbHalf - archR, gc + 0.08);
    fFenderShape.absarc(-wbHalf, wheelY, archR, Math.PI, 0, true);
    fFenderShape.lineTo(hoodEndZ + 0.06, gc + 0.08);
    fFenderShape.lineTo(hoodEndZ + 0.06, beltY - 0.02);
    fFenderShape.lineTo(hoodEndZ - 0.05, beltY);
    fFenderShape.quadraticCurveTo(-halfL + 0.35, hoodFrontY + 0.12, -halfL + 0.08, hoodFrontY - 0.02);
    fFenderShape.quadraticCurveTo(-halfL - 0.02, hoodFrontY - 0.26, -halfL + 0.1, gc + 0.08);
    const fFender = new THREE.Mesh(extrudeSideProfile(fFenderShape, sideThick, 0.045, 0.034, 4), paintMaterial);
    fFender.position.x = side * (halfW - sideThick * 0.5 - 0.02);
    fFender.castShadow = true;
    fFender.receiveShadow = true;
    bodyGroup.add(fFender);

    // Sculpted rear quarter panel with wheel arch cutout
    const rStart = wbHalf - archR - 0.18;
    const rQuarterShape = new THREE.Shape();
    rQuarterShape.moveTo(rStart, gc + 0.08);
    rQuarterShape.lineTo(wbHalf - archR, gc + 0.08);
    rQuarterShape.absarc(wbHalf, wheelY, archR, Math.PI, 0, true);
    rQuarterShape.lineTo(halfL - 0.1, gc + 0.12);
    rQuarterShape.quadraticCurveTo(halfL + 0.03, gc + 0.38, halfL - 0.08, beltY - 0.04);
    rQuarterShape.lineTo(rStart, beltY);
    rQuarterShape.closePath();
    const rQuarter = new THREE.Mesh(extrudeSideProfile(rQuarterShape, sideThick, 0.045, 0.034, 4), paintMaterial);
    rQuarter.position.x = side * (halfW - sideThick * 0.5 - 0.02);
    rQuarter.castShadow = true;
    rQuarter.receiveShadow = true;
    bodyGroup.add(rQuarter);

    // Sculpted lower rocker sill / cladding strip between wheel arches
    const sillShape = new THREE.Shape();
    sillShape.moveTo(-wbHalf + archR + 0.02, gc + 0.04);
    sillShape.lineTo(wbHalf - archR - 0.02, gc + 0.04);
    sillShape.lineTo(wbHalf - archR - 0.02, gc + 0.19);
    sillShape.lineTo(-wbHalf + archR + 0.02, gc + 0.19);
    sillShape.closePath();
    const rocker = new THREE.Mesh(extrudeSideProfile(sillShape, 0.18, 0.02, 0.015, 2), claddingMat);
    rocker.position.x = side * (halfW - 0.07);
    bodyGroup.add(rocker);

    // Aluminum side footstep / running board
    const stepLen = wbHalf * 2 - archR * 2 - 0.12;
    const stepBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.042, stepLen),
      new THREE.MeshStandardMaterial({ color: 0xc2cbd6, metalness: 0.85, roughness: 0.28 }),
    );
    stepBoard.position.set(side * (halfW + 0.035), gc + 0.035, 0);
    stepBoard.castShadow = true;
    bodyGroup.add(stepBoard);

    const stepRubber = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.015, stepLen - 0.14), claddingMat);
    stepRubber.position.set(side * (halfW + 0.045), gc + 0.06, 0);
    bodyGroup.add(stepRubber);

    // Extruded Flared Wheel-Arch Cladding Rings
    [-wbHalf, wbHalf].forEach((wz) => {
      const flare = createExtrudedFlareArch(
        archR - 0.01,
        isThar ? 0.12 : 0.065,
        isThar ? 0.22 : 0.11,
        claddingMat,
      );
      flare.position.set(side * (halfW - (isThar ? 0.02 : 0.05)), wheelY, wz);
      bodyGroup.add(flare);
    });
  });
  lowerSideGeo.dispose();

  // =========================================================================
  // 2. EXTRUDED SCULPTED UPPER GREENHOUSE FRAME (with REAL window openings!)
  // =========================================================================
  const roofW = spec.width * (isThar ? 0.86 : 0.82);
  const ghMat = isFortuner ? trimMat : isThar ? claddingMat : paintMaterial;
  const sideGhShape = new THREE.Shape();
  sideGhShape.moveTo(hoodEndZ, beltY - 0.02);
  // Sloped raked A-pillar to front roofline
  sideGhShape.lineTo(aPillarTopZ, roofY - 0.06);
  // Aerodynamic subtly arched roofline
  sideGhShape.quadraticCurveTo((aPillarTopZ + roofBackZ) * 0.5, roofY + 0.035, roofBackZ, roofY - 0.04);
  // Sculpted D-pillar descending toward rear beltline
  sideGhShape.lineTo(cabinBackZ, beltY - 0.02);
  sideGhShape.closePath();

  // Cut out rear quarter glass window opening in side frame
  const qWinHole = new THREE.Path();
  const qWinStart = wbHalf - archR + 0.65;
  qWinHole.moveTo(qWinStart, beltY + 0.1);
  qWinHole.lineTo(cabinBackZ - 0.18, beltY + 0.12);
  qWinHole.lineTo(roofBackZ - 0.12, roofY - 0.14);
  qWinHole.lineTo(qWinStart, roofY - 0.13);
  qWinHole.closePath();
  if (cabinBackZ - 0.18 > qWinStart + 0.18) {
    sideGhShape.holes.push(qWinHole);
  }

  // Front/rear door window openings stay open on side frame so doors carry glass cleanly!
  // Build slim extruded A-pillar, roof cant rail & D-pillar frame
  const ghFrameThick = 0.095;
  [-1, 1].forEach((side) => {
    const px = side * (roofW * 0.5 - 0.01);
    const tiltIn = side * 0.09; // Authentic tumblehome inward lean on SUV upper cabin!

    // Raked A-pillar beam
    const aLen = Math.hypot(roofY - beltY, aPillarTopZ - hoodEndZ);
    const aPillar = new THREE.Mesh(
      extrudeSideProfile(
        (() => {
          const p = new THREE.Shape();
          p.moveTo(-0.055, 0);
          p.lineTo(0.055, 0);
          p.lineTo(0.045, aLen + 0.04);
          p.lineTo(-0.045, aLen + 0.04);
          p.closePath();
          return p;
        })(),
        0.085,
        0.018,
        0.015,
        2,
      ),
      ghMat,
    );
    aPillar.position.set(side * (halfW - 0.075), beltY - 0.02, hoodEndZ);
    aPillar.rotation.x = Math.atan2(aPillarTopZ - hoodEndZ, roofY - beltY);
    aPillar.rotation.z = side * 0.14;
    aPillar.castShadow = true;
    bodyGroup.add(aPillar);

    // Curved roof cant rail spanning front A-pillar top to rear D-pillar top
    const railShape = new THREE.Shape();
    railShape.moveTo(aPillarTopZ - 0.02, roofY - 0.11);
    railShape.quadraticCurveTo((aPillarTopZ + roofBackZ) * 0.5, roofY + 0.02, roofBackZ + 0.04, roofY - 0.09);
    railShape.lineTo(roofBackZ + 0.04, roofY - 0.16);
    railShape.quadraticCurveTo((aPillarTopZ + roofBackZ) * 0.5, roofY - 0.06, aPillarTopZ - 0.02, roofY - 0.17);
    railShape.closePath();
    const cantRail = new THREE.Mesh(extrudeSideProfile(railShape, ghFrameThick, 0.018, 0.016, 2), ghMat);
    cantRail.position.x = px;
    cantRail.rotation.z = tiltIn;
    cantRail.castShadow = true;
    bodyGroup.add(cantRail);

    // Gloss-black B-pillar separating front & rear door glass
    const bPillarZ = 0.22;
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, roofY - beltY - 0.05, 0.11), trimMat);
    bPillar.position.set(side * (roofW * 0.5 + 0.02), (beltY + roofY) * 0.5 - 0.06, bPillarZ);
    bPillar.rotation.z = side * 0.11;
    bodyGroup.add(bPillar);

    // Sculpted Rear Quarter D-Pillar + Quarter Glass
    const dLen = Math.hypot(roofY - beltY, cabinBackZ - roofBackZ);
    const dPillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, dLen + 0.04, 0.2), ghMat);
    dPillar.position.set(side * (roofW * 0.5 - 0.02), (beltY + roofY) * 0.5 - 0.05, (cabinBackZ + roofBackZ) * 0.5);
    dPillar.rotation.x = Math.atan2(roofBackZ - cabinBackZ, roofY - beltY);
    dPillar.rotation.z = side * 0.11;
    dPillar.castShadow = true;
    bodyGroup.add(dPillar);

    // Tinted rear quarter window pane
    const qGlassLen = Math.max(0.28, cabinBackZ - 0.92);
    const qGlass = new THREE.Mesh(new THREE.PlaneGeometry(qGlassLen, (roofY - beltY) * 0.72), glassMaterial);
    qGlass.position.set(side * (roofW * 0.5 + 0.015), (beltY + roofY) * 0.5 - 0.07, 1.05 + qGlassLen * 0.15);
    qGlass.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
    qGlass.rotation.x = side * 0.08;
    bodyGroup.add(qGlass);

    // Signature chrome beltline trim strip running beneath windows!
    const beltTrim = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.024, cabinBackZ - hoodEndZ - 0.14), chromeMat);
    beltTrim.position.set(side * (halfW - 0.03), beltY + 0.015, (hoodEndZ + cabinBackZ) * 0.5);
    bodyGroup.add(beltTrim);
  });

  // Sculpted Arched Roof Skin (ExtrudeGeometry!) + Headliner + Spoiler + Rails + Shark Fin
  const roofShape = new THREE.Shape();
  roofShape.moveTo(aPillarTopZ - 0.02, roofY - 0.11);
  roofShape.quadraticCurveTo((aPillarTopZ + roofBackZ) * 0.5, roofY + 0.045, roofBackZ + 0.06, roofY - 0.08);
  roofShape.lineTo(roofBackZ + 0.06, roofY - 0.15);
  roofShape.quadraticCurveTo((aPillarTopZ + roofBackZ) * 0.5, roofY - 0.03, aPillarTopZ - 0.02, roofY - 0.18);
  roofShape.closePath();
  const roofMesh = new THREE.Mesh(extrudeSideProfile(roofShape, roofW + 0.03, 0.032, 0.024, 3), ghMat);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  bodyGroup.add(roofMesh);

  // Subtle dark interior headliner panel under roof
  const liner = new THREE.Mesh(new THREE.PlaneGeometry(roofW * 0.88, roofBackZ - aPillarTopZ - 0.12), headlinerMat);
  liner.rotation.x = Math.PI / 2;
  liner.position.set(0, roofY - 0.125, (aPillarTopZ + roofBackZ) * 0.5);
  bodyGroup.add(liner);

  // Rear Roof Spoiler with high-mount LED brake strip!
  if (!isThar) {
    const spShape = new THREE.Shape();
    spShape.moveTo(roofBackZ - 0.16, roofY - 0.06);
    spShape.lineTo(roofBackZ + 0.24, roofY - 0.04);
    spShape.quadraticCurveTo(roofBackZ + 0.28, roofY - 0.09, roofBackZ + 0.18, roofY - 0.11);
    spShape.lineTo(roofBackZ - 0.12, roofY - 0.11);
    spShape.closePath();
    const spoiler = new THREE.Mesh(extrudeSideProfile(spShape, roofW * 0.94, 0.025, 0.018, 2), ghMat);
    spoiler.castShadow = true;
    bodyGroup.add(spoiler);

    const hmsl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.026, 0.03), brakeMat);
    hmsl.position.set(0, roofY - 0.08, roofBackZ + 0.26);
    bodyGroup.add(hmsl);

    // Sleek raised roof rails with curved mounting feet
    [-1, 1].forEach((side) => {
      const rx = side * (roofW * 0.42);
      const rLen = (roofBackZ - aPillarTopZ) * 0.78;
      const rz = (aPillarTopZ + roofBackZ) * 0.5 + 0.04;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.038, rLen), silverTrimMat);
      bar.position.set(rx, roofY + 0.075, rz);
      bar.castShadow = true;
      bodyGroup.add(bar);

      [-rLen * 0.44, 0, rLen * 0.44].forEach((fz) => {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.07, 0.12), claddingMat);
        foot.position.set(rx, roofY + 0.03, rz + fz);
        bodyGroup.add(foot);
      });
    });

    // Shark-fin roof antenna
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.quadraticCurveTo(0.08, 0.06, 0.18, 0.09);
    finShape.lineTo(0.22, 0);
    finShape.closePath();
    const fin = new THREE.Mesh(extrudeSideProfile(finShape, 0.045, 0.012, 0.008, 2), trimMat);
    fin.position.set(0, roofY + 0.01, roofBackZ - 0.42);
    bodyGroup.add(fin);
  }

  // Raked Front Windshield Glass (mounted neatly inside A-pillar frame!)
  const wsLen = Math.hypot(roofY - beltY - 0.06, aPillarTopZ - hoodEndZ) - 0.03;
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(roofW * 0.94, wsLen), glassMaterial);
  windshield.position.set(0, (beltY + roofY) * 0.5 - 0.05, (hoodEndZ + aPillarTopZ) * 0.5 + 0.01);
  windshield.rotation.set(Math.atan2(aPillarTopZ - hoodEndZ, roofY - beltY - 0.06), Math.PI, 0);
  windshield.renderOrder = 3;
  bodyGroup.add(windshield);

  // Subtle front windshield wiper blades resting along lower cowl
  [-0.26, 0.22].forEach((wx) => {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.018, 0.022), claddingMat);
    wiper.position.set(wx, beltY + 0.04, hoodEndZ + 0.05);
    wiper.rotation.z = -0.1;
    bodyGroup.add(wiper);
  });

  // =========================================================================
  // 3. CONTOURED FRONT/REAR BUMPERS, GRILLE, PROJECTOR HEADLIGHTS & EXHAUST
  // =========================================================================
  const fBumperShape = new THREE.Shape();
  fBumperShape.moveTo(-halfL + 0.1, gc + 0.05);
  fBumperShape.lineTo(-halfL + 0.34, gc + 0.05);
  fBumperShape.lineTo(-halfL + 0.34, gc + 0.44);
  fBumperShape.lineTo(-halfL + 0.04, gc + 0.44);
  fBumperShape.quadraticCurveTo(-halfL - 0.07, gc + 0.28, -halfL + 0.1, gc + 0.05);
  const fBumper = new THREE.Mesh(
    extrudeSideProfile(fBumperShape, spec.width * 0.98, 0.04, 0.032, 3),
    isThar ? claddingMat : paintMaterial,
  );
  fBumper.castShadow = true;
  fBumper.receiveShadow = true;
  bodyGroup.add(fBumper);

  // Front lower air dam intake + metallic silver skid plate
  const airDam = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.56, 0.18, 0.12), claddingMat);
  airDam.position.set(0, gc + 0.2, -halfL + 0.02);
  bodyGroup.add(airDam);
  const fSkid = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.5, 0.08, 0.1), silverTrimMat);
  fSkid.position.set(0, gc + 0.085, -halfL + 0.01);
  bodyGroup.add(fSkid);

  // Contoured Rear Bumper + Diffuser + Dual Chrome Exhaust Tips!
  const rBumperShape = new THREE.Shape();
  rBumperShape.moveTo(halfL - 0.34, gc + 0.08);
  rBumperShape.lineTo(halfL - 0.06, gc + 0.08);
  rBumperShape.quadraticCurveTo(halfL + 0.06, gc + 0.28, halfL - 0.05, gc + 0.46);
  rBumperShape.lineTo(halfL - 0.34, gc + 0.46);
  rBumperShape.closePath();
  const rBumper = new THREE.Mesh(
    extrudeSideProfile(rBumperShape, spec.width * 0.98, 0.04, 0.032, 3),
    isThar ? claddingMat : paintMaterial,
  );
  rBumper.castShadow = true;
  rBumper.receiveShadow = true;
  bodyGroup.add(rBumper);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.66, 0.14, 0.12), claddingMat);
  diffuser.position.set(0, gc + 0.15, halfL - 0.01);
  bodyGroup.add(diffuser);
  const rSkid = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.48, 0.065, 0.08), silverTrimMat);
  rSkid.position.set(0, gc + 0.1, halfL + 0.02);
  bodyGroup.add(rSkid);

  [-spec.width * 0.29, spec.width * 0.29].forEach((ex) => {
    const tipOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.16, 16), chromeMat);
    tipOuter.rotation.x = Math.PI / 2;
    tipOuter.position.set(ex, gc + 0.14, halfL + 0.03);
    bodyGroup.add(tipOuter);
    const tipInner = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.17, 12), claddingMat);
    tipInner.rotation.x = Math.PI / 2;
    tipInner.position.set(ex, gc + 0.14, halfL + 0.035);
    bodyGroup.add(tipInner);
  });

  // Engine bay core (visible when opening hood!)
  const engineBlock = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.68, 0.44, 0.8),
    new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.52, metalness: 0.68 }),
  );
  engineBlock.position.set(0, gc + 0.42, -halfL + 0.68);
  bodyGroup.add(engineBlock);
  const engineCover = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.48, 0.09, 0.54),
    claddingMat,
  );
  engineCover.position.set(0, gc + 0.66, -halfL + 0.68);
  bodyGroup.add(engineCover);

  // Recessed Front Grille & Signature Chrome/Gloss-Black Slats
  const noseH = hoodFrontY - gc - 0.34;
  const grilleY = gc + 0.4 + noseH * 0.5;
  const nosePanel = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.9, noseH + 0.1, 0.18),
    isFortuner ? trimMat : paintMaterial,
  );
  nosePanel.position.set(0, grilleY, -halfL + 0.16);
  bodyGroup.add(nosePanel);

  // Beveled dark recessed grille opening
  const grilleW = spec.width * (isThar ? 0.56 : 0.6);
  const grilleH = isThar ? 0.4 : Math.max(0.28, noseH * 0.88);
  const grilleBezel = new THREE.Mesh(new THREE.BoxGeometry(grilleW + 0.06, grilleH + 0.05, 0.09), trimMat);
  grilleBezel.position.set(0, grilleY, -halfL + 0.07);
  bodyGroup.add(grilleBezel);

  const slatCount = isThar ? 7 : isFortuner ? 4 : isCreta ? 5 : 6;
  for (let i = 0; i < slatCount; i++) {
    const t = i / (slatCount - 1) - 0.5;
    if (isFortuner || isCreta) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(grilleW - 0.04, 0.026, 0.045), chromeMat);
      bar.position.set(0, grilleY + t * (grilleH - 0.08), -halfL + 0.035);
      bodyGroup.add(bar);
    } else {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.032, grilleH - 0.06, 0.045),
        isThar ? paintMaterial : chromeMat,
      );
      bar.position.set(t * (grilleW - 0.1), grilleY, -halfL + 0.035);
      bodyGroup.add(bar);
    }
  }
  // Central chrome SUV emblem ring
  const emblem = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.011, 8, 18), chromeMat);
  emblem.position.set(0, grilleY, -halfL + 0.012);
  bodyGroup.add(emblem);

  // Recessed Projector LED Headlight Housings + Glowing C-Shaped / Halo DRLs
  const hlY = grilleY + (isThar ? 0.02 : 0.05);
  const hlX = halfW * 0.72;
  [-1, 1].forEach((side) => {
    if (isThar) {
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.13, 0.09, 20), claddingMat);
      housing.rotation.x = Math.PI / 2;
      housing.position.set(side * (halfW * 0.62), hlY, -halfL + 0.07);
      bodyGroup.add(housing);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 18), headlightMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(side * (halfW * 0.62), hlY, -halfL + 0.03);
      bodyGroup.add(lens);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.014, 8, 22), drlMat);
      halo.position.set(side * (halfW * 0.62), hlY, -halfL + 0.02);
      bodyGroup.add(halo);
    } else {
      // Dark glossy inner reflector housing
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.1), claddingMat);
      housing.position.set(side * hlX, hlY, -halfL + 0.075);
      bodyGroup.add(housing);

      // Dual circular LED projector pods inside housing
      [-0.08, 0.075].forEach((px) => {
        const proj = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.05, 14), headlightMat);
        proj.rotation.x = Math.PI / 2;
        proj.position.set(side * hlX + px, hlY, -halfL + 0.028);
        bodyGroup.add(proj);
      });

      // Signature C-shaped glowing LED DRL wrapping outer corner!
      const cDrl = createCShapedDRL(0.35, 0.155, 0.024, side < 0, drlMat);
      cDrl.position.set(side * (hlX - side * 0.17), hlY, -halfL + 0.018);
      bodyGroup.add(cDrl);
    }

    // Lower fog lamp recessed bezel & bulb
    const fogBez = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.11, 0.06), claddingMat);
    fogBez.position.set(side * hlX, gc + 0.28, -halfL + 0.025);
    bodyGroup.add(fogBez);
    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.04, 14), fogMat);
    fog.rotation.x = Math.PI / 2;
    fog.position.set(side * hlX, gc + 0.28, -halfL - 0.005);
    bodyGroup.add(fog);

    const fInd = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.034, 0.04), side < 0 ? leftIndMat : rightIndMat);
    fInd.position.set(side * (halfW - 0.14), hlY - 0.11, -halfL + 0.03);
    bodyGroup.add(fInd);

    // Sculpted Rear Tail Lamp Housing (vertical tower on Scorpio Classic, sleek wraparound LED on others)
    const tlH = isScorpioClassic ? 0.44 : 0.15;
    const tlW = isScorpioClassic ? 0.15 : 0.38;
    const tlBez = new THREE.Mesh(new THREE.BoxGeometry(tlW + 0.03, tlH + 0.03, 0.09), claddingMat);
    tlBez.position.set(side * (halfW * 0.72), isScorpioClassic ? beltY + 0.02 : beltY - 0.12, halfL - 0.05);
    bodyGroup.add(tlBez);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(tlW, tlH, 0.05), brakeMat);
    tail.position.set(side * (halfW * 0.72), isScorpioClassic ? beltY + 0.02 : beltY - 0.12, halfL - 0.01);
    bodyGroup.add(tail);

    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.055, 0.045), reverseMat);
    rev.position.set(side * (halfW * 0.56), gc + 0.33, halfL + 0.005);
    bodyGroup.add(rev);

    const rInd = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.045, 0.045), side < 0 ? leftIndMat : rightIndMat);
    rInd.position.set(side * (halfW * 0.76), beltY - 0.24, halfL + 0.005);
    bodyGroup.add(rInd);
  });

  // License plates (RJ 23 = Sikar, Rajasthan!)
  const plateTex = createLicensePlateTexture(
    spec.id === 'fortuner' ? 'RJ23 FA 0001' : spec.id === 'thar' ? 'RJ23 TH 4040' : spec.id === 'creta' ? 'RJ23 CR 2026' : 'RJ23 SC 0786',
  );
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
  const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.12), plateMat);
  fPlate.position.set(0, gc + 0.28, -halfL - 0.042);
  fPlate.rotation.y = Math.PI;
  bodyGroup.add(fPlate);

  const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.12), plateMat);
  rPlate.position.set(0, gc + 0.31, halfL + 0.045);
  bodyGroup.add(rPlate);

  // =========================================================================
  // 4. REALISTIC MULTI-LAYERED SCULPTED RHD SUV COCKPIT INTERIOR
  // =========================================================================
  const dashW = spec.width * 0.84;
  const dashZ = hoodEndZ + 0.34;
  // Curved leather upper dashboard profile extruded across full cabin width!
  const dashProfile = new THREE.Shape();
  dashProfile.moveTo(0, -0.14);
  dashProfile.lineTo(0.48, -0.14);
  dashProfile.quadraticCurveTo(0.54, 0.02, 0.44, 0.08); // Front facing rounded leather lip
  dashProfile.quadraticCurveTo(0.24, 0.14, 0.02, 0.09); // Gently sweeping top cowl under windshield
  dashProfile.closePath();
  const dashGeo = extrudeSideProfile(dashProfile, dashW, 0.028, 0.02, 3);
  const dashMesh = new THREE.Mesh(dashGeo, leatherDarkMat);
  dashMesh.position.set(0, beltY - 0.14, dashZ - 0.36);
  dashMesh.receiveShadow = true;
  bodyGroup.add(dashMesh);

  // Contrast leather lower dash fascia + brushed metallic horizontal trim blade
  const lowerDash = new THREE.Mesh(new THREE.BoxGeometry(dashW * 0.98, 0.16, 0.36), interiorAccentMat);
  lowerDash.position.set(0, beltY - 0.26, dashZ + 0.02);
  bodyGroup.add(lowerDash);
  const trimBlade = new THREE.Mesh(new THREE.BoxGeometry(dashW * 0.96, 0.022, 0.04), silverTrimMat);
  trimBlade.position.set(0, beltY - 0.16, dashZ + 0.18);
  bodyGroup.add(trimBlade);

  // Recessed Hooded Instrument Cluster Binnacle (driver side +X)
  const drvX = spec.driverSeatOffset.x;
  const binnacleShape = new THREE.Shape();
  binnacleShape.moveTo(-0.22, 0);
  binnacleShape.quadraticCurveTo(-0.21, 0.13, -0.11, 0.14);
  binnacleShape.lineTo(0.11, 0.14);
  binnacleShape.quadraticCurveTo(0.21, 0.13, 0.22, 0);
  binnacleShape.lineTo(0.18, 0);
  binnacleShape.quadraticCurveTo(0.17, 0.095, 0.1, 0.105);
  binnacleShape.lineTo(-0.1, 0.105);
  binnacleShape.quadraticCurveTo(-0.17, 0.095, -0.18, 0);
  binnacleShape.closePath();
  const binnacleGeo = new THREE.ExtrudeGeometry(binnacleShape, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 });
  const binnacleHood = new THREE.Mesh(binnacleGeo, leatherDarkMat);
  binnacleHood.position.set(drvX, beltY - 0.075, dashZ - 0.02);
  bodyGroup.add(binnacleHood);

  // Crisp Live Canvas Digital Instrument Cluster Screen inside hooded binnacle
  const clusterCanvas = document.createElement('canvas');
  clusterCanvas.width = 512;
  clusterCanvas.height = 148;
  const clusterCtx = clusterCanvas.getContext('2d')!;
  drawCockpitCluster(clusterCtx, 0, 0.16, 'D1', false, false, false, true);
  const clusterTex = new THREE.CanvasTexture(clusterCanvas);
  clusterTex.colorSpace = THREE.SRGBColorSpace;
  const clusterScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.33, 0.098),
    new THREE.MeshBasicMaterial({ map: clusterTex }),
  );
  clusterScreen.position.set(drvX, beltY - 0.018, dashZ + 0.12);
  clusterScreen.rotation.x = -0.1;
  bodyGroup.add(clusterScreen);

  // Floating Center Touchscreen Infotainment Display with live Sikar Map/UI!
  const infoBezel = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.165, 0.024), claddingMat);
  infoBezel.position.set(0, beltY + 0.025, dashZ + 0.12);
  infoBezel.rotation.x = -0.16;
  bodyGroup.add(infoBezel);
  const infoTex = createInfotainmentTexture(spec.name);
  const infoScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.285, 0.142),
    new THREE.MeshBasicMaterial({ map: infoTex }),
  );
  infoScreen.position.set(0, beltY + 0.025, dashZ + 0.135);
  infoScreen.rotation.x = -0.16;
  bodyGroup.add(infoScreen);

  // Sculpted Chrome-Trimmed AC Vents (outer + dual center vents!)
  [-dashW * 0.42, -0.14, 0.14, dashW * 0.42].forEach((vx, idx) => {
    const vy = idx === 1 || idx === 2 ? beltY - 0.1 : beltY - 0.11;
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.064, 0.03), silverTrimMat);
    bezel.position.set(vx, vy, dashZ + 0.175);
    bodyGroup.add(bezel);
    const cavity = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.048, 0.034), claddingMat);
    cavity.position.set(vx, vy, dashZ + 0.176);
    bodyGroup.add(cavity);
    [-0.012, 0.012].forEach((ly) => {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.006, 0.038), silverTrimMat);
      slat.position.set(vx, vy + ly, dashZ + 0.178);
      bodyGroup.add(slat);
    });
  });

  // Sculpted Center Console Tunnel + Climate Dials + Gear Shifter + Armrest
  const consoleTunnel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 1.18), leatherDarkMat);
  consoleTunnel.position.set(0, gc + 0.36, dashZ + 0.62);
  bodyGroup.add(consoleTunnel);
  const consoleTrim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.024, 0.72), silverTrimMat);
  consoleTrim.position.set(0, gc + 0.54, dashZ + 0.48);
  bodyGroup.add(consoleTrim);

  // Rotary climate dials on console stack
  [-0.065, 0.065].forEach((dx) => {
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.028, 16), silverTrimMat);
    dial.rotation.x = Math.PI / 2 - 0.35;
    dial.position.set(dx, beltY - 0.24, dashZ + 0.22);
    bodyGroup.add(dial);
  });

  // Automatic leather gear shifter lever!
  const shifterBase = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.16), claddingMat);
  shifterBase.position.set(0, gc + 0.56, dashZ + 0.44);
  bodyGroup.add(shifterBase);
  const shifterStalk = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.015, 0.15, 10), chromeMat);
  shifterStalk.position.set(0, gc + 0.64, dashZ + 0.44);
  bodyGroup.add(shifterStalk);
  const shifterKnob = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.05, 0.075), leatherDarkMat);
  shifterKnob.position.set(0, gc + 0.72, dashZ + 0.44);
  bodyGroup.add(shifterKnob);

  // Padded leather center armrest
  const armrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.38), interiorAccentMat);
  armrest.position.set(0, gc + 0.58, dashZ + 0.92);
  bodyGroup.add(armrest);

  // Floating Interior Rear-View Mirror (IRVM) at top center of windshield
  const irvmMount = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 8), claddingMat);
  irvmMount.position.set(0, roofY - 0.18, aPillarTopZ + 0.06);
  bodyGroup.add(irvmMount);
  const irvmBody = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.062, 0.032), claddingMat);
  irvmBody.position.set(0, roofY - 0.24, aPillarTopZ + 0.08);
  bodyGroup.add(irvmBody);
  const irvmGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.048), mirrorGlassMat);
  irvmGlass.position.set(0, roofY - 0.24, aPillarTopZ + 0.098);
  bodyGroup.add(irvmGlass);

  // Twin Sun Visors flanking IRVM
  [-0.28, 0.28].forEach((vx) => {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.14), headlinerMat);
    visor.position.set(vx, roofY - 0.16, aPillarTopZ + 0.12);
    visor.rotation.x = 0.28;
    bodyGroup.add(visor);
  });

  // Detailed 3-Spoke Contoured Steering Wheel (+X = Indian RHD!)
  const colShroud = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.072, 0.24, 14), claddingMat);
  colShroud.rotation.x = Math.PI / 2 - 0.32;
  colShroud.position.set(drvX, beltY - 0.08, dashZ + 0.25);
  bodyGroup.add(colShroud);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(drvX, beltY - 0.04, dashZ + 0.36);
  steeringWheel.rotation.x = -0.32;

  const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.168, 0.021, 14, 32), leatherDarkMat);
  steeringWheel.add(swRim);

  // Sculpted thumb-grip bolsters at 9 & 3 o'clock
  [-1, 1].forEach((s) => {
    const grip = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.011, 8, 12), silverTrimMat);
    grip.position.set(s * 0.155, 0.02, 0);
    grip.rotation.y = Math.PI / 2;
    steeringWheel.add(grip);
  });

  // Rounded central airbag horn pad + chrome logo ring
  const hornPad = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.056, 0.048, 18), leatherDarkMat);
  hornPad.rotation.x = Math.PI / 2;
  steeringWheel.add(hornPad);
  const logoRing = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.004, 8, 18), chromeMat);
  logoRing.position.z = 0.026;
  steeringWheel.add(logoRing);

  // 3 Brushed-Silver Sculpted Spokes + Thumb Control Button Pods
  [-Math.PI / 2, 0.08, Math.PI - 0.08].forEach((a, idx) => {
    const spLen = 0.135;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.036, spLen, 0.022), idx === 0 ? silverTrimMat : claddingMat);
    sp.position.set(Math.cos(a) * 0.085, Math.sin(a) * 0.085, -0.005);
    sp.rotation.z = a - Math.PI / 2;
    steeringWheel.add(sp);
    if (idx > 0) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.038, 0.026), silverTrimMat);
      pod.position.set(Math.cos(a) * 0.098, Math.sin(a) * 0.098, 0.006);
      steeringWheel.add(pod);
    }
  });
  bodyGroup.add(steeringWheel);

  // Sculpted Bolstered Leather Seats (Front driver + passenger + Rear bench)
  [-drvX, drvX].forEach((sx) => {
    const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.5), interiorAccentMat);
    seatBase.position.set(sx, gc + 0.36, dashZ + 0.72);
    bodyGroup.add(seatBase);
    [-0.22, 0.22].forEach((bx) => {
      const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.46), leatherDarkMat);
      bolster.position.set(sx + bx, gc + 0.42, dashZ + 0.72);
      bodyGroup.add(bolster);
    });
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.58, 0.13), interiorAccentMat);
    seatBack.position.set(sx, gc + 0.69, dashZ + 0.96);
    seatBack.rotation.x = -0.18;
    bodyGroup.add(seatBack);
    const headRest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.11), leatherDarkMat);
    headRest.position.set(sx, gc + 1.06, dashZ + 1.01);
    bodyGroup.add(headRest);
  });

  const rearBench = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.76, 0.16, 0.48), interiorAccentMat);
  rearBench.position.set(0, gc + 0.4, cabinBackZ - 0.85);
  bodyGroup.add(rearBench);
  const rearBack = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.76, 0.54, 0.13), interiorAccentMat);
  rearBack.position.set(0, gc + 0.72, cabinBackZ - 0.58);
  rearBack.rotation.x = -0.15;
  bodyGroup.add(rearBack);

  // =========================================================================
  // 5. ARTICULATED SCULPTED DOORS, HOOD & TAILGATE (Click-to-Open!)
  // =========================================================================
  const interactables: THREE.Object3D[] = [];
  const makeDoor = (
    doorId: DoorId,
    pivotPos: [number, number, number],
    openAngle: number,
    panelSize: [number, number, number],
    panelOffset: [number, number, number],
    handleOffset: [number, number, number],
    withWindow: boolean,
    withSpareWheel = false,
  ) => {
    const pivot = new THREE.Group();
    pivot.position.set(pivotPos[0], pivotPos[1], pivotPos[2]);
    bodyGroup.add(pivot);

    // Beveled sculpted panel instead of raw BoxGeometry!
    const pShape = new THREE.Shape();
    const isHoodOrTail = doorId === 'hood' || doorId === 'tailgate';
    let panelGeo: THREE.BufferGeometry;
    if (doorId === 'hood') {
      // Sculpted aerodynamic hood with gentle forward downward slope!
      const hLen = panelSize[2];
      pShape.moveTo(0, 0.02);
      pShape.quadraticCurveTo(-hLen * 0.45, 0.03, -hLen, hoodFrontY - beltY + 0.04);
      pShape.lineTo(-hLen, hoodFrontY - beltY - 0.04);
      pShape.quadraticCurveTo(-hLen * 0.45, -0.04, 0, -0.05);
      pShape.closePath();
      panelGeo = extrudeSideProfile(pShape, panelSize[0], 0.045, 0.035, 3);
    } else if (!isHoodOrTail) {
      // Contoured side door with gentle outer chamfer & lower character crease!
      pShape.moveTo(-panelSize[2] * 0.5, -panelSize[1] * 0.5);
      pShape.lineTo(panelSize[2] * 0.5, -panelSize[1] * 0.5);
      pShape.lineTo(panelSize[2] * 0.5, panelSize[1] * 0.5);
      pShape.lineTo(-panelSize[2] * 0.5, panelSize[1] * 0.5);
      pShape.closePath();
      panelGeo = extrudeSideProfile(pShape, panelSize[0], 0.038, 0.024, 3);
    } else {
      panelGeo = new THREE.BoxGeometry(panelSize[0], panelSize[1], panelSize[2]);
    }

    const panel = new THREE.Mesh(panelGeo, paintMaterial);
    panel.position.set(doorId === 'hood' ? 0 : panelOffset[0], doorId === 'hood' ? 0 : panelOffset[1], doorId === 'hood' ? 0 : panelOffset[2]);
    panel.castShadow = true;
    panel.receiveShadow = true;
    panel.userData.doorId = doorId;
    pivot.add(panel);
    interactables.push(panel);

    if (doorId === 'hood') {
      // Subtle sculpted power-dome hood crease (air scoop on Scorpio Classic!)
      const dome = new THREE.Mesh(
        new THREE.BoxGeometry(isScorpioClassic ? 0.42 : 0.72, isScorpioClassic ? 0.065 : 0.032, panelSize[2] * 0.65),
        isScorpioClassic ? claddingMat : paintMaterial,
      );
      dome.position.set(0, -0.01 + (hoodFrontY - beltY) * 0.35, -panelSize[2] * 0.48);
      dome.rotation.x = Math.atan2(beltY - hoodFrontY, panelSize[2]);
      pivot.add(dome);
    }

    if (withWindow) {
      const sign = doorId === 'fl' || doorId === 'rl' ? -1 : 1;
      const winH = (roofY - beltY) * 0.76;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(panelSize[2] * 0.88, winH), glassMaterial);
      win.position.set(panelOffset[0] + sign * -0.04, panelSize[1] * 0.5 + winH * 0.48, panelOffset[2]);
      win.rotation.y = sign < 0 ? -Math.PI / 2 : Math.PI / 2;
      win.rotation.x = sign * 0.09;
      win.userData.doorId = doorId;
      pivot.add(win);
      interactables.push(win);
    }

    // Rear-mounted full-size spare alloy wheel on Thar 4x4!
    if (withSpareWheel) {
      const spTire = new THREE.Mesh(
        new THREE.TorusGeometry(spec.wheelRadius * 0.74, spec.wheelRadius * 0.25, 14, 24),
        new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.85, metalness: 0.08 }),
      );
      spTire.position.set(panelOffset[0], panelOffset[1] + 0.14, panelOffset[2] + 0.18);
      pivot.add(spTire);
      const spHub = new THREE.Mesh(
        new THREE.CylinderGeometry(spec.wheelRadius * 0.48, spec.wheelRadius * 0.48, 0.22, 16),
        new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.28, metalness: 0.82 }),
      );
      spHub.rotation.x = Math.PI / 2;
      spHub.position.set(panelOffset[0], panelOffset[1] + 0.14, panelOffset[2] + 0.16);
      pivot.add(spHub);
    }

    // Recessed Door Handle (highlights bright amber on hover!)
    const handleMat = new THREE.MeshStandardMaterial({
      color: 0xe6ebf2,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.0,
      roughness: 0.18,
      metalness: 0.9,
    });
    const handleRecess = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.056, 0.19), claddingMat);
    handleRecess.position.set(handleOffset[0] * 0.78, handleOffset[1], handleOffset[2]);
    if (!isHoodOrTail) pivot.add(handleRecess);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.032, 0.16), handleMat);
    handle.position.set(handleOffset[0], handleOffset[1], handleOffset[2]);
    handle.userData.doorId = doorId;
    pivot.add(handle);
    interactables.push(handle);

    // Real 3D Sculpted ORVM Side Mirrors mounted on front doors!
    if (doorId === 'fl' || doorId === 'fr') {
      const sign: -1 | 1 = doorId === 'fl' ? -1 : 1;
      const orvm = createSculptedORVM(
        sign,
        isFortuner ? trimMat : paintMaterial,
        claddingMat,
        mirrorGlassMat,
        sign < 0 ? leftIndMat : rightIndMat,
      );
      orvm.position.set(sign * 0.02, panelSize[1] * 0.54, 0.22);
      pivot.add(orvm);
    }

    return { pivot, openAngle, currentAngle: 0, handleMat };
  };

  const doorH = beltY - gc - 0.2;
  const doorMidY = (beltY + gc + 0.2) * 0.5;
  const doorSpan = Math.max(1.5, wbHalf * 2 - archR * 2 + 0.28);
  const fDoorLen = doorSpan * 0.53;
  const rDoorLen = doorSpan * 0.45;
  const fDoorStartZ = hoodEndZ + 0.07;
  const rDoorStartZ = fDoorStartZ + fDoorLen + 0.02;

  const doors: VehicleRig['doors'] = {
    fl: makeDoor('fl', [-halfW + 0.06, doorMidY, fDoorStartZ], -1.05, [0.12, doorH, fDoorLen], [0, 0, fDoorLen * 0.5], [-0.08, doorH * 0.28, fDoorLen * 0.78], true),
    fr: makeDoor('fr', [halfW - 0.06, doorMidY, fDoorStartZ], 1.05, [0.12, doorH, fDoorLen], [0, 0, fDoorLen * 0.5], [0.08, doorH * 0.28, fDoorLen * 0.78], true),
    rl: makeDoor('rl', [-halfW + 0.06, doorMidY, rDoorStartZ], -0.95, [0.12, doorH, rDoorLen], [0, 0, rDoorLen * 0.5], [-0.08, doorH * 0.28, rDoorLen * 0.78], true),
    rr: makeDoor('rr', [halfW - 0.06, doorMidY, rDoorStartZ], 0.95, [0.12, doorH, rDoorLen], [0, 0, rDoorLen * 0.5], [0.08, doorH * 0.28, rDoorLen * 0.78], true),
    hood: makeDoor('hood', [0, beltY - 0.03, hoodEndZ], -0.82, [spec.width * 0.88, 0.1, hoodEndZ + halfL - 0.06], [0, 0, -(hoodEndZ + halfL - 0.06) * 0.5], [0, hoodFrontY - beltY + 0.02, -(hoodEndZ + halfL - 0.14)], false),
    tailgate: makeDoor(
      'tailgate',
      isThar ? [halfW * 0.78, beltY - 0.05, halfL - 0.1] : [0, roofY - 0.1, cabinBackZ - 0.06],
      isThar ? 1.25 : 1.05,
      isThar ? [spec.width * 0.8, doorH + 0.08, 0.12] : [spec.width * 0.84, roofY - gc - 0.36, 0.12],
      isThar ? [-spec.width * 0.4, -0.02, 0.04] : [0, -(roofY - gc - 0.36) * 0.5, 0.07],
      isThar ? [-spec.width * 0.7, 0.04, 0.14] : [0, -(roofY - gc - 0.58), 0.15],
      false,
      isThar,
    ),
  };

  // Sculpted Rear Windshield, Chrome Appliqué & Wiper on Tailgate
  if (!isThar) {
    const tgPivot = doors.tailgate.pivot;
    const tgH = roofY - gc - 0.36;
    const rearGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(spec.width * 0.72, (roofY - beltY) * 0.68),
      glassMaterial,
    );
    rearGlass.position.set(0, -tgH * 0.24, 0.135);
    rearGlass.userData.doorId = 'tailgate';
    tgPivot.add(rearGlass);
    interactables.push(rearGlass);

    const chromeBar = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.56, 0.052, 0.03), chromeMat);
    chromeBar.position.set(0, -tgH * 0.54, 0.14);
    tgPivot.add(chromeBar);

    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.022, 0.024), claddingMat);
    wiper.position.set(0.14, -tgH * 0.38, 0.148);
    wiper.rotation.z = 0.08;
    tgPivot.add(wiper);
  }

  // Wheels flush with ground (y = wheelRadius)
  const spokeStyle = isThar ? 'offroad' : isCreta ? 'city' : 'suv';
  const fl = createWheelAssembly(wr, spec.wheelWidth, textures, spokeStyle, true);
  fl.steer.position.set(-spec.trackWidth * 0.5, wheelY, -wbHalf);
  root.add(fl.steer);

  const fr = createWheelAssembly(wr, spec.wheelWidth, textures, spokeStyle, false);
  fr.steer.position.set(spec.trackWidth * 0.5, wheelY, -wbHalf);
  root.add(fr.steer);

  const rl = createWheelAssembly(wr, spec.wheelWidth, textures, spokeStyle, true);
  rl.steer.position.set(-spec.trackWidth * 0.5, wheelY, wbHalf);
  root.add(rl.steer);

  const rr = createWheelAssembly(wr, spec.wheelWidth, textures, spokeStyle, false);
  rr.steer.position.set(spec.trackWidth * 0.5, wheelY, wbHalf);
  root.add(rr.steer);

  // Volumetric additive GLSL Headlight Beams
  const beamGeo = new THREE.ConeGeometry(2.6, 15.0, 20, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  beamGeo.translate(0, 0, -7.5);
  const headlightBeams: THREE.Mesh[] = [];
  [-1, 1].forEach((side) => {
    const beamMat = createVolumetricBeamMaterial();
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(side * hlX, hlY, -halfL);
    beam.rotation.x = -0.06;
    beam.renderOrder = 6;
    bodyGroup.add(beam);
    headlightBeams.push(beam);
  });

  // Real SpotLight for night driving (GPU only)
  let headlightSpot: THREE.SpotLight | null = null;
  if (!isSoftwareGl) {
    headlightSpot = new THREE.SpotLight(0xfff1d0, 0, 58, Math.PI / 4.2, 0.58, 1.35);
    headlightSpot.position.set(0, hlY + 0.15, -halfL + 0.1);
    headlightSpot.target.position.set(0, 0.1, -halfL - 22);
    bodyGroup.add(headlightSpot);
    bodyGroup.add(headlightSpot.target);
  }

  return {
    root,
    bodyGroup,
    paintMaterial,
    glassMaterial,
    steeringWheel,
    wheels: { fl, fr, rl, rr },
    doors,
    interactables,
    headlightMat,
    drlMat,
    fogMat,
    brakeMat,
    reverseMat,
    leftIndMat,
    rightIndMat,
    headlightBeams,
    headlightSpot,
    clusterCanvas,
    clusterCtx,
    clusterTex,
    dispose: () => {
      plateTex.dispose();
      infoTex.dispose();
      clusterTex.dispose();
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material.dispose();
        }
      });
    },
  };
}

const DOOR_IDS: DoorId[] = ['fl', 'fr', 'rl', 'rr', 'hood', 'tailgate'];

export function updateVehicleVisuals(
  rig: VehicleRig,
  params: {
    doors: DoorState;
    hoveredDoor: DoorId | null;
    steerAngle: number;
    wheelSpin: number;
    bodyRoll: number;
    bodyPitch: number;
    suspHeave: number;
    headlightMode: HeadlightMode;
    isNight: boolean;
    brakeOn: boolean;
    reverseOn: boolean;
    leftBlink: boolean;
    rightBlink: boolean;
    speedKmh: number;
    rpmRatio: number;
    gearLabel: string;
    engineOn: boolean;
    dt: number;
    updateCluster?: boolean;
  },
): void {
  const { dt } = params;

  rig.bodyGroup.position.y = params.suspHeave;
  rig.bodyGroup.rotation.z = params.bodyRoll;
  rig.bodyGroup.rotation.x = params.bodyPitch;

  rig.wheels.fl.steer.rotation.y = params.steerAngle;
  rig.wheels.fr.steer.rotation.y = params.steerAngle;
  rig.wheels.fl.spin.rotation.x = -params.wheelSpin;
  rig.wheels.fr.spin.rotation.x = -params.wheelSpin;
  rig.wheels.rl.spin.rotation.x = -params.wheelSpin;
  rig.wheels.rr.spin.rotation.x = -params.wheelSpin;

  rig.steeringWheel.rotation.z = params.steerAngle * 2.8;

  for (let i = 0; i < DOOR_IDS.length; i++) {
    const id = DOOR_IDS[i];
    const d = rig.doors[id];
    const target = params.doors[id] ? d.openAngle : 0;
    d.currentAngle += (target - d.currentAngle) * Math.min(1, dt * 8.5);
    if (id === 'hood' || (id === 'tailgate' && d.openAngle === 1.05)) {
      d.pivot.rotation.x = -d.currentAngle;
    } else {
      d.pivot.rotation.y = d.currentAngle;
    }
    const hoverTarget = params.hoveredDoor === id ? 2.4 : 0.0;
    d.handleMat.emissiveIntensity += (hoverTarget - d.handleMat.emissiveIntensity) * Math.min(1, dt * 12);
  }

  const hl = params.headlightMode;
  rig.drlMat.emissiveIntensity = hl >= 1 ? 2.8 : 0.1;
  rig.headlightMat.emissiveIntensity = hl === 3 ? 5.2 : hl === 2 ? 3.2 : 0.15;
  rig.fogMat.emissiveIntensity = hl === 3 ? 3.5 : 0.0;
  rig.brakeMat.emissiveIntensity = params.brakeOn ? 4.2 : hl >= 1 ? 1.1 : 0.15;
  rig.reverseMat.emissiveIntensity = params.reverseOn ? 3.4 : 0.0;
  rig.leftIndMat.emissiveIntensity = params.leftBlink ? 4.2 : 0.0;
  rig.rightIndMat.emissiveIntensity = params.rightBlink ? 4.2 : 0.0;

  const beamStrength = hl === 3 ? (params.isNight ? 0.34 : 0.16) : hl === 2 ? (params.isNight ? 0.22 : 0.09) : 0;
  rig.headlightBeams.forEach((b) => {
    const mat = b.material as THREE.ShaderMaterial;
    mat.uniforms.uIntensity.value = beamStrength;
    b.visible = beamStrength > 0.005;
  });

  if (rig.headlightSpot) {
    rig.headlightSpot.intensity = hl === 3 ? 65 : hl === 2 ? 36 : 0;
    rig.headlightSpot.distance = hl === 3 ? 72 : 48;
  }

  if (params.updateCluster !== false) {
    drawCockpitCluster(
      rig.clusterCtx,
      params.speedKmh,
      params.rpmRatio,
      params.gearLabel,
      params.leftBlink,
      params.rightBlink,
      hl === 3,
      params.engineOn,
    );
    rig.clusterTex.needsUpdate = true;
  }
}

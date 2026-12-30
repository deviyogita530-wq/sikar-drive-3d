import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BAGIYA_HOTEL_POS,
  CITY_BUILDINGS,
  getGroundHeightAt,
  HIGHWAY_SIGNS,
  HOME_VILLAGE_NAME,
  HOME_VILLAGE_POS,
  KATRATHAL_POS,
  KUDAN_POS,
  PETROL_PUMPS,
  PIPRALI_CIRCLE_POS,
  PIPRALI_INNER_RADIUS,
  PIPRALI_OUTER_RADIUS,
  RAILWAY_HALF_SPAN,
  RAILWAY_Z,
  ROAD_SEGMENTS,
  ROUNDABOUT_INNER_RADIUS,
  ROUNDABOUT_OUTER_RADIUS,
  SABZI_MANDI_POS,
  SPEED_BREAKERS,
  UNIVERSITY_GATE_POS,
  UNIVERSITY_MAIN_POS,
  type BuildingDef,
} from '../sim/mapData';
import type { TimeOfDay } from '../types';
import {
  createClockFaceTexture,
  createHighwaySignTexture,
  createHoardingTexture,
  type ProceduralTextureSet,
} from './textures';

interface BatchBucket {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  geos: THREE.BufferGeometry[];
}

class StaticBatcher {
  private buckets = new Map<string, BatchBucket>();

  add(
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    matrix: THREE.Matrix4,
    castShadow = false,
    receiveShadow = false,
    disposeSource = false,
  ): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    // Normalize attribute set so mergeGeometries never fails across primitives
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    g.applyMatrix4(matrix);
    if (disposeSource) geo.dispose();

    const key = `${material.uuid}|${castShadow ? 1 : 0}|${receiveShadow ? 1 : 0}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { material, castShadow, receiveShadow, geos: [] };
      this.buckets.set(key, bucket);
    }
    bucket.geos.push(g);
  }

  flush(
    parent: THREE.Object3D,
    disposable: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[],
  ): void {
    this.buckets.forEach((bucket) => {
      if (bucket.geos.length === 0) return;
      if (bucket.geos.length === 1) {
        const mesh = new THREE.Mesh(bucket.geos[0], bucket.material);
        mesh.castShadow = bucket.castShadow;
        mesh.receiveShadow = bucket.receiveShadow;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        parent.add(mesh);
        disposable.push(bucket.geos[0]);
        return;
      }
      const merged = mergeGeometries(bucket.geos, false);
      if (merged) {
        bucket.geos.forEach((g) => g.dispose());
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, bucket.material);
        mesh.castShadow = bucket.castShadow;
        mesh.receiveShadow = bucket.receiveShadow;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        parent.add(mesh);
        disposable.push(merged);
      } else {
        bucket.geos.forEach((g) => {
          const mesh = new THREE.Mesh(g, bucket.material);
          mesh.castShadow = bucket.castShadow;
          mesh.receiveShadow = bucket.receiveShadow;
          mesh.matrixAutoUpdate = false;
          mesh.updateMatrix();
          parent.add(mesh);
          disposable.push(g);
        });
      }
    });
    this.buckets.clear();
  }
}

function freezeStaticTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  });
}

export interface AiCarInstance {
  mesh: THREE.Group;
  mode: 'roundabout' | 'nh52' | 'piprali' | 'katrathal';
  phase: number;
  speed: number;
  laneOffset: number;
}

export interface WorldHandles {
  skyMesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  starsPoints: THREE.Points;
  streetLampBulbsMat: THREE.MeshStandardMaterial;
  aiCars: AiCarInstance[];
  dustPoints: THREE.Points;
  getSunDirection: (tod: TimeOfDay, out?: THREE.Vector3) => THREE.Vector3;
  getTrainPosition: () => { x: number; z: number; hornActive: boolean };
  bakeSkyEnv: (pmrem: THREE.PMREMGenerator, tod: TimeOfDay) => THREE.Texture;
  updateParticles: (
    dt: number,
    carX: number,
    carY: number,
    carZ: number,
    carYaw: number,
    speedMs: number,
    driftFactor: number,
    onLoose: boolean,
    engineOn: boolean,
    timeOfDay: TimeOfDay,
  ) => void;
  updateTraffic: (dt: number) => void;
  updateSky: (timeOfDay: TimeOfDay, elapsed: number) => void;
  updateCulling: (carX: number, carZ: number) => void;
  dispose: () => void;
}

interface SkyPalette {
  zenithColor: number;
  horizonColor: number;
  skySunColor: number;
  sunDiscIntensity: number;
  glowStrength: number;
  elevationDeg: number;
  azimuthDeg: number;
  cloudCoverage: number;
  cloudDensity: number;
  sunColor: number;
  sunIntensity: number;
  ambientIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fogColor: number;
  fogDensity: number;
  envGroundColor: number;
  exposure: number;
  stars: number;
}

export const SKY_PALETTES: Record<TimeOfDay, SkyPalette> = {
  morning: {
    zenithColor: 0x2e64a3,
    horizonColor: 0xefd5b6,
    skySunColor: 0xffebd1,
    sunDiscIntensity: 2.8,
    glowStrength: 0.72,
    elevationDeg: 22,
    azimuthDeg: 118,
    cloudCoverage: 0.28,
    cloudDensity: 0.34,
    sunColor: 0xffe6c4,
    sunIntensity: 2.9,
    ambientIntensity: 0.09,
    hemiSky: 0xaed0f5,
    hemiGround: 0x9b7956,
    hemiIntensity: 0.42,
    fogColor: 0xe6cfb6,
    fogDensity: 0.0017,
    envGroundColor: 0x8b6f4e,
    exposure: 1.08,
    stars: 0.0,
  },
  noon: {
    zenithColor: 0x1e5aa8,
    horizonColor: 0xcfe0f0,
    skySunColor: 0xfff8e8,
    sunDiscIntensity: 3.2,
    glowStrength: 0.52,
    elevationDeg: 58,
    azimuthDeg: 145,
    cloudCoverage: 0.22,
    cloudDensity: 0.3,
    sunColor: 0xfff6e6,
    sunIntensity: 3.4,
    ambientIntensity: 0.08,
    hemiSky: 0xc2dfff,
    hemiGround: 0xad8f6a,
    hemiIntensity: 0.48,
    fogColor: 0xd3dde8,
    fogDensity: 0.0013,
    envGroundColor: 0xa18868,
    exposure: 1.0,
    stars: 0.0,
  },
  golden: {
    // Clean, lighter natural Rajasthan golden-hour sunlight (no heavy muddy orange wash)
    zenithColor: 0x2b5f9e,
    horizonColor: 0xe8cca8,
    skySunColor: 0xffe1b0,
    sunDiscIntensity: 3.0,
    glowStrength: 0.85,
    elevationDeg: 18,
    azimuthDeg: -112,
    cloudCoverage: 0.18,
    cloudDensity: 0.26,
    sunColor: 0xffd9a6,
    sunIntensity: 2.9,
    ambientIntensity: 0.16,
    hemiSky: 0xaed0f5,
    hemiGround: 0xb08a62,
    hemiIntensity: 0.45,
    fogColor: 0xd8c3a8,
    fogDensity: 0.0011,
    envGroundColor: 0x8d6c4c,
    exposure: 1.06,
    stars: 0.0,
  },
  night: {
    zenithColor: 0x050a18,
    horizonColor: 0x162442,
    skySunColor: 0x9abbf0,
    sunDiscIntensity: 0.0,
    glowStrength: 0.28,
    elevationDeg: -6,
    azimuthDeg: 132,
    cloudCoverage: 0.12,
    cloudDensity: 0.18,
    sunColor: 0x7ea6e8,
    sunIntensity: 0.45,
    ambientIntensity: 0.06,
    hemiSky: 0x243b66,
    hemiGround: 0x241911,
    hemiIntensity: 0.24,
    fogColor: 0x0d1528,
    fogDensity: 0.0025,
    envGroundColor: 0x18130e,
    exposure: 1.25,
    stars: 1.0,
  },
};

function computeSunDir(tod: TimeOfDay, out = new THREE.Vector3()): THREE.Vector3 {
  const p = SKY_PALETTES[tod];
  const phi = THREE.MathUtils.degToRad(90 - p.elevationDeg);
  const theta = THREE.MathUtils.degToRad(p.azimuthDeg);
  return out.setFromSphericalCoords(1, phi, theta).normalize();
}

function createAtmosphericSky(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const geo = new THREE.SphereGeometry(1, 32, 20);
  const mat = new THREE.ShaderMaterial({
    name: 'RajasthanSkyShader',
    side: THREE.BackSide,
    depthWrite: false,
    depthFunc: THREE.LessEqualDepth,
    fog: false,
    uniforms: {
      uZenithColor: { value: new THREE.Color(SKY_PALETTES.golden.zenithColor) },
      uHorizonColor: { value: new THREE.Color(SKY_PALETTES.golden.horizonColor) },
      uSunColor: { value: new THREE.Color(SKY_PALETTES.golden.skySunColor) },
      uGroundColor: { value: new THREE.Color(SKY_PALETTES.golden.envGroundColor) },
      uSunDir: { value: computeSunDir('golden') },
      uGlowStrength: { value: SKY_PALETTES.golden.glowStrength },
      uSunDiscIntensity: { value: SKY_PALETTES.golden.sunDiscIntensity },
      uCloudCoverage: { value: SKY_PALETTES.golden.cloudCoverage },
      uCloudDensity: { value: SKY_PALETTES.golden.cloudDensity },
      uShowSunDisc: { value: 1.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = position;
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = vec4(clip.xy, clip.w * 0.99999, clip.w);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunDir;
      uniform float uGlowStrength;
      uniform float uSunDiscIntensity;
      uniform float uCloudCoverage;
      uniform float uCloudDensity;
      uniform float uShowSunDisc;
      uniform float uTime;

      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float val = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 3; i++) {
          val += amp * vnoise(p);
          p = p * 2.07 + vec2(1.7, 9.2);
          amp *= 0.5;
        }
        return val;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        vec3 sunDir = normalize(uSunDir);
        float elev = max(dir.y, 0.0);

        // Smooth Rayleigh-style zenith-to-horizon gradient with warm horizon haze band
        float skyT = pow(elev, 0.52);
        vec3 col = mix(uHorizonColor, uZenithColor, skyT);
        float hazeBand = exp(-elev * 9.0);
        col = mix(col, uHorizonColor * 1.08, hazeBand * 0.48);

        // Mie forward scattering halo around sun direction
        float cosTheta = max(dot(dir, sunDir), 0.0);
        float wideGlow = pow(cosTheta, 5.0) * 0.42 * uGlowStrength;
        float tightGlow = pow(cosTheta, 48.0) * 0.95 * uGlowStrength;
        col += uSunColor * (wideGlow + tightGlow) * smoothstep(-0.08, 0.14, dir.y);

        // Crisp solar disc (disabled during PMREM baking to keep car paint reflections clean)
        float disc = smoothstep(0.9989, 0.9995, dot(dir, sunDir)) * smoothstep(-0.01, 0.03, dir.y);
        col += uSunColor * disc * uSunDiscIntensity * uShowSunDisc;

        // Lightweight procedural wispy desert clouds (zero extra textures or render targets)
        if (dir.y > 0.025 && uCloudCoverage > 0.01) {
          vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.35 + vec2(uTime * 0.008, uTime * 0.003);
          float n = fbm(cloudUv);
          float threshold = 1.0 - uCloudCoverage - 0.18;
          float mask = smoothstep(threshold, threshold + 0.28, n);
          mask *= smoothstep(0.025, 0.22, dir.y);
          vec3 cloudTint = mix(uHorizonColor, vec3(1.0), 0.55) + uSunColor * pow(cosTheta, 6.0) * 0.35;
          col = mix(col, cloudTint, mask * uCloudDensity * 0.85);
        }

        // Warm Rajasthan ground bounce below horizon (smooth reflections on lower car panels)
        if (dir.y < 0.0) {
          float gT = smoothstep(0.0, -0.35, dir.y);
          col = mix(uHorizonColor * 0.92, uGroundColor, gT);
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

function applySkyUniforms(
  sky: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>,
  tod: TimeOfDay,
  elapsed: number,
  showSunDisc = true,
): void {
  const p = SKY_PALETTES[tod];
  const u = sky.material.uniforms;
  (u['uZenithColor'].value as THREE.Color).setHex(p.zenithColor);
  (u['uHorizonColor'].value as THREE.Color).setHex(p.horizonColor);
  (u['uSunColor'].value as THREE.Color).setHex(p.skySunColor);
  (u['uGroundColor'].value as THREE.Color).setHex(p.envGroundColor);
  u['uGlowStrength'].value = p.glowStrength;
  u['uSunDiscIntensity'].value = p.sunDiscIntensity;
  u['uCloudCoverage'].value = p.cloudCoverage;
  u['uCloudDensity'].value = p.cloudDensity;
  u['uShowSunDisc'].value = showSunDisc ? 1.0 : 0.0;
  u['uTime'].value = elapsed;
  computeSunDir(tod, u['uSunDir'].value as THREE.Vector3);
}

function createStarfield(): THREE.Points {
  const count = 900;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(Math.max(0.08, v)); // Upper hemisphere only
    const r = 1600;
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi);
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xe6f0ff,
    size: 4.5,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.renderOrder = -5;
  return pts;
}

function createCurvedTrunkGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.16, 0.34, 3.8, 7, 6);
  geo.translate(0, 1.9, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = y / 3.8;
    const bendX = Math.sin(t * Math.PI * 1.1) * 0.28 + t * 0.22;
    const bendZ = Math.cos(t * Math.PI * 0.9) * 0.14 - 0.14;
    pos.setX(i, pos.getX(i) + bendX);
    pos.setZ(i, pos.getZ(i) + bendZ);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildGhantaGhar(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();
  const sMap = textures.sandstoneMap.clone();
  sMap.repeat.set(2, 2);
  sMap.needsUpdate = true;
  const sNorm = textures.sandstoneNormal.clone();
  sNorm.repeat.set(2, 2);
  sNorm.needsUpdate = true;
  const sRough = textures.sandstoneRough.clone();
  sRough.repeat.set(2, 2);
  sRough.needsUpdate = true;

  const sandstoneMat = new THREE.MeshStandardMaterial({
    color: 0xf4e3d2,
    map: sMap,
    normalMap: sNorm,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: sRough,
    roughness: 0.9,
    metalness: 0.03,
    envMapIntensity: 0.45,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xeed4af,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.78,
    metalness: 0.05,
  });
  const darkArchMat = new THREE.MeshStandardMaterial({ color: 0x160f0a, roughness: 0.95 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.22, metalness: 0.9 });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x456333, roughness: 0.94 });

  // Outer manicured roundabout curb & lush lawn
  const curb = new THREE.Mesh(
    new THREE.CylinderGeometry(ROUNDABOUT_INNER_RADIUS, ROUNDABOUT_INNER_RADIUS + 0.55, 0.58, 40),
    sandstoneMat,
  );
  curb.position.y = 0.29;
  curb.castShadow = true;
  curb.receiveShadow = true;
  g.add(curb);

  const coping = new THREE.Mesh(
    new THREE.TorusGeometry(ROUNDABOUT_INNER_RADIUS - 0.15, 0.18, 8, 40),
    trimMat,
  );
  coping.rotation.x = Math.PI / 2;
  coping.position.y = 0.58;
  coping.receiveShadow = true;
  g.add(coping);

  const lawn = new THREE.Mesh(
    new THREE.CylinderGeometry(ROUNDABOUT_INNER_RADIUS - 0.85, ROUNDABOUT_INNER_RADIUS - 0.85, 0.14, 36),
    grassMat,
  );
  lawn.position.y = 0.56;
  lawn.receiveShadow = true;
  g.add(lawn);

  // Decorative sandstone ring fence pillars & iron rails
  const railMat = new THREE.MeshStandardMaterial({ color: 0x1e242d, roughness: 0.45, metalness: 0.75 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.38, 0.62), trimMat);
    p.position.set(Math.cos(a) * (ROUNDABOUT_INNER_RADIUS - 0.52), 1.0, Math.sin(a) * (ROUNDABOUT_INNER_RADIUS - 0.52));
    p.castShadow = true;
    p.receiveShadow = true;
    g.add(p);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.76), sandstoneMat);
    cap.position.set(p.position.x, 1.72, p.position.z);
    g.add(cap);
  }
  const fenceRing = new THREE.Mesh(new THREE.TorusGeometry(ROUNDABOUT_INNER_RADIUS - 0.52, 0.06, 6, 48), railMat);
  fenceRing.rotation.x = Math.PI / 2;
  fenceRing.position.y = 1.25;
  g.add(fenceRing);

  // Stepped Rajasthani Plinth
  const plinth1 = new THREE.Mesh(new THREE.BoxGeometry(10.8, 2.0, 10.8), sandstoneMat);
  plinth1.position.y = 1.5;
  plinth1.castShadow = true;
  plinth1.receiveShadow = true;
  g.add(plinth1);

  const plinthTrim = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.34, 11.4), trimMat);
  plinthTrim.position.y = 2.6;
  plinthTrim.castShadow = true;
  plinthTrim.receiveShadow = true;
  g.add(plinthTrim);

  const plinth2 = new THREE.Mesh(new THREE.BoxGeometry(8.2, 6.2, 8.2), sandstoneMat);
  plinth2.position.y = 5.75;
  plinth2.castShadow = true;
  plinth2.receiveShadow = true;
  g.add(plinth2);

  // 4 Deep recessed arched doorways with projecting sandstone surrounds
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const grp = new THREE.Group();
    const archDark = new THREE.Mesh(new THREE.BoxGeometry(3.0, 4.4, 0.55), darkArchMat);
    archDark.position.set(0, 4.85, 3.92);
    grp.add(archDark);

    // Side pillars
    [-1.65, 1.65].forEach((px) => {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.8, 0.65), trimMat);
      pil.position.set(px, 4.85, 4.18);
      pil.castShadow = true;
      grp.add(pil);
    });
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.45, 0.72), trimMat);
    lintel.position.set(0, 7.25, 4.22);
    lintel.castShadow = true;
    grp.add(lintel);

    grp.rotation.y = a;
    g.add(grp);
  }

  // Ornate Cornice (Chhajja) 1
  const cornice1 = new THREE.Mesh(new THREE.BoxGeometry(9.9, 0.52, 9.9), trimMat);
  cornice1.position.y = 9.05;
  cornice1.castShadow = true;
  cornice1.receiveShadow = true;
  g.add(cornice1);

  // Mid tower shaft with corner pilasters & recessed blind windows
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(6.4, 9.2, 6.4), sandstoneMat);
  shaft.position.y = 13.9;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  g.add(shaft);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const winGrp = new THREE.Group();
    const niche = new THREE.Mesh(new THREE.BoxGeometry(1.8, 4.2, 0.3), darkArchMat);
    niche.position.set(0, 14.0, 3.12);
    winGrp.add(niche);
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.32, 0.5), trimMat);
    frameTop.position.set(0, 16.25, 3.24);
    frameTop.castShadow = true;
    winGrp.add(frameTop);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.28, 0.5), trimMat);
    sill.position.set(0, 11.8, 3.24);
    winGrp.add(sill);
    winGrp.rotation.y = a;
    g.add(winGrp);
  }

  // Upper clock chamber
  const cornice2 = new THREE.Mesh(new THREE.BoxGeometry(8.1, 0.56, 8.1), trimMat);
  cornice2.position.y = 18.7;
  cornice2.castShadow = true;
  g.add(cornice2);

  const clockBox = new THREE.Mesh(new THREE.BoxGeometry(5.6, 5.4, 5.6), sandstoneMat);
  clockBox.position.y = 21.6;
  clockBox.castShadow = true;
  clockBox.receiveShadow = true;
  g.add(clockBox);

  // 4 Glowing Clock Faces with bronze bezel rings
  const clockTex = createClockFaceTexture();
  const clockMat = new THREE.MeshStandardMaterial({
    map: clockTex,
    emissive: 0xffe4b5,
    emissiveMap: clockTex,
    emissiveIntensity: 0.72,
    roughness: 0.35,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const face = new THREE.Mesh(new THREE.CircleGeometry(1.75, 28), clockMat);
    face.position.set(Math.sin(a) * 2.86, 21.65, Math.cos(a) * 2.86);
    face.rotation.y = a;
    g.add(face);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(1.82, 0.14, 8, 28), goldMat);
    bezel.position.set(Math.sin(a) * 2.86, 21.65, Math.cos(a) * 2.86);
    bezel.rotation.y = a;
    g.add(bezel);
  }

  // Top Chhatri (Rajasthani sandstone dome)
  const cornice3 = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.52, 7.0), trimMat);
  cornice3.position.y = 24.5;
  cornice3.castShadow = true;
  g.add(cornice3);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 3.1, 12), trimMat);
    col.position.set(Math.cos(a) * 2.45, 26.2, Math.sin(a) * 2.45);
    col.castShadow = true;
    g.add(col);
  }

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2.35, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
    sandstoneMat,
  );
  dome.position.y = 27.3;
  dome.castShadow = true;
  g.add(dome);

  // Corner mini chhatris
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const miniDome = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), trimMat);
    miniDome.position.set(Math.cos(a) * 3.1, 25.0, Math.sin(a) * 3.1);
    miniDome.castShadow = true;
    g.add(miniDome);
  }

  // Golden kalash finial
  const finial = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.3, 10), goldMat);
  finial.position.y = 30.35;
  g.add(finial);

  return g;
}

interface SharedBuildingAssets {
  darkInteriorMat: THREE.MeshStandardMaterial;
  windowGlassMat: THREE.MeshPhysicalMaterial;
  concreteTrimMat: THREE.MeshStandardMaterial;
  railIronMat: THREE.MeshStandardMaterial;
  shutterMat: THREE.MeshStandardMaterial;
  roofMat: THREE.MeshStandardMaterial;
  tankBlackMat: THREE.MeshStandardMaterial;
  tankBlueMat: THREE.MeshStandardMaterial;
  acUnitMat: THREE.MeshStandardMaterial;
  hoardingLegMat: THREE.MeshStandardMaterial;
  awningMats: THREE.MeshStandardMaterial[];
  signStripMats: THREE.MeshStandardMaterial[];
}

function buildRealisticBuilding(
  b: BuildingDef,
  textures: ProceduralTextureSet,
  shared: SharedBuildingAssets,
  batcher: StaticBatcher,
  maxAnisotropy: number,
  disposable: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[],
): THREE.Group {
  const bg = new THREE.Group();
  const isHaveli = b.style === 'haveli';
  const isCoaching = b.style === 'coaching';
  const isApartment = b.style === 'apartment';

  // Reusable scratch math objects for world-space static batching
  const yAxis = new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3(1, 0, 0);
  const bPos = new THREE.Vector3(b.x, 0, b.z);
  const bQuat = new THREE.Quaternion().setFromAxisAngle(yAxis, b.rotationY ?? 0);
  const bScale = new THREE.Vector3(1, 1, 1);
  const bMat = new THREE.Matrix4().compose(bPos, bQuat, bScale);
  const localMat = new THREE.Matrix4();
  const faceMat = new THREE.Matrix4();
  const faceRotMat = new THREE.Matrix4();
  const partMat = new THREE.Matrix4();
  const partQuat = new THREE.Quaternion();
  const partPos = new THREE.Vector3();
  const identQuat = new THREE.Quaternion();

  const addLocalPart = (
    parentMat: THREE.Matrix4,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    castShadow = false,
    receiveShadow = false,
    rx = 0,
  ) => {
    partPos.set(x, y, z);
    if (rx !== 0) {
      partQuat.setFromAxisAngle(xAxis, rx);
      localMat.compose(partPos, partQuat, bScale);
    } else {
      localMat.compose(partPos, identQuat, bScale);
    }
    partMat.multiplyMatrices(parentMat, localMat);
    batcher.add(geo, mat, partMat, castShadow, receiveShadow, true);
  };

  // Weathered 512px wall material with normal + roughness + bottom-edge dirt AO
  const wallMat = isHaveli
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(b.color).lerp(new THREE.Color(0xffffff), 0.35),
        map: textures.sandstoneMap,
        normalMap: textures.sandstoneNormal,
        normalScale: new THREE.Vector2(0.48, 0.48),
        roughnessMap: textures.sandstoneRough,
        roughness: 0.9,
        metalness: 0.02,
        envMapIntensity: 0.42,
      })
    : new THREE.MeshStandardMaterial({
        color: new THREE.Color(b.color),
        map: textures.plasterMap,
        normalMap: textures.plasterNormal,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughnessMap: textures.plasterRough,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.42,
      });

  const accentMat = new THREE.MeshStandardMaterial({
    color: b.accentColor,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.72,
    metalness: 0.05,
  });
  disposable.push(wallMat, accentMat);

  // Raised concrete foundation plinth (batched globally; no shadow-cast needed on 0.34m slab)
  addLocalPart(bMat, new THREE.BoxGeometry(b.w + 0.55, 0.34, b.d + 0.55), shared.concreteTrimMat, 0, 0.17, 0, false, true);

  // Main structural volume (6-material array; casts the crisp primary building shadow)
  const mainGeo = new THREE.BoxGeometry(b.w, b.h, b.d);
  const mainMesh = new THREE.Mesh(mainGeo, [
    wallMat,
    wallMat,
    shared.roofMat,
    shared.roofMat,
    wallMat,
    wallMat,
  ]);
  mainMesh.position.y = b.h * 0.5;
  mainMesh.castShadow = true;
  mainMesh.receiveShadow = true;
  bg.add(mainMesh);
  disposable.push(mainGeo);

  // Floor count & vertical cadence
  const groundFloorH = Math.min(4.2, Math.max(3.4, b.h * 0.28));
  const upperH = Math.max(0, b.h - groundFloorH);
  const floors = Math.max(1, Math.round(b.h / 3.8));
  const upperFloors = Math.max(0, floors - 1);
  const upperStep = upperFloors > 0 ? upperH / upperFloors : 3.6;

  // Concrete horizontal floor-band cornices protruding around building
  const corniceBandCount = Math.min(upperFloors + 1, 7);
  for (let fl = 0; fl < corniceBandCount; fl++) {
    const cy = fl === 0 ? groundFloorH : groundFloorH + fl * upperStep;
    if (cy >= b.h - 0.5) continue;
    addLocalPart(
      bMat,
      new THREE.BoxGeometry(b.w + 0.62, 0.26, b.d + 0.62),
      fl === 0 ? accentMat : shared.concreteTrimMat,
      0,
      cy,
      0,
      false,
      true,
    );
  }

  // Helper to populate architectural faces (Front +Z, Back -Z, Left -X, Right +X)
  const populateFace = (
    faceWidth: number,
    localZ: number,
    rotY: number,
    isPrimaryStreetFace: boolean,
  ) => {
    faceRotMat.makeRotationY(rotY);
    faceMat.multiplyMatrices(bMat, faceRotMat);

    // 1. Ground-floor Indian metal shop shutters + awnings + glowing signboard strip
    const bayWidth = 3.2;
    const bayCount = Math.max(1, Math.min(6, Math.floor((faceWidth - 1.2) / bayWidth)));
    const baySpan = faceWidth / bayCount;
    for (let i = 0; i < bayCount; i++) {
      const bx = -faceWidth * 0.5 + baySpan * (i + 0.5);
      const sw = Math.min(2.6, baySpan * 0.72);
      const sh = Math.min(2.8, groundFloorH - 0.65);

      addLocalPart(faceMat, new THREE.BoxGeometry(sw, sh, 0.14), shared.shutterMat, bx, sh * 0.5 + 0.26, localZ + 0.04, false, true);

      if (isPrimaryStreetFace || i % 2 === 0) {
        const awningMat = shared.awningMats[(i + Math.abs(Math.round(b.x))) % shared.awningMats.length];
        addLocalPart(faceMat, new THREE.BoxGeometry(sw + 0.35, 0.08, 0.95), awningMat, bx, sh + 0.42, localZ + 0.46, false, true, 0.24);
      }
    }

    // Glowing ground-floor shop signboard strip along fascia
    if (isPrimaryStreetFace && faceWidth >= 8) {
      const stripMat = shared.signStripMats[Math.abs(Math.round(b.z + b.x)) % shared.signStripMats.length];
      addLocalPart(faceMat, new THREE.BoxGeometry(faceWidth - 1.4, 0.56, 0.18), stripMat, 0, groundFloorH + 0.22, localZ + 0.24, false, false);
    }

    // 2. Upper-floor recessed dark interiors behind reflective glass panes + mullions + sills
    const maxCols = Math.max(1, Math.min(6, Math.floor((faceWidth - 1.8) / 2.9)));
    const colSpan = faceWidth / maxCols;
    const renderUpperFloors = Math.min(upperFloors, 5);
    for (let fl = 0; fl < renderUpperFloors; fl++) {
      const wy = groundFloorH + (fl + 0.52) * upperStep;
      if (wy + 0.9 > b.h) continue;

      const addBalcony = (isCoaching || isApartment || isHaveli) && isPrimaryStreetFace && fl % 2 === 0 && faceWidth >= 10;

      for (let c = 0; c < maxCols; c++) {
        const wx = -faceWidth * 0.5 + colSpan * (c + 0.5);
        const ww = Math.min(1.85, colSpan * 0.58);
        const wh = Math.min(1.9, upperStep * 0.56);

        // Recessed dark interior room depth backing
        addLocalPart(faceMat, new THREE.BoxGeometry(ww + 0.06, wh + 0.06, 0.1), shared.darkInteriorMat, wx, wy, localZ + 0.02);
        // Reflective physical glass pane in front of dark interior
        addLocalPart(faceMat, new THREE.PlaneGeometry(ww, wh), shared.windowGlassMat, wx, wy, localZ + 0.09);
        // Window vertical mullion bar + projecting concrete sill & lintel
        addLocalPart(faceMat, new THREE.BoxGeometry(0.08, wh, 0.12), shared.concreteTrimMat, wx, wy, localZ + 0.1);
        addLocalPart(faceMat, new THREE.BoxGeometry(ww + 0.34, 0.14, 0.34), shared.concreteTrimMat, wx, wy - wh * 0.5 - 0.07, localZ + 0.16);
        addLocalPart(
          faceMat,
          new THREE.BoxGeometry(ww + 0.42, 0.18, isHaveli ? 0.56 : 0.38),
          isHaveli ? accentMat : shared.concreteTrimMat,
          wx,
          wy + wh * 0.5 + 0.09,
          localZ + (isHaveli ? 0.28 : 0.18),
        );
      }

      // 3D protruding balcony with iron railing bars
      if (addBalcony) {
        const balW = faceWidth - 2.0;
        const balY = groundFloorH + fl * upperStep + 0.14;
        const balDepth = 1.05;
        addLocalPart(faceMat, new THREE.BoxGeometry(balW, 0.22, balDepth), shared.concreteTrimMat, 0, balY, localZ + balDepth * 0.5, false, true);
        addLocalPart(faceMat, new THREE.BoxGeometry(balW, 0.07, 0.07), shared.railIronMat, 0, balY + 0.96, localZ + balDepth - 0.06);

        [-balW * 0.5, balW * 0.5].forEach((ex) => {
          addLocalPart(faceMat, new THREE.BoxGeometry(0.07, 0.07, balDepth), shared.railIronMat, ex, balY + 0.96, localZ + balDepth * 0.5);
        });

        const postCount = Math.max(4, Math.min(12, Math.floor(balW / 1.15)));
        for (let p = 0; p <= postCount; p++) {
          const px = -balW * 0.5 + (p / postCount) * balW;
          addLocalPart(faceMat, new THREE.BoxGeometry(0.055, 0.9, 0.055), shared.railIronMat, px, balY + 0.48, localZ + balDepth - 0.06);
        }
      }
    }
  };

  // Orient street faces toward Sikar roads / Kalyan Circle
  const faceXPrimary = Math.abs(b.x) < 42;
  populateFace(b.w, b.d * 0.5, 0, !faceXPrimary || b.z > 0);
  populateFace(b.w, b.d * 0.5, Math.PI, !faceXPrimary && b.z < 0);
  populateFace(b.d, b.w * 0.5, Math.PI / 2, faceXPrimary && b.x < 0);
  populateFace(b.d, b.w * 0.5, -Math.PI / 2, faceXPrimary && b.x > 0);

  // Rooftop perimeter parapet walls
  const paraH = 1.05;
  const paraT = 0.34;
  addLocalPart(bMat, new THREE.BoxGeometry(b.w + 0.3, paraH, paraT), accentMat, 0, b.h + paraH * 0.5, b.d * 0.5, false, true);
  addLocalPart(bMat, new THREE.BoxGeometry(b.w + 0.3, paraH, paraT), accentMat, 0, b.h + paraH * 0.5, -b.d * 0.5, false, true);
  addLocalPart(bMat, new THREE.BoxGeometry(paraT, paraH, b.d + 0.3), accentMat, -b.w * 0.5, b.h + paraH * 0.5, 0, false, true);
  addLocalPart(bMat, new THREE.BoxGeometry(paraT, paraH, b.d + 0.3), accentMat, b.w * 0.5, b.h + paraH * 0.5, 0, false, true);

  // Rooftop Indian staircase mumty cabin + Sintex-style water tanks + AC units
  if (b.w >= 10 && b.d >= 10) {
    addLocalPart(bMat, new THREE.BoxGeometry(3.1, 2.5, 3.0), wallMat, -b.w * 0.22, b.h + 1.25, -b.d * 0.2, true, true);

    const tankMat = Math.abs(Math.round(b.x + b.z)) % 2 === 0 ? shared.tankBlackMat : shared.tankBlueMat;
    addLocalPart(bMat, new THREE.CylinderGeometry(0.66, 0.68, 1.38, 12), tankMat, -b.w * 0.22, b.h + 3.18, -b.d * 0.2, false, false);

    if (b.h >= 12) {
      addLocalPart(bMat, new THREE.CylinderGeometry(0.56, 0.58, 1.2, 10), shared.tankBlackMat, b.w * 0.28, b.h + 0.6, b.d * 0.24, false, false);
      addLocalPart(bMat, new THREE.BoxGeometry(1.1, 0.72, 0.55), shared.acUnitMat, b.w * 0.16, b.h + 0.36, -b.d * 0.28, false, false);
    }
  }

  // Colorful Rooftop Coaching Hoardings on Piprali coaching institutes & dhabas
  if (b.hoardingTitle) {
    const hTex = createHoardingTexture(b.hoardingTitle, b.hoardingSub ?? 'SIKAR', b.accentColor, maxAnisotropy);
    const hMat = new THREE.MeshStandardMaterial({
      map: hTex,
      emissive: new THREE.Color(b.accentColor),
      emissiveMap: hTex,
      emissiveIntensity: 0.34,
      roughness: 0.42,
    });
    disposable.push(hTex, hMat);
    const signW = Math.min(b.w, b.d) * 0.94;
    const boardRot = Math.abs(b.x) < 42 ? (b.x < 0 ? Math.PI * 0.18 : -Math.PI * 0.18) : 0;
    const boardLocal = new THREE.Matrix4().compose(
      new THREE.Vector3(0, b.h + 0.2, 0),
      new THREE.Quaternion().setFromAxisAngle(yAxis, boardRot),
      bScale,
    );
    const boardMat = new THREE.Matrix4().multiplyMatrices(bMat, boardLocal);
    addLocalPart(boardMat, new THREE.BoxGeometry(signW, 3.8, 0.34), hMat, 0, 3.1, 0, true, false);
    [-signW * 0.36, signW * 0.36].forEach((lx) => {
      addLocalPart(boardMat, new THREE.CylinderGeometry(0.11, 0.13, 2.2, 6), shared.hoardingLegMat, lx, 1.0, 0, false, false);
    });
  }

  bg.position.set(b.x, 0, b.z);
  if (b.rotationY) bg.rotation.y = b.rotationY;
  freezeStaticTree(bg);
  return bg;
}

function buildCompactAiCar(color: number, textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.22,
    metalness: 0.62,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.35,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.82 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x101c2d,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
    envMapIntensity: 1.65,
  });
  const hl = new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xfff0c2, emissiveIntensity: 1.8 });
  const tl = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.5 });

  // Soft radial contact shadow directly beneath every AI vehicle chassis
  const shadowGeo = new THREE.PlaneGeometry(2.45, 5.1);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMesh = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  shadowMesh.position.y = 0.025;
  g.add(shadowMesh);

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.78, 4.1), paint);
  body.position.y = 0.66;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.66, 2.25), paint);
  cabin.position.set(0, 1.32, 0.18);
  cabin.castShadow = true;
  g.add(cabin);

  const win = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.44, 1.98), glass);
  win.position.set(0, 1.34, 0.18);
  g.add(win);

  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  [[-0.82, -1.25], [0.82, -1.25], [-0.82, 1.25], [0.82, 1.25]].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(wheelGeo, dark);
    w.position.set(wx, 0.32, wz);
    w.castShadow = true;
    g.add(w);
  });

  [-0.62, 0.62].forEach((lx) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), hl);
    h.position.set(lx, 0.76, -2.06);
    g.add(h);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), tl);
    t.position.set(lx, 0.78, 2.06);
    g.add(t);
  });

  return g;
}

function createBannerTexture(
  title: string,
  subtitle: string,
  bg: string,
  fg: string,
  accent: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, c.width - 12, c.height - 12);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(title, c.width / 2, 48);
  ctx.fillStyle = accent;
  ctx.font = '700 21px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(subtitle, c.width / 2, 90);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

function buildSabziMandi(
  batcher: StaticBatcher,
  maxAnisotropy: number,
  disposable: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[],
): void {
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.92 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.72 });
  const canopyColors = [0xdc2626, 0x16a34a, 0xea580c, 0x2563eb, 0xca8a04, 0x0f766e];
  const produceColors = [0xef4444, 0x22c55e, 0xf97316, 0xeab308, 0xa855f7, 0xd4a373];
  const canopyMats = canopyColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78 }));
  const produceMats = produceColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
  const tableGeo = new THREE.BoxGeometry(2.6, 0.22, 4.2);
  const legGeo = new THREE.BoxGeometry(0.12, 0.95, 0.12);
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.06, 2.75, 6);
  const canopyGeo = new THREE.BoxGeometry(3.4, 0.1, 4.8);
  const crateGeo = new THREE.BoxGeometry(0.85, 0.36, 1.05);
  const pileGeo = new THREE.SphereGeometry(0.38, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55);

  disposable.push(woodMat, ironMat, ...canopyMats, ...produceMats, tableGeo, legGeo, poleGeo, canopyGeo, crateGeo, pileGeo);

  const m = new THREE.Matrix4();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const identQ = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const pileScale = new THREE.Vector3(1.05, 0.85, 1.15);

  // Two tidy rows of vibrant vegetable market stalls batched into minimal draw calls
  const rowsX = [-33.5, -16.8];
  const stallsZ = [73, 83, 93, 103, 113, 123];
  let idx = 0;
  rowsX.forEach((sx) => {
    stallsZ.forEach((sz) => {
      m.compose(pos.set(sx, 0.95, sz), identQ, one);
      batcher.add(tableGeo, woodMat, m, true, true);

      [[-1.1, -1.85], [1.1, -1.85], [-1.1, 1.85], [1.1, 1.85]].forEach(([lx, lz]) => {
        m.compose(pos.set(sx + lx, 0.47, sz + lz), identQ, one);
        batcher.add(legGeo, woodMat, m, false, false);
        m.compose(pos.set(sx + lx * 1.15, 1.38, sz + lz * 1.05), identQ, one);
        batcher.add(poleGeo, ironMat, m, false, false);
      });

      quat.setFromAxisAngle(zAxis, sx < -25 ? -0.14 : 0.14);
      m.compose(pos.set(sx, 2.78, sz), quat, one);
      batcher.add(canopyGeo, canopyMats[idx % canopyMats.length], m, true, true);

      // Produce crates & heaped veggies (tomatoes, potatoes, onions, bhindi, cabbage)
      for (let c = 0; c < 6; c++) {
        const cx = sx + (c % 2 === 0 ? -0.58 : 0.58);
        const cz = sz - 1.35 + Math.floor(c / 2) * 1.35;
        m.compose(pos.set(cx, 1.15, cz), identQ, one);
        batcher.add(crateGeo, woodMat, m, false, false);

        m.compose(pos.set(cx, 1.28, cz), identQ, pileScale);
        batcher.add(pileGeo, produceMats[(idx + c) % produceMats.length], m, false, false);
      }
      idx++;
    });
  });

  // Sabzi Mandi Entrance Arch facing Station Road
  const archX = -10.5;
  const archZ = SABZI_MANDI_POS.z;
  [-7, 7].forEach((oz) => {
    m.compose(pos.set(archX, 2.6, archZ + oz), identQ, one);
    batcher.add(new THREE.BoxGeometry(0.65, 5.2, 0.65), ironMat, m, true, false, true);
  });
  const bannerTex = createBannerTexture('SABZI MANDI · SIKAR', 'FRESH VEGETABLES · STATION ROAD', '#14532d', '#fef9c3', '#facc15', maxAnisotropy);
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    emissive: 0x166534,
    emissiveMap: bannerTex,
    emissiveIntensity: 0.35,
    roughness: 0.45,
  });
  disposable.push(bannerTex, bannerMat);
  m.compose(pos.set(archX, 5.0, archZ), identQ, one);
  batcher.add(new THREE.BoxGeometry(0.28, 2.1, 14.5), bannerMat, m, true, false, true);
}

function buildSikarRailwayAndTrain(
  maxAnisotropy: number,
  disposable: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[],
): { group: THREE.Group; train: THREE.Group } {
  const g = new THREE.Group();

  // Ballast gravel bed along railway line
  const ballastMat = new THREE.MeshStandardMaterial({ color: 0x6b655e, roughness: 0.96, metalness: 0.04 });
  const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x3b2c1e, roughness: 0.94 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.28, metalness: 0.88 });
  const platformMat = new THREE.MeshStandardMaterial({ color: 0xc8c0b4, roughness: 0.9 });
  const shedMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.55, metalness: 0.35 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a313b, roughness: 0.4, metalness: 0.78 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.65 });
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x181a1f, roughness: 0.8 });

  disposable.push(ballastMat, sleeperMat, railMat, platformMat, shedMat, poleMat, yellowMat, blackMat);

  const trackLen = RAILWAY_HALF_SPAN * 2;
  const ballast = new THREE.Mesh(new THREE.BoxGeometry(trackLen, 0.14, 5.8), ballastMat);
  ballast.position.set(0, 0.04, RAILWAY_Z);
  ballast.receiveShadow = true;
  g.add(ballast);

  // Twin steel rails
  [-0.84, 0.84].forEach((oz) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(trackLen, 0.16, 0.12), railMat);
    rail.position.set(0, 0.14, RAILWAY_Z + oz);
    g.add(rail);
  });

  // Instanced wooden sleepers
  const sleeperStep = 2.0;
  const sleeperCount = Math.floor(trackLen / sleeperStep);
  const sleeperGeo = new THREE.BoxGeometry(0.28, 0.12, 2.75);
  const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < sleeperCount; i++) {
    dummy.position.set(-RAILWAY_HALF_SPAN + i * sleeperStep, 0.11, RAILWAY_Z);
    dummy.updateMatrix();
    sleepers.setMatrixAt(i, dummy.matrix);
  }
  sleepers.computeBoundingSphere();
  g.add(sleepers);
  disposable.push(sleeperGeo);

  // Station Road Level Crossing gates/poles (yellow & black stripes)
  [[-10.2, RAILWAY_Z - 4.5], [10.2, RAILWAY_Z - 4.5], [-10.2, RAILWAY_Z + 4.5], [10.2, RAILWAY_Z + 4.5]].forEach(([px, pz]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.2, 8), blackMat);
    post.position.set(px, 1.1, pz);
    post.castShadow = true;
    g.add(post);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.65, 8), yellowMat);
    band.position.set(px, 1.55, pz);
    g.add(band);
  });

  // SIKAR JUNCTION Station Platform (West side of crossing so road stays completely clear)
  const platW = 78;
  const platX = -56;
  const platZ = RAILWAY_Z + 11.2;
  const platform = new THREE.Mesh(new THREE.BoxGeometry(platW, 1.15, 11.5), platformMat);
  platform.position.set(platX, 0.58, platZ);
  platform.receiveShadow = true;
  platform.castShadow = true;
  g.add(platform);

  const edgeLine = new THREE.Mesh(new THREE.BoxGeometry(platW, 0.08, 0.45), yellowMat);
  edgeLine.position.set(platX, 1.16, platZ - 5.2);
  g.add(edgeLine);

  // Platform canopy shed & pillars
  const shed = new THREE.Mesh(new THREE.BoxGeometry(platW - 8, 0.25, 8.2), shedMat);
  shed.position.set(platX, 5.2, platZ + 0.4);
  shed.castShadow = true;
  shed.receiveShadow = true;
  g.add(shed);

  for (let i = -3; i <= 3; i++) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 4.1, 8), poleMat);
    pillar.position.set(platX + i * 10, 3.15, platZ - 2.6);
    pillar.castShadow = true;
    g.add(pillar);
    const pillarBack = pillar.clone();
    pillarBack.position.z = platZ + 3.4;
    g.add(pillarBack);
  }

  // Iconic Yellow Railway Nameboard: SIKAR JUNCTION
  const stationTex = createBannerTexture('SIKAR JUNCTION', 'सीकर जंक्शन  ·  NORTH WESTERN RAILWAY', '#facc15', '#111827', '#0f172a', maxAnisotropy);
  const stationMat = new THREE.MeshStandardMaterial({
    map: stationTex,
    emissive: 0xeab308,
    emissiveMap: stationTex,
    emissiveIntensity: 0.22,
    roughness: 0.4,
  });
  disposable.push(stationTex, stationMat);
  [-18, -94].forEach((bx) => {
    const board = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.0, 0.24), stationMat);
    board.position.set(bx, 3.0, platZ - 3.6);
    board.castShadow = true;
    g.add(board);
  });
  const roofSign = new THREE.Mesh(new THREE.BoxGeometry(12.5, 2.3, 0.28), stationMat);
  roofSign.position.set(platX, 6.45, platZ - 3.5);
  roofSign.castShadow = true;
  g.add(roofSign);

  // Animated Indian Railways Train (Locomotive + 5 ICF Blue Passenger Coaches)
  const train = new THREE.Group();
  const locoRedMat = new THREE.MeshPhysicalMaterial({ color: 0xb91c1c, roughness: 0.32, metalness: 0.45, clearcoat: 0.7 });
  const locoCreamMat = new THREE.MeshPhysicalMaterial({ color: 0xfef3c7, roughness: 0.35, metalness: 0.2 });
  const coachBlueMat = new THREE.MeshPhysicalMaterial({ color: 0x1d4ed8, roughness: 0.35, metalness: 0.32, clearcoat: 0.65 });
  const coachRoofMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65, metalness: 0.4 });
  const winDarkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.16, metalness: 0.5 });
  const lampWhiteMat = new THREE.MeshStandardMaterial({ color: 0xfff7ed, emissive: 0xfff1c1, emissiveIntensity: 3.5 });
  const lampRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 2.5 });
  disposable.push(locoRedMat, locoCreamMat, coachBlueMat, coachRoofMat, winDarkMat, lampWhiteMat, lampRedMat);

  // Diesel Locomotive (facing +X east)
  const loco = new THREE.Group();
  const lBody = new THREE.Mesh(new THREE.BoxGeometry(14.5, 3.3, 3.05), locoRedMat);
  lBody.position.y = 2.4;
  lBody.castShadow = true;
  loco.add(lBody);
  const lStripe = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.45, 3.12), locoCreamMat);
  lStripe.position.y = 1.95;
  loco.add(lStripe);
  const lRoof = new THREE.Mesh(new THREE.BoxGeometry(14.0, 0.45, 2.75), coachRoofMat);
  lRoof.position.y = 4.18;
  loco.add(lRoof);
  const lWindshield = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.9, 2.2), winDarkMat);
  lWindshield.position.set(7.28, 3.25, 0);
  loco.add(lWindshield);
  const lHeadlight = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.18, 12), lampWhiteMat);
  lHeadlight.rotation.z = Math.PI / 2;
  lHeadlight.position.set(7.32, 3.9, 0);
  loco.add(lHeadlight);
  const lLowerL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.34), lampWhiteMat);
  lLowerL.position.set(7.3, 1.38, -0.95);
  loco.add(lLowerL);
  const lLowerR = lLowerL.clone();
  lLowerR.position.z = 0.95;
  loco.add(lLowerR);
  const bogie1 = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.72, 2.2), blackMat);
  bogie1.position.y = 0.56;
  loco.add(bogie1);
  train.add(loco);

  // 5 ICF-Blue Passenger Coaches trailing west (-X)
  for (let i = 0; i < 5; i++) {
    const cg = new THREE.Group();
    const cx = -15.6 - i * 15.6;
    const body = new THREE.Mesh(new THREE.BoxGeometry(14.8, 3.15, 2.95), coachBlueMat);
    body.position.y = 2.35;
    body.castShadow = true;
    cg.add(body);
    const band = new THREE.Mesh(new THREE.BoxGeometry(14.85, 0.92, 3.0), locoCreamMat);
    band.position.y = 2.55;
    cg.add(band);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(14.7, 0.42, 2.7), coachRoofMat);
    roof.position.y = 4.05;
    cg.add(roof);
    const wheels = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.72, 2.15), blackMat);
    wheels.position.y = 0.56;
    cg.add(wheels);

    // Side coach windows
    for (let w = -3; w <= 3; w++) {
      [-1.52, 1.52].forEach((sz) => {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.7, 0.08), winDarkMat);
        win.position.set(w * 1.9, 2.6, sz);
        cg.add(win);
      });
    }

    if (i === 4) {
      const tailLamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.34), lampRedMat);
      tailLamp.position.set(-7.44, 2.05, 0);
      cg.add(tailLamp);
    }

    cg.position.x = cx;
    train.add(cg);
  }

  train.position.set(-190, 0.16, RAILWAY_Z);
  g.add(train);

  return { group: g, train };
}

function buildShekhawatiUniversityCampus(
  textures: ProceduralTextureSet,
  maxAnisotropy: number,
  disposable: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[],
): THREE.Group {
  const g = new THREE.Group();

  const sandstoneMat = new THREE.MeshStandardMaterial({
    color: 0xf0d5b4,
    map: textures.sandstoneMap,
    normalMap: textures.sandstoneNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.85,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.72 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.22, metalness: 0.9 });
  const lawnMat = new THREE.MeshStandardMaterial({ color: 0x3f6b2e, roughness: 0.94 });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.12, metalness: 0.2 });
  disposable.push(sandstoneMat, trimMat, goldMat, lawnMat, waterMat);

  // Monumental Campus Entrance Gate spanning University Road
  const gate = new THREE.Group();
  [-8.6, 8.6].forEach((oz) => {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 9.8, 3.2), sandstoneMat);
    tower.position.set(0, 4.9, oz);
    tower.castShadow = true;
    tower.receiveShadow = true;
    gate.add(tower);

    const chhatri = new THREE.Mesh(new THREE.SphereGeometry(1.45, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), trimMat);
    chhatri.position.set(0, 10.0, oz);
    chhatri.castShadow = true;
    gate.add(chhatri);

    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.3, 8), goldMat);
    finial.position.set(0, 11.75, oz);
    gate.add(finial);
  });

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.8, 19.6), sandstoneMat);
  lintel.position.set(0, 8.6, 0);
  lintel.castShadow = true;
  gate.add(lintel);

  const gateBannerTex = createBannerTexture(
    'SHEKHAWATI UNIVERSITY',
    'PDU CAMPUS  ·  KATRATHAL, SIKAR',
    '#7c2d12',
    '#fef3c7',
    '#fbbf24',
    maxAnisotropy,
  );
  const gateBannerMat = new THREE.MeshStandardMaterial({
    map: gateBannerTex,
    emissive: 0x9a3412,
    emissiveMap: gateBannerTex,
    emissiveIntensity: 0.28,
    roughness: 0.38,
  });
  disposable.push(gateBannerTex, gateBannerMat);
  const signF = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.3, 14.5), gateBannerMat);
  signF.position.set(-1.5, 8.6, 0);
  gate.add(signF);
  const signB = signF.clone();
  signB.position.x = 1.5;
  gate.add(signB);

  gate.position.set(UNIVERSITY_GATE_POS.x, 0, UNIVERSITY_GATE_POS.z);
  g.add(gate);

  // Lush Green Quadrangle Lawns Flanking the Approach Road
  [-21, 21].forEach((oz) => {
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(52, 0.14, 24), lawnMat);
    lawn.position.set(66, 0.04, UNIVERSITY_MAIN_POS.z + oz);
    lawn.receiveShadow = true;
    g.add(lawn);
  });

  // Grand Central University Sandstone Dome atop the Admin Block (`uni-admin` at x:98, z:-428, h:16)
  const adminDomeBase = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.2, 3.8, 24), sandstoneMat);
  adminDomeBase.position.set(UNIVERSITY_MAIN_POS.x, 17.9, UNIVERSITY_MAIN_POS.z);
  adminDomeBase.castShadow = true;
  g.add(adminDomeBase);

  const adminDome = new THREE.Mesh(
    new THREE.SphereGeometry(5.2, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
    sandstoneMat,
  );
  adminDome.position.set(UNIVERSITY_MAIN_POS.x, 19.6, UNIVERSITY_MAIN_POS.z);
  adminDome.castShadow = true;
  g.add(adminDome);

  const adminFinial = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.4, 10), goldMat);
  adminFinial.position.set(UNIVERSITY_MAIN_POS.x, 26.2, UNIVERSITY_MAIN_POS.z);
  g.add(adminFinial);

  // Decorative Plaza Fountain Circle in front of Admin Block
  const fountainRim = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.35, 10, 28), sandstoneMat);
  fountainRim.rotation.x = Math.PI / 2;
  fountainRim.position.set(78, 0.35, UNIVERSITY_MAIN_POS.z);
  g.add(fountainRim);
  const water = new THREE.Mesh(new THREE.CircleGeometry(4.2, 24), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(78, 0.25, UNIVERSITY_MAIN_POS.z);
  g.add(water);

  return g;
}

export function buildSikarWorld(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): WorldHandles {
  const disposable: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];

  // 1. Custom Atmospheric Rajasthan Sky Dome (zero SkyNoiseShader/HalfFloat FBO overhead) + Night Starfield
  const skyMesh = createAtmosphericSky();
  skyMesh.scale.setScalar(120);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -100;
  applySkyUniforms(skyMesh, 'golden', 0, true);
  scene.add(skyMesh);

  const starsPoints = createStarfield();
  scene.add(starsPoints);
  disposable.push(starsPoints.geometry, starsPoints.material as THREE.Material);

  const bakeSkyEnv = (pmrem: THREE.PMREMGenerator, tod: TimeOfDay): THREE.Texture => {
    const envScene = new THREE.Scene();
    const envSky = createAtmosphericSky();
    envSky.scale.setScalar(100);
    // Disable sun disc inside PMREM baking to avoid bright pixel hotspots on glossy car clearcoat
    applySkyUniforms(envSky, tod, 0, false);
    envScene.add(envSky);

    const rt = pmrem.fromScene(envScene, 0.03);
    envSky.geometry.dispose();
    envSky.material.dispose();
    return rt.texture;
  };

  // 2. Extended Rajasthan Desert Terrain (covers Kalyan Circle, Piprali, Nawalgarh Rd, Katrathal, Kudan & Village)
  const terrainSize = 2100;
  const terrainSegs = isSoftwareGl ? 56 : 72;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const h = getGroundHeightAt(vx, vz);
    posAttr.setY(i, h > 0.25 ? h : -0.06);
  }
  terrainGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xbe9a74,
    map: textures.sandMap,
    normalMap: textures.sandNormal,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: textures.sandRough,
    roughness: 0.96,
    metalness: 0.01,
    envMapIntensity: 0.32,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  terrain.matrixAutoUpdate = false;
  terrain.updateMatrix();
  scene.add(terrain);
  disposable.push(terrainGeo, terrainMat);

  // 3. Distant Harsh Nath / Aravalli Hill Range Silhouette (pushed outside Katrathal & University!)
  const hillsGroup = new THREE.Group();
  const hillMat = new THREE.MeshStandardMaterial({
    color: 0x95745b,
    roughness: 0.97,
    metalness: 0.01,
    envMapIntensity: 0.25,
  });
  const hillGeo = new THREE.SphereGeometry(108, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const hPos = hillGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < hPos.count; i++) {
    const hx = hPos.getX(i);
    const hy = hPos.getY(i);
    const hz = hPos.getZ(i);
    const ridge = Math.sin(hx * 0.045) * 0.14 + Math.cos(hz * 0.05) * 0.1;
    hPos.setY(i, Math.max(0, hy * (1.0 + ridge)));
  }
  hillGeo.computeVertexNormals();
  disposable.push(hillMat, hillGeo);
  for (let i = 0; i < 32; i++) {
    const angle = (i / 32) * Math.PI * 2;
    const isHarshNath = Math.cos(angle - Math.PI) > 0.3;
    const dist = 780 + (i % 3) * 62;
    const m = new THREE.Mesh(hillGeo, hillMat);
    const sy = (isHarshNath ? 0.72 : 0.42) + ((i * 19) % 7) * 0.05;
    const sx = 1.65 + ((i * 11) % 5) * 0.24;
    m.scale.set(sx, sy, 1.25);
    m.position.set(Math.cos(angle) * dist, -4, Math.sin(angle) * dist);
    m.rotation.y = angle + i * 0.3;
    hillsGroup.add(m);
  }
  freezeStaticTree(hillsGroup);
  scene.add(hillsGroup);

  // 4. Photorealistic Indian Asphalt Roads, Raised 3D Curbs, Yellow-Black Dividers & Sand Shoulders
  const asphaltMatBase = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: textures.asphaltRough,
    roughness: 0.9,
    metalness: 0.04,
    envMapIntensity: 0.42,
  });
  const dirtMat = new THREE.MeshStandardMaterial({
    color: 0xb98a5e,
    normalMap: textures.sandNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.97,
    metalness: 0.02,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xd5cdc0,
    map: textures.curbMap,
    roughness: 0.88,
    metalness: 0.03,
  });
  const sandEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xc9a074,
    roughness: 0.96,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const divYellowMat = new THREE.MeshStandardMaterial({ color: 0xf5b301, roughness: 0.78, metalness: 0.04 });
  const divBlackMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.84, metalness: 0.04 });
  const stripeWhiteMat = new THREE.MeshBasicMaterial({
    color: 0xe6e8ec,
    transparent: true,
    opacity: 0.86,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  disposable.push(asphaltMatBase, dirtMat, curbMat, sandEdgeMat, divYellowMat, divBlackMat, stripeWhiteMat);

  // Kalyan Circle Roundabout Asphalt Ring + outer raised concrete curb ring
  const ringGeo = new THREE.RingGeometry(ROUNDABOUT_INNER_RADIUS - 0.5, ROUNDABOUT_OUTER_RADIUS, 56);
  ringGeo.rotateX(-Math.PI / 2);
  const ringTex = textures.asphaltMap.clone();
  ringTex.repeat.set(5, 5);
  ringTex.needsUpdate = true;
  const ringNorm = textures.asphaltNormal.clone();
  ringNorm.repeat.set(5, 5);
  ringNorm.needsUpdate = true;
  const ringRough = textures.asphaltRough.clone();
  ringRough.repeat.set(5, 5);
  ringRough.needsUpdate = true;
  const ringMat = asphaltMatBase.clone();
  ringMat.map = ringTex;
  ringMat.normalMap = ringNorm;
  ringMat.roughnessMap = ringRough;
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.y = 0.015;
  ringMesh.receiveShadow = true;
  ringMesh.matrixAutoUpdate = false;
  ringMesh.updateMatrix();
  scene.add(ringMesh);
  disposable.push(ringGeo, ringMat, ringTex, ringNorm, ringRough);

  // Piprali Circle Roundabout Asphalt Ring
  const pipRingGeo = new THREE.RingGeometry(PIPRALI_INNER_RADIUS - 0.5, PIPRALI_OUTER_RADIUS, 44);
  pipRingGeo.rotateX(-Math.PI / 2);
  const pipRingMesh = new THREE.Mesh(pipRingGeo, ringMat);
  pipRingMesh.position.set(PIPRALI_CIRCLE_POS.x, 0.015, PIPRALI_CIRCLE_POS.z);
  pipRingMesh.receiveShadow = true;
  pipRingMesh.matrixAutoUpdate = false;
  pipRingMesh.updateMatrix();
  scene.add(pipRingMesh);
  disposable.push(pipRingGeo);

  // Collect yellow/black divider block transforms across all divided roads
  const yellowDivMats: THREE.Matrix4[] = [];
  const blackDivMats: THREE.Matrix4[] = [];
  const blockGeo = new THREE.BoxGeometry(0.68, 0.28, 2.2);
  const blockGeoEW = new THREE.BoxGeometry(2.2, 0.28, 0.68);
  const divYellowEW: THREE.Matrix4[] = [];
  const divBlackEW: THREE.Matrix4[] = [];
  disposable.push(blockGeo, blockGeoEW);

  ROAD_SEGMENTS.forEach((r) => {
    const w = r.xMax - r.xMin;
    const d = r.zMax - r.zMin;
    const cx = (r.xMin + r.xMax) * 0.5;
    const cz = (r.zMin + r.zMax) * 0.5;
    const isNS = r.orientation === 'ns';
    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-Math.PI / 2);

    let mat: THREE.Material = dirtMat;
    if (r.surface === 'asphalt') {
      // Align longitudinal tire-track UVs along road travel direction
      const m = asphaltMatBase.clone();
      const length = isNS ? d : w;
      const roadW = isNS ? w : d;
      const repeatU = isNS ? Math.max(1, Math.round(roadW / 9)) : Math.max(1, Math.round(length / 10));
      const repeatV = isNS ? Math.max(1, Math.round(length / 10)) : Math.max(1, Math.round(roadW / 9));

      const t = textures.asphaltMap.clone();
      t.repeat.set(repeatU, repeatV);
      t.needsUpdate = true;
      const n = textures.asphaltNormal.clone();
      n.repeat.set(repeatU, repeatV);
      n.needsUpdate = true;
      const rg = textures.asphaltRough.clone();
      rg.repeat.set(repeatU, repeatV);
      rg.needsUpdate = true;
      m.map = t;
      m.normalMap = n;
      m.roughnessMap = rg;
      mat = m;
      disposable.push(m, t, n, rg);
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, r.surface === 'asphalt' ? 0.01 : 0.004, cz);
    mesh.receiveShadow = true;
    scene.add(mesh);
    disposable.push(geo);

    if (r.surface === 'asphalt') {
      const length = isNS ? d : w;
      const curbWidth = 1.65;
      const curbH = 0.18;

      // Raised 3D concrete curbs / footpaths along road edges (leaving generous space around Kalyan Circle)
      if (isNS) {
        const curbLen = length;
        const cGeo = new THREE.BoxGeometry(curbWidth, curbH, curbLen);
        disposable.push(cGeo);
        [-w * 0.5 - curbWidth * 0.5 + 0.1, w * 0.5 + curbWidth * 0.5 - 0.1].forEach((ox) => {
          const curbX = cx + ox;
          // Skip tiny segments intersecting the roundabout ring itself
          if (Math.abs(curbX) < ROUNDABOUT_OUTER_RADIUS - 2 && Math.abs(cz) < ROUNDABOUT_OUTER_RADIUS + 4) return;
          const cm = new THREE.Mesh(cGeo, curbMat);
          cm.position.set(curbX, curbH * 0.5, cz);
          cm.receiveShadow = true;
          cm.castShadow = true;
          scene.add(cm);

          // Dusty Rajasthan sand transition shoulder blending curb/asphalt edge
          const seGeo = new THREE.PlaneGeometry(2.4, curbLen);
          seGeo.rotateX(-Math.PI / 2);
          const se = new THREE.Mesh(seGeo, sandEdgeMat);
          se.position.set(curbX + (ox < 0 ? 1.55 : -1.55), 0.018, cz);
          scene.add(se);
          disposable.push(seGeo);
        });
      } else {
        const curbLen = length;
        const cGeo = new THREE.BoxGeometry(curbLen, curbH, curbWidth);
        disposable.push(cGeo);
        [-d * 0.5 - curbWidth * 0.5 + 0.1, d * 0.5 + curbWidth * 0.5 - 0.1].forEach((oz) => {
          const curbZ = cz + oz;
          if (Math.abs(curbZ) < ROUNDABOUT_OUTER_RADIUS - 2 && Math.abs(cx) < ROUNDABOUT_OUTER_RADIUS + 4) return;
          const cm = new THREE.Mesh(cGeo, curbMat);
          cm.position.set(cx, curbH * 0.5, curbZ);
          cm.receiveShadow = true;
          cm.castShadow = true;
          scene.add(cm);

          const seGeo = new THREE.PlaneGeometry(curbLen, 2.4);
          seGeo.rotateX(-Math.PI / 2);
          const se = new THREE.Mesh(seGeo, sandEdgeMat);
          se.position.set(cx, 0.018, curbZ + (oz < 0 ? 1.55 : -1.55));
          scene.add(se);
          disposable.push(seGeo);
        });
      }

      // Alternating yellow-and-black painted Indian road divider blocks
      if (r.hasDivider) {
        const step = 2.25;
        const usableLen = Math.max(0, length - 14);
        const count = Math.floor(usableLen / step);
        for (let i = 0; i < count; i++) {
          const offAlong = -usableLen * 0.5 + (i + 0.5) * step;
          const mx = new THREE.Matrix4();
          if (isNS) {
            mx.makeTranslation(cx, 0.14, cz + offAlong);
            if (i % 2 === 0) yellowDivMats.push(mx);
            else blackDivMats.push(mx);
          } else {
            mx.makeTranslation(cx + offAlong, 0.14, cz);
            if (i % 2 === 0) divYellowEW.push(mx);
            else divBlackEW.push(mx);
          }
        }
      }

      // Dashed white lane markings
      const step = 12;
      const count = Math.floor((length - 14) / step);
      const dashGeo = isNS ? new THREE.PlaneGeometry(0.24, 4.5) : new THREE.PlaneGeometry(4.5, 0.24);
      dashGeo.rotateX(-Math.PI / 2);
      disposable.push(dashGeo);
      const laneOffsets = r.hasDivider ? [-4.6, 4.6] : [0];
      laneOffsets.forEach((off) => {
        const inst = new THREE.InstancedMesh(dashGeo, stripeWhiteMat, Math.max(1, count));
        const mat4 = new THREE.Matrix4();
        for (let i = 0; i < count; i++) {
          const offsetAlong = -length * 0.5 + 10 + i * step;
          if (isNS) mat4.makeTranslation(cx + off, 0.028, cz + offsetAlong);
          else mat4.makeTranslation(cx + offsetAlong, 0.028, cz + off);
          inst.setMatrixAt(i, mat4);
        }
        inst.computeBoundingSphere();
        scene.add(inst);
      });
    }
  });

  const addDividerInst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => {
    if (list.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, idx) => inst.setMatrixAt(idx, m));
    inst.castShadow = false;
    inst.receiveShadow = true;
    inst.matrixAutoUpdate = false;
    inst.computeBoundingSphere();
    scene.add(inst);
  };
  addDividerInst(blockGeo, divYellowMat, yellowDivMats);
  addDividerInst(blockGeo, divBlackMat, blackDivMats);
  addDividerInst(blockGeoEW, divYellowMat, divYellowEW);
  addDividerInst(blockGeoEW, divBlackMat, divBlackEW);

  // Speed Breakers (yellow/black painted humps)
  const sbMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.72 });
  const sbBlackMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.85 });
  disposable.push(sbMat, sbBlackMat);
  SPEED_BREAKERS.forEach((sb) => {
    const segs = 7;
    for (let i = 0; i < segs; i++) {
      const frac = i / segs - 0.5 + 0.5 / segs;
      const sw = sb.width / segs;
      const g =
        sb.axis === 'z'
          ? new THREE.BoxGeometry(sw * 0.96, sb.height * 1.15, sb.depth)
          : new THREE.BoxGeometry(sb.depth, sb.height * 1.15, sw * 0.96);
      const m = new THREE.Mesh(g, i % 2 === 0 ? sbMat : sbBlackMat);
      m.position.set(
        sb.axis === 'z' ? sb.x + frac * sb.width : sb.x,
        sb.height * 0.42,
        sb.axis === 'z' ? sb.z : sb.z + frac * sb.width,
      );
      m.receiveShadow = true;
      scene.add(m);
      disposable.push(g);
    }
  });

  // 5. Centerpiece Landmark: Kalyan Circle & Ghanta Ghar (Clock Tower)
  const ghantaGhar = buildGhantaGhar(textures);
  freezeStaticTree(ghantaGhar);
  scene.add(ghantaGhar);

  // 6. Photorealistic Sikar Architectural Buildings
  const sharedBuildingAssets: SharedBuildingAssets = {
    darkInteriorMat: new THREE.MeshStandardMaterial({ color: 0x0b0f16, roughness: 0.95, metalness: 0.05 }),
    windowGlassMat: new THREE.MeshPhysicalMaterial({
      color: 0x162438,
      roughness: 0.08,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 2.8,
    }),
    concreteTrimMat: new THREE.MeshStandardMaterial({
      color: 0xc8beb0,
      normalMap: textures.plasterNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.38,
    }),
    railIronMat: new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.42, metalness: 0.82 }),
    shutterMat: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.shutterMap,
      bumpMap: textures.shutterBump,
      bumpScale: 0.06,
      metalness: 0.65,
      roughness: 0.44,
    }),
    roofMat: new THREE.MeshStandardMaterial({
      color: 0xb7aa98,
      normalMap: textures.plasterNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.92,
    }),
    tankBlackMat: new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.42, metalness: 0.12 }),
    tankBlueMat: new THREE.MeshStandardMaterial({ color: 0x1d4e89, roughness: 0.45, metalness: 0.1 }),
    acUnitMat: new THREE.MeshStandardMaterial({ color: 0xd8dce2, roughness: 0.55, metalness: 0.35 }),
    hoardingLegMat: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.8 }),
    awningMats: [
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.72 }),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.72 }),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.72 }),
      new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.72 }),
    ],
    signStripMats: [
      new THREE.MeshStandardMaterial({ color: 0x1e3a8a, emissive: 0x3b82f6, emissiveIntensity: 0.62, roughness: 0.38 }),
      new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xef4444, emissiveIntensity: 0.58, roughness: 0.38 }),
      new THREE.MeshStandardMaterial({ color: 0x065f46, emissive: 0x10b981, emissiveIntensity: 0.58, roughness: 0.38 }),
      new THREE.MeshStandardMaterial({ color: 0x92400e, emissive: 0xf59e0b, emissiveIntensity: 0.62, roughness: 0.38 }),
    ],
  };
  disposable.push(
    sharedBuildingAssets.darkInteriorMat,
    sharedBuildingAssets.windowGlassMat,
    sharedBuildingAssets.concreteTrimMat,
    sharedBuildingAssets.railIronMat,
    sharedBuildingAssets.shutterMat,
    sharedBuildingAssets.roofMat,
    sharedBuildingAssets.tankBlackMat,
    sharedBuildingAssets.tankBlueMat,
    sharedBuildingAssets.acUnitMat,
    sharedBuildingAssets.hoardingLegMat,
    ...sharedBuildingAssets.awningMats,
    ...sharedBuildingAssets.signStripMats,
  );

  const cityBatcher = new StaticBatcher();
  CITY_BUILDINGS.forEach((b) => {
    const bg = buildRealisticBuilding(b, textures, sharedBuildingAssets, cityBatcher, maxAnisotropy, disposable);
    scene.add(bg);
  });

  // 6b. Sabzi Mandi Open Vegetable Market, Sikar Junction Railway + Animated Train, Shekhawati University Campus
  buildSabziMandi(cityBatcher, maxAnisotropy, disposable);
  const staticCityGroup = new THREE.Group();
  cityBatcher.flush(staticCityGroup, disposable);
  freezeStaticTree(staticCityGroup);
  scene.add(staticCityGroup);

  const railway = buildSikarRailwayAndTrain(maxAnisotropy, disposable);
  const trainMesh = railway.train;
  // Freeze static railway infrastructure while keeping the animated train movable
  railway.group.traverse((obj) => {
    if (obj === trainMesh || obj.parent === trainMesh) return;
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur === trainMesh) return;
      cur = cur.parent;
    }
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  });
  scene.add(railway.group);

  const universityGroup = buildShekhawatiUniversityCampus(textures, maxAnisotropy, disposable);
  freezeStaticTree(universityGroup);
  scene.add(universityGroup);

  // 6c. Expanded Sikar Regional Landmarks (Piprali Circle, Bagiya Hotel Lawn/Gate, Petrol Pumps, Welcome Gates, Villages & Farms)
  const culledZones: { obj: THREE.Object3D; x: number; z: number; maxDistSq: number }[] = [];
  const registerCulled = (obj: THREE.Object3D, x: number, z: number, maxDist: number) => {
    culledZones.push({ obj, x, z, maxDistSq: maxDist * maxDist });
  };

  // Piprali Circle central garden island, fountain pedestal & heritage signage ring
  const pipCircleGroup = new THREE.Group();
  const pipGrassMat = new THREE.MeshStandardMaterial({ color: 0x3b6e34, roughness: 0.94 });
  const pipStoneMat = new THREE.MeshStandardMaterial({ color: 0xd9c2a3, normalMap: textures.sandstoneNormal, roughness: 0.85 });
  const pipWaterMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.14, metalness: 0.25 });
  const pipGoldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.32, metalness: 0.65 });
  const pipCurb = new THREE.Mesh(new THREE.CylinderGeometry(PIPRALI_INNER_RADIUS, PIPRALI_INNER_RADIUS + 0.3, 0.55, 36), pipStoneMat);
  pipCurb.position.y = 0.27;
  pipCurb.receiveShadow = true;
  pipCircleGroup.add(pipCurb);
  const pipLawn = new THREE.Mesh(new THREE.CylinderGeometry(PIPRALI_INNER_RADIUS - 0.8, PIPRALI_INNER_RADIUS - 0.8, 0.18, 32), pipGrassMat);
  pipLawn.position.y = 0.58;
  pipLawn.receiveShadow = true;
  pipCircleGroup.add(pipLawn);
  const pipBasin = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 0.85, 24), pipStoneMat);
  pipBasin.position.y = 0.95;
  pipBasin.castShadow = true;
  pipCircleGroup.add(pipBasin);
  const pipWater = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 0.2, 20), pipWaterMat);
  pipWater.position.y = 1.3;
  pipCircleGroup.add(pipWater);
  const pipPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.45, 5.2, 8), pipStoneMat);
  pipPillar.position.y = 3.2;
  pipPillar.castShadow = true;
  pipCircleGroup.add(pipPillar);
  const pipFinial = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), pipGoldMat);
  pipFinial.position.y = 6.4;
  pipCircleGroup.add(pipFinial);
  const pipBannerTex = createBannerTexture('PIPRALI CIRCLE', 'PCP · GCI · NAWALGARH ROAD', '#0f172a', '#f8fafc', '#f59e0b', maxAnisotropy);
  const pipBannerMat = new THREE.MeshStandardMaterial({ map: pipBannerTex, emissive: 0x0f172a, emissiveMap: pipBannerTex, emissiveIntensity: 0.25, roughness: 0.4 });
  const pipSign = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.6, 0.3), pipBannerMat);
  pipSign.position.set(0, 4.2, 4.9);
  pipCircleGroup.add(pipSign);
  const pipSignBack = pipSign.clone();
  pipSignBack.position.z = -4.9;
  pipSignBack.rotation.y = Math.PI;
  pipCircleGroup.add(pipSignBack);
  pipCircleGroup.position.set(PIPRALI_CIRCLE_POS.x, 0, PIPRALI_CIRCLE_POS.z);
  freezeStaticTree(pipCircleGroup);
  scene.add(pipCircleGroup);
  disposable.push(pipGrassMat, pipStoneMat, pipWaterMat, pipGoldMat, pipBannerTex, pipBannerMat);

  // Bagiya Hotel & Resort front lawn, boundary pillars, courtyard walkway & glowing sign
  const bagiyaGroup = new THREE.Group();
  const bagiyaLawnMat = new THREE.MeshStandardMaterial({ color: 0x2f6b2c, roughness: 0.95 });
  const bagiyaWalkMat = new THREE.MeshStandardMaterial({ color: 0xdcc7ab, roughness: 0.88 });
  const bagiyaWallMat = new THREE.MeshStandardMaterial({ color: 0xc98b5b, roughness: 0.88 });
  const bagiyaLawn = new THREE.Mesh(new THREE.BoxGeometry(40, 0.14, 46), bagiyaLawnMat);
  bagiyaLawn.position.set(BAGIYA_HOTEL_POS.x - 4, 0.05, BAGIYA_HOTEL_POS.z);
  bagiyaLawn.receiveShadow = true;
  bagiyaGroup.add(bagiyaLawn);
  const bagiyaWalk = new THREE.Mesh(new THREE.BoxGeometry(20, 0.17, 6.2), bagiyaWalkMat);
  bagiyaWalk.position.set(BAGIYA_HOTEL_POS.x - 16, 0.06, BAGIYA_HOTEL_POS.z);
  bagiyaWalk.receiveShadow = true;
  bagiyaGroup.add(bagiyaWalk);
  [-7.5, 7.5].forEach((oz) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 4.6, 1.5), bagiyaWallMat);
    pillar.position.set(16, 2.3, BAGIYA_HOTEL_POS.z + oz);
    pillar.castShadow = true;
    bagiyaGroup.add(pillar);
  });
  const bagiyaArchTex = createBannerTexture('BAGIYA HOTEL', 'RESORT · GARDEN · NAWALGARH RD', '#7c2d12', '#fef3c7', '#fbbf24', maxAnisotropy);
  const bagiyaArchMat = new THREE.MeshStandardMaterial({ map: bagiyaArchTex, emissive: 0x9a3412, emissiveMap: bagiyaArchTex, emissiveIntensity: 0.42, roughness: 0.4 });
  const bagiyaArch = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.3, 16.5), bagiyaArchMat);
  bagiyaArch.position.set(16, 5.2, BAGIYA_HOTEL_POS.z);
  bagiyaGroup.add(bagiyaArch);
  // Decorative low courtyard hedges
  const hedgeGeo = new THREE.BoxGeometry(1.2, 0.9, 14);
  [-16, 16].forEach((oz) => {
    const h = new THREE.Mesh(hedgeGeo, bagiyaLawnMat);
    h.position.set(17.5, 0.52, BAGIYA_HOTEL_POS.z + oz);
    bagiyaGroup.add(h);
  });
  freezeStaticTree(bagiyaGroup);
  scene.add(bagiyaGroup);
  registerCulled(bagiyaGroup, BAGIYA_HOTEL_POS.x, BAGIYA_HOTEL_POS.z, 390);
  disposable.push(bagiyaLawnMat, bagiyaWalkMat, bagiyaWallMat, bagiyaArchTex, bagiyaArchMat, hedgeGeo);

  // Highway Petrol Pumps (IndianOil & Bharat Petroleum drivable canopies)
  const pumpCanopyBatcher = new StaticBatcher();
  const pumpBaseMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 });
  const pumpSteelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.78 });
  const pumpPadMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 });
  const pumpBodyGeo = new THREE.BoxGeometry(0.75, 1.55, 0.65);
  const pumpPoleGeo = new THREE.CylinderGeometry(0.24, 0.28, 5.2, 8);
  const pm = new THREE.Matrix4();
  const pq = new THREE.Quaternion();
  const pyAxis = new THREE.Vector3(0, 1, 0);
  const pOne = new THREE.Vector3(1, 1, 1);
  disposable.push(pumpBaseMat, pumpSteelMat, pumpPadMat, pumpBodyGeo, pumpPoleGeo);

  PETROL_PUMPS.forEach((pp) => {
    const pg = new THREE.Group();
    const accentMat = new THREE.MeshStandardMaterial({
      color: pp.accentColor,
      emissive: pp.accentColor,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    const fTex = createBannerTexture(pp.brand.toUpperCase(), 'PETROL · DIESEL · 24 HRS', pp.brand === 'IndianOil' ? '#1e3a8a' : '#14532d', '#ffffff', '#facc15', maxAnisotropy);
    const fMat = new THREE.MeshStandardMaterial({ map: fTex, emissive: 0xffffff, emissiveMap: fTex, emissiveIntensity: 0.22, roughness: 0.38 });
    disposable.push(accentMat, fTex, fMat);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(16, 0.14, 12), pumpPadMat);
    pad.position.y = 0.05;
    pad.receiveShadow = true;
    pg.add(pad);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.5, 11.2), pumpBaseMat);
    canopy.position.y = 5.4;
    canopy.castShadow = true;
    pg.add(canopy);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(15.5, 1.1, 11.5), accentMat);
    fascia.position.y = 5.8;
    pg.add(fascia);
    const logoBoard = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.0, 0.18), fMat);
    logoBoard.position.set(0, 5.8, 5.84);
    pg.add(logoBoard);
    const logoBack = logoBoard.clone();
    logoBack.position.z = -5.84;
    logoBack.rotation.y = Math.PI;
    pg.add(logoBack);

    pq.setFromAxisAngle(pyAxis, pp.rotationY);
    [[-5.2, -3.4], [5.2, -3.4], [-5.2, 3.4], [5.2, 3.4]].forEach(([px, pz]) => {
      const pole = new THREE.Mesh(pumpPoleGeo, pumpSteelMat);
      pole.position.set(px, 2.6, pz);
      pg.add(pole);
    });
    [-3.2, 3.2].forEach((ix) => {
      const disp = new THREE.Mesh(pumpBodyGeo, accentMat);
      disp.position.set(ix, 0.9, 0);
      pg.add(disp);
    });
    pg.position.set(pp.x, 0, pp.z);
    pg.rotation.y = pp.rotationY;
    freezeStaticTree(pg);
    scene.add(pg);
    registerCulled(pg, pp.x, pp.z, 360);
  });
  void pm;
  void pOne;
  void pumpCanopyBatcher;

  // Village / Town Welcome Arch Gates (Katrathal, Kudan, and [YOUR VILLAGE NAME])
  const buildWelcomeGate = (
    gx: number,
    gz: number,
    rotY: number,
    title: string,
    sub: string,
    bgHex: string,
    fgHex: string,
    accentHex: string,
  ) => {
    const gg = new THREE.Group();
    const gMat = new THREE.MeshStandardMaterial({ color: 0xe6caa0, roughness: 0.88 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.72 });
    const signTex = createBannerTexture(title, sub, bgHex, fgHex, accentHex, maxAnisotropy);
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, emissive: new THREE.Color(bgHex), emissiveMap: signTex, emissiveIntensity: 0.25, roughness: 0.42 });
    disposable.push(gMat, trimMat, signTex, signMat);

    [-11.2, 11.2].forEach((px) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.8, 7.6, 1.8), gMat);
      col.position.set(px, 3.8, 0);
      col.castShadow = true;
      gg.add(col);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, 2.4), trimMat);
      cap.position.set(px, 7.8, 0);
      gg.add(cap);
    });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(24.6, 2.5, 1.2), gMat);
    beam.position.set(0, 7.2, 0);
    beam.castShadow = true;
    gg.add(beam);
    const frontSign = new THREE.Mesh(new THREE.BoxGeometry(16.5, 2.1, 0.22), signMat);
    frontSign.position.set(0, 7.2, 0.66);
    gg.add(frontSign);
    const backSign = frontSign.clone();
    backSign.position.z = -0.66;
    backSign.rotation.y = Math.PI;
    gg.add(backSign);

    gg.position.set(gx, 0, gz);
    gg.rotation.y = rotY;
    freezeStaticTree(gg);
    scene.add(gg);
    registerCulled(gg, gx, gz, 430);
  };

  buildWelcomeGate(0, -346, 0, 'KATRATHAL', 'WELCOME · NAWALGARH ROAD', '#7c2d12', '#fef3c7', '#fbbf24');
  buildWelcomeGate(-118, KUDAN_POS.z, Math.PI / 2, 'KUDAN VILLAGE', 'WELCOME · SIKAR GRAMIN', '#14532d', '#fef9c3', '#facc15');
  buildWelcomeGate(-124, HOME_VILLAGE_POS.z, Math.PI / 2, HOME_VILLAGE_NAME, 'SIKAR GRAMIN · WELCOME', '#1e3a8a', '#f8fafc', '#fbbf24');

  // Open Rajasthan Farms / Fields & Instanced Rural Brick Houses for Kudan & [YOUR VILLAGE NAME]
  const villageGroup = new THREE.Group();
  const fieldGeo = new THREE.PlaneGeometry(34, 24);
  fieldGeo.rotateX(-Math.PI / 2);
  const mustardMat = new THREE.MeshStandardMaterial({ color: 0xb8a328, roughness: 0.96 });
  const wheatMat = new THREE.MeshStandardMaterial({ color: 0x4f7c33, roughness: 0.95 });
  const tilledMat = new THREE.MeshStandardMaterial({ color: 0x8b6742, roughness: 0.98 });
  const farmPatches: [number, number, number][] = [
    [-162, -334, 0], [-200, -334, 1], [-244, -334, 0],
    [-162, -412, 1], [-246, -412, 2], [-246, -372, 1],
    [-156, -508, 0], [-234, -508, 1], [-156, -578, 2],
  ];
  farmPatches.forEach(([fx, fz, kind]) => {
    const fm = new THREE.Mesh(fieldGeo, kind === 0 ? mustardMat : kind === 1 ? wheatMat : tilledMat);
    fm.position.set(fx, 0.03, fz);
    fm.receiveShadow = true;
    villageGroup.add(fm);
  });

  // Instanced rural brick houses (walls + terracotta roofs) in Kudan & Home Village
  const houseCoords: [number, number, number][] = [
    // Home Village ([YOUR VILLAGE NAME], Sikar Gramin)
    [-162, -354, 0], [-186, -354, 0.08], [-208, -354, -0.05], [-234, -354, 0.12],
    [-198, -396, 0], [-236, -392, -0.1], [-154, -394, 0.05],
    // Kudan Village
    [-146, -522, 0.06], [-174, -522, -0.04], [-232, -562, 0.08],
    [-150, -560, -0.06], [-212, -568, 0], [-176, -582, 0.1],
  ];
  const hWallGeo = new THREE.BoxGeometry(7.2, 3.6, 6.2);
  hWallGeo.translate(0, 1.8, 0);
  const hRoofGeo = new THREE.BoxGeometry(7.8, 0.45, 6.8);
  hRoofGeo.translate(0, 3.82, 0);
  const hWallMat = new THREE.MeshStandardMaterial({ color: 0xd9a77e, roughness: 0.9 });
  const hRoofMat = new THREE.MeshStandardMaterial({ color: 0x9e472a, roughness: 0.85 });
  const hWallInst = new THREE.InstancedMesh(hWallGeo, hWallMat, houseCoords.length);
  const hRoofInst = new THREE.InstancedMesh(hRoofGeo, hRoofMat, houseCoords.length);
  const hDummy = new THREE.Object3D();
  houseCoords.forEach(([hx, hz, rot], i) => {
    const sc = 0.88 + (i % 3) * 0.14;
    hDummy.position.set(hx, 0, hz);
    hDummy.rotation.set(0, rot, 0);
    hDummy.scale.set(sc, 0.9 + (i % 2) * 0.25, sc);
    hDummy.updateMatrix();
    hWallInst.setMatrixAt(i, hDummy.matrix);
    hRoofInst.setMatrixAt(i, hDummy.matrix);
  });
  hWallInst.receiveShadow = true;
  hWallInst.computeBoundingSphere();
  hRoofInst.computeBoundingSphere();
  villageGroup.add(hWallInst, hRoofInst);
  freezeStaticTree(villageGroup);
  scene.add(villageGroup);
  disposable.push(fieldGeo, mustardMat, wheatMat, tilledMat, hWallGeo, hRoofGeo, hWallMat, hRoofMat);

  // Register distant non-central landmarks for automatic visibility culling
  registerCulled(universityGroup, UNIVERSITY_MAIN_POS.x, UNIVERSITY_MAIN_POS.z, 460);
  registerCulled(railway.group, 0, RAILWAY_Z, 520);

  // 7. Indian Green Highway Signboards & Overhead Gantries
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x333c48, roughness: 0.36, metalness: 0.84 });
  disposable.push(poleMat);
  HIGHWAY_SIGNS.forEach((s) => {
    const sg = new THREE.Group();
    const sTex = createHighwaySignTexture(s.lines, maxAnisotropy);
    const sMat = new THREE.MeshStandardMaterial({
      map: sTex,
      emissive: 0x0f6b3e,
      emissiveMap: sTex,
      emissiveIntensity: 0.25,
      roughness: 0.38,
    });
    disposable.push(sTex, sMat);

    if (s.kind === 'gantry') {
      const span = 22;
      [-span * 0.5, span * 0.5].forEach((px) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 7.6, 8), poleMat);
        leg.position.set(px, 3.8, 0);
        leg.castShadow = true;
        sg.add(leg);
      });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 1.2, 0.42, 0.42), poleMat);
      beam.position.set(0, 7.2, 0);
      beam.castShadow = true;
      sg.add(beam);
      const board = new THREE.Mesh(new THREE.BoxGeometry(11.8, 2.9, 0.24), sMat);
      board.position.set(0, 7.3, 0.28);
      board.castShadow = true;
      sg.add(board);
      const boardBack = new THREE.Mesh(new THREE.BoxGeometry(11.8, 2.9, 0.24), sMat);
      boardBack.position.set(0, 7.3, -0.28);
      boardBack.rotation.y = Math.PI;
      sg.add(boardBack);
    } else {
      // Double-sided board sandwiching the pole at z=0 so pole never pokes through from either side
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 4.4, 8), poleMat);
      leg.position.set(0, 2.2, 0);
      leg.castShadow = true;
      sg.add(leg);
      const boardFront = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.85, 0.14), sMat);
      boardFront.position.set(0, 4.6, 0.15);
      boardFront.castShadow = true;
      sg.add(boardFront);
      const boardBack = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.85, 0.14), sMat);
      boardBack.position.set(0, 4.6, -0.15);
      boardBack.rotation.y = Math.PI;
      boardBack.castShadow = true;
      sg.add(boardBack);
    }

    sg.position.set(s.x, 0, s.z);
    sg.rotation.y = s.rotationY;
    scene.add(sg);
  });

  // 8. Multi-Layered Realistic Desert Trees (Khejri / Acacia: twisted trunk + branches + layered foliage clusters!)
  const treeCoords: [number, number][] = [];
  for (let i = 0; i < 190; i++) {
    const angle = (i * 2.39996) % (Math.PI * 2);
    const radius = 56 + Math.sqrt(i / 190) * 520;
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    let bad = Math.abs(tz - RAILWAY_Z) < 20;
    if (!bad && tx >= 10 && tx <= 125 && tz >= -485 && tz <= -380) bad = true;
    if (!bad) {
      for (let r = 0; r < ROAD_SEGMENTS.length; r++) {
        const rd = ROAD_SEGMENTS[r];
        if (tx >= rd.xMin - 4.5 && tx <= rd.xMax + 4.5 && tz >= rd.zMin - 4.5 && tz <= rd.zMax + 4.5) {
          bad = true;
          break;
        }
      }
    }
    if (!bad) {
      for (let b = 0; b < CITY_BUILDINGS.length; b++) {
        const bd = CITY_BUILDINGS[b];
        if (Math.abs(tx - bd.x) < bd.w * 0.72 + 3.5 && Math.abs(tz - bd.z) < bd.d * 0.72 + 3.5) {
          bad = true;
          break;
        }
      }
    }
    if (!bad) treeCoords.push([tx, tz]);
  }
  // Roadside avenue trees on Piprali Road, Station Road, Nawalgarh Road & Village Link
  for (let z = -600; z <= 160; z += 30) {
    if (
      Math.abs(z) < 38 ||
      Math.abs(z + 212) < 30 ||
      Math.abs(z + 264) < 18 ||
      Math.abs(z + 296) < 28 ||
      Math.abs(z + 372) < 20 ||
      Math.abs(z + 428) < 18 ||
      Math.abs(z + 496) < 18 ||
      Math.abs(z + 542) < 18
    ) {
      continue;
    }
    if (z >= 60 && z <= 136) {
      treeCoords.push([13.2, z]);
    } else {
      treeCoords.push([-13.2, z], [13.2, z]);
    }
  }
  // Khejri trees framing Kudan Village & [YOUR VILLAGE NAME]
  for (let x = -238; x <= -136; x += 26) {
    treeCoords.push([x, -386], [x, -356], [x, -556], [x, -528]);
  }

  const trunkGeo = createCurvedTrunkGeometry();
  const branchGeo = new THREE.CylinderGeometry(0.06, 0.14, 2.4, 6);
  branchGeo.translate(0, 1.2, 0);
  const clusterGeo = new THREE.IcosahedronGeometry(1.45, 1);
  clusterGeo.scale(1.45, 0.56, 1.32);

  const barkMat = new THREE.MeshStandardMaterial({
    color: 0x4e3927,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.96,
    metalness: 0.02,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
  });
  disposable.push(trunkGeo, branchGeo, clusterGeo, barkMat, foliageMat);

  const branchPerTree = 3;
  const clusterPerTree = 5;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, barkMat, treeCoords.length);
  const branchInst = new THREE.InstancedMesh(branchGeo, barkMat, treeCoords.length * branchPerTree);
  const clusterInst = new THREE.InstancedMesh(clusterGeo, foliageMat, treeCoords.length * clusterPerTree);

  const dummy = new THREE.Object3D();
  const subDummy = new THREE.Object3D();
  const tintColor = new THREE.Color();
  const foliagePalette = [0x3d5a28, 0x4b682e, 0x576d30, 0x354e24, 0x627436];
  const branchAngles = [
    { rotX: 0.62, rotZ: 0.25, y: 2.9 },
    { rotX: -0.45, rotZ: 0.65, y: 3.15 },
    { rotX: -0.35, rotZ: -0.68, y: 2.8 },
  ];
  const clusterOffsets: [number, number, number, number, number, number][] = [
    [0.15, 4.95, -0.05, 1.15, 0.95, 1.1], // crown top
    [1.35, 4.3, 0.65, 0.95, 0.78, 0.9], // right-front limb
    [-1.28, 4.45, 0.55, 0.92, 0.8, 0.88], // left-front limb
    [-0.55, 4.2, -1.25, 0.88, 0.74, 0.92], // back-left limb
    [1.05, 4.65, -0.95, 0.85, 0.72, 0.82], // back-right limb
  ];

  const treeGroupMat = new THREE.Matrix4();
  const localMat = new THREE.Matrix4();
  const combinedMat = new THREE.Matrix4();

  treeCoords.forEach(([tx, tz], idx) => {
    const ty = getGroundHeightAt(tx, tz);
    const sc = 0.88 + ((idx * 17) % 10) * 0.042;
    const scY = sc * (0.92 + (idx % 3) * 0.1);
    dummy.position.set(tx, ty - 0.12, tz);
    dummy.rotation.set(0, idx * 1.4, 0);
    dummy.scale.set(sc, scY, sc);
    dummy.updateMatrix();
    treeGroupMat.copy(dummy.matrix);
    trunkInst.setMatrixAt(idx, treeGroupMat);

    for (let br = 0; br < branchPerTree; br++) {
      const bp = branchAngles[br];
      subDummy.position.set(0.18, bp.y, -0.06);
      subDummy.rotation.set(bp.rotX, br * 2.1, bp.rotZ);
      subDummy.scale.set(1, 1, 1);
      subDummy.updateMatrix();
      localMat.copy(subDummy.matrix);
      combinedMat.multiplyMatrices(treeGroupMat, localMat);
      branchInst.setMatrixAt(idx * branchPerTree + br, combinedMat);
    }

    for (let cl = 0; cl < clusterPerTree; cl++) {
      const [ox, oy, oz, sx, sy, sz] = clusterOffsets[cl];
      subDummy.position.set(ox, oy, oz);
      subDummy.rotation.set((cl * 0.4) % 0.5, idx + cl * 1.3, (cl * 0.3) % 0.4);
      subDummy.scale.set(sx, sy, sz);
      subDummy.updateMatrix();
      localMat.copy(subDummy.matrix);
      combinedMat.multiplyMatrices(treeGroupMat, localMat);
      const ci = idx * clusterPerTree + cl;
      clusterInst.setMatrixAt(ci, combinedMat);
      tintColor.setHex(foliagePalette[(idx + cl) % foliagePalette.length]);
      clusterInst.setColorAt(ci, tintColor);
    }
  });

  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  branchInst.castShadow = true;
  clusterInst.castShadow = true;
  clusterInst.receiveShadow = true;
  trunkInst.computeBoundingSphere();
  branchInst.computeBoundingSphere();
  clusterInst.computeBoundingSphere();
  scene.add(trunkInst, branchInst, clusterInst);

  // 9. Streetlamps along Piprali Road, Station Road & NH-52 (Instanced!)
  const isNearSign = (lx: number, lz: number) =>
    HIGHWAY_SIGNS.some((s) => Math.hypot(lx - s.x, lz - s.z) < 9.5);
  const lampCoords: [number, number, number][] = [];
  for (let z = -470; z <= 170; z += 32) {
    if (Math.abs(z) < 32 || Math.abs(z + 428) < 12 || Math.abs(z + 372) < 12) continue;
    if (!isNearSign(-10.5, z) && !(z >= 62 && z <= 134)) lampCoords.push([-10.5, z, 0]);
    if (!isNearSign(10.5, z)) lampCoords.push([10.5, z, Math.PI]);
  }
  for (let x = 42; x <= 320; x += 34) {
    if (!isNearSign(x, -12.6)) lampCoords.push([x, -12.6, -Math.PI / 2]);
    if (!isNearSign(x, 12.6)) lampCoords.push([x, 12.6, Math.PI / 2]);
  }
  const lampPoleGeo = new THREE.CylinderGeometry(0.1, 0.14, 7.2, 7);
  lampPoleGeo.translate(0, 3.6, 0);
  const bulbGeo = new THREE.BoxGeometry(0.75, 0.16, 0.36);
  bulbGeo.translate(0.55, 7.2, 0);
  const streetLampBulbsMat = new THREE.MeshStandardMaterial({
    color: 0xffedd5,
    emissive: 0xffb85c,
    emissiveIntensity: 0.4,
    roughness: 0.25,
  });
  disposable.push(lampPoleGeo, bulbGeo, streetLampBulbsMat);
  const lampPoleInst = new THREE.InstancedMesh(lampPoleGeo, poleMat, lampCoords.length);
  const lampBulbInst = new THREE.InstancedMesh(bulbGeo, streetLampBulbsMat, lampCoords.length);
  lampPoleInst.castShadow = false;
  lampPoleInst.matrixAutoUpdate = false;
  lampBulbInst.matrixAutoUpdate = false;
  lampCoords.forEach(([lx, lz, rot], i) => {
    dummy.position.set(lx, 0, lz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampPoleInst.setMatrixAt(i, dummy.matrix);
    lampBulbInst.setMatrixAt(i, dummy.matrix);
  });
  lampPoleInst.computeBoundingSphere();
  lampBulbInst.computeBoundingSphere();
  scene.add(lampPoleInst, lampBulbInst);

  // 10. Animated AI Traffic Vehicles on Sikar roads (proper Indian left-hand lanes & forward orientation!)
  const aiColors = [0xc92a2a, 0xf1f5f9, 0x1d4ed8, 0x475569, 0xc26a0c, 0x047857, 0x9333ea, 0xeab308];
  const aiCars: AiCarInstance[] = [
    { mesh: buildCompactAiCar(aiColors[0], textures), mode: 'roundabout', phase: 0.5, speed: 0.34, laneOffset: 21 },
    { mesh: buildCompactAiCar(aiColors[1], textures), mode: 'roundabout', phase: 3.6, speed: 0.32, laneOffset: 17.5 },
    { mesh: buildCompactAiCar(aiColors[2], textures), mode: 'nh52', phase: 0.1, speed: 16, laneOffset: -5.5 },
    { mesh: buildCompactAiCar(aiColors[3], textures), mode: 'nh52', phase: 0.65, speed: -14, laneOffset: 5.5 },
    // Indian left-hand driving on N-S roads: +Z south uses +X east lane, -Z north uses -X west lane
    { mesh: buildCompactAiCar(aiColors[4], textures), mode: 'piprali', phase: 0.2, speed: 11, laneOffset: 4.8 },
    { mesh: buildCompactAiCar(aiColors[5], textures), mode: 'piprali', phase: 0.72, speed: -10, laneOffset: -4.8 },
    { mesh: buildCompactAiCar(aiColors[6], textures), mode: 'katrathal', phase: 0.18, speed: 13, laneOffset: 4.8 },
    { mesh: buildCompactAiCar(aiColors[7], textures), mode: 'katrathal', phase: 0.74, speed: -13, laneOffset: -4.8 },
  ];
  aiCars.forEach((c) => scene.add(c.mesh));

  // 11. Pooled Particle System (desert dust plumes, tire smoke, exhaust, sunlight motes)
  const MAX_PARTICLES = 240;
  const pPos = new Float32Array(MAX_PARTICLES * 3);
  const pCol = new Float32Array(MAX_PARTICLES * 3);
  const pVel = new Float32Array(MAX_PARTICLES * 3);
  const pLife = new Float32Array(MAX_PARTICLES);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    pLife[i] = 0;
    pPos[i * 3 + 1] = -999;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  dustGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const dustMat = new THREE.PointsMaterial({
    size: 1.65,
    map: textures.dustSpriteMap,
    vertexColors: true,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  scene.add(dustPoints);
  disposable.push(dustGeo, dustMat);

  let pCursor = 0;
  const spawnParticle = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    life: number,
  ) => {
    const i = pCursor;
    pCursor = (pCursor + 1) % MAX_PARTICLES;
    pPos[i * 3] = x;
    pPos[i * 3 + 1] = y;
    pPos[i * 3 + 2] = z;
    pVel[i * 3] = vx;
    pVel[i * 3 + 1] = vy;
    pVel[i * 3 + 2] = vz;
    pCol[i * 3] = r;
    pCol[i * 3 + 1] = g;
    pCol[i * 3 + 2] = b;
    pLife[i] = life;
  };

  let moteTimer = 0;
  const updateParticles = (
    dt: number,
    carX: number,
    carY: number,
    carZ: number,
    carYaw: number,
    speedMs: number,
    driftFactor: number,
    onLoose: boolean,
    engineOn: boolean,
    timeOfDay: TimeOfDay,
  ) => {
    if (!dustPoints.visible) return;
    const fwdX = Math.sin(carYaw);
    const fwdZ = -Math.cos(carYaw);
    const rightX = Math.cos(carYaw);
    const rightZ = Math.sin(carYaw);

    if (onLoose && Math.abs(speedMs) > 2.5) {
      for (const side of [-0.82, 0.82]) {
        spawnParticle(
          carX - fwdX * 1.45 + rightX * side,
          carY + 0.18,
          carZ - fwdZ * 1.45 + rightZ * side,
          (Math.random() - 0.5) * 1.6 - fwdX * 1.2,
          0.9 + Math.random() * 1.4,
          (Math.random() - 0.5) * 1.6 - fwdZ * 1.2,
          0.82,
          0.66,
          0.46,
          0.9 + Math.random() * 0.6,
        );
      }
    } else if (driftFactor > 0.25 && Math.abs(speedMs) > 3.5) {
      for (const side of [-0.82, 0.82]) {
        spawnParticle(
          carX - fwdX * 1.45 + rightX * side,
          carY + 0.16,
          carZ - fwdZ * 1.45 + rightZ * side,
          (Math.random() - 0.5) * 1.2,
          0.6 + Math.random() * 0.8,
          (Math.random() - 0.5) * 1.2,
          0.88,
          0.89,
          0.92,
          0.65 + Math.random() * 0.4,
        );
      }
    } else if (engineOn && Math.random() < 0.35) {
      spawnParticle(
        carX - fwdX * 2.25 + rightX * 0.52,
        carY + 0.28,
        carZ - fwdZ * 2.25 + rightZ * 0.52,
        (Math.random() - 0.5) * 0.4 - fwdX * 0.8,
        0.35 + Math.random() * 0.4,
        (Math.random() - 0.5) * 0.4 - fwdZ * 0.8,
        0.62,
        0.63,
        0.66,
        0.45,
      );
    }

    moteTimer += dt;
    if (timeOfDay !== 'night' && moteTimer > 0.18) {
      moteTimer = 0;
      spawnParticle(
        carX + (Math.random() - 0.5) * 32,
        carY + 1.2 + Math.random() * 5.5,
        carZ + (Math.random() - 0.5) * 32,
        0.8 + Math.random() * 0.6,
        0.15,
        0.35,
        1.0,
        0.88,
        0.64,
        2.2,
      );
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      if (pLife[i] <= 0) {
        pPos[i * 3 + 1] = -999;
        continue;
      }
      pPos[i * 3] += pVel[i * 3] * dt;
      pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
      pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      pVel[i * 3] *= 1 - dt * 1.4;
      pVel[i * 3 + 2] *= 1 - dt * 1.4;
    }
    dustGeo.attributes.position.needsUpdate = true;
    dustGeo.attributes.color.needsUpdate = true;
  };

  let trainX = -190;
  let trainHornActive = false;

  const updateTraffic = (dt: number) => {
    for (let i = 0; i < aiCars.length; i++) {
      const c = aiCars[i];
      if (c.mode === 'roundabout') {
        c.phase += c.speed * dt;
        const x = Math.cos(c.phase) * c.laneOffset;
        const z = Math.sin(c.phase) * c.laneOffset;
        c.mesh.position.set(x, 0, z);
        // Forward tangent is (-sin(phase), +cos(phase)); since local car forward is -Z, rotation.y = PI - phase
        c.mesh.rotation.y = Math.PI - c.phase;
      } else if (c.mode === 'nh52') {
        c.phase += (c.speed / 280) * dt;
        if (c.phase > 1) c.phase -= 1;
        if (c.phase < 0) c.phase += 1;
        const x = 40 + c.phase * 280;
        c.mesh.position.set(x, 0, c.laneOffset);
        c.mesh.rotation.y = c.speed > 0 ? -Math.PI / 2 : Math.PI / 2;
      } else if (c.mode === 'katrathal') {
        c.phase += (c.speed / 350) * dt;
        if (c.phase > 1) c.phase -= 1;
        if (c.phase < 0) c.phase += 1;
        const z = -592 + c.phase * 350;
        c.mesh.position.set(c.laneOffset, 0, z);
        c.mesh.rotation.y = c.speed > 0 ? Math.PI : 0;
      } else {
        c.phase += (c.speed / 145) * dt;
        if (c.phase > 1) c.phase -= 1;
        if (c.phase < 0) c.phase += 1;
        const z = -182 + c.phase * 145;
        c.mesh.position.set(c.laneOffset, 0, z);
        c.mesh.rotation.y = c.speed > 0 ? Math.PI : 0;
      }
    }

    // Animate Indian Railways train eastbound across Sikar Junction
    trainX += 19.5 * dt;
    if (trainX > RAILWAY_HALF_SPAN + 95) {
      trainX = -RAILWAY_HALF_SPAN - 45;
    }
    trainMesh.position.x = trainX;
    trainHornActive = (trainX > -128 && trainX < -92) || (trainX > -30 && trainX < 8);
  };

  const getTrainPosition = () => ({ x: trainX, z: RAILWAY_Z, hornActive: trainHornActive });

  const updateSky = (timeOfDay: TimeOfDay, elapsed: number) => {
    applySkyUniforms(skyMesh, timeOfDay, elapsed, timeOfDay !== 'night');
    (starsPoints.material as THREE.PointsMaterial).opacity = SKY_PALETTES[timeOfDay].stars;
    streetLampBulbsMat.emissiveIntensity = timeOfDay === 'night' ? 5.2 : timeOfDay === 'golden' ? 2.6 : 0.25;
  };

  const updateCulling = (carX: number, carZ: number) => {
    for (let i = 0; i < culledZones.length; i++) {
      const z = culledZones[i];
      const dx = carX - z.x;
      const dz = carZ - z.z;
      z.obj.visible = dx * dx + dz * dz <= z.maxDistSq;
    }
  };

  return {
    skyMesh,
    starsPoints,
    streetLampBulbsMat,
    aiCars,
    dustPoints,
    getSunDirection: computeSunDir,
    getTrainPosition,
    bakeSkyEnv,
    updateParticles,
    updateTraffic,
    updateSky,
    updateCulling,
    dispose: () => {
      skyMesh.geometry.dispose();
      skyMesh.material.dispose();
      disposable.forEach((d) => d.dispose());
    },
  };
}

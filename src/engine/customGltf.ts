import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { DoorId, DoorState, HeadlightMode } from '../types';
import type { ProceduralTextureSet } from './textures';
import type { VehicleRig } from './vehicles';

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

function createNoopDoor() {
  return {
    pivot: new THREE.Group(),
    openAngle: 0,
    currentAngle: 0,
    handleMat: new THREE.MeshStandardMaterial({ visible: false }),
  };
}

export interface LoadedCustomVehicle {
  rig: VehicleRig;
  modelName: string;
  modelPivot: THREE.Group;
  wheelMeshes: { mesh: THREE.Object3D; isFront: boolean; baseRot: THREE.Euler }[];
  baseFlipY: number;
  width: number;
  length: number;
  height: number;
  dispose: () => void;
}

/**
 * Loads a user-uploaded .glb or .gltf (+ optional .bin & texture files) completely client-side
 * using Blob URLs and THREE.LoadingManager. No server upload required.
 */
export async function loadCustomGltfRig(
  fileList: File[] | FileList,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
  targetLength = 4.66,
): Promise<LoadedCustomVehicle> {
  const files = Array.from(fileList);
  if (files.length === 0) {
    throw new Error('Koi file select nahi hui.');
  }

  // Find the primary .glb or .gltf file
  const mainFile = files.find((f) => /\.(glb|gltf)$/i.test(f.name));
  if (!mainFile) {
    throw new Error('Please upload a .glb or .gltf 3D car file.');
  }

  const isSplitGltf = /\.gltf$/i.test(mainFile.name);
  const urlMap = new Map<string, string>();
  const createdUrls: string[] = [];

  for (const file of files) {
    const blobUrl = URL.createObjectURL(file);
    createdUrls.push(blobUrl);
    const lower = file.name.toLowerCase();
    urlMap.set(lower, blobUrl);
    // Also map webkitRelativePath if the user dropped a folder
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    if (rel) {
      urlMap.set(rel.toLowerCase().replace(/^\/+/, ''), blobUrl);
    }
  }

  const mainUrl = urlMap.get(mainFile.name.toLowerCase())!;
  const missingRefs: string[] = [];

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((rawUrl) => {
    if (rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) {
      return rawUrl;
    }
    const clean = decodeURIComponent(rawUrl).split('?')[0].replace(/\\/g, '/').toLowerCase();
    const base = clean.split('/').pop() ?? clean;
    const hit = urlMap.get(clean) ?? urlMap.get(base);
    if (hit) return hit;
    // Try stripping leading ./
    const trimmed = clean.replace(/^\.\//, '');
    if (urlMap.has(trimmed)) return urlMap.get(trimmed)!;
    if (isSplitGltf && /\.(bin|png|jpe?g|webp)$/i.test(base)) {
      missingRefs.push(base);
    }
    return rawUrl;
  });

  const loader = new GLTFLoader(manager);
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.load(
      mainUrl,
      (result) => resolve(result),
      undefined,
      (err) => {
        if (missingRefs.length > 0) {
          reject(
            new Error(
              `Missing linked file(s): ${Array.from(new Set(missingRefs)).slice(0, 3).join(', ')}. Select .gltf + .bin + textures together, or convert to a single .glb file.`,
            ),
          );
          return;
        }
        const msg = err instanceof Error ? err.message : 'Failed to parse 3D model';
        reject(new Error(msg));
      },
    );
  });

  // Revoke object URLs slightly after load so image elements finish decoding safely
  window.setTimeout(() => {
    for (const u of createdUrls) URL.revokeObjectURL(u);
  }, 5000);

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const modelPivot = new THREE.Group();
  bodyGroup.add(modelPivot);

  const rawModel = gltf.scene;
  rawModel.updateMatrixWorld(true);

  // Measure raw bounds
  const rawBox = new THREE.Box3().setFromObject(rawModel);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  if (!Number.isFinite(rawSize.x) || Math.max(rawSize.x, rawSize.y, rawSize.z) < 0.0001) {
    throw new Error('The 3D file appears empty or invalid.');
  }

  // Align car length along Z axis if exported sideways along X
  if (rawSize.x > rawSize.z * 1.15) {
    rawModel.rotation.y = Math.PI / 2;
    rawModel.updateMatrixWorld(true);
  }

  const alignedBox = new THREE.Box3().setFromObject(rawModel);
  const alignedSize = alignedBox.getSize(new THREE.Vector3());
  const alignedCenter = alignedBox.getCenter(new THREE.Vector3());

  // Uniform scale so length matches target SUV footprint
  const lengthDim = Math.max(alignedSize.z, alignedSize.x * 0.5, 0.01);
  const scale = targetLength / lengthDim;
  rawModel.scale.multiplyScalar(scale);
  rawModel.position.set(
    -alignedCenter.x * scale,
    -alignedBox.min.y * scale,
    -alignedCenter.z * scale,
  );
  modelPivot.add(rawModel);

  const finalBox = new THREE.Box3().setFromObject(modelPivot);
  const finalSize = finalBox.getSize(new THREE.Vector3());
  const halfW = finalSize.x * 0.5;
  const halfL = finalSize.z * 0.5;

  // Enable shadows & boost PBR reflections on imported materials
  let primaryPaintMat: THREE.MeshPhysicalMaterial | null = null;
  let primaryGlassMat: THREE.MeshPhysicalMaterial | null = null;

  rawModel.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = !isSoftwareGl;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        if ('envMapIntensity' in m) {
          (m as THREE.MeshStandardMaterial).envMapIntensity = Math.max(
            (m as THREE.MeshStandardMaterial).envMapIntensity ?? 1,
            1.35,
          );
        }
        const mName = (m.name || '').toLowerCase();
        if (m instanceof THREE.MeshPhysicalMaterial) {
          if (!primaryGlassMat && (mName.includes('glass') || mName.includes('window') || mName.includes('windshield') || m.transparent)) {
            primaryGlassMat = m;
          } else if (!primaryPaintMat && (mName.includes('paint') || mName.includes('body') || mName.includes('car') || m.clearcoat > 0.2)) {
            primaryPaintMat = m;
          }
        }
      }
    }
  });

  // Fallback dummy refs for VehicleRig interface so CubeCamera updates don't crash
  const paintMaterial = primaryPaintMat ?? new THREE.MeshPhysicalMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.2, clearcoat: 1 });
  const glassMaterial = primaryGlassMat ?? new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.08, transparent: true, opacity: 0.6 });

  // Soft radial contact shadow plane under the custom vehicle
  const shadowGeo = new THREE.PlaneGeometry(finalSize.x * 1.38, finalSize.z * 1.24);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  shadowPlane.renderOrder = 1;
  root.add(shadowPlane);

  // Best-effort wheel detection by node name (for spin feedback if model has separate wheel nodes)
  const wheelMeshes: { mesh: THREE.Object3D; isFront: boolean; baseRot: THREE.Euler }[] = [];
  const wheelCandidates: THREE.Object3D[] = [];
  rawModel.traverse((obj) => {
    if (obj === rawModel) return;
    const n = obj.name.toLowerCase();
    if (/(^|[^a-z])(wheel|tyre|tire|rim|wh_)[^a-z]?/i.test(n) && !n.includes('steering')) {
      // Avoid picking children of an already matched wheel group
      let ancestorMatched = false;
      let p = obj.parent;
      while (p && p !== rawModel) {
        if (wheelCandidates.includes(p)) {
          ancestorMatched = true;
          break;
        }
        p = p.parent;
      }
      if (!ancestorMatched) {
        wheelCandidates.push(obj);
      }
    }
  });
  const _wp = new THREE.Vector3();
  for (const w of wheelCandidates.slice(0, 4)) {
    w.getWorldPosition(_wp);
    wheelMeshes.push({
      mesh: w,
      isFront: _wp.z < 0,
      baseRot: w.rotation.clone(),
    });
  }

  // Headlight beams + SpotLight for night driving
  const hlY = Math.max(0.55, finalSize.y * 0.42);
  const hlX = Math.max(0.5, halfW * 0.68);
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

  let headlightSpot: THREE.SpotLight | null = null;
  if (!isSoftwareGl) {
    headlightSpot = new THREE.SpotLight(0xfff1d0, 0, 58, Math.PI / 4.2, 0.58, 1.35);
    headlightSpot.position.set(0, hlY + 0.15, -halfL + 0.1);
    headlightSpot.target.position.set(0, 0.1, -halfL - 22);
    bodyGroup.add(headlightSpot);
    bodyGroup.add(headlightSpot.target);
  }

  // Offscreen cluster canvas to satisfy VehicleRig interface cleanly
  const clusterCanvas = document.createElement('canvas');
  clusterCanvas.width = 256;
  clusterCanvas.height = 128;
  const clusterCtx = clusterCanvas.getContext('2d')!;
  const clusterTex = new THREE.CanvasTexture(clusterCanvas);

  const dummySteer = () => ({ steer: new THREE.Group(), spin: new THREE.Group() });
  const doors: Record<DoorId, { pivot: THREE.Group; openAngle: number; currentAngle: number; handleMat: THREE.MeshStandardMaterial }> = {
    fl: createNoopDoor(),
    fr: createNoopDoor(),
    rl: createNoopDoor(),
    rr: createNoopDoor(),
    hood: createNoopDoor(),
    tailgate: createNoopDoor(),
  };

  const dispose = () => {
    clusterTex.dispose();
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTex = new Set<THREE.Texture>();
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (!disposedGeos.has(m.geometry)) {
          disposedGeos.add(m.geometry);
          m.geometry.dispose();
        }
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat && !disposedMats.has(mat)) {
            disposedMats.add(mat);
            // Dispose textures created by GLTFLoader (skip shared procedural contactShadowMap)
            for (const val of Object.values(mat)) {
              if (val instanceof THREE.Texture && val !== textures.contactShadowMap && !disposedTex.has(val)) {
                disposedTex.add(val);
                val.dispose();
              }
            }
            mat.dispose();
          }
        }
      }
    });
  };

  const rig: VehicleRig = {
    root,
    bodyGroup,
    paintMaterial,
    glassMaterial,
    steeringWheel: new THREE.Group(),
    wheels: { fl: dummySteer(), fr: dummySteer(), rl: dummySteer(), rr: dummySteer() },
    doors,
    interactables: [],
    headlightMat: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d4 }),
    drlMat: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeef6ff }),
    fogMat: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe4a8 }),
    brakeMat: new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xef4444 }),
    reverseMat: new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xffffff }),
    leftIndMat: new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b }),
    rightIndMat: new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b }),
    headlightBeams,
    headlightSpot,
    clusterCanvas,
    clusterCtx,
    clusterTex,
    dispose,
  };

  const cleanName = mainFile.name.replace(/\.(glb|gltf)$/i, '').replace(/[_-]+/g, ' ').trim();

  return {
    rig,
    modelName: cleanName || 'Custom Car',
    modelPivot,
    wheelMeshes,
    baseFlipY: 0,
    width: finalSize.x,
    length: finalSize.z,
    height: finalSize.y,
    dispose,
  };
}

export function updateCustomVehicleVisuals(
  custom: LoadedCustomVehicle,
  params: {
    doors: DoorState;
    steerAngle: number;
    wheelSpin: number;
    bodyRoll: number;
    bodyPitch: number;
    suspHeave: number;
    headlightMode: HeadlightMode;
    isNight: boolean;
  },
): void {
  custom.rig.bodyGroup.position.y = params.suspHeave;
  custom.rig.bodyGroup.rotation.z = params.bodyRoll;
  custom.rig.bodyGroup.rotation.x = params.bodyPitch;

  for (const w of custom.wheelMeshes) {
    w.mesh.rotation.x = w.baseRot.x - params.wheelSpin;
    if (w.isFront) {
      w.mesh.rotation.y = w.baseRot.y + params.steerAngle;
    }
  }

  const hl = params.headlightMode;
  const beamStrength = hl === 3 ? (params.isNight ? 0.34 : 0.16) : hl === 2 ? (params.isNight ? 0.22 : 0.09) : 0;
  custom.rig.headlightBeams.forEach((b) => {
    const mat = b.material as THREE.ShaderMaterial;
    mat.uniforms.uIntensity.value = beamStrength;
    b.visible = beamStrength > 0.005;
  });

  if (custom.rig.headlightSpot) {
    custom.rig.headlightSpot.intensity = hl === 3 ? 65 : hl === 2 ? 36 : 0;
    custom.rig.headlightSpot.distance = hl === 3 ? 72 : 48;
  }
}

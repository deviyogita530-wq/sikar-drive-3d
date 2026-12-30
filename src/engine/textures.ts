import * as THREE from 'three';

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function generateNormalFromHeight(height: Float32Array, size: number, strength = 2.4): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const idx = (x: number, y: number) => ((y + size) % size) * size + ((x + size) % size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = height[idx(x - 1, y)];
      const hR = height[idx(x + 1, y)];
      const hD = height[idx(x, y - 1)];
      const hU = height[idx(x, y + 1)];
      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const i = (y * size + x) * 4;
      data[i] = Math.floor((dx * invLen * 0.5 + 0.5) * 255);
      data[i + 1] = Math.floor((dy * invLen * 0.5 + 0.5) * 255);
      data[i + 2] = Math.floor((dz * invLen * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltNormal: THREE.DataTexture;
  asphaltRough: THREE.CanvasTexture;
  sandMap: THREE.CanvasTexture;
  sandNormal: THREE.DataTexture;
  sandRough: THREE.CanvasTexture;
  sandstoneMap: THREE.CanvasTexture;
  sandstoneNormal: THREE.DataTexture;
  sandstoneRough: THREE.CanvasTexture;
  sandstoneBump: THREE.CanvasTexture;
  plasterMap: THREE.CanvasTexture;
  plasterNormal: THREE.DataTexture;
  plasterRough: THREE.CanvasTexture;
  shutterMap: THREE.CanvasTexture;
  shutterBump: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  tireTreadMap: THREE.CanvasTexture;
  tireTreadBump: THREE.CanvasTexture;
  leatherMap: THREE.CanvasTexture;
  leatherBump: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dustSpriteMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const disposable: THREE.Texture[] = [];
  const prepColor = (tex: THREE.CanvasTexture, rx = 1, ry = 1) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    disposable.push(tex);
    return tex;
  };
  const prepData = <T extends THREE.Texture>(tex: T, rx = 1, ry = 1) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    disposable.push(tex);
    return tex;
  };

  // 1. 512px Photorealistic Indian Asphalt (worn glossy tire tracks, aggregate, tar patches, sand edges)
  const aSize = 512;
  const [aCanvas, aCtx] = makeCanvas(aSize, aSize);
  const [arCanvas, arCtx] = makeCanvas(aSize, aSize);
  const aImg = aCtx.createImageData(aSize, aSize);
  const arImg = arCtx.createImageData(aSize, aSize);
  const aHeight = new Float32Array(aSize * aSize);

  for (let y = 0; y < aSize; y++) {
    for (let x = 0; x < aSize; x++) {
      const u = x / aSize;
      const v = y / aSize;
      const macro = fbm(u * 5.0, v * 5.0, 3);
      const micro = fbm(u * 14.0, v * 14.0, 2);
      const grain = hash2D(x * 1.31, y * 1.73);
      const patch = valueNoise(u * 4.5 + 2.3, v * 4.5 + 6.7);

      // Worn longitudinal tire-track polishing variation
      const trackA = Math.exp(-Math.pow((u - 0.28) / 0.11, 2));
      const trackB = Math.exp(-Math.pow((u - 0.72) / 0.11, 2));
      const tireWear = Math.max(trackA, trackB);

      // Rich realistic dark charcoal Indian tarmac (not chalky white!)
      let base = 36 + macro * 14 + micro * 9 + (grain - 0.5) * 10 - tireWear * 6;
      let rough = 224 - tireWear * 54 + (grain - 0.5) * 16 - macro * 12;

      // Soft blended weathered tar patch variation (zero hard puddle edges)
      const pt = Math.max(0, Math.min(1, (patch - 0.58) / 0.34));
      const pSmooth = pt * pt * (3 - 2 * pt);
      base -= pSmooth * 10;
      rough -= pSmooth * 18;

      // Subtle wind-blown Rajasthan sand dust settling gently on outer edges
      const edgeDust = Math.pow(Math.abs(u - 0.5) * 2.0, 4.0) * 0.42;
      const dustNoise = Math.max(0, (fbm(u * 6 + 9.2, v * 6 + 3.4, 2) - 0.62) * 0.45);
      const dustMix = Math.min(0.5, edgeDust + dustNoise * (1.0 - tireWear * 0.8));

      const r = base + dustMix * 96;
      const g = base + dustMix * 74;
      const b = base + 3 + dustMix * 46;

      const idx = (y * aSize + x) * 4;
      aImg.data[idx] = Math.max(0, Math.min(255, r));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, g));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, b));
      aImg.data[idx + 3] = 255;

      const rv = Math.max(92, Math.min(248, rough));
      arImg.data[idx] = rv;
      arImg.data[idx + 1] = rv;
      arImg.data[idx + 2] = rv;
      arImg.data[idx + 3] = 255;

      // Smooth low-frequency relief only so normal map never produces TV-static sparkle!
      aHeight[y * aSize + x] = macro * 0.55 + micro * 0.32 + grain * 0.08 - tireWear * 0.12;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  arCtx.putImageData(arImg, 0, 0);

  // Subtle dark tar hairline cracks
  aCtx.strokeStyle = 'rgba(12, 13, 16, 0.46)';
  aCtx.lineWidth = 1.4;
  for (let c = 0; c < 7; c++) {
    let cx = hash2D(c, 1.3) * aSize;
    let cy = hash2D(c, 2.7) * aSize;
    aCtx.beginPath();
    aCtx.moveTo(cx, cy);
    for (let s = 0; s < 12; s++) {
      cx += (hash2D(c * 17 + s, 3.1) - 0.5) * 34;
      cy += (hash2D(c * 17 + s, 4.9) - 0.5) * 34;
      aCtx.lineTo(cx, cy);
    }
    aCtx.stroke();
  }

  const asphaltMap = prepColor(new THREE.CanvasTexture(aCanvas), 1, 1);
  const asphaltNormal = prepData(generateNormalFromHeight(aHeight, aSize, 0.65), 1, 1);
  const asphaltRough = prepData(new THREE.CanvasTexture(arCanvas), 1, 1);

  // 2. 256px Rajasthan Desert Sand / Terrain PBR Maps
  const sSize = 256;
  const [sCanvas, sCtx] = makeCanvas(sSize, sSize);
  const [srCanvas, srCtx] = makeCanvas(sSize, sSize);
  const sImg = sCtx.createImageData(sSize, sSize);
  const srImg = srCtx.createImageData(sSize, sSize);
  const sHeight = new Float32Array(sSize * sSize);

  for (let y = 0; y < sSize; y++) {
    for (let x = 0; x < sSize; x++) {
      const u = x / sSize;
      const v = y / sSize;
      const n = fbm(u * 6, v * 6, 3);
      const ripple = Math.sin((u * 10 + n * 1.8) * Math.PI * 2) * 0.5 + 0.5;
      const pebble = hash2D(x * 2.1, y * 2.1);

      const h = n * 0.65 + ripple * 0.3;
      sHeight[y * sSize + x] = h;

      const idx = (y * sSize + x) * 4;
      sImg.data[idx] = Math.min(255, 152 + n * 28 + ripple * 12 - (pebble > 0.98 ? 22 : 0));
      sImg.data[idx + 1] = Math.min(255, 114 + n * 22 + ripple * 9 - (pebble > 0.98 ? 18 : 0));
      sImg.data[idx + 2] = Math.min(255, 76 + n * 16 + ripple * 6 - (pebble > 0.98 ? 14 : 0));
      sImg.data[idx + 3] = 255;

      const rv = Math.min(255, 224 + pebble * 24);
      srImg.data[idx] = rv;
      srImg.data[idx + 1] = rv;
      srImg.data[idx + 2] = rv;
      srImg.data[idx + 3] = 255;
    }
  }
  sCtx.putImageData(sImg, 0, 0);
  srCtx.putImageData(srImg, 0, 0);

  const sandMap = prepColor(new THREE.CanvasTexture(sCanvas), 48, 48);
  const sandNormal = prepData(generateNormalFromHeight(sHeight, sSize, 0.55), 48, 48);
  const sandRough = prepData(new THREE.CanvasTexture(srCanvas), 48, 48);

  // 3. 512px Shekhawati Sandstone Masonry (normal + roughness + bottom dirt AO)
  const stSize = 512;
  const [stCanvas, stCtx] = makeCanvas(stSize, stSize);
  const [strCanvas, strCtx] = makeCanvas(stSize, stSize);
  const [stbCanvas, stbCtx] = makeCanvas(stSize, stSize);
  stCtx.fillStyle = '#9b6a48';
  stCtx.fillRect(0, 0, stSize, stSize);
  strCtx.fillStyle = '#e6e6e6';
  strCtx.fillRect(0, 0, stSize, stSize);
  stbCtx.fillStyle = '#484848';
  stbCtx.fillRect(0, 0, stSize, stSize);

  const rows = 10;
  const rowH = stSize / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : 44;
    for (let c = -1; c < 8; c++) {
      const bw = 88;
      const bx = c * bw + offset;
      const by = r * rowH;
      const tone = hash2D(c + 5.1, r + 9.7);
      const R = Math.floor(178 + tone * 42);
      const G = Math.floor(118 + tone * 30);
      const B = Math.floor(80 + tone * 24);
      stCtx.fillStyle = `rgb(${R},${G},${B})`;
      stCtx.fillRect(bx + 3, by + 3, bw - 6, rowH - 6);

      const rv = Math.floor(182 + tone * 44);
      strCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      strCtx.fillRect(bx + 3, by + 3, bw - 6, rowH - 6);

      const bv = Math.floor(148 + tone * 72);
      stbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      stbCtx.fillRect(bx + 3, by + 3, bw - 6, rowH - 6);
    }
  }
  // Fine sandstone grain & weathering streaks
  for (let i = 0; i < 2400; i++) {
    const px = hash2D(i, 7.1) * stSize;
    const py = hash2D(i, 13.7) * stSize;
    stCtx.fillStyle = i % 2 === 0 ? 'rgba(65,36,18,0.16)' : 'rgba(248,220,188,0.12)';
    stCtx.fillRect(px, py, 3, 2);
  }
  // Subtle bottom-edge dirt AO gradient
  const stAo = stCtx.createLinearGradient(0, stSize * 0.65, 0, stSize);
  stAo.addColorStop(0, 'rgba(38,24,14,0)');
  stAo.addColorStop(1, 'rgba(38,24,14,0.42)');
  stCtx.fillStyle = stAo;
  stCtx.fillRect(0, stSize * 0.65, stSize, stSize * 0.35);

  const stBData = stbCtx.getImageData(0, 0, stSize, stSize);
  const stHeight = new Float32Array(stSize * stSize);
  for (let i = 0; i < stSize * stSize; i++) {
    stHeight[i] = stBData.data[i * 4] / 255;
  }

  const sandstoneMap = prepColor(new THREE.CanvasTexture(stCanvas), 1, 1);
  const sandstoneNormal = prepData(generateNormalFromHeight(stHeight, stSize, 1.15), 1, 1);
  const sandstoneRough = prepData(new THREE.CanvasTexture(strCanvas), 1, 1);
  const sandstoneBump = prepData(new THREE.CanvasTexture(stbCanvas), 1, 1);

  // 4. 512px Weathered Indian Building Plaster / Stucco (normal + roughness + bottom-edge AO dirt)
  const pSize = 512;
  const [pCanvas, pCtx] = makeCanvas(pSize, pSize);
  const [prCanvas, prCtx] = makeCanvas(pSize, pSize);
  const pImg = pCtx.createImageData(pSize, pSize);
  const prImg = prCtx.createImageData(pSize, pSize);
  const pHeight = new Float32Array(pSize * pSize);

  for (let y = 0; y < pSize; y++) {
    const v = y / pSize;
    // Bottom-edge dirt / moisture AO darkening (v near 1 = bottom of wall)
    const bottomAo = Math.pow(Math.max(0, (v - 0.62) / 0.38), 1.8) * 0.48;
    const topWeath = Math.pow(Math.max(0, (0.14 - v) / 0.14), 1.6) * 0.2;
    for (let x = 0; x < pSize; x++) {
      const u = x / pSize;
      const stucco = fbm(u * 18, v * 18, 4);
      const blotch = fbm(u * 4.5 + 3.7, v * 4.5 + 1.2, 3);
      const streak = fbm(u * 26.0, v * 3.0, 2); // vertical rain/dust streaks
      const micro = hash2D(x * 1.13, y * 1.57);

      const shade = 228 - (1 - blotch) * 32 - (1 - streak) * 18 + (stucco - 0.5) * 26 - bottomAo * 108 - topWeath * 42;
      const idx = (y * pSize + x) * 4;
      pImg.data[idx] = Math.max(40, Math.min(255, shade + bottomAo * 14));
      pImg.data[idx + 1] = Math.max(36, Math.min(255, shade - bottomAo * 2));
      pImg.data[idx + 2] = Math.max(30, Math.min(255, shade - bottomAo * 18));
      pImg.data[idx + 3] = 255;

      const rv = Math.max(150, Math.min(250, 206 + (1 - stucco) * 36 + bottomAo * 28));
      prImg.data[idx] = rv;
      prImg.data[idx + 1] = rv;
      prImg.data[idx + 2] = rv;
      prImg.data[idx + 3] = 255;

      pHeight[y * pSize + x] = stucco * 0.88 + blotch * 0.12;
    }
  }
  pCtx.putImageData(pImg, 0, 0);
  prCtx.putImageData(prImg, 0, 0);

  const plasterMap = prepColor(new THREE.CanvasTexture(pCanvas), 1, 1);
  const plasterNormal = prepData(generateNormalFromHeight(pHeight, pSize, 0.85), 1, 1);
  const plasterRough = prepData(new THREE.CanvasTexture(prCanvas), 1, 1);

  // 5. Indian Corrugated Metal Shop Shutter
  const [shCanvas, shCtx] = makeCanvas(256, 256);
  const [shbCanvas, shbCtx] = makeCanvas(256, 256);
  shCtx.fillStyle = '#475569';
  shCtx.fillRect(0, 0, 256, 256);
  shbCtx.fillStyle = '#505050';
  shbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 12) {
    const shade = 68 + (y / 256) * 18;
    shCtx.fillStyle = `rgb(${shade},${shade + 6},${shade + 12})`;
    shCtx.fillRect(0, y + 1, 256, 7);
    shCtx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    shCtx.fillRect(0, y + 8, 256, 4);
    shbCtx.fillStyle = '#dcdcdc';
    shbCtx.fillRect(0, y + 1, 256, 7);
  }
  // Dust near bottom of shutter
  const shAo = shCtx.createLinearGradient(0, 175, 0, 256);
  shAo.addColorStop(0, 'rgba(110,82,52,0)');
  shAo.addColorStop(1, 'rgba(110,82,52,0.55)');
  shCtx.fillStyle = shAo;
  shCtx.fillRect(0, 175, 256, 81);
  // Central handle bar
  shCtx.fillStyle = '#1e293b';
  shCtx.fillRect(102, 224, 52, 8);

  const shutterMap = prepColor(new THREE.CanvasTexture(shCanvas), 1, 1);
  const shutterBump = prepData(new THREE.CanvasTexture(shbCanvas), 1, 1);

  // 6. Concrete Sidewalk / Curb Paving Slabs
  const [cuCanvas, cuCtx] = makeCanvas(256, 256);
  cuCtx.fillStyle = '#a89f93';
  cuCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const t = hash2D(x + 2, y + 4);
      const v = Math.floor(152 + t * 28);
      cuCtx.fillStyle = `rgb(${v + 8},${v + 2},${v - 6})`;
      cuCtx.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
    }
  }
  const curbMap = prepColor(new THREE.CanvasTexture(cuCanvas), 1, 1);

  // 7. Tire Tread Texture
  const [tCanvas, tCtx] = makeCanvas(128, 256);
  const [tbCanvas, tbCtx] = makeCanvas(128, 256);
  tCtx.fillStyle = '#141518';
  tCtx.fillRect(0, 0, 128, 256);
  tbCtx.fillStyle = '#282828';
  tbCtx.fillRect(0, 0, 128, 256);

  tbCtx.fillStyle = '#dcdcdc';
  tCtx.fillStyle = '#202227';
  for (let y = 0; y < 256; y += 16) {
    tCtx.fillRect(52, y + 2, 24, 11);
    tbCtx.fillRect(52, y + 2, 24, 11);
    tCtx.fillRect(6, y + 2, 34, 10);
    tCtx.fillRect(88, y + 7, 34, 10);
    tbCtx.fillRect(6, y + 2, 34, 10);
    tbCtx.fillRect(88, y + 7, 34, 10);
  }
  const tireTreadMap = prepColor(new THREE.CanvasTexture(tCanvas), 1, 2);
  const tireTreadBump = prepData(new THREE.CanvasTexture(tbCanvas), 1, 2);

  // 8. Soft Radial Dark Contact Shadow Map
  const [csCanvas, csCtx] = makeCanvas(128, 256);
  const grad = csCtx.createRadialGradient(64, 128, 16, 64, 128, 116);
  grad.addColorStop(0, 'rgba(0,0,0,0.92)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.52)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = grad;
  csCtx.fillRect(0, 0, 128, 256);
  const contactShadowMap = new THREE.CanvasTexture(csCanvas);
  disposable.push(contactShadowMap);

  // 9. Automotive Pebble-Grain Leather Map & Bump (for curved SUV dash, console, wheel & seats)
  const lSize = 256;
  const [lCanvas, lCtx] = makeCanvas(lSize, lSize);
  const [lbCanvas, lbCtx] = makeCanvas(lSize, lSize);
  const lImg = lCtx.createImageData(lSize, lSize);
  const lbImg = lbCtx.createImageData(lSize, lSize);
  for (let y = 0; y < lSize; y++) {
    for (let x = 0; x < lSize; x++) {
      const u = x / lSize;
      const v = y / lSize;
      const macro = fbm(u * 6, v * 6, 2);
      const cell = Math.sin(u * 120 + macro * 2.5) * Math.sin(v * 120 + macro * 2.5) * 0.5 + 0.5;
      const micro = hash2D(x * 1.9, y * 1.9);
      const shade = 212 + (macro - 0.5) * 20 + (cell - 0.5) * 22 + (micro - 0.5) * 14;
      const idx = (y * lSize + x) * 4;
      lImg.data[idx] = Math.max(0, Math.min(255, shade));
      lImg.data[idx + 1] = Math.max(0, Math.min(255, shade));
      lImg.data[idx + 2] = Math.max(0, Math.min(255, shade));
      lImg.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, 90 + cell * 115 + micro * 35));
      lbImg.data[idx] = bv;
      lbImg.data[idx + 1] = bv;
      lbImg.data[idx + 2] = bv;
      lbImg.data[idx + 3] = 255;
    }
  }
  lCtx.putImageData(lImg, 0, 0);
  lbCtx.putImageData(lbImg, 0, 0);
  const leatherMap = prepColor(new THREE.CanvasTexture(lCanvas), 3, 3);
  const leatherBump = prepData(new THREE.CanvasTexture(lbCanvas), 3, 3);

  // 10. Soft Dust / Smoke Particle Sprite
  const [dCanvas, dCtx] = makeCanvas(64, 64);
  const dGrad = dCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  dGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
  dGrad.addColorStop(0.45, 'rgba(255,255,255,0.52)');
  dGrad.addColorStop(1, 'rgba(255,255,255,0)');
  dCtx.fillStyle = dGrad;
  dCtx.fillRect(0, 0, 64, 64);
  const dustSpriteMap = new THREE.CanvasTexture(dCanvas);
  disposable.push(dustSpriteMap);

  return {
    asphaltMap,
    asphaltNormal,
    asphaltRough,
    sandMap,
    sandNormal,
    sandRough,
    sandstoneMap,
    sandstoneNormal,
    sandstoneRough,
    sandstoneBump,
    plasterMap,
    plasterNormal,
    plasterRough,
    shutterMap,
    shutterBump,
    curbMap,
    tireTreadMap,
    tireTreadBump,
    leatherMap,
    leatherBump,
    contactShadowMap,
    dustSpriteMap,
    dispose: () => {
      disposable.forEach((t) => t.dispose());
    },
  };
}

export function createHighwaySignTexture(lines: string[], maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = '#0d5e37';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 140);

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (lines.length === 1) {
    ctx.font = 'bold 42px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(lines[0], 256, 82);
  } else {
    ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(lines[0], 256, 56);
    ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(lines[1], 256, 108);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export function createHoardingTexture(
  title: string,
  subtitle: string,
  bgColor: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 160);

  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(130, 0);
  ctx.lineTo(70, 160);
  ctx.lineTo(0, 160);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.78)';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 144);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 44px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(title, 256, 62);

  ctx.fillStyle = '#fde68a';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, 256, 114);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export function createClockFaceTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f7efe0';
  ctx.beginPath();
  ctx.arc(128, 128, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5c3318';
  ctx.lineWidth = 10;
  ctx.stroke();

  ctx.strokeStyle = '#23160c';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.lineWidth = i % 3 === 0 ? 7 : 3;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 86, 128 + Math.sin(a) * 86);
    ctx.lineTo(128 + Math.cos(a) * 106, 128 + Math.sin(a) * 106);
    ctx.stroke();
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128 + 38, 128 + 52);
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128 + 70, 128 + 18);
  ctx.stroke();
  ctx.fillStyle = '#9a3412';
  ctx.beginPath();
  ctx.arc(128, 128, 9, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createInfotainmentTexture(vehicleName: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  // Deep slate CarPlay / Android Auto style background
  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 0, 512, 256);

  // Left navigation map pane (Sikar Kalyan Circle)
  const mapX = 14;
  const mapY = 14;
  const mapW = 304;
  const mapH = 190;
  ctx.fillStyle = '#111a26';
  ctx.fillRect(mapX, mapY, mapW, mapH);

  // Subtle city blocks grid
  ctx.fillStyle = '#192536';
  ctx.fillRect(mapX + 20, mapY + 20, 92, 56);
  ctx.fillRect(mapX + 190, mapY + 18, 94, 58);
  ctx.fillRect(mapX + 22, mapY + 114, 90, 60);
  ctx.fillRect(mapX + 192, mapY + 114, 92, 60);

  // Roads crossing Kalyan Circle
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(mapX + mapW * 0.5, mapY);
  ctx.lineTo(mapX + mapW * 0.5, mapY + mapH);
  ctx.moveTo(mapX, mapY + mapH * 0.5);
  ctx.lineTo(mapX + mapW, mapY + mapH * 0.5);
  ctx.stroke();

  // Blue active navigation route line heading into Ghanta Ghar
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(mapX + mapW * 0.5, mapY + mapH - 10);
  ctx.lineTo(mapX + mapW * 0.5, mapY + mapH * 0.5 + 24);
  ctx.stroke();

  // Kalyan Circle ring
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(mapX + mapW * 0.5, mapY + mapH * 0.5, 28, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(mapX + mapW * 0.5, mapY + mapH * 0.5, 8, 0, Math.PI * 2);
  ctx.fill();

  // Route banner inside map
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.fillRect(mapX + 10, mapY + 10, 178, 36);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('▲ GHANTA GHAR', mapX + 20, mapY + 26);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '11px monospace';
  ctx.fillText('KALYAN CIRCLE · 0.1 KM', mapX + 20, mapY + 40);

  // Right widget column: Clock + Media card
  ctx.fillStyle = '#131b29';
  ctx.fillRect(330, 14, 168, 86);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 30px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('17:42', 414, 54);
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('SIKAR · 29°C CLEAR', 414, 80);

  ctx.fillStyle = '#162032';
  ctx.fillRect(330, 112, 168, 92);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(344, 128, 40, 40);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('♪', 364, 155);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('Desert Drive', 394, 144);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '11px sans-serif';
  ctx.fillText(vehicleName.split(' ')[0].toUpperCase(), 394, 162);
  ctx.fillStyle = '#334155';
  ctx.fillRect(344, 182, 140, 4);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(344, 182, 82, 4);

  // Bottom climate bar
  ctx.fillStyle = '#0d131d';
  ctx.fillRect(14, 214, 484, 32);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('21.5°C', 32, 235);
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'center';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('AUTO   AC   A/C MAX   NAV   MEDIA   PHONE', 256, 235);
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'right';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('22.0°C', 480, 235);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function drawCockpitCluster(
  ctx: CanvasRenderingContext2D,
  speedKmh: number,
  rpmRatio: number,
  gearLabel: string,
  leftBlink: boolean,
  rightBlink: boolean,
  highBeam: boolean,
  engineOn: boolean,
): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.fillStyle = '#05080f';
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal bezel accent lines
  ctx.fillStyle = 'rgba(56,189,248,0.18)';
  ctx.fillRect(18, 8, w - 36, 2);
  ctx.fillRect(18, h - 10, w - 36, 2);

  if (!engineOn) {
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PRESS START ENGINE', w * 0.5, h * 0.54);
    return;
  }

  // Left Speedometer Dial
  ctx.strokeStyle = 'rgba(56,189,248,0.22)';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(110, 78, 52, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();

  const speedFrac = Math.min(1, speedKmh / 180);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(110, 78, 52, Math.PI * 0.75, Math.PI * 0.75 + speedFrac * Math.PI * 1.5);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(speedKmh)}`, 110, 82);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('KM/H', 110, 102);

  // Right Tachometer Dial
  ctx.strokeStyle = 'rgba(245,158,11,0.2)';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(402, 78, 52, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();

  ctx.strokeStyle = rpmRatio > 0.8 ? '#ef4444' : '#f59e0b';
  ctx.beginPath();
  ctx.arc(402, 78, 52, Math.PI * 0.75, Math.PI * 0.75 + Math.min(1, rpmRatio) * Math.PI * 1.5);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 28px monospace';
  ctx.fillText((rpmRatio * 5).toFixed(1), 402, 82);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('RPM x1000', 402, 102);

  // Center Gear & Fuel / Temp mini-bars
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 46px monospace';
  ctx.fillText(gearLabel, w * 0.5, 88);

  // Fuel bar left & temp bar right
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(190, 114, 52, 6);
  ctx.fillRect(270, 114, 52, 6);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(190, 114, 38, 6);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(270, 114, 28, 6);
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 9px monospace';
  ctx.fillText('F', 184, 120);
  ctx.fillText('C', 264, 120);

  // Turn indicators & high beam icons
  ctx.fillStyle = leftBlink ? '#22c55e' : 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(202, 34);
  ctx.lineTo(218, 23);
  ctx.lineTo(218, 45);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = rightBlink ? '#22c55e' : 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(310, 34);
  ctx.lineTo(294, 23);
  ctx.lineTo(294, 45);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = highBeam ? '#3b82f6' : 'rgba(255,255,255,0.12)';
  ctx.fillRect(245, 27, 22, 13);
}

import * as THREE from 'three';
import { PLANET_LOD_SPECS, PlanetLodTier } from '../physics/planetLod';

export interface LowLodEarthMoonMaterials {
  earthMaterial: THREE.MeshStandardMaterial;
  moonMaterial: THREE.MeshStandardMaterial;
  disposables: Array<{ dispose: () => void }>;
}

export interface EarthMoonBundle {
  tier: 'medium' | 'high';
  earthMaterial: THREE.ShaderMaterial;
  cloudMaterial: THREE.ShaderMaterial;
  atmosphereMaterial: THREE.ShaderMaterial;
  moonMaterial: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
  materials: THREE.Material[];
}

export interface EarthMoonTextureSet {
  earthAlbedo: THREE.DataTexture;
  earthNormal: THREE.DataTexture;
  earthSpec: THREE.DataTexture;
  earthNight: THREE.DataTexture;
  earthCloud: THREE.DataTexture;
  moonAlbedo: THREE.DataTexture;
  moonNormal: THREE.DataTexture;
  moonBump: THREE.DataTexture;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hash3(ix: number, iy: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise3D(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;

  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return nxy0 + (nxy1 - nxy0) * uz;
}

function fbm3D(x: number, y: number, z: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise3D(x * freq, y * freq, z * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return sum;
}

function ridgedFbm3D(x: number, y: number, z: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise3D(x * freq, y * freq, z * freq) * 2 - 1);
    sum += amp * n * n;
    freq *= 2.12;
    amp *= 0.5;
  }
  return sum;
}

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface CachedRawEarth {
  width: number;
  height: number;
  albedo: Uint8Array;
  normal: Uint8Array;
  spec: Uint8Array;
  night: Uint8Array;
  clouds: Uint8Array;
}

interface CachedRawMoon {
  width: number;
  height: number;
  albedo: Uint8Array;
  normal: Uint8Array;
  bump: Uint8Array;
}

const cachedRawEarthByKey = new Map<string, CachedRawEarth>();
const cachedRawMoonByKey = new Map<string, CachedRawMoon>();
let cachedLowEarthCanvas: HTMLCanvasElement | null = null;
let cachedLowMoonCanvas: HTMLCanvasElement | null = null;

function createLowLodEarthCanvas(width: number, height: number): HTMLCanvasElement {
  if (cachedLowEarthCanvas && cachedLowEarthCanvas.width === width && cachedLowEarthCanvas.height === height) {
    return cachedLowEarthCanvas;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Deep ocean gradient
  const ocean = ctx.createLinearGradient(0, 0, 0, height);
  ocean.addColorStop(0, '#0c2c5c');
  ocean.addColorStop(0.5, '#0b4b8a');
  ocean.addColorStop(1, '#0c2c5c');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, width, height);

  // Stylized low-res continental blocks (instant <0.2ms paint)
  const rng = seededRng(314159);
  const clusters = [
    { cx: 0.22, cy: 0.36, rx: 0.11, ry: 0.14, desert: false },
    { cx: 0.30, cy: 0.64, rx: 0.06, ry: 0.16, desert: false },
    { cx: 0.53, cy: 0.32, rx: 0.09, ry: 0.10, desert: false },
    { cx: 0.57, cy: 0.56, rx: 0.08, ry: 0.17, desert: true },
    { cx: 0.74, cy: 0.36, rx: 0.13, ry: 0.14, desert: false },
    { cx: 0.83, cy: 0.68, rx: 0.06, ry: 0.08, desert: true },
  ];
  for (const c of clusters) {
    for (let i = 0; i < 6; i++) {
      const px = (c.cx + (rng() - 0.5) * c.rx) * width;
      const py = (c.cy + (rng() - 0.5) * c.ry) * height;
      const rad = (0.025 + rng() * 0.04) * width;
      ctx.fillStyle = c.desert && rng() > 0.45 ? '#b89a5c' : '#2e7d47';
      ctx.beginPath();
      ctx.ellipse(px, py, rad * 1.2, rad * 0.85, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Polar ice caps
  ctx.fillStyle = '#ddebf7';
  ctx.fillRect(0, 0, width, Math.max(2, Math.round(height * 0.09)));
  ctx.fillRect(0, height - Math.max(2, Math.round(height * 0.09)), width, Math.max(2, Math.round(height * 0.09)));

  // Subtle wispy low-res cloud flecks
  ctx.fillStyle = 'rgba(244, 249, 255, 0.38)';
  for (let i = 0; i < 16; i++) {
    ctx.fillRect(
      Math.floor(rng() * width),
      Math.floor((0.12 + rng() * 0.76) * height),
      Math.max(2, Math.floor((0.04 + rng() * 0.09) * width)),
      Math.max(1, Math.floor(0.05 * height))
    );
  }

  cachedLowEarthCanvas = canvas;
  return canvas;
}

function createLowLodMoonCanvas(width: number, height: number): HTMLCanvasElement {
  if (cachedLowMoonCanvas && cachedLowMoonCanvas.width === width && cachedLowMoonCanvas.height === height) {
    return cachedLowMoonCanvas;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const rng = seededRng(19690720);

  ctx.fillStyle = '#a8a6a1';
  ctx.fillRect(0, 0, width, height);
  // Dark basaltic maria patches
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = `rgba(82, 80, 77, ${0.35 + rng() * 0.35})`;
    ctx.beginPath();
    ctx.ellipse(
      rng() * width,
      (0.2 + rng() * 0.6) * height,
      (0.06 + rng() * 0.1) * width,
      (0.08 + rng() * 0.12) * height,
      rng() * Math.PI,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  // Pixelated crater specks
  for (let i = 0; i < 24; i++) {
    const shade = Math.floor(110 + rng() * 90);
    ctx.fillStyle = `rgb(${shade}, ${shade - 2}, ${shade - 5})`;
    ctx.fillRect(Math.floor(rng() * width), Math.floor(rng() * height), 2, 2);
  }

  cachedLowMoonCanvas = canvas;
  return canvas;
}

/**
 * Instant (<0.5ms) low-pixelated proxy materials for Earth & Moon when viewed from full Solar System zoom-out.
 * Uses NearestFilter magnification and skips mipmaps & heavy shaders until the user zooms closer.
 */
export function createLowLodEarthMoonMaterials(): LowLodEarthMoonMaterials {
  const spec = PLANET_LOD_SPECS.low;
  const earthCanvas = createLowLodEarthCanvas(spec.earthTexW, spec.earthTexH);
  const moonCanvas = createLowLodMoonCanvas(spec.moonTexW, spec.moonTexH);

  const earthTex = new THREE.CanvasTexture(earthCanvas);
  earthTex.colorSpace = THREE.SRGBColorSpace;
  earthTex.wrapS = THREE.RepeatWrapping;
  earthTex.minFilter = THREE.LinearFilter;
  earthTex.magFilter = THREE.NearestFilter;
  earthTex.generateMipmaps = false;
  earthTex.needsUpdate = true;

  const moonTex = new THREE.CanvasTexture(moonCanvas);
  moonTex.colorSpace = THREE.SRGBColorSpace;
  moonTex.wrapS = THREE.RepeatWrapping;
  moonTex.minFilter = THREE.LinearFilter;
  moonTex.magFilter = THREE.NearestFilter;
  moonTex.generateMipmaps = false;
  moonTex.needsUpdate = true;

  const earthMaterial = new THREE.MeshStandardMaterial({
    map: earthTex,
    roughness: 0.78,
    metalness: 0.05,
  });

  const moonMaterial = new THREE.MeshStandardMaterial({
    map: moonTex,
    roughness: 0.94,
    metalness: 0.02,
  });

  return {
    earthMaterial,
    moonMaterial,
    disposables: [earthTex, moonTex, earthMaterial, moonMaterial],
  };
}

function buildNormalDataFromHeight(
  height: Float32Array,
  width: number,
  heightPx: number,
  strength: number
): Uint8Array {
  const data = new Uint8Array(width * heightPx * 4);
  for (let y = 0; y < heightPx; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(heightPx - 1, y + 1);
    for (let x = 0; x < width; x++) {
      const xm = (x - 1 + width) % width;
      const xp = (x + 1) % width;

      const tl = height[ym * width + xm];
      const t = height[ym * width + x];
      const tr = height[ym * width + xp];
      const l = height[y * width + xm];
      const r = height[y * width + xp];
      const bl = height[yp * width + xm];
      const b = height[yp * width + x];
      const br = height[yp * width + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;

      let nx = -dx;
      let ny = -dy;
      let nz = 1;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * width + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  return data;
}

function wrapDataTexture(
  data: Uint8Array,
  width: number,
  heightPx: number,
  isSrgb: boolean,
  maxAnisotropy: number
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, width, heightPx, THREE.RGBAFormat);
  if (isSrgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

interface BasinVec {
  x: number;
  y: number;
  z: number;
  rad: number;
  cosMax: number;
  w: number;
}

const EARTH_BASIN_VECS: BasinVec[] = [
  // North America
  { lon: -1.78, lat: 0.72, rad: 0.62, w: 0.52 },
  { lon: -1.55, lat: 0.42, rad: 0.34, w: 0.36 },
  // South America
  { lon: -1.08, lat: -0.28, rad: 0.44, w: 0.54 },
  { lon: -1.16, lat: -0.66, rad: 0.25, w: 0.42 },
  // Greenland
  { lon: -0.74, lat: 1.24, rad: 0.24, w: 0.48 },
  // Europe
  { lon: 0.26, lat: 0.88, rad: 0.36, w: 0.44 },
  // Africa
  { lon: 0.36, lat: 0.16, rad: 0.52, w: 0.58 },
  { lon: 0.44, lat: -0.34, rad: 0.34, w: 0.48 },
  // Asia
  { lon: 1.38, lat: 0.82, rad: 0.72, w: 0.56 },
  { lon: 1.72, lat: 0.46, rad: 0.48, w: 0.48 },
  { lon: 1.36, lat: 0.32, rad: 0.28, w: 0.42 }, // India
  // Australia
  { lon: 2.34, lat: -0.44, rad: 0.34, w: 0.50 },
  // Maritime SE Asia
  { lon: 1.98, lat: -0.04, rad: 0.28, w: 0.26 },
].map((b) => ({
  x: Math.cos(b.lat) * Math.cos(b.lon),
  y: Math.sin(b.lat),
  z: Math.cos(b.lat) * Math.sin(b.lon),
  rad: b.rad,
  cosMax: Math.cos(Math.min(Math.PI, b.rad * 1.45)),
  w: b.w,
}));

class EarthRawSliceJob {
  readonly width: number;
  readonly heightPx: number;
  private readonly key: string;
  private readonly albedo: Uint8Array;
  private readonly spec: Uint8Array;
  private readonly night: Uint8Array;
  private readonly clouds: Uint8Array;
  private readonly heightField: Float32Array;
  private nextRow = 0;
  private result: CachedRawEarth | null = null;

  constructor(width: number, heightPx: number) {
    this.width = width;
    this.heightPx = heightPx;
    this.key = `${width}x${heightPx}`;
    const cached = cachedRawEarthByKey.get(this.key);
    if (cached) {
      this.result = cached;
      this.albedo = cached.albedo;
      this.spec = cached.spec;
      this.night = cached.night;
      this.clouds = cached.clouds;
      this.heightField = new Float32Array(0);
      this.nextRow = heightPx;
      return;
    }
    this.albedo = new Uint8Array(width * heightPx * 4);
    this.spec = new Uint8Array(width * heightPx * 4);
    this.night = new Uint8Array(width * heightPx * 4);
    this.clouds = new Uint8Array(width * heightPx * 4);
    this.heightField = new Float32Array(width * heightPx);
  }

  get done(): boolean {
    return this.result !== null;
  }

  getResult(): CachedRawEarth | null {
    return this.result;
  }

  step(maxRows: number): boolean {
    if (this.result) return true;
    const width = this.width;
    const heightPx = this.heightPx;
    const endRow = Math.min(heightPx, this.nextRow + Math.max(1, maxRows));
    const { albedo, spec, night, clouds, heightField } = this;
    const basinVecs = EARTH_BASIN_VECS;

    for (let py = this.nextRow; py < endRow; py++) {
      // Flip V for DataTexture (row 0 = south pole, row H-1 = north pole)
      const v = py / (heightPx - 1);
      const lat = (v - 0.5) * Math.PI;
      const cosLat = Math.cos(lat);
      const sinLat = Math.sin(lat);
      const absLat = Math.abs(lat);

    for (let px = 0; px < width; px++) {
      const u = px / width;
      const lon = (u - 0.5) * Math.PI * 2;
      const sx = cosLat * Math.cos(lon);
      const sy = sinLat;
      const sz = cosLat * Math.sin(lon);

      // Macro continental tectonic mask (cosine pre-rejection avoids expensive Math.acos)
      let continentBias = -0.22;
      for (let i = 0; i < basinVecs.length; i++) {
        const bv = basinVecs[i];
        const dot = sx * bv.x + sy * bv.y + sz * bv.z;
        if (dot > bv.cosMax) {
          const angDist = Math.acos(clamp(dot, -1, 1));
          const k = 1 - smoothstep(bv.rad * 0.25, bv.rad * 1.45, angDist);
          continentBias = Math.max(continentBias, -0.22 + k * bv.w);
        }
      }
      // Antarctica ice continent
      if (lat < -1.16) {
        continentBias = Math.max(continentBias, 0.32 * smoothstep(-1.14, -1.32, lat));
      }

      // Multi-scale seamless 3D spherical FBM coastline & relief
      const warpX = fbm3D(sx * 2.4 + 4.1, sy * 2.4 - 1.7, sz * 2.4 + 2.3, 3) - 0.5;
      const warpY = fbm3D(sx * 2.4 - 3.2, sy * 2.4 + 5.1, sz * 2.4 - 0.8, 3) - 0.5;
      const warpZ = fbm3D(sx * 2.4 + 1.4, sy * 2.4 + 2.9, sz * 2.4 - 4.5, 3) - 0.5;

      const baseNoise = fbm3D(
        (sx + warpX * 0.28) * 3.2 + 11.3,
        (sy + warpY * 0.28) * 3.2 - 7.1,
        (sz + warpZ * 0.28) * 3.2 + 3.7,
        5
      );
      const detailNoise = fbm3D(sx * 12.5 - 2.1, sy * 12.5 + 8.3, sz * 12.5 - 6.4, 4);
      const microNoise = valueNoise3D(sx * 36.0 + 1.2, sy * 36.0 - 4.7, sz * 36.0 + 8.1);
      const mountainRidge = ridgedFbm3D(sx * 7.6 + 5.2, sy * 7.6 - 3.8, sz * 7.6 + 1.9, 4);

      const rawElev =
        continentBias +
        (baseNoise - 0.46) * 0.88 +
        (detailNoise - 0.5) * 0.25 +
        (microNoise - 0.5) * 0.055;
      const seaLevel = 0.04;
      const isLand = rawElev > seaLevel;

      const idx = (py * width + px) * 4;

      if (!isLand) {
        // Bathymetric ocean shading: deep abyssal blue -> turquoise continental shelf near shore
        const depth = clamp((seaLevel - rawElev) / 0.42, 0, 1);
        const shelf = 1 - smoothstep(0.0, 0.16, depth);
        const mid = 1 - smoothstep(0.12, 0.72, depth);

        let r = lerp(5, 11, mid) + shelf * 24;
        let g = lerp(21, 56, mid) + shelf * 86;
        let b = lerp(54, 112, mid) + shelf * 78;

        // Arctic sea ice pack
        const iceNoise = detailNoise * 0.12;
        const arcticIce = smoothstep(1.26, 1.44, absLat + iceNoise);
        if (arcticIce > 0.01) {
          r = lerp(r, 224, arcticIce);
          g = lerp(g, 236, arcticIce);
          b = lerp(b, 246, arcticIce);
        }

        albedo[idx] = clamp(Math.round(r), 0, 255);
        albedo[idx + 1] = clamp(Math.round(g), 0, 255);
        albedo[idx + 2] = clamp(Math.round(b), 0, 255);
        albedo[idx + 3] = 255;

        // Glossy specular mask on liquid water (zero on sea ice)
        const waterSpec = Math.round((1 - arcticIce) * 235);
        spec[idx] = waterSpec;
        spec[idx + 1] = waterSpec;
        spec[idx + 2] = waterSpec;
        spec[idx + 3] = 255;

        // Subtle oceanic trench bathymetry height (flat surface for normal map)
        heightField[py * width + px] = arcticIce * 0.04;

        night[idx] = 0;
        night[idx + 1] = 0;
        night[idx + 2] = 0;
        night[idx + 3] = 255;
      } else {
        const landElev = clamp((rawElev - seaLevel) / 0.52, 0, 1);
        const mountainMask = smoothstep(0.22, 0.65, landElev) * smoothstep(0.32, 0.78, mountainRidge);
        const elev = clamp(landElev * 0.65 + mountainMask * 0.72, 0, 1);

        // Moisture + latitude climate biomes
        const moisture = fbm3D(sx * 4.4 - 9.1, sy * 4.4 + 4.3, sz * 4.4 + 7.2, 4);
        const subtropicalBelt = Math.exp(-Math.pow((absLat - 0.42) / 0.26, 2));
        const aridity = clamp(subtropicalBelt * 0.78 + (0.54 - moisture) * 0.92, 0, 1);

        // Lush forest -> savanna -> golden Sahara/Outback desert
        let r = lerp(28, 72, moisture);
        let g = lerp(74, 114, moisture);
        let b = lerp(36, 46, moisture);

        // Arid desert blend
        const desertT = smoothstep(0.46, 0.78, aridity);
        r = lerp(r, 198 + (detailNoise - 0.5) * 32, desertT);
        g = lerp(g, 162 + (detailNoise - 0.5) * 26, desertT);
        b = lerp(b, 110 + (detailNoise - 0.5) * 20, desertT);

        // High-latitude boreal tundra
        const tundraT = smoothstep(0.95, 1.24, absLat);
        r = lerp(r, 112, tundraT * 0.7);
        g = lerp(g, 116, tundraT * 0.7);
        b = lerp(b, 102, tundraT * 0.7);

        // Rocky alpine mountains & snow-capped peaks
        const rockT = smoothstep(0.42, 0.72, elev);
        r = lerp(r, 118 + (detailNoise - 0.5) * 26, rockT);
        g = lerp(g, 110 + (detailNoise - 0.5) * 24, rockT);
        b = lerp(b, 102 + (detailNoise - 0.5) * 20, rockT);

        const snowLine = 0.76 - absLat * 0.22;
        const snowT = Math.max(
          smoothstep(snowLine, snowLine + 0.16, elev),
          smoothstep(1.18, 1.32, absLat + (detailNoise - 0.5) * 0.1)
        );
        r = lerp(r, 232, snowT);
        g = lerp(g, 240, snowT);
        b = lerp(b, 248, snowT);

        albedo[idx] = clamp(Math.round(r), 0, 255);
        albedo[idx + 1] = clamp(Math.round(g), 0, 255);
        albedo[idx + 2] = clamp(Math.round(b), 0, 255);
        albedo[idx + 3] = 255;

        // Land is matte (slight specular on snow/ice)
        const landSpec = Math.round(snowT * 50 + 12);
        spec[idx] = landSpec;
        spec[idx + 1] = landSpec;
        spec[idx + 2] = landSpec;
        spec[idx + 3] = 255;

        // Real 3D elevation heightfield for Sobel normal map relief
        heightField[py * width + px] = 0.08 + elev * 0.92;

        // Night-side city lights: realistic NASA Black Marble coastal & temperate urban webs
        const coastalFactor = 1 - smoothstep(0.0, 0.52, landElev);
        const tempZone = 1 - smoothstep(1.02, 1.24, absLat);
        const notDesert = 1 - smoothstep(0.68, 0.94, desertT);
        const habitability = (0.35 + 0.65 * coastalFactor) * tempZone * notDesert * (1 - snowT);
        const urbanRegion = fbm3D(sx * 10.5 + 3.4, sy * 10.5 - 6.2, sz * 10.5 + 9.1, 4);
        const metroSparks = valueNoise3D(sx * 42.0 - 1.3, sy * 42.0 + 5.7, sz * 42.0 - 2.9);
        const fineSparks = valueNoise3D(sx * 92.0 + 4.1, sy * 92.0 - 3.4, sz * 92.0 + 7.2);
        const metroHubs = smoothstep(0.46, 0.72, urbanRegion) * smoothstep(0.44, 0.78, metroSparks);
        const highwayWeb = smoothstep(0.50, 0.74, urbanRegion) * smoothstep(0.58, 0.88, fineSparks) * 0.72;
        const cLum = clamp((metroHubs * 1.45 + highwayWeb) * habitability * 1.55, 0, 1);
        night[idx] = Math.round(cLum * 255);
        night[idx + 1] = Math.round(cLum * 204);
        night[idx + 2] = Math.round(cLum * 124);
        night[idx + 3] = 255;
      }

      // Seamless 3D swirling cyclonic cloud deck (domain-warped FBM + jetstream bands)
      const swirlAngle = Math.sin(lat * 4.0) * 0.45;
      const cwX = fbm3D(sx * 3.8 + 15.1, sy * 3.8 - 4.2, sz * 3.8 + 6.7, 3) - 0.5;
      const cwZ = fbm3D(sx * 3.8 - 8.4, sy * 3.8 + 9.5, sz * 3.8 - 2.3, 3) - 0.5;
      const cloudMacro = fbm3D(
        (sx + cwX * 0.42) * 3.6 + swirlAngle,
        (sy + cwZ * 0.28) * 4.8,
        (sz + cwZ * 0.42) * 3.6 - swirlAngle,
        5
      );
      const cloudWisp = fbm3D(sx * 11.2 - cwZ * 1.4, sy * 11.2 + cwX * 1.1, sz * 11.2, 3);
      const cycloneBand = 0.1 * Math.cos(lat * 6.0);
      const cloudDensity = smoothstep(0.49, 0.77, cloudMacro * 0.74 + cloudWisp * 0.28 + cycloneBand);
      const cByte = clamp(Math.round(cloudDensity * 255), 0, 255);
      clouds[idx] = 248;
      clouds[idx + 1] = 251;
      clouds[idx + 2] = 255;
      clouds[idx + 3] = cByte;
    }
  }

    this.nextRow = endRow;
    if (this.nextRow >= heightPx) {
      const normalData = buildNormalDataFromHeight(heightField, width, heightPx, 2.9);
      const raw: CachedRawEarth = {
        width,
        height: heightPx,
        albedo,
        normal: normalData,
        spec,
        night,
        clouds,
      };
      cachedRawEarthByKey.set(this.key, raw);
      this.result = raw;
      return true;
    }
    return false;
  }
}

interface LunarMare {
  x: number;
  y: number;
  z: number;
  rad: number;
  cosMax: number;
  depth: number;
}

interface LunarCrater {
  x: number;
  y: number;
  z: number;
  rad: number;
  cosMax: number;
  depth: number;
  hasPeak: boolean;
  hasRays: boolean;
}

let cachedLunarGeometryData: { maria: LunarMare[]; craters: LunarCrater[] } | null = null;

function getLunarGeometryData(): { maria: LunarMare[]; craters: LunarCrater[] } {
  if (cachedLunarGeometryData) return cachedLunarGeometryData;
  const rng = seededRng(19690720);

  // Near-side dark basaltic Maria basins (placed around lon ~ 0 so tidal lock faces Earth)
  const maria: LunarMare[] = [
    { lon: -0.25, lat: 0.42, rad: 0.36, depth: 0.72 }, // Mare Imbrium
    { lon: -0.62, lat: 0.14, rad: 0.42, depth: 0.68 }, // Oceanus Procellarum
    { lon: 0.28, lat: 0.16, rad: 0.28, depth: 0.74 }, // Mare Tranquillitatis
    { lon: 0.24, lat: 0.45, rad: 0.22, depth: 0.66 }, // Mare Serenitatis
    { lon: 0.56, lat: 0.28, rad: 0.18, depth: 0.70 }, // Mare Crisium
    { lon: -0.18, lat: -0.26, rad: 0.24, depth: 0.62 }, // Mare Nubium
    { lon: 0.44, lat: -0.18, rad: 0.22, depth: 0.64 }, // Mare Fecunditatis
  ].map((m) => ({
    x: Math.cos(m.lat) * Math.cos(m.lon),
    y: Math.sin(m.lat),
    z: Math.cos(m.lat) * Math.sin(m.lon),
    rad: m.rad,
    cosMax: Math.cos(m.rad * 1.25),
    depth: m.depth,
  }));

  const craters: LunarCrater[] = [];
  const featured = [
    { lon: -0.19, lat: -0.74, rad: 0.13, depth: 0.55, hasPeak: true, hasRays: true },
    { lon: -0.34, lat: 0.17, rad: 0.12, depth: 0.52, hasPeak: true, hasRays: true },
    { lon: 0.92, lat: 0.38, rad: 0.15, depth: 0.48, hasPeak: true, hasRays: false },
    { lon: -1.75, lat: -0.32, rad: 0.18, depth: 0.54, hasPeak: true, hasRays: true },
  ];
  for (const f of featured) {
    craters.push({
      x: Math.cos(f.lat) * Math.cos(f.lon),
      y: Math.sin(f.lat),
      z: Math.cos(f.lat) * Math.sin(f.lon),
      rad: f.rad,
      cosMax: Math.cos(f.hasRays ? f.rad * 3.6 : f.rad * 1.45),
      depth: f.depth,
      hasPeak: f.hasPeak,
      hasRays: f.hasRays,
    });
  }

  for (let i = 0; i < 145; i++) {
    const u1 = rng();
    const u2 = rng();
    const zc = 2 * u1 - 1;
    const phi = u2 * Math.PI * 2;
    const rc = Math.sqrt(Math.max(0, 1 - zc * zc));
    const sizeRoll = rng();
    const rad =
      sizeRoll < 0.14
        ? 0.08 + rng() * 0.09
        : sizeRoll < 0.45
          ? 0.035 + rng() * 0.045
          : 0.015 + rng() * 0.022;
    const hasRays = rad > 0.085 && rng() > 0.72;
    craters.push({
      x: rc * Math.cos(phi),
      y: zc,
      z: rc * Math.sin(phi),
      rad,
      cosMax: Math.cos(hasRays ? rad * 3.6 : rad * 1.45),
      depth: 0.22 + (rad / 0.17) * 0.34,
      hasPeak: rad > 0.075,
      hasRays,
    });
  }

  cachedLunarGeometryData = { maria, craters };
  return cachedLunarGeometryData;
}

class MoonRawSliceJob {
  readonly width: number;
  readonly heightPx: number;
  private readonly key: string;
  private readonly albedo: Uint8Array;
  private readonly bump: Uint8Array;
  private readonly heightField: Float32Array;
  private nextRow = 0;
  private result: CachedRawMoon | null = null;

  constructor(width: number, heightPx: number) {
    this.width = width;
    this.heightPx = heightPx;
    this.key = `${width}x${heightPx}`;
    const cached = cachedRawMoonByKey.get(this.key);
    if (cached) {
      this.result = cached;
      this.albedo = cached.albedo;
      this.bump = cached.bump;
      this.heightField = new Float32Array(0);
      this.nextRow = heightPx;
      return;
    }
    this.albedo = new Uint8Array(width * heightPx * 4);
    this.bump = new Uint8Array(width * heightPx * 4);
    this.heightField = new Float32Array(width * heightPx);
  }

  get done(): boolean {
    return this.result !== null;
  }

  getResult(): CachedRawMoon | null {
    return this.result;
  }

  step(maxRows: number): boolean {
    if (this.result) return true;
    const width = this.width;
    const heightPx = this.heightPx;
    const endRow = Math.min(heightPx, this.nextRow + Math.max(1, maxRows));
    const { albedo, bump, heightField } = this;
    const { maria, craters } = getLunarGeometryData();

    for (let py = this.nextRow; py < endRow; py++) {
    const v = py / (heightPx - 1);
    const lat = (v - 0.5) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);

    for (let px = 0; px < width; px++) {
      const u = px / width;
      const lon = (u - 0.5) * Math.PI * 2;
      const sx = cosLat * Math.cos(lon);
      const sy = sinLat;
      const sz = cosLat * Math.sin(lon);

      // Highland regolith micro-roughness
      const macroNoise = fbm3D(sx * 3.2 + 2.1, sy * 3.2 - 5.4, sz * 3.2 + 7.8, 4);
      const fineNoise = fbm3D(sx * 16.0 - 4.3, sy * 16.0 + 9.2, sz * 16.0 - 1.5, 3);
      const gritNoise = valueNoise3D(sx * 44.0, sy * 44.0, sz * 44.0);

      // Evaluate dark Maria basins
      let mareMask = 0;
      for (let i = 0; i < maria.length; i++) {
        const m = maria[i];
        const dot = sx * m.x + sy * m.y + sz * m.z;
        if (dot < m.cosMax) continue;
        const dist = Math.acos(clamp(dot, -1, 1));
        const distortedRad = m.rad * (0.82 + macroNoise * 0.42);
        if (dist < distortedRad) {
          const k = 1 - smoothstep(distortedRad * 0.35, distortedRad, dist);
          mareMask = Math.max(mareMask, k * m.depth);
        }
      }

      // Base elevation: highlands higher than flooded maria basins
      let h = 0.56 + (macroNoise - 0.5) * 0.24 + (fineNoise - 0.5) * 0.1 + (gritNoise - 0.5) * 0.04;
      h -= mareMask * 0.24;

      // Evaluate multi-scale impact craters
      let rayBright = 0;
      let rimBright = 0;
      let floorDark = 0;

      for (let i = 0; i < craters.length; i++) {
        const c = craters[i];
        const dot = sx * c.x + sy * c.y + sz * c.z;
        if (dot < c.cosMax) continue;
        const dist = Math.acos(clamp(dot, -1, 1));
        const q = dist / c.rad;

        if (q < 1.38) {
          if (q < 0.86) {
            const bowl = 1 - (q / 0.86) * (q / 0.86);
            h -= bowl * c.depth * 0.42;
            floorDark = Math.max(floorDark, bowl * 0.14);
            if (c.hasPeak && q < 0.26) {
              const peak = 1 - q / 0.26;
              h += peak * peak * c.depth * 0.2;
              rimBright = Math.max(rimBright, peak * 0.16);
            }
          } else {
            const rimBell = Math.exp(-Math.pow((q - 1.0) / 0.16, 2));
            h += rimBell * c.depth * 0.24;
            rimBright = Math.max(rimBright, rimBell * 0.24);
          }
        }

        if (c.hasRays && q > 0.9 && q < 3.6) {
          const rayAngle = Math.atan2(sy - c.y, sx - c.x + (sz - c.z) * 0.7);
          const streak = 0.5 + 0.5 * Math.sin(rayAngle * 11.0 + fineNoise * 4.5);
          const fade = (1 - smoothstep(0.95, 3.6, q)) * Math.pow(streak, 3.2);
          rayBright = Math.max(rayBright, fade * 0.34);
        }
      }

      const clampedH = clamp(h, 0.02, 0.98);
      heightField[py * width + px] = clampedH;

      let lum = lerp(0.74, 0.34, mareMask);
      lum += (macroNoise - 0.5) * 0.14 + (fineNoise - 0.5) * 0.12 + (gritNoise - 0.5) * 0.05;
      lum += rimBright * 0.28 + rayBright * 0.32 - floorDark * 0.18;
      lum = clamp(lum, 0.18, 0.94);

      const idx = (py * width + px) * 4;
      albedo[idx] = Math.round(lum * 238);
      albedo[idx + 1] = Math.round(lum * 236);
      albedo[idx + 2] = Math.round(lum * 232);
      albedo[idx + 3] = 255;

      const bVal = Math.round(clampedH * 255);
      bump[idx] = bVal;
      bump[idx + 1] = bVal;
      bump[idx + 2] = bVal;
      bump[idx + 3] = 255;
    }
  }

    this.nextRow = endRow;
    if (this.nextRow >= heightPx) {
      const normalData = buildNormalDataFromHeight(heightField, width, heightPx, 4.6);
      const raw: CachedRawMoon = {
        width,
        height: heightPx,
        albedo,
        normal: normalData,
        bump,
      };
      cachedRawMoonByKey.set(this.key, raw);
      this.result = raw;
      return true;
    }
    return false;
  }
}

const EARTH_SURFACE_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const EARTH_SURFACE_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

uniform sampler2D uAlbedoMap;
uniform sampler2D uNormalMap;
uniform sampler2D uSpecMap;
uniform sampler2D uNightMap;
uniform sampler2D uCloudMap;
uniform float uCloudOffsetU;
uniform vec3 uSunWorldPos;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunWorldPos - vWorldPos);

  // Build stable spherical tangent frame for normal-map relief
  vec3 upRef = abs(N.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 T = normalize(cross(upRef, N));
  vec3 B = cross(N, T);
  vec3 nMap = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
  vec3 pN = normalize(T * (nMap.x * 1.15) + B * (nMap.y * 1.15) + N * nMap.z);

  vec3 baseCol = texture2D(uAlbedoMap, vUv).rgb;
  float oceanSpecMask = texture2D(uSpecMap, vUv).r;
  vec3 nightLights = texture2D(uNightMap, vUv).rgb;

  // Macro & micro solar irradiance
  float macroNdotL = dot(N, L);
  float detailNdotL = max(dot(pN, L), 0.0);
  float dayMask = smoothstep(-0.14, 0.16, macroNdotL);

  // Soft cloud shadow projected slightly opposite the sun onto Earth's surface below!
  float sunEast = dot(T, L);
  float sunNorth = dot(B, L);
  vec2 shadowUv = vec2(fract(vUv.x + uCloudOffsetU - sunEast * 0.0048), clamp(vUv.y - sunNorth * 0.0048, 0.001, 0.999));
  float cloudShadowAlpha = texture2D(uCloudMap, shadowUv).a;
  float cloudShadow = 1.0 - cloudShadowAlpha * 0.42 * dayMask;

  // Diffuse sunlit surface with crisp topographic shading
  vec3 sunColor = vec3(1.03, 0.99, 0.94);
  vec3 diffuse = baseCol * sunColor * (0.04 + detailNdotL * 1.24) * cloudShadow;

  // Natural shimmering ocean sun-glint (broader micro-wave reflection, zero plastic glare)
  vec3 H = normalize(L + V);
  float ndoth = max(dot(pN, H), 0.0);
  float specWide = pow(ndoth, 16.0) * 0.22;
  float specCore = pow(ndoth, 58.0) * 0.30;
  vec3 oceanGlint = vec3(1.0, 0.93, 0.80) * (specWide + specCore) * oceanSpecMask * dayMask * cloudShadow;

  // Golden-amber atmospheric sunset scattering along the day-night terminator
  float terminator = exp(-pow((macroNdotL - 0.01) / 0.14, 2.0));
  vec3 twilightTint = vec3(0.96, 0.40, 0.15) * terminator * 0.22 * (0.45 + 0.55 * (1.0 - oceanSpecMask));

  // Subtle cosmic/moonlit ambient on night side so continents & oceans retain deep silhouette
  vec3 nightBase = baseCol * vec3(0.032, 0.052, 0.092);

  // Glowing golden city lights fade in organically across Earth's night hemisphere
  float nightMask = smoothstep(0.06, -0.18, macroNdotL);
  float cloudObscure = 1.0 - texture2D(uCloudMap, vec2(fract(vUv.x + uCloudOffsetU), vUv.y)).a * 0.42;
  vec3 cityGlow = nightLights * nightMask * cloudObscure * 2.35;

  // Sunlit Rayleigh aerial-perspective blue haze toward Earth's limb
  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.3);
  vec3 rimHaze = mix(vec3(0.20, 0.62, 1.0), vec3(0.98, 0.48, 0.22), terminator * 0.50)
               * fresnel * (0.06 + 0.66 * dayMask);

  vec3 finalCol = mix(nightBase, diffuse, dayMask) + oceanGlint + twilightTint + cityGlow + rimHaze;
  gl_FragColor = vec4(finalCol, 1.0);
}
`;

const EARTH_CLOUDS_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const EARTH_CLOUDS_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

uniform sampler2D uCloudMap;
uniform vec3 uSunWorldPos;

void main() {
  vec4 cSample = texture2D(uCloudMap, vUv);
  float alpha = cSample.a * 0.86;
  if (alpha < 0.015) discard;

  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(uSunWorldPos - vWorldPos);
  float ndotl = dot(N, L);

  float dayLit = smoothstep(-0.18, 0.22, ndotl);
  float sunsetBand = exp(-pow((ndotl + 0.01) / 0.13, 2.0));

  vec3 dayCol = vec3(0.98, 0.99, 1.0) * (0.28 + 0.82 * max(ndotl, 0.0));
  vec3 sunsetCol = vec3(1.0, 0.56, 0.28) * sunsetBand * 0.36;
  vec3 nightCol = vec3(0.04, 0.06, 0.10);

  vec3 col = mix(nightCol, dayCol, dayLit) + sunsetCol;
  // Slightly soften clouds on the deep night side so city lights shine clearly
  float finalAlpha = alpha * mix(0.28, 1.0, dayLit);
  gl_FragColor = vec4(col, finalAlpha);
}
`;

const EARTH_ATMO_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const EARTH_ATMO_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;

uniform vec3 uSunWorldPos;

void main() {
  // Rendered on BackSide so the atmosphere peaks cleanly near Earth's horizon and feathers to 0.0 in space
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunWorldPos - vWorldPos);

  float backFacing = clamp(dot(-N, V), 0.0, 1.0);
  float haloFalloff = pow(backFacing, 3.6) * smoothstep(0.0, 0.42, backFacing);

  float ndotl = dot(N, L);
  float sunSide = smoothstep(-0.30, 0.35, ndotl);
  float terminator = exp(-pow((ndotl - 0.02) / 0.24, 2.0));

  vec3 azureRayleigh = vec3(0.24, 0.66, 1.0);
  vec3 sunsetGlow = vec3(1.0, 0.46, 0.18);
  vec3 col = mix(azureRayleigh, sunsetGlow, terminator * 0.45) * haloFalloff * (0.10 + 1.55 * sunSide);

  float alpha = clamp(haloFalloff * (0.12 + 0.90 * sunSide), 0.0, 0.92);
  gl_FragColor = vec4(col, alpha);
}
`;

function wrapEarthMoonTextures(
  rawEarth: CachedRawEarth,
  rawMoon: CachedRawMoon,
  maxAnisotropy: number
): EarthMoonTextureSet {
  return {
    earthAlbedo: wrapDataTexture(rawEarth.albedo, rawEarth.width, rawEarth.height, true, maxAnisotropy),
    earthNormal: wrapDataTexture(rawEarth.normal, rawEarth.width, rawEarth.height, false, maxAnisotropy),
    earthSpec: wrapDataTexture(rawEarth.spec, rawEarth.width, rawEarth.height, false, maxAnisotropy),
    earthNight: wrapDataTexture(rawEarth.night, rawEarth.width, rawEarth.height, true, maxAnisotropy),
    earthCloud: wrapDataTexture(rawEarth.clouds, rawEarth.width, rawEarth.height, true, maxAnisotropy),
    moonAlbedo: wrapDataTexture(rawMoon.albedo, rawMoon.width, rawMoon.height, true, maxAnisotropy),
    moonNormal: wrapDataTexture(rawMoon.normal, rawMoon.width, rawMoon.height, false, maxAnisotropy),
    moonBump: wrapDataTexture(rawMoon.bump, rawMoon.width, rawMoon.height, false, maxAnisotropy),
  };
}

/**
 * Progressive, non-blocking Earth & Moon HD texture streamer.
 * Generates medium (256x128 / 192x96) and high (768x384 / 512x256) procedural PBR maps in row slices
 * across frames so zooming in never freezes the browser, while caching raw pixel buffers across tab switches.
 */
export class EarthMoonLodStreamer {
  private maxAnisotropy: number;
  private bundle: EarthMoonBundle | null = null;
  private activeJob: {
    tier: 'medium' | 'high';
    earthJob: EarthRawSliceJob;
    moonJob: MoonRawSliceJob;
  } | null = null;

  constructor(maxAnisotropy: number) {
    this.maxAnisotropy = maxAnisotropy;
  }

  public getBundle(): EarthMoonBundle | null {
    return this.bundle;
  }

  public getLoadedTier(): PlanetLodTier {
    return this.bundle ? this.bundle.tier : 'low';
  }

  public requestTier(tier: 'medium' | 'high'): void {
    if (this.bundle && this.bundle.tier === tier) {
      this.activeJob = null;
      return;
    }
    if (this.activeJob && this.activeJob.tier === tier) {
      return;
    }
    const spec = PLANET_LOD_SPECS[tier];
    this.activeJob = {
      tier,
      earthJob: new EarthRawSliceJob(spec.earthTexW, spec.earthTexH),
      moonJob: new MoonRawSliceJob(spec.moonTexW, spec.moonTexH),
    };
  }

  /**
   * Advances row-sliced procedural texture generation.
   * Returns the updated EarthMoonBundle as soon as a requested tier finishes; otherwise null.
   */
  public step(rowsBudget: number): EarthMoonBundle | null {
    if (!this.activeJob) return null;

    const { tier, earthJob, moonJob } = this.activeJob;
    if (!earthJob.done) {
      earthJob.step(rowsBudget);
    }
    if (earthJob.done && !moonJob.done) {
      moonJob.step(rowsBudget);
    }

    if (!earthJob.done || !moonJob.done) {
      return null;
    }

    const rawEarth = earthJob.getResult()!;
    const rawMoon = moonJob.getResult()!;
    const texSet = wrapEarthMoonTextures(rawEarth, rawMoon, this.maxAnisotropy);
    const nextTextures: THREE.Texture[] = [
      texSet.earthAlbedo,
      texSet.earthNormal,
      texSet.earthSpec,
      texSet.earthNight,
      texSet.earthCloud,
      texSet.moonAlbedo,
      texSet.moonNormal,
      texSet.moonBump,
    ];

    if (!this.bundle) {
      const earthMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uAlbedoMap: { value: texSet.earthAlbedo },
          uNormalMap: { value: texSet.earthNormal },
          uSpecMap: { value: texSet.earthSpec },
          uNightMap: { value: texSet.earthNight },
          uCloudMap: { value: texSet.earthCloud },
          uCloudOffsetU: { value: 0 },
          uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
        },
        vertexShader: EARTH_SURFACE_VERTEX_SHADER,
        fragmentShader: EARTH_SURFACE_FRAGMENT_SHADER,
      });

      const cloudMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uCloudMap: { value: texSet.earthCloud },
          uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
        },
        vertexShader: EARTH_CLOUDS_VERTEX_SHADER,
        fragmentShader: EARTH_CLOUDS_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
      });

      const atmosphereMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
        },
        vertexShader: EARTH_ATMO_VERTEX_SHADER,
        fragmentShader: EARTH_ATMO_FRAGMENT_SHADER,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const moonMaterial = new THREE.MeshStandardMaterial({
        map: texSet.moonAlbedo,
        normalMap: texSet.moonNormal,
        normalScale: new THREE.Vector2(1.25, 1.25),
        bumpMap: texSet.moonBump,
        bumpScale: 0.024,
        roughness: 0.94,
        metalness: 0.02,
      });

      this.bundle = {
        tier,
        earthMaterial,
        cloudMaterial,
        atmosphereMaterial,
        moonMaterial,
        textures: nextTextures,
        materials: [earthMaterial, cloudMaterial, atmosphereMaterial, moonMaterial],
      };
    } else {
      const prevTextures = this.bundle.textures;
      this.bundle.earthMaterial.uniforms.uAlbedoMap.value = texSet.earthAlbedo;
      this.bundle.earthMaterial.uniforms.uNormalMap.value = texSet.earthNormal;
      this.bundle.earthMaterial.uniforms.uSpecMap.value = texSet.earthSpec;
      this.bundle.earthMaterial.uniforms.uNightMap.value = texSet.earthNight;
      this.bundle.earthMaterial.uniforms.uCloudMap.value = texSet.earthCloud;
      this.bundle.cloudMaterial.uniforms.uCloudMap.value = texSet.earthCloud;

      this.bundle.moonMaterial.map = texSet.moonAlbedo;
      this.bundle.moonMaterial.normalMap = texSet.moonNormal;
      this.bundle.moonMaterial.bumpMap = texSet.moonBump;
      this.bundle.moonMaterial.needsUpdate = true;

      this.bundle.textures = nextTextures;
      this.bundle.tier = tier;
      for (const oldTex of prevTextures) {
        oldTex.dispose();
      }
    }

    this.activeJob = null;
    return this.bundle;
  }

  public dispose(): void {
    this.activeJob = null;
    if (this.bundle) {
      for (const tex of this.bundle.textures) tex.dispose();
      for (const mat of this.bundle.materials) mat.dispose();
      this.bundle = null;
    }
  }
}

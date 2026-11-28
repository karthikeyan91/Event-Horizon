import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CelestialBodySpec,
  computeCometPosition,
  computePlanetOrbitPosition,
  getSolarBodyById,
  PlanetId,
  SOLAR_BODIES,
  SolarSystemCameraPreset,
  SolarSystemParams,
} from '../physics/solarSystem';
import { createEarthMoonVisuals } from './earthMoonVisuals';

export interface ProjectedSolarLabel {
  id: string;
  name: string;
  detail: string;
  accentHex: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface SolarSystemTelemetry {
  simDays: number;
  focusedRadiusAU: number;
}

export interface SolarSystemEngineCallbacks {
  onLabelsProjected?: (items: ProjectedSolarLabel[]) => void;
  onTelemetryUpdated?: (telemetry: SolarSystemTelemetry) => void;
  onCameraInteraction?: () => void;
  onContextStatusChange?: (lost: boolean) => void;
}

const _targetCamPos = new THREE.Vector3();
const _targetControlsTarget = new THREE.Vector3();
const _tmpWorldPos = new THREE.Vector3();
const _tmpProj = new THREE.Vector3();
const _tmpDelta = new THREE.Vector3();
const _tmpCometDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _dummyObj = new THREE.Object3D();
const _tmpColor = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const SUN_VERTEX_SHADER = /* glsl */ `
varying vec3 vNormal;
varying vec3 vLocalPos;
varying vec3 vViewDir;

void main() {
  vLocalPos = normalize(position);
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const SUN_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec3 vNormal;
varying vec3 vLocalPos;
varying vec3 vViewDir;

uniform float uTime;

float hash31(vec3 p) {
  p = fract(p * vec3(443.897, 441.423, 437.195));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
      mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x),
      f.y
    ),
    mix(
      mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
      mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x),
      f.y
    ),
    f.z
  );
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p = p * 2.15 + vec3(0.17, -0.23, 0.31);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 p = vLocalPos * 4.8 + vec3(uTime * 0.12, -uTime * 0.08, uTime * 0.06);
  float gran = fbm(p);
  float flares = fbm(p * 2.1 - vec3(uTime * 0.18));
  float heat = clamp(gran * 0.65 + flares * 0.55, 0.0, 1.0);

  float ndotv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
  float limb = pow(ndotv, 0.45);

  vec3 darkSpot = vec3(0.82, 0.22, 0.03);
  vec3 orangePlasma = vec3(1.0, 0.54, 0.10);
  vec3 hotGold = vec3(1.0, 0.88, 0.52);
  vec3 whiteHot = vec3(1.0, 0.98, 0.88);

  vec3 col = mix(darkSpot, orangePlasma, smoothstep(0.18, 0.52, heat));
  col = mix(col, hotGold, smoothstep(0.48, 0.78, heat));
  col = mix(col, whiteHot, smoothstep(0.76, 0.96, heat));

  // Solar limb darkening + hot chromospheric rim edge
  float rim = pow(1.0 - ndotv, 2.6);
  col = col * (0.72 + 0.48 * limb) + vec3(1.0, 0.48, 0.12) * rim * 0.65;

  gl_FragColor = vec4(col, 1.0);
}
`;

const CORONA_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mvCenter.xy += position.xy;
  gl_Position = projectionMatrix * mvCenter;
}
`;

const CORONA_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;

void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float r = length(d);
  if (r >= 1.0) discard;

  float angle = atan(d.y, d.x);
  float rays = 0.86 + 0.14 * sin(angle * 7.0 + uTime * 0.4) * cos(angle * 11.0 - uTime * 0.25);
  float inner = exp(-r * r * 7.2) * 0.95;
  float mid = exp(-r * r * 2.8) * 0.56 * rays;
  float outer = pow(max(0.0, 1.0 - r), 2.3) * 0.30;

  vec3 col = vec3(1.0, 0.92, 0.68) * inner
           + vec3(1.0, 0.60, 0.18) * mid
           + vec3(0.95, 0.38, 0.08) * outer;
  float alpha = clamp(inner + mid + outer, 0.0, 0.95);
  gl_FragColor = vec4(col, alpha);
}
`;

const ATMOSPHERE_VERTEX_SHADER = /* glsl */ `
varying vec3 vNormal;
varying vec3 vViewDir;
void main() {
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
varying vec3 vNormal;
varying vec3 vViewDir;
uniform vec3 uColor;
uniform float uIntensity;
void main() {
  float rim = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0), 2.8);
  gl_FragColor = vec4(uColor * rim * uIntensity, rim * 0.72);
}
`;

function createPlanetTexture(
  id: PlanetId,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const rng = seededRng(id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17));

  if (id === 'mercury') {
    ctx.fillStyle = '#8b857e';
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 420; i++) {
      const x = rng() * 512;
      const y = rng() * 256;
      const r = 1.5 + rng() * 14;
      const shade = Math.floor(95 + rng() * 68);
      ctx.fillStyle = `rgba(${shade}, ${shade - 4}, ${shade - 8}, 0.45)`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(${Math.min(220, shade + 35)}, ${Math.min(215, shade + 30)}, ${Math.min(210, shade + 25)}, 0.3)`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  } else if (id === 'venus') {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#c89b54');
    grad.addColorStop(0.25, '#e8c47a');
    grad.addColorStop(0.5, '#f2d99d');
    grad.addColorStop(0.75, '#dfb56b');
    grad.addColorStop(1, '#bd8e48');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 42; i++) {
      const y = rng() * 256;
      const h = 4 + rng() * 16;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,244,210,0.22)' : 'rgba(176,120,52,0.20)';
      ctx.fillRect(0, y, 512, h);
    }
  } else if (id === 'earth') {
    // Deep sapphire oceans
    const ocean = ctx.createLinearGradient(0, 0, 0, 256);
    ocean.addColorStop(0, '#103568');
    ocean.addColorStop(0.5, '#0c4a8c');
    ocean.addColorStop(1, '#103568');
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, 512, 256);

    // Stylized realistic continents
    const landClusters = [
      { cx: 120, cy: 96, rx: 52, ry: 34 },
      { cx: 162, cy: 166, rx: 28, ry: 42 },
      { cx: 274, cy: 84, rx: 46, ry: 28 },
      { cx: 294, cy: 146, rx: 38, ry: 44 },
      { cx: 386, cy: 96, rx: 64, ry: 36 },
      { cx: 424, cy: 174, rx: 30, ry: 20 },
    ];
    for (const c of landClusters) {
      for (let k = 0; k < 22; k++) {
        const px = c.cx + (rng() - 0.5) * c.rx * 1.4;
        const py = c.cy + (rng() - 0.5) * c.ry * 1.3;
        const rad = 8 + rng() * 20;
        const desert = Math.abs(py - 128) < 38 && rng() > 0.55;
        ctx.fillStyle = desert ? 'rgba(176, 152, 92, 0.85)' : 'rgba(52, 128, 72, 0.88)';
        ctx.beginPath();
        ctx.ellipse(px, py, rad * 1.25, rad * 0.85, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Polar ice caps
    ctx.fillStyle = 'rgba(235, 245, 255, 0.92)';
    ctx.fillRect(0, 0, 512, 18);
    ctx.fillRect(0, 238, 512, 18);
  } else if (id === 'mars') {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#d8b59c');
    grad.addColorStop(0.15, '#c45b35');
    grad.addColorStop(0.5, '#b64624');
    grad.addColorStop(0.85, '#c8603a');
    grad.addColorStop(1, '#e6dcd4');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 160; i++) {
      const x = rng() * 512;
      const y = 18 + rng() * 220;
      const rx = 6 + rng() * 28;
      const ry = 3 + rng() * 12;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(92, 30, 16, 0.32)' : 'rgba(225, 132, 82, 0.25)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rng() * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // White polar caps
    ctx.fillStyle = 'rgba(245, 242, 240, 0.92)';
    ctx.fillRect(0, 0, 512, 12);
    ctx.fillRect(0, 244, 512, 12);
  } else if (id === 'jupiter') {
    const bands = [
      '#c8b498', '#a67b56', '#e4d5bc', '#c46a3b', '#f0e5d2',
      '#b87448', '#e8d7be', '#9e623d', '#d8c5a8', '#8d6f5a',
    ];
    const bandH = 256 / bands.length;
    bands.forEach((col, idx) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, idx * bandH, 512, bandH + 2);
    });
    // Turbulent zonal ripples
    for (let i = 0; i < 95; i++) {
      const y = rng() * 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,245,230,0.18)' : 'rgba(130,68,36,0.18)';
      ctx.fillRect(0, y, 512, 1.5 + rng() * 4);
    }
    // Great Red Spot
    ctx.fillStyle = '#c94c2c';
    ctx.beginPath();
    ctx.ellipse(290, 162, 34, 19, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(248, 224, 195, 0.75)';
    ctx.lineWidth = 3;
    ctx.stroke();
  } else if (id === 'saturn') {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#9e8e6e');
    grad.addColorStop(0.22, '#d8c290');
    grad.addColorStop(0.45, '#f0dfb4');
    grad.addColorStop(0.68, '#d4b882');
    grad.addColorStop(1, '#8f8064');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 55; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,248,225,0.16)' : 'rgba(155,126,78,0.16)';
      ctx.fillRect(0, rng() * 256, 512, 2 + rng() * 5);
    }
  } else if (id === 'uranus') {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#88d4e0');
    grad.addColorStop(0.5, '#a8e8f0');
    grad.addColorStop(1, '#72c2d2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = 'rgba(220,252,255,0.12)';
      ctx.fillRect(0, rng() * 256, 512, 3 + rng() * 7);
    }
  } else {
    // Neptune
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#1e4296');
    grad.addColorStop(0.35, '#2b62d6');
    grad.addColorStop(0.65, '#3b78f0');
    grad.addColorStop(1, '#1a3880');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 36; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(180,220,255,0.22)' : 'rgba(20,45,120,0.24)';
      ctx.fillRect(0, rng() * 256, 512, 2 + rng() * 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createEarthCloudsTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const rng = seededRng(40499);
  ctx.clearRect(0, 0, 512, 256);

  for (let i = 0; i < 160; i++) {
    const x = rng() * 512;
    const y = 14 + rng() * 228;
    const rx = 12 + rng() * 34;
    const ry = 4 + rng() * 11;
    ctx.fillStyle = `rgba(248, 252, 255, ${0.14 + rng() * 0.28})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createRingTexture(isSaturn: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 16);

  for (let x = 0; x < 512; x++) {
    const t = x / 511; // 0 = inner edge, 1 = outer edge
    if (isSaturn) {
      let alpha = 0;
      let r = 228;
      let g = 206;
      let b = 165;
      if (t > 0.04 && t < 0.22) {
        // C Ring (dusky translucent)
        alpha = 0.22 + 0.12 * Math.sin(t * 140);
        r = 185;
        g = 170;
        b = 142;
      } else if (t >= 0.22 && t < 0.60) {
        // B Ring (bright dense ice bands)
        alpha = 0.78 + 0.16 * Math.sin(t * 210);
        r = 242;
        g = 224;
        b = 186;
      } else if (t >= 0.60 && t < 0.67) {
        // Cassini Division dark gap
        alpha = 0.05;
      } else if (t >= 0.67 && t < 0.94) {
        // A Ring + narrow Encke Gap
        const encke = t > 0.85 && t < 0.87;
        alpha = encke ? 0.08 : 0.54 + 0.14 * Math.cos(t * 180);
        r = 220;
        g = 204;
        b = 174;
      }
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
      ctx.fillRect(x, 0, 1, 16);
    } else {
      // Delicate icy Uranus ring
      const band = Math.sin(t * Math.PI);
      const alpha = band * 0.28 * (0.6 + 0.4 * Math.sin(t * 95));
      ctx.fillStyle = `rgba(170, 232, 245, ${Math.max(0, alpha)})`;
      ctx.fillRect(x, 0, 1, 16);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

interface PlanetRig {
  spec: CelestialBodySpec;
  pivot: THREE.Group;
  tiltGroup: THREE.Group;
  mesh: THREE.Mesh;
  cloudsMesh?: THREE.Mesh;
  moons?: Array<{ pivot: THREE.Group; speed: number }>;
  orbitLine?: THREE.Line;
}

export class SolarSystemEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private sunMaterial: THREE.ShaderMaterial;
  private coronaMaterial: THREE.ShaderMaterial;
  private earthSurfaceMaterial: THREE.ShaderMaterial | null = null;
  private earthMoonMesh: THREE.Mesh | null = null;
  private earthMoonSystemGroup: THREE.Group | null = null;
  private earthMoonOrbitLine: THREE.Line | null = null;
  private planetRigs = new Map<PlanetId, PlanetRig>();
  private orbitsGroup: THREE.Group;
  private beltsGroup: THREE.Group;
  private cometGroup: THREE.Group;
  private cometOrbitLine: THREE.Line;
  private cometIonTail: THREE.Mesh;
  private cometDustTail: THREE.Mesh;

  private params: SolarSystemParams;
  private callbacks: SolarSystemEngineCallbacks;
  private isSoftwareGl: boolean;
  private pixelRatio: number;

  private simDays = 0;
  private shaderTime = 0;
  private lastNow = performance.now();
  private lastTelemetryEmit = 0;
  private rafId = 0;
  private timeoutId = 0;
  private disposed = false;
  private contextLost = false;
  private cameraTransitionActive = false;
  private prevFocusPos = new THREE.Vector3();
  private hasPrevFocusPos = false;

  private disposables: Array<{ dispose: () => void }> = [];
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialParams: SolarSystemParams,
    callbacks: SolarSystemEngineCallbacks = {}
  ) {
    this.container = container;
    this.params = { ...initialParams };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.pixelRatio = this.isSoftwareGl ? 0.85 : Math.min(window.devicePixelRatio || 1, 2);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03050a);

    // Subtle procedural environment reflection for ice/ocean specular highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = envTarget.texture;
    this.scene.environmentIntensity = 0.22;
    pmrem.dispose();
    this.disposables.push(envTarget);

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 800);
    this.camera.position.set(0, 38, 68);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 1.65;
    this.controls.maxDistance = 220;
    this.controls.enablePan = true;
    this.controls.target.set(0, -3.5, 0);
    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
      this.callbacks.onCameraInteraction?.();
    });

    // Heliocentric sunlight (decay = 0 so outer planets Jupiter..Neptune stay richly illuminated)
    const sunLight = new THREE.PointLight(0xfff4dc, 3.2, 0, 0);
    sunLight.position.set(0, 0, 0);
    this.scene.add(sunLight);

    // Cool cosmic fill so planetary night hemispheres remain readable with depth
    const hemiLight = new THREE.HemisphereLight(0x4b6ea8, 0x10182b, 0.42);
    this.scene.add(hemiLight);

    // Deep-space starfield
    this.buildStarfield();

    // Solar photosphere & corona materials
    this.sunMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: SUN_VERTEX_SHADER,
      fragmentShader: SUN_FRAGMENT_SHADER,
    });
    this.coronaMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: CORONA_VERTEX_SHADER,
      fragmentShader: CORONA_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.disposables.push(this.sunMaterial, this.coronaMaterial);

    this.orbitsGroup = new THREE.Group();
    this.scene.add(this.orbitsGroup);

    this.beltsGroup = new THREE.Group();
    this.scene.add(this.beltsGroup);

    // Build Sun + 8 planets + moons + Saturn/Uranus rings + elliptical Kepler orbits
    this.buildPlanets();

    // Build Main Asteroid Belt (InstancedMesh) & Kuiper Belt (Points)
    this.buildAsteroidAndKuiperBelts();

    // Build Halley-class Comet with glowing coma & anti-sunward tails
    const cometRig = this.buildComet();
    this.cometGroup = cometRig.group;
    this.cometOrbitLine = cometRig.orbitLine;
    this.cometIonTail = cometRig.ionTail;
    this.cometDustTail = cometRig.dustTail;

    this.syncVisibilityAndScale();
    this.updateOrbitsAndPositions(0);
    if (this.params.focusedBodyId !== 'sun') {
      this.focusOnBody(this.params.focusedBodyId);
    }

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastNow = performance.now();
    this.tick();
  }

  private buildStarfield(): void {
    const count = 2400;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const rng = seededRng(55129);
    for (let i = 0; i < count; i++) {
      const r = 240 + rng() * 190;
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = rng();
      col[i * 3] = 0.72 + 0.26 * tint;
      col[i * 3 + 1] = 0.78 + 0.2 * tint;
      col[i * 3 + 2] = 0.96 - 0.14 * tint;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 1.45,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.disposables.push(geo, mat);
    const stars = new THREE.Points(geo, mat);
    stars.frustumCulled = false;
    this.scene.add(stars);
  }

  private buildPlanets(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    for (const spec of SOLAR_BODIES) {
      const pivot = new THREE.Group();
      const tiltGroup = new THREE.Group();
      tiltGroup.rotation.z = (spec.axialTiltDeg * Math.PI) / 180;
      pivot.add(tiltGroup);
      this.scene.add(pivot);

      if (spec.id === 'sun') {
        const sunGeo = new THREE.SphereGeometry(spec.visualRadius, 48, 48);
        const sunMesh = new THREE.Mesh(sunGeo, this.sunMaterial);
        tiltGroup.add(sunMesh);

        const coronaGeo = new THREE.PlaneGeometry(spec.visualRadius * 6.4, spec.visualRadius * 6.4);
        const coronaMesh = new THREE.Mesh(coronaGeo, this.coronaMaterial);
        coronaMesh.renderOrder = 1;
        coronaMesh.frustumCulled = false;
        pivot.add(coronaMesh);

        this.disposables.push(sunGeo, coronaGeo);
        this.planetRigs.set(spec.id, { spec, pivot, tiltGroup, mesh: sunMesh });
        continue;
      }

      // Planet textured sphere (Earth gets dedicated high-detail PBR/shader pipeline)
      let mesh: THREE.Mesh;
      let cloudsMesh: THREE.Mesh | undefined;
      const moons: Array<{ pivot: THREE.Group; speed: number }> = [];

      if (spec.id === 'earth') {
        const segs = this.isSoftwareGl ? 48 : 64;
        const earthBundle = createEarthMoonVisuals(this.isSoftwareGl, maxAniso);
        this.earthSurfaceMaterial = earthBundle.earthMaterial;
        this.disposables.push(...earthBundle.disposables);

        const earthGeo = new THREE.SphereGeometry(spec.visualRadius, segs, segs);
        mesh = new THREE.Mesh(earthGeo, earthBundle.earthMaterial);
        tiltGroup.add(mesh);

        // Elevated 3D swirling cloud deck with day/night & sunset shading
        const cloudGeo = new THREE.SphereGeometry(spec.visualRadius * 1.024, segs, segs);
        cloudsMesh = new THREE.Mesh(cloudGeo, earthBundle.cloudMaterial);
        cloudsMesh.renderOrder = 2;
        tiltGroup.add(cloudsMesh);

        // Sun-aware Rayleigh azure & twilight atmospheric scattering shell (feathered BackSide glow)
        const atmoGeo = new THREE.SphereGeometry(spec.visualRadius * 1.11, segs, segs);
        const atmoMesh = new THREE.Mesh(atmoGeo, earthBundle.atmosphereMaterial);
        atmoMesh.renderOrder = 3;
        tiltGroup.add(atmoMesh);

        // Inclined 5.14° Lunar orbital plane + tidally locked cratered LRO Moon
        const moonOrbitRadius = 2.35;
        const moonSystemGroup = new THREE.Group();
        moonSystemGroup.rotation.z = (5.14 * Math.PI) / 180;
        pivot.add(moonSystemGroup);
        this.earthMoonSystemGroup = moonSystemGroup;

        // Delicate translucent lunar orbit path around Earth
        const moonOrbitPts: THREE.Vector3[] = [];
        for (let s = 0; s <= 72; s++) {
          const ang = (s / 72) * Math.PI * 2;
          moonOrbitPts.push(
            new THREE.Vector3(Math.cos(ang) * moonOrbitRadius, 0, Math.sin(ang) * moonOrbitRadius)
          );
        }
        const moonOrbitGeo = new THREE.BufferGeometry().setFromPoints(moonOrbitPts);
        const moonOrbitMat = new THREE.LineBasicMaterial({
          color: 0x94a3b8,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        });
        const moonOrbitLine = new THREE.Line(moonOrbitGeo, moonOrbitMat);
        moonSystemGroup.add(moonOrbitLine);
        this.earthMoonOrbitLine = moonOrbitLine;

        const moonPivot = new THREE.Group();
        // Start Moon at an iconic sunlit side-quarter phase right alongside Earth
        moonPivot.rotation.y = 0.72;
        const moonGeo = new THREE.SphereGeometry(0.27, 48, 48);
        const moonMesh = new THREE.Mesh(moonGeo, earthBundle.moonMaterial);
        moonMesh.position.set(moonOrbitRadius, 0, 0);
        // Tidally lock near-side dark Maria facing inward toward Earth
        moonMesh.rotation.y = Math.PI;
        moonPivot.add(moonMesh);
        moonSystemGroup.add(moonPivot);
        this.earthMoonMesh = moonMesh;
        moons.push({ pivot: moonPivot, speed: 0.22 });

        this.disposables.push(
          earthGeo,
          cloudGeo,
          atmoGeo,
          moonGeo,
          moonOrbitGeo,
          moonOrbitMat
        );
      } else {
        const sphereGeo = new THREE.SphereGeometry(spec.visualRadius, 36, 36);
        const tex = createPlanetTexture(spec.id, maxAniso);
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          roughness: spec.id === 'jupiter' || spec.id === 'saturn' ? 0.72 : 0.85,
          metalness: 0.04,
        });
        mesh = new THREE.Mesh(sphereGeo, mat);
        tiltGroup.add(mesh);
        this.disposables.push(sphereGeo, tex, mat);
      }

      if (spec.id === 'jupiter') {
        // 4 Galilean moons (Io, Europa, Ganymede, Callisto)
        const galilean = [
          { r: 2.95, sz: 0.14, col: 0xfde047, spd: 0.45 },
          { r: 3.45, sz: 0.13, col: 0xe2e8f0, spd: 0.30 },
          { r: 4.05, sz: 0.18, col: 0xcbd5e1, spd: 0.20 },
          { r: 4.75, sz: 0.16, col: 0x94a3b8, spd: 0.13 },
        ];
        for (const m of galilean) {
          const mp = new THREE.Group();
          mp.rotation.y = m.r * 2.1;
          const mg = new THREE.SphereGeometry(m.sz, 14, 14);
          const mm = new THREE.MeshStandardMaterial({ color: m.col, roughness: 0.85 });
          const mMesh = new THREE.Mesh(mg, mm);
          mMesh.position.set(m.r, 0, 0);
          mp.add(mMesh);
          pivot.add(mp);
          moons.push({ pivot: mp, speed: m.spd });
          this.disposables.push(mg, mm);
        }
      }

      if (spec.hasRings && spec.ringInnerFactor && spec.ringOuterFactor) {
        const innerR = spec.visualRadius * spec.ringInnerFactor;
        const outerR = spec.visualRadius * spec.ringOuterFactor;
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 96);
        // Remap UVs radially (u = 0 at inner radius -> 1 at outer radius) for crisp concentric bands
        const posAttr = ringGeo.attributes.position;
        const uvAttr = ringGeo.attributes.uv;
        for (let i = 0; i < posAttr.count; i++) {
          const vx = posAttr.getX(i);
          const vy = posAttr.getY(i);
          const rad = Math.hypot(vx, vy);
          const u = (rad - innerR) / Math.max(1e-4, outerR - innerR);
          uvAttr.setXY(i, u, 0.5);
        }
        ringGeo.rotateX(-Math.PI / 2);

        const ringTex = createRingTexture(spec.id === 'saturn', maxAniso);
        const ringMat = new THREE.MeshStandardMaterial({
          map: ringTex,
          emissive: new THREE.Color(spec.id === 'saturn' ? 0xf5deb3 : 0xa5f3fc),
          emissiveMap: ringTex,
          emissiveIntensity: spec.id === 'saturn' ? 0.56 : 0.38,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: spec.id === 'saturn' ? 0.95 : 0.58,
          roughness: 0.68,
          metalness: 0.04,
          depthWrite: false,
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.renderOrder = 2;
        tiltGroup.add(ringMesh);
        this.disposables.push(ringGeo, ringTex, ringMat);
      }

      // Elliptical Keplerian orbit line
      const orbitPts: THREE.Vector3[] = [];
      const segments = 128;
      for (let s = 0; s <= segments; s++) {
        const d = (s / segments) * spec.orbitalPeriodDays;
        const op = computePlanetOrbitPosition(spec, d);
        orbitPts.push(new THREE.Vector3(op.x, op.y, op.z));
      }
      const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPts);
      const orbitMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(spec.accentHex),
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      const orbitLine = new THREE.Line(orbitGeo, orbitMat);
      this.orbitsGroup.add(orbitLine);
      this.disposables.push(orbitGeo, orbitMat);

      this.planetRigs.set(spec.id, {
        spec,
        pivot,
        tiltGroup,
        mesh,
        cloudsMesh,
        moons,
        orbitLine,
      });
    }
  }

  private buildAsteroidAndKuiperBelts(): void {
    const rng = seededRng(88412);

    // 1. Main Asteroid Belt between Mars (18.8) and Jupiter (28.5) via InstancedMesh
    const astCount = 1500;
    const astGeo = new THREE.DodecahedronGeometry(0.072, 0);
    const astMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.08,
    });
    const astMesh = new THREE.InstancedMesh(astGeo, astMat, astCount);
    for (let i = 0; i < astCount; i++) {
      const r = 21.4 + rng() * 4.4 + (rng() - 0.5) * 0.8;
      const a = rng() * Math.PI * 2;
      const y = (rng() - 0.5) * 1.15;
      _dummyObj.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      _dummyObj.rotation.set(rng() * 6.28, rng() * 6.28, rng() * 6.28);
      const sc = 0.42 + Math.pow(rng(), 2.2) * 1.35;
      _dummyObj.scale.set(sc * (0.8 + rng() * 0.4), sc * (0.7 + rng() * 0.4), sc);
      _dummyObj.updateMatrix();
      astMesh.setMatrixAt(i, _dummyObj.matrix);

      const g = 0.34 + rng() * 0.22;
      _tmpColor.setRGB(g * 1.08, g * 0.98, g * 0.86);
      astMesh.setColorAt(i, _tmpColor);
    }
    astMesh.instanceMatrix.needsUpdate = true;
    if (astMesh.instanceColor) astMesh.instanceColor.needsUpdate = true;
    astMesh.computeBoundingSphere();
    this.beltsGroup.add(astMesh);
    this.disposables.push(astGeo, astMat);

    // 2. Kuiper Belt beyond Neptune (62 - 76 units)
    const kuiperCount = 1500;
    const kPos = new Float32Array(kuiperCount * 3);
    const kCol = new Float32Array(kuiperCount * 3);
    for (let i = 0; i < kuiperCount; i++) {
      const r = 63.0 + rng() * 14.0;
      const a = rng() * Math.PI * 2;
      kPos[i * 3] = Math.cos(a) * r;
      kPos[i * 3 + 1] = (rng() - 0.5) * 3.8;
      kPos[i * 3 + 2] = Math.sin(a) * r;

      const bright = 0.45 + rng() * 0.35;
      kCol[i * 3] = bright * 0.72;
      kCol[i * 3 + 1] = bright * 0.86;
      kCol[i * 3 + 2] = bright;
    }
    const kGeo = new THREE.BufferGeometry();
    kGeo.setAttribute('position', new THREE.BufferAttribute(kPos, 3));
    kGeo.setAttribute('color', new THREE.BufferAttribute(kCol, 3));
    const kMat = new THREE.PointsMaterial({
      size: 1.5,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const kuiperPts = new THREE.Points(kGeo, kMat);
    kuiperPts.frustumCulled = false;
    this.beltsGroup.add(kuiperPts);
    this.disposables.push(kGeo, kMat);
  }

  private buildComet(): {
    group: THREE.Group;
    orbitLine: THREE.Line;
    ionTail: THREE.Mesh;
    dustTail: THREE.Mesh;
  } {
    const group = new THREE.Group();

    // Bright icy nucleus & glowing coma
    const nucGeo = new THREE.SphereGeometry(0.28, 16, 16);
    const nucMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    const nucMesh = new THREE.Mesh(nucGeo, nucMat);
    group.add(nucMesh);

    const comaGeo = new THREE.SphereGeometry(0.68, 16, 16);
    const comaMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const comaMesh = new THREE.Mesh(comaGeo, comaMat);
    group.add(comaMesh);

    // Ion tail (narrow glowing electric-blue cone pointing away from Sun)
    const ionGeo = new THREE.ConeGeometry(0.95, 10.5, 20, 1, true);
    ionGeo.translate(0, 5.25, 0);
    const ionMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ionTail = new THREE.Mesh(ionGeo, ionMat);
    group.add(ionTail);

    // Dust tail (broader warm cream-gold tail)
    const dustGeo = new THREE.ConeGeometry(1.55, 7.2, 20, 1, true);
    dustGeo.translate(0, 3.6, 0);
    const dustMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dustTail = new THREE.Mesh(dustGeo, dustMat);
    group.add(dustTail);

    this.scene.add(group);

    // Eccentric comet orbit path
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 128; i++) {
      const p = computeCometPosition((i / 128) * 920);
      pts.push(new THREE.Vector3(p.x, p.y, p.z));
    }
    const orbitGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const orbitMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    const orbitLine = new THREE.Line(orbitGeo, orbitMat);
    this.scene.add(orbitLine);

    this.disposables.push(
      nucGeo,
      nucMat,
      comaGeo,
      comaMat,
      ionGeo,
      ionMat,
      dustGeo,
      dustMat,
      orbitGeo,
      orbitMat
    );

    return { group, orbitLine, ionTail, dustTail };
  }

  private syncVisibilityAndScale(): void {
    this.orbitsGroup.visible = this.params.showOrbits;
    this.beltsGroup.visible = this.params.showAsteroidBelt;
    this.cometGroup.visible = this.params.showComet;
    this.cometOrbitLine.visible = this.params.showComet && this.params.showOrbits;
    if (this.earthMoonOrbitLine) {
      this.earthMoonOrbitLine.visible = this.params.showOrbits;
    }

    for (const [id, rig] of this.planetRigs.entries()) {
      if (id === 'sun') continue;
      rig.tiltGroup.scale.setScalar(this.params.planetScale);
    }
    if (this.earthMoonSystemGroup) {
      this.earthMoonSystemGroup.scale.setScalar(this.params.planetScale);
    }
  }

  public updateParams(next: SolarSystemParams): void {
    const focusChanged = next.focusedBodyId !== this.params.focusedBodyId;
    this.params = { ...next };
    this.syncVisibilityAndScale();

    if (focusChanged) {
      this.focusOnBody(next.focusedBodyId);
    }
  }

  private computeFocusPose(rig: PlanetRig): void {
    const pos = rig.pivot.position;
    if (rig.spec.id === 'earth') {
      // Terminator hero angle: ~60% sunlit continents & ocean glint + ~40% twilight terminator & golden city lights + cratered Moon
      const dist = Math.max(3.65, rig.spec.visualRadius * this.params.planetScale * 4.55);
      const toSun = pos.clone().negate().normalize();
      if (toSun.lengthSq() < 1e-4) toSun.set(0, 0, -1);
      const tangent = new THREE.Vector3().crossVectors(_upAxis, toSun).normalize();
      _targetControlsTarget
        .copy(pos)
        .addScaledVector(tangent, -0.26 * this.params.planetScale);
      _targetCamPos
        .copy(pos)
        .addScaledVector(toSun, dist * 0.42)
        .addScaledVector(tangent, dist * 0.96)
        .addScaledVector(_upAxis, dist * 0.24);
      return;
    }

    const dist = Math.max(4.6, rig.spec.visualRadius * this.params.planetScale * 5.2);
    const outDir = pos.clone().normalize();
    if (outDir.lengthSq() < 1e-4) outDir.set(0, 0, 1);
    _targetControlsTarget.copy(pos);
    _targetCamPos
      .copy(pos)
      .addScaledVector(outDir, dist * 0.9)
      .add(new THREE.Vector3(dist * 0.35, dist * 0.42, dist * 0.55));
  }

  public focusOnBody(id: PlanetId): void {
    const rig = this.planetRigs.get(id);
    if (!rig) return;

    if (id === 'sun') {
      _targetCamPos.set(0, 38, 68);
      _targetControlsTarget.set(0, -3.5, 0);
    } else {
      this.computeFocusPose(rig);
    }

    this.hasPrevFocusPos = false;
    if (this.isSoftwareGl) {
      this.camera.position.copy(_targetCamPos);
      this.controls.target.copy(_targetControlsTarget);
      this.controls.update();
      this.cameraTransitionActive = false;
    } else {
      this.cameraTransitionActive = true;
    }
  }

  public setCameraPreset(preset: SolarSystemCameraPreset): void {
    if (preset.focusBodyId && preset.focusBodyId !== 'sun') {
      this.focusOnBody(preset.focusBodyId);
      return;
    }
    _targetCamPos.set(preset.position[0], preset.position[1], preset.position[2]);
    _targetControlsTarget.set(preset.target[0], preset.target[1], preset.target[2]);
    this.hasPrevFocusPos = false;

    if (this.isSoftwareGl) {
      this.camera.position.copy(_targetCamPos);
      this.controls.target.copy(_targetControlsTarget);
      this.controls.update();
      this.cameraTransitionActive = false;
    } else {
      this.cameraTransitionActive = true;
    }
  }

  private updateOrbitsAndPositions(dt: number): void {
    for (const rig of this.planetRigs.values()) {
      const { spec, pivot, mesh, cloudsMesh, moons } = rig;
      if (spec.id !== 'sun') {
        const op = computePlanetOrbitPosition(spec, this.simDays);
        pivot.position.set(op.x, op.y, op.z);
      }

      if (!this.params.paused) {
        const spinDir = spec.rotationHours < 0 ? -1 : 1;
        const spinRate = spec.id === 'sun' ? 0.12 : 0.75 * Math.min(2.2, 24 / Math.abs(spec.rotationHours));
        mesh.rotation.y += dt * spinRate * spinDir;
        if (cloudsMesh) {
          cloudsMesh.rotation.y += dt * spinRate * 1.18;
          if (spec.id === 'earth' && this.earthSurfaceMaterial) {
            // Keep surface cloud-shadow projection synced with drifting cloud deck
            const relRot = (cloudsMesh.rotation.y - mesh.rotation.y) / (Math.PI * 2);
            this.earthSurfaceMaterial.uniforms.uCloudOffsetU.value = ((relRot % 1) + 1) % 1;
          }
        }
        if (moons) {
          for (const m of moons) {
            m.pivot.rotation.y += dt * m.speed * Math.max(0.4, this.params.timeScaleDaysPerSec / 18);
          }
        }
      }
    }

    if (!this.params.paused) {
      this.beltsGroup.rotation.y += dt * 0.012 * (this.params.timeScaleDaysPerSec / 18);
    }

    if (this.params.showComet) {
      const cp = computeCometPosition(this.simDays);
      this.cometGroup.position.set(cp.x, cp.y, cp.z);
      // Orient ion & dust tails strictly anti-sunward
      _tmpCometDir.set(cp.x, cp.y, cp.z);
      if (_tmpCometDir.lengthSq() > 1e-4) {
        _tmpCometDir.normalize();
        this.cometIonTail.quaternion.setFromUnitVectors(_upAxis, _tmpCometDir);
        // Dust tail lags slightly along orbital plane for realism
        _tmpDelta.copy(_tmpCometDir).add(new THREE.Vector3(-_tmpCometDir.z * 0.2, 0, _tmpCometDir.x * 0.2)).normalize();
        this.cometDustTail.quaternion.setFromUnitVectors(_upAxis, _tmpDelta);
      }
      const scale = 0.55 + cp.tailIntensity * 1.15;
      this.cometIonTail.scale.set(1, scale, 1);
      this.cometDustTail.scale.set(1, scale * 0.85, 1);
    }
  }

  private projectLabels(): void {
    if (!this.callbacks.onLabelsProjected) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const show = this.params.showLabels;

    const labels: ProjectedSolarLabel[] = [];
    for (const spec of SOLAR_BODIES) {
      const rig = this.planetRigs.get(spec.id);
      if (!rig || !show) {
        labels.push({
          id: spec.id,
          name: spec.name,
          detail: spec.id === 'sun' ? 'G2V Star' : `${spec.semiMajorAxisAU.toFixed(2)} AU`,
          accentHex: spec.accentHex,
          x: 0,
          y: 0,
          visible: false,
        });
        continue;
      }

      const lift =
        spec.id === 'sun'
          ? spec.visualRadius + 1.0
          : spec.visualRadius * this.params.planetScale + 0.7;
      _tmpWorldPos.copy(rig.pivot.position).add(new THREE.Vector3(0, lift, 0));
      _tmpProj.copy(_tmpWorldPos).project(this.camera);

      const inFront = _tmpProj.z > -1 && _tmpProj.z < 1;
      const x = (_tmpProj.x * 0.5 + 0.5) * width;
      const y = (-_tmpProj.y * 0.5 + 0.5) * height;
      const inBounds = x > 55 && x < width - 55 && y > 68 && y < height - 130;

      labels.push({
        id: spec.id,
        name: spec.name,
        detail: spec.id === 'sun' ? '5,778 K' : `${spec.semiMajorAxisAU.toFixed(2)} AU`,
        accentHex: spec.accentHex,
        x,
        y,
        visible: inFront && inBounds,
      });
    }

    // Comet label when active
    if (show && this.params.showComet) {
      _tmpWorldPos.copy(this.cometGroup.position).add(new THREE.Vector3(0, 1.1, 0));
      _tmpProj.copy(_tmpWorldPos).project(this.camera);
      const inFront = _tmpProj.z > -1 && _tmpProj.z < 1;
      const x = (_tmpProj.x * 0.5 + 0.5) * width;
      const y = (-_tmpProj.y * 0.5 + 0.5) * height;
      const inBounds = x > 55 && x < width - 55 && y > 68 && y < height - 130;
      labels.push({
        id: 'comet',
        name: 'Halley-Class Comet',
        detail: 'e = 0.74',
        accentHex: '#38bdf8',
        x,
        y,
        visible: inFront && inBounds,
      });
    } else {
      labels.push({
        id: 'comet',
        name: 'Halley-Class Comet',
        detail: 'e = 0.74',
        accentHex: '#38bdf8',
        x: 0,
        y: 0,
        visible: false,
      });
    }

    // Moon callout when focused closely on Earth
    if (show && this.params.focusedBodyId === 'earth' && this.earthMoonMesh) {
      this.earthMoonMesh.getWorldPosition(_tmpWorldPos);
      _tmpWorldPos.y += 0.34 * this.params.planetScale;
      _tmpProj.copy(_tmpWorldPos).project(this.camera);
      const inFront = _tmpProj.z > -1 && _tmpProj.z < 1;
      const x = (_tmpProj.x * 0.5 + 0.5) * width;
      const y = (-_tmpProj.y * 0.5 + 0.5) * height;
      const inBounds = x > 55 && x < width - 55 && y > 68 && y < height - 130;
      labels.push({
        id: 'moon',
        name: 'Moon',
        detail: '384,400 km',
        accentHex: '#cbd5e1',
        x,
        y,
        visible: inFront && inBounds,
      });
    } else {
      labels.push({
        id: 'moon',
        name: 'Moon',
        detail: '384,400 km',
        accentHex: '#cbd5e1',
        x: 0,
        y: 0,
        visible: false,
      });
    }

    this.callbacks.onLabelsProjected(labels);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.pixelRatio = this.isSoftwareGl ? 0.85 : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextStatusChange?.(true);
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.callbacks.onContextStatusChange?.(false);
    this.scheduleNextFrame();
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.timeoutId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        this.timeoutId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.timeoutId = window.setTimeout(cb, 80);
      }
    };
    this.timeoutId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed || this.contextLost) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed || this.contextLost) return;

    const now = performance.now();
    const dt = Math.min(0.08, Math.max(0.001, (now - this.lastNow) * 0.001));
    this.lastNow = now;

    if (!this.params.paused) {
      this.shaderTime += dt;
      this.simDays += dt * this.params.timeScaleDaysPerSec;
    }

    this.sunMaterial.uniforms.uTime.value = this.shaderTime;
    this.coronaMaterial.uniforms.uTime.value = this.shaderTime;

    this.updateOrbitsAndPositions(dt);

    // Follow moving planet smoothly when focused on a planet (while still allowing user orbiting!)
    if (this.params.focusedBodyId !== 'sun') {
      const focusedRig = this.planetRigs.get(this.params.focusedBodyId);
      if (focusedRig) {
        if (this.cameraTransitionActive) {
          this.computeFocusPose(focusedRig);
        } else if (this.hasPrevFocusPos) {
          _tmpDelta.subVectors(focusedRig.pivot.position, this.prevFocusPos);
          this.camera.position.add(_tmpDelta);
          this.controls.target.add(_tmpDelta);
        }
        this.prevFocusPos.copy(focusedRig.pivot.position);
        this.hasPrevFocusPos = true;
      }
    } else {
      this.hasPrevFocusPos = false;
    }

    if (this.cameraTransitionActive) {
      const alpha = 1 - Math.exp(-5.0 * dt);
      this.camera.position.lerp(_targetCamPos, alpha);
      this.controls.target.lerp(_targetControlsTarget, alpha);
      if (
        this.camera.position.distanceTo(_targetCamPos) < 0.08 &&
        this.controls.target.distanceTo(_targetControlsTarget) < 0.08
      ) {
        this.camera.position.copy(_targetCamPos);
        this.controls.target.copy(_targetControlsTarget);
        this.cameraTransitionActive = false;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.projectLabels();

    if (now - this.lastTelemetryEmit > 160) {
      this.lastTelemetryEmit = now;
      const body = getSolarBodyById(this.params.focusedBodyId);
      const op = computePlanetOrbitPosition(body, this.simDays);
      this.callbacks.onTelemetryUpdated?.({
        simDays: this.simDays,
        focusedRadiusAU: op.radiusAU,
      });
    }

    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.timeoutId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];

    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

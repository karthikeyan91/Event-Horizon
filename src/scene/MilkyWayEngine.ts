import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  computeGalaxyMergerState,
  GalaxyMergerState,
} from '../physics/galaxyMerger';
import {
  evaluateSpiralArmPoint,
  GALACTIC_BAR_ANGLE_RAD,
  GALAXY_RADIUS_UNITS,
  generateMilkyWayData,
  getGalacticLandmarks,
  getSolarSystemPosition,
  MILKY_WAY_CAMERA_PRESETS,
  MilkyWayCameraPreset,
  MilkyWayParams,
  SUN_RADIUS_UNITS,
} from '../physics/milkyWay';

export interface ProjectedLandmark {
  id: string;
  label: string;
  detail: string;
  accent: 'gold' | 'cyan' | 'rose' | 'slate';
  x: number;
  y: number;
  visible: boolean;
}

export interface MilkyWayEngineCallbacks {
  onLandmarksProjected?: (items: ProjectedLandmark[]) => void;
  onMergerStateUpdated?: (state: GalaxyMergerState) => void;
  onCameraInteraction?: () => void;
  onContextStatusChange?: (lost: boolean) => void;
}

const _targetCamPos = new THREE.Vector3();
const _targetControlsTarget = new THREE.Vector3();
const _tmpWorldPos = new THREE.Vector3();
const _tmpProj = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();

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

const STAR_VERTEX_SHADER = /* glsl */ `
attribute float aSize;
attribute float aRadius;

uniform float uPixelRatio;
uniform float uTime;
uniform float uCoreBrightness;
uniform float uTidalStrength;
uniform vec3 uTidalDir;
uniform float uCoalescence;
uniform float uStarburst;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec3 pos = position;

  // Real-time gravitational tidal tail stretching & elliptical relaxation during M31 merger
  if (uTidalStrength > 0.001 || uCoalescence > 0.001) {
    float rNorm = clamp(aRadius / 26.4, 0.0, 1.3);
    float outerWeight = smoothstep(0.18, 1.05, rNorm);
    vec2 radialDir = normalize(pos.xz + vec2(0.0001));
    float align = dot(vec3(radialDir.x, 0.0, radialDir.y), uTidalDir);
    // Symmetric tidal bulge + trailing tidal tail curved by galactic rotation
    float stretch = uTidalStrength * outerWeight * (0.45 + 0.75 * abs(align));
    vec3 tangent = vec3(-radialDir.y, 0.0, radialDir.x);
    pos += uTidalDir * (align * stretch * 14.5) + tangent * (stretch * 6.5 * sign(align + 0.001));
    pos.y += sin(pos.x * 0.16 - pos.z * 0.14) * uTidalStrength * outerWeight * 3.8;

    // During final Milkomeda coalescence, thicken disk smoothly into a luminous giant elliptical spheroid
    float puff = uCoalescence * (1.0 + 3.2 * (1.0 - rNorm * 0.45));
    pos.y = pos.y * (1.0 + puff * 1.8) + sin(pos.x * 0.42 + pos.z * 0.37) * uCoalescence * 4.4 * (1.0 - rNorm * 0.3);
    pos.xz *= mix(1.0, 0.88 + 0.24 * rNorm, uCoalescence);
  }

  vColor = color;
  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  float dist = max(1.0, -mvPosition.z);

  // Subtle core boost near Sgr A*, starburst brightening during merger, and gentle scintillation
  float coreBoost = 1.0 + exp(-aRadius * 0.30) * (uCoreBrightness - 0.55) * 0.95;
  float burstBoost = 1.0 + uStarburst * (0.45 + 0.55 * exp(-aRadius * 0.16));
  float twinkle = 0.90 + 0.10 * sin(uTime * 1.9 + position.x * 1.7 + position.z * 2.3);
  vColor *= coreBoost * burstBoost * twinkle;
  vAlpha = clamp(0.68 + 0.32 * exp(-aRadius * 0.08), 0.35, 1.0);

  float ptSize = aSize * uPixelRatio * (52.0 / dist);
  gl_PointSize = clamp(ptSize, 1.15, 11.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const STAR_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float r2 = dot(d, d);
  if (r2 > 0.25) discard;

  // Crisp Airy-disk core with soft glowing corona
  float core = exp(-r2 * 26.0);
  float halo = exp(-r2 * 6.5) * 0.42;
  float intensity = core + halo;
  gl_FragColor = vec4(vColor * intensity, intensity * vAlpha);
}
`;

const NEBULA_VERTEX_SHADER = /* glsl */ `
attribute float aSize;
attribute float aAlpha;

uniform float uPixelRatio;
uniform float uNebulaIntensity;
uniform float uCoreBrightness;
uniform float uTidalStrength;
uniform vec3 uTidalDir;
uniform float uCoalescence;
uniform float uStarburst;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec3 pos = position;
  float r = length(pos.xz);

  if (uTidalStrength > 0.001 || uCoalescence > 0.001) {
    float rNorm = clamp(r / 26.4, 0.0, 1.3);
    float outerWeight = smoothstep(0.18, 1.05, rNorm);
    vec2 radialDir = normalize(pos.xz + vec2(0.0001));
    float align = dot(vec3(radialDir.x, 0.0, radialDir.y), uTidalDir);
    float stretch = uTidalStrength * outerWeight * (0.45 + 0.75 * abs(align));
    vec3 tangent = vec3(-radialDir.y, 0.0, radialDir.x);
    pos += uTidalDir * (align * stretch * 14.5) + tangent * (stretch * 6.5 * sign(align + 0.001));
    pos.y += sin(pos.x * 0.16 - pos.z * 0.14) * uTidalStrength * outerWeight * 3.8;
    pos.y = pos.y * (1.0 + uCoalescence * 2.8) + sin(pos.x * 0.42 + pos.z * 0.37) * uCoalescence * 3.8;
  }

  vColor = mix(color, vec3(1.0, 0.56, 0.78), uStarburst * 0.22);
  float coreScale = mix(uNebulaIntensity, uCoreBrightness * 0.85, exp(-r * 0.22));
  vAlpha = aAlpha * coreScale * (1.0 + uStarburst * 0.55);

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  float dist = max(2.5, -mvPosition.z);
  float ptSize = aSize * uPixelRatio * (74.0 / dist);
  gl_PointSize = clamp(ptSize, 6.0, 155.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const NEBULA_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float r = length(d) * 2.0;
  if (r >= 1.0) discard;

  float cloud = pow(1.0 - r, 1.85);
  gl_FragColor = vec4(vColor * cloud * vAlpha, cloud * vAlpha);
}
`;

const DUST_VERTEX_SHADER = /* glsl */ `
attribute float aSize;
attribute float aAlpha;

uniform float uPixelRatio;
uniform float uDustIntensity;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vColor = color;
  vAlpha = clamp(aAlpha * uDustIntensity * 0.56, 0.0, 0.78);

  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  float dist = max(3.0, -mvPosition.z);
  float ptSize = aSize * uPixelRatio * (58.0 / dist);
  gl_PointSize = clamp(ptSize, 5.0, 120.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const DUST_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float r = length(d) * 2.0;
  if (r >= 1.0) discard;

  float falloff = smoothstep(1.0, 0.08, r);
  float alpha = falloff * falloff * vAlpha;
  gl_FragColor = vec4(vColor, alpha);
}
`;

const CORE_GLOW_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  // View-aligned billboard at galactic center (0,0,0)
  vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mvCenter.xy += position.xy;
  gl_Position = projectionMatrix * mvCenter;
}
`;

const CORE_GLOW_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec2 vUv;
uniform float uCoreBrightness;

void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float r = length(d);
  if (r >= 1.0) discard;

  float edgeFade = smoothstep(1.0, 0.25, r);
  float nucleus = exp(-r * r * 36.0) * 0.58;
  float bulge = exp(-r * r * 7.5) * 0.36;
  float halo = pow(max(0.0, 1.0 - r), 2.4) * 0.20;

  vec3 col = vec3(1.0, 0.94, 0.80) * nucleus
           + vec3(0.98, 0.72, 0.38) * bulge
           + vec3(0.70, 0.46, 0.24) * halo;
  col *= uCoreBrightness * edgeFade;
  float alpha = clamp((nucleus + bulge + halo) * edgeFade, 0.0, 0.85);
  gl_FragColor = vec4(col, alpha);
}
`;

// Continuous volumetric galactic disk shader: renders silky logarithmic barred-spiral unresolved starlight & warm bar haze
const DISK_CONTINUUM_VERTEX_SHADER = /* glsl */ `
varying vec2 vLocalXZ;
void main() {
  vLocalXZ = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DISK_CONTINUUM_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec2 vLocalXZ;

uniform float uArmCount;
uniform float uSpiralTightness;
uniform float uBarStrength;
uniform float uCoreBrightness;
uniform float uNebulaIntensity;
uniform float uBarAngle;
uniform float uGalaxyRadius;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = rot * p * 2.04;
    a *= 0.5;
  }
  return v;
}

void main() {
  float r = length(vLocalXZ);
  float rn = r / uGalaxyRadius;
  if (rn > 1.08) discard;

  float barHalfLen = 3.2 + uBarStrength * 3.8;
  float r0 = max(1.0, barHalfLen * 0.72);
  float angle = atan(vLocalXZ.y, vLocalXZ.x);

  // Rotate into galactic bar frame for elongated golden bar & bulge
  float cb = cos(uBarAngle);
  float sb = sin(uBarAngle);
  vec2 barCoord = vec2(
    vLocalXZ.x * cb + vLocalXZ.y * sb,
    -vLocalXZ.x * sb + vLocalXZ.y * cb
  );
  float barX = barCoord.x / (barHalfLen * 0.95);
  float barY = barCoord.y / (1.85 + (1.0 - uBarStrength) * 1.45);
  float barGlow = exp(-(barX * barX + barY * barY) * 1.35) * (0.28 + 0.34 * uBarStrength);
  float bulgeGlow = exp(-r * r * 0.042) * 0.34;

  // Logarithmic spiral density wave matching evaluateSpiralArmPoint()
  float k = 1.65 + uSpiralTightness * 7.8;
  float twist = k * log(max(1.0, r / r0));
  float phase = (angle - uBarAngle - twist) * uArmCount;
  float armWave = 0.5 + 0.5 * cos(phase);
  // Two primary arms slightly stronger than secondary arms
  float majorWave = 0.5 + 0.5 * cos((angle - uBarAngle - twist) * 2.0);
  float armRidge = pow(armWave, 2.6) * (0.72 + 0.28 * majorWave);

  // Organic interstellar cloud filament texture in polar spiral space
  float n1 = fbm(vLocalXZ * 0.22);
  float n2 = fbm(vLocalXZ * 0.55 + vec2(4.2, -3.1));
  float clumping = 0.58 + 0.55 * n1 * (0.65 + 0.35 * n2);

  float outerFade = smoothstep(1.06, 0.18, rn);
  float innerStart = smoothstep(r0 * 0.55, r0 * 1.35, r);
  float diskBase = exp(-rn * 2.6) * 0.12 * outerFade;
  float spiralGlow = armRidge * clumping * innerStart * outerFade * (0.36 + 0.24 * uNebulaIntensity);

  // Inner warm amber/gold -> mid crisp ice-white -> outer cobalt-blue arms + subtle rose H-II wisps
  vec3 warmCore = vec3(1.0, 0.74, 0.40);
  vec3 armBlue = mix(vec3(0.76, 0.85, 1.0), vec3(0.32, 0.56, 1.0), smoothstep(0.15, 0.85, rn));
  float h2Patch = smoothstep(0.62, 0.84, n2) * armRidge * innerStart * outerFade;
  vec3 h2Rose = vec3(0.95, 0.34, 0.62);

  vec3 col = warmCore * (barGlow + bulgeGlow) * uCoreBrightness
           + armBlue * (spiralGlow + diskBase)
           + h2Rose * h2Patch * 0.24 * uNebulaIntensity;

  float alpha = clamp((barGlow + bulgeGlow) * 0.75 + (spiralGlow + diskBase) * 0.9, 0.0, 0.92);
  gl_FragColor = vec4(col, alpha);
}
`;

export class MilkyWayEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private galaxyGroup: THREE.Group;
  private starsPoints: THREE.Points | null = null;
  private nebulaPoints: THREE.Points | null = null;
  private dustPoints: THREE.Points | null = null;
  private haloPoints: THREE.Points | null = null;
  private coreGlowMesh: THREE.Mesh;
  private coreGlowMaterial: THREE.ShaderMaterial;
  private diskContinuumMesh: THREE.Mesh;
  private diskContinuumMaterial: THREE.ShaderMaterial;

  private starMaterial: THREE.ShaderMaterial;
  private nebulaMaterial: THREE.ShaderMaterial;
  private dustMaterial: THREE.ShaderMaterial;
  private haloMaterial: THREE.ShaderMaterial;

  private armGuidesGroup: THREE.Group;
  private solarMarkerGroup: THREE.Group;
  private solarPulseRing: THREE.Mesh;
  private sgrAMarkerGroup: THREE.Group;

  // Andromeda (M31) companion galaxy for long-range gravitational merger mode
  private andromedaPivot: THREE.Group;
  private andromedaGroup: THREE.Group;
  private m31StarMaterial: THREE.ShaderMaterial | null = null;
  private m31NebulaMaterial: THREE.ShaderMaterial | null = null;
  private m31DiskMaterial: THREE.ShaderMaterial | null = null;
  private m31CoreMaterial: THREE.ShaderMaterial | null = null;
  private m31Built = false;

  private mergerProgress = 0;
  private lastMergerStateEmit = 0;
  private currentMergerState: GalaxyMergerState | null = null;

  private params: MilkyWayParams;
  private callbacks: MilkyWayEngineCallbacks;
  private isSoftwareGl: boolean;
  private pixelRatio: number;

  private simTime = 0;
  private lastNow = performance.now();
  private rafId = 0;
  private timeoutId = 0;
  private disposed = false;
  private contextLost = false;
  private cameraTransitionActive = false;

  private disposables: Array<{ dispose: () => void }> = [];
  private dynamicGeometries: THREE.BufferGeometry[] = [];
  private resizeObserver: ResizeObserver;
  private landmarks = getGalacticLandmarks();

  constructor(
    container: HTMLElement,
    initialParams: MilkyWayParams,
    callbacks: MilkyWayEngineCallbacks = {}
  ) {
    this.container = container;
    this.params = { ...initialParams };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.pixelRatio = this.isSoftwareGl ? 0.8 : Math.min(window.devicePixelRatio || 1, 1.5);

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

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 600);
    this.camera.position.set(0, 32, 37);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 240.0;
    this.controls.enablePan = true;
    this.controls.target.set(0, -2.4, 0);
    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
      this.callbacks.onCameraInteraction?.();
    });

    // Background deep-universe starfield (static around the galaxy)
    this.buildBackgroundStarfield();

    // Rotating galaxy container (Milky Way)
    this.galaxyGroup = new THREE.Group();
    this.scene.add(this.galaxyGroup);

    // Andromeda (M31) companion pivot & tilted disk container
    this.andromedaPivot = new THREE.Group();
    this.andromedaPivot.visible = false;
    this.andromedaGroup = new THREE.Group();
    this.andromedaGroup.rotation.set(0.56, 0, -0.34);
    this.andromedaPivot.add(this.andromedaGroup);
    this.scene.add(this.andromedaPivot);

    // Custom GLSL shaders
    this.starMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: this.pixelRatio },
        uTime: { value: 0 },
        uCoreBrightness: { value: this.params.coreBrightness },
        uTidalStrength: { value: 0 },
        uTidalDir: { value: new THREE.Vector3(1, 0, 0) },
        uCoalescence: { value: 0 },
        uStarburst: { value: 0 },
      },
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.haloMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: this.pixelRatio },
        uTime: { value: 0 },
        uCoreBrightness: { value: 0.7 },
        uTidalStrength: { value: 0 },
        uTidalDir: { value: new THREE.Vector3(1, 0, 0) },
        uCoalescence: { value: 0 },
        uStarburst: { value: 0 },
      },
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.nebulaMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: this.pixelRatio },
        uNebulaIntensity: { value: this.params.nebulaIntensity },
        uCoreBrightness: { value: this.params.coreBrightness },
        uTidalStrength: { value: 0 },
        uTidalDir: { value: new THREE.Vector3(1, 0, 0) },
        uCoalescence: { value: 0 },
        uStarburst: { value: 0 },
      },
      vertexShader: NEBULA_VERTEX_SHADER,
      fragmentShader: NEBULA_FRAGMENT_SHADER,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.dustMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: this.pixelRatio },
        uDustIntensity: { value: this.params.dustIntensity },
      },
      vertexShader: DUST_VERTEX_SHADER,
      fragmentShader: DUST_FRAGMENT_SHADER,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.coreGlowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uCoreBrightness: { value: this.params.coreBrightness },
      },
      vertexShader: CORE_GLOW_VERTEX_SHADER,
      fragmentShader: CORE_GLOW_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.diskContinuumMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uArmCount: { value: this.params.armCount },
        uSpiralTightness: { value: this.params.spiralTightness },
        uBarStrength: { value: this.params.barStrength },
        uCoreBrightness: { value: this.params.coreBrightness },
        uNebulaIntensity: { value: this.params.nebulaIntensity },
        uBarAngle: { value: GALACTIC_BAR_ANGLE_RAD },
        uGalaxyRadius: { value: GALAXY_RADIUS_UNITS },
      },
      vertexShader: DISK_CONTINUUM_VERTEX_SHADER,
      fragmentShader: DISK_CONTINUUM_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    this.disposables.push(
      this.starMaterial,
      this.haloMaterial,
      this.nebulaMaterial,
      this.dustMaterial,
      this.coreGlowMaterial,
      this.diskContinuumMaterial
    );

    // Continuous galactic spiral-arm & bar glow disk plane
    const diskGeo = new THREE.PlaneGeometry(GALAXY_RADIUS_UNITS * 2.25, GALAXY_RADIUS_UNITS * 2.25);
    diskGeo.rotateX(-Math.PI / 2);
    this.disposables.push(diskGeo);
    this.diskContinuumMesh = new THREE.Mesh(diskGeo, this.diskContinuumMaterial);
    this.diskContinuumMesh.renderOrder = 0;
    this.diskContinuumMesh.frustumCulled = false;
    this.galaxyGroup.add(this.diskContinuumMesh);

    // Radiant galactic core / Sgr A* glow billboard
    const corePlane = new THREE.PlaneGeometry(22, 22);
    this.disposables.push(corePlane);
    this.coreGlowMesh = new THREE.Mesh(corePlane, this.coreGlowMaterial);
    this.coreGlowMesh.renderOrder = 1;
    this.coreGlowMesh.frustumCulled = false;
    this.galaxyGroup.add(this.coreGlowMesh);

    // Reference overlays inside galaxyGroup so they rotate smoothly with the arms
    this.armGuidesGroup = new THREE.Group();
    this.galaxyGroup.add(this.armGuidesGroup);

    const solarRig = this.createSolarSystemMarker();
    this.solarMarkerGroup = solarRig.group;
    this.solarPulseRing = solarRig.outerRing;
    this.galaxyGroup.add(this.solarMarkerGroup);

    this.sgrAMarkerGroup = this.createSgrAMarker();
    this.galaxyGroup.add(this.sgrAMarkerGroup);

    // Build initial galaxy geometry & overlays
    this.rebuildGalaxyGeometry();
    this.syncOverlayVisibility();

    // Context loss handling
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

  private buildBackgroundStarfield(): void {
    const count = 1800;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const radii = new Float32Array(count);

    let seed = 918273;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const r = 175 + rng() * 140;
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = rng();
      col[i * 3] = 0.65 + 0.30 * tint;
      col[i * 3 + 1] = 0.72 + 0.22 * tint;
      col[i * 3 + 2] = 0.92 - 0.16 * tint;
      sizes[i] = 1.6 + Math.pow(rng(), 2.4) * 3.0;
      radii[i] = 80.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: this.pixelRatio },
        uTime: { value: 0 },
        uCoreBrightness: { value: 0.6 },
        uTidalStrength: { value: 0 },
        uTidalDir: { value: new THREE.Vector3(1, 0, 0) },
        uCoalescence: { value: 0 },
        uStarburst: { value: 0 },
      },
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.disposables.push(geo, mat);

    const bgStars = new THREE.Points(geo, mat);
    bgStars.renderOrder = 0;
    bgStars.frustumCulled = false;
    this.scene.add(bgStars);
  }

  private ensureAndromedaBuilt(): void {
    if (this.m31Built) return;
    this.m31Built = true;

    // Andromeda (M31): larger Sb grand-design spiral with 2 sweeping sapphire-ivory arms & golden nucleus
    const data = generateMilkyWayData(
      { armCount: 2, spiralTightness: 0.41, barStrength: 0.36 },
      { stars: 18000, nebulae: 1150, dust: 550, halo: 700 }
    );

    // Subtle cool-indigo/ivory spectral shift to distinguish M31 cleanly from the Milky Way
    for (let i = 0; i < data.starCount; i++) {
      data.starColors[i * 3] = Math.min(1, data.starColors[i * 3] * 0.94);
      data.starColors[i * 3 + 1] = Math.min(1, data.starColors[i * 3 + 1] * 0.97);
      data.starColors[i * 3 + 2] = Math.min(1, data.starColors[i * 3 + 2] * 1.08);
    }

    this.m31StarMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: this.pixelRatio },
        uTime: { value: 0 },
        uCoreBrightness: { value: this.params.coreBrightness * 1.08 },
        uTidalStrength: { value: 0 },
        uTidalDir: { value: new THREE.Vector3(-1, 0, 0) },
        uCoalescence: { value: 0 },
        uStarburst: { value: 0 },
      },
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.m31NebulaMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: this.pixelRatio },
        uNebulaIntensity: { value: this.params.nebulaIntensity * 1.05 },
        uCoreBrightness: { value: this.params.coreBrightness * 1.05 },
        uTidalStrength: { value: 0 },
        uTidalDir: { value: new THREE.Vector3(-1, 0, 0) },
        uCoalescence: { value: 0 },
        uStarburst: { value: 0 },
      },
      vertexShader: NEBULA_VERTEX_SHADER,
      fragmentShader: NEBULA_FRAGMENT_SHADER,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.m31CoreMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uCoreBrightness: { value: this.params.coreBrightness * 1.1 },
      },
      vertexShader: CORE_GLOW_VERTEX_SHADER,
      fragmentShader: CORE_GLOW_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.m31DiskMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uArmCount: { value: 2 },
        uSpiralTightness: { value: 0.41 },
        uBarStrength: { value: 0.36 },
        uCoreBrightness: { value: this.params.coreBrightness * 1.08 },
        uNebulaIntensity: { value: this.params.nebulaIntensity * 1.05 },
        uBarAngle: { value: -0.45 },
        uGalaxyRadius: { value: GALAXY_RADIUS_UNITS },
      },
      vertexShader: DISK_CONTINUUM_VERTEX_SHADER,
      fragmentShader: DISK_CONTINUUM_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    const diskGeo = new THREE.PlaneGeometry(GALAXY_RADIUS_UNITS * 2.25, GALAXY_RADIUS_UNITS * 2.25);
    diskGeo.rotateX(-Math.PI / 2);
    const diskMesh = new THREE.Mesh(diskGeo, this.m31DiskMaterial);
    diskMesh.renderOrder = 0;
    diskMesh.frustumCulled = false;
    this.andromedaGroup.add(diskMesh);

    const corePlane = new THREE.PlaneGeometry(24, 24);
    const coreMesh = new THREE.Mesh(corePlane, this.m31CoreMaterial);
    coreMesh.renderOrder = 1;
    coreMesh.frustumCulled = false;
    this.andromedaGroup.add(coreMesh);

    const nebulaGeo = new THREE.BufferGeometry();
    nebulaGeo.setAttribute('position', new THREE.BufferAttribute(data.nebulaPositions, 3));
    nebulaGeo.setAttribute('color', new THREE.BufferAttribute(data.nebulaColors, 3));
    nebulaGeo.setAttribute('aSize', new THREE.BufferAttribute(data.nebulaSizes, 1));
    nebulaGeo.setAttribute('aAlpha', new THREE.BufferAttribute(data.nebulaAlphas, 1));
    const nebPts = new THREE.Points(nebulaGeo, this.m31NebulaMaterial);
    nebPts.renderOrder = 1;
    nebPts.frustumCulled = false;
    this.andromedaGroup.add(nebPts);

    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(data.dustPositions, 3));
    dustGeo.setAttribute('color', new THREE.BufferAttribute(data.dustColors, 3));
    dustGeo.setAttribute('aSize', new THREE.BufferAttribute(data.dustSizes, 1));
    dustGeo.setAttribute('aAlpha', new THREE.BufferAttribute(data.dustAlphas, 1));
    const dustPts = new THREE.Points(dustGeo, this.dustMaterial);
    dustPts.renderOrder = 2;
    dustPts.frustumCulled = false;
    this.andromedaGroup.add(dustPts);

    const starsGeo = new THREE.BufferGeometry();
    starsGeo.setAttribute('position', new THREE.BufferAttribute(data.starPositions, 3));
    starsGeo.setAttribute('color', new THREE.BufferAttribute(data.starColors, 3));
    starsGeo.setAttribute('aSize', new THREE.BufferAttribute(data.starSizes, 1));
    starsGeo.setAttribute('aRadius', new THREE.BufferAttribute(data.starRadii, 1));
    const starsPts = new THREE.Points(starsGeo, this.m31StarMaterial);
    starsPts.renderOrder = 3;
    starsPts.frustumCulled = false;
    this.andromedaGroup.add(starsPts);

    this.disposables.push(
      this.m31StarMaterial,
      this.m31NebulaMaterial,
      this.m31CoreMaterial,
      this.m31DiskMaterial,
      diskGeo,
      corePlane,
      nebulaGeo,
      dustGeo,
      starsGeo
    );
  }

  private createSolarSystemMarker(): { group: THREE.Group; outerRing: THREE.Mesh } {
    const group = new THREE.Group();
    const [sx, sy, sz] = getSolarSystemPosition();
    group.position.set(sx, sy, sz);

    // Inner bright solar core bead
    const coreGeo = new THREE.SphereGeometry(0.22, 16, 16);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.renderOrder = 5;
    group.add(coreMesh);

    // Equatorial locator ring
    const ringGeo = new THREE.RingGeometry(0.55, 0.72, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.renderOrder = 5;
    group.add(ringMesh);

    // Outer subtle reference halo ring
    const outerGeo = new THREE.RingGeometry(1.15, 1.24, 64);
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(outerGeo, outerMat);
    outerRing.renderOrder = 5;
    group.add(outerRing);

    // Vertical celestial pin needle so the Solar System is easy to spot even edge-on
    const needleGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -1.2, 0),
      new THREE.Vector3(0, 2.2, 0),
    ]);
    const needleMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const needle = new THREE.Line(needleGeo, needleMat);
    needle.renderOrder = 5;
    group.add(needle);

    this.disposables.push(
      coreGeo,
      coreMat,
      ringGeo,
      ringMat,
      outerGeo,
      outerMat,
      needleGeo,
      needleMat
    );

    return { group, outerRing };
  }

  private createSgrAMarker(): THREE.Group {
    const group = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.75, 0.88, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.renderOrder = 5;
    group.add(ring);

    this.disposables.push(ringGeo, ringMat);
    return group;
  }

  private clearDynamicGeometry(): void {
    if (this.starsPoints) {
      this.galaxyGroup.remove(this.starsPoints);
      this.starsPoints = null;
    }
    if (this.nebulaPoints) {
      this.galaxyGroup.remove(this.nebulaPoints);
      this.nebulaPoints = null;
    }
    if (this.dustPoints) {
      this.galaxyGroup.remove(this.dustPoints);
      this.dustPoints = null;
    }
    if (this.haloPoints) {
      this.galaxyGroup.remove(this.haloPoints);
      this.haloPoints = null;
    }
    for (const geo of this.dynamicGeometries) {
      geo.dispose();
    }
    this.dynamicGeometries = [];

    // Clear previous arm guide lines
    while (this.armGuidesGroup.children.length > 0) {
      const child = this.armGuidesGroup.children[0];
      this.armGuidesGroup.remove(child);
      if (child instanceof THREE.Line) {
        child.geometry.dispose();
        if (child.material instanceof THREE.Material) {
          child.material.dispose();
        }
      }
    }
  }

  private rebuildGalaxyGeometry(): void {
    this.clearDynamicGeometry();

    const data = generateMilkyWayData({
      armCount: this.params.armCount,
      spiralTightness: this.params.spiralTightness,
      barStrength: this.params.barStrength,
    });

    // 1. Nebular gas & ionized spiral haze
    const nebulaGeo = new THREE.BufferGeometry();
    nebulaGeo.setAttribute('position', new THREE.BufferAttribute(data.nebulaPositions, 3));
    nebulaGeo.setAttribute('color', new THREE.BufferAttribute(data.nebulaColors, 3));
    nebulaGeo.setAttribute('aSize', new THREE.BufferAttribute(data.nebulaSizes, 1));
    nebulaGeo.setAttribute('aAlpha', new THREE.BufferAttribute(data.nebulaAlphas, 1));
    this.dynamicGeometries.push(nebulaGeo);

    this.nebulaPoints = new THREE.Points(nebulaGeo, this.nebulaMaterial);
    this.nebulaPoints.renderOrder = 1;
    this.nebulaPoints.frustumCulled = false;
    this.galaxyGroup.add(this.nebulaPoints);

    // 2. Dark molecular dust lanes (sculpting dark rifts across arms and edge-on disk)
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(data.dustPositions, 3));
    dustGeo.setAttribute('color', new THREE.BufferAttribute(data.dustColors, 3));
    dustGeo.setAttribute('aSize', new THREE.BufferAttribute(data.dustSizes, 1));
    dustGeo.setAttribute('aAlpha', new THREE.BufferAttribute(data.dustAlphas, 1));
    this.dynamicGeometries.push(dustGeo);

    this.dustPoints = new THREE.Points(dustGeo, this.dustMaterial);
    this.dustPoints.renderOrder = 2;
    this.dustPoints.frustumCulled = false;
    this.galaxyGroup.add(this.dustPoints);

    // 3. 34,000 crisp spectral stars
    const starsGeo = new THREE.BufferGeometry();
    starsGeo.setAttribute('position', new THREE.BufferAttribute(data.starPositions, 3));
    starsGeo.setAttribute('color', new THREE.BufferAttribute(data.starColors, 3));
    starsGeo.setAttribute('aSize', new THREE.BufferAttribute(data.starSizes, 1));
    starsGeo.setAttribute('aRadius', new THREE.BufferAttribute(data.starRadii, 1));
    this.dynamicGeometries.push(starsGeo);

    this.starsPoints = new THREE.Points(starsGeo, this.starMaterial);
    this.starsPoints.renderOrder = 3;
    this.starsPoints.frustumCulled = false;
    this.galaxyGroup.add(this.starsPoints);

    // 4. Globular cluster & spherical stellar halo
    const haloGeo = new THREE.BufferGeometry();
    const haloRadii = new Float32Array(data.haloCount).fill(30.0);
    haloGeo.setAttribute('position', new THREE.BufferAttribute(data.haloPositions, 3));
    haloGeo.setAttribute('color', new THREE.BufferAttribute(data.haloColors, 3));
    haloGeo.setAttribute('aSize', new THREE.BufferAttribute(data.haloSizes, 1));
    haloGeo.setAttribute('aRadius', new THREE.BufferAttribute(haloRadii, 1));
    this.dynamicGeometries.push(haloGeo);

    this.haloPoints = new THREE.Points(haloGeo, this.haloMaterial);
    this.haloPoints.renderOrder = 3;
    this.haloPoints.frustumCulled = false;
    this.galaxyGroup.add(this.haloPoints);

    // 5. Logarithmic spiral arm guide curves + Solar Circle (26.6 kly) + Galactic Bar axis
    this.buildArmGuides();
  }

  private buildArmGuides(): void {
    const armCount = Math.max(2, Math.min(6, Math.round(this.params.armCount)));

    for (let arm = 0; arm < armCount; arm++) {
      const pts: THREE.Vector3[] = [];
      const segments = 64;
      for (let s = 0; s <= segments; s++) {
        const t = s / segments;
        const [x, z] = evaluateSpiralArmPoint(
          arm,
          armCount,
          t,
          this.params.spiralTightness,
          this.params.barStrength
        );
        pts.push(new THREE.Vector3(x, 0.08, z));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const isMajor = arm % 2 === 0;
      const mat = new THREE.LineBasicMaterial({
        color: isMajor ? 0x38bdf8 : 0xf472b6,
        transparent: true,
        opacity: isMajor ? 0.48 : 0.34,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 4;
      this.armGuidesGroup.add(line);
    }

    // 26.6 kly Solar Orbital Circle
    const sunCirclePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      sunCirclePts.push(
        new THREE.Vector3(
          Math.cos(a) * SUN_RADIUS_UNITS,
          0.06,
          Math.sin(a) * SUN_RADIUS_UNITS
        )
      );
    }
    const sunCircleGeo = new THREE.BufferGeometry().setFromPoints(sunCirclePts);
    const sunCircleMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const sunCircle = new THREE.Line(sunCircleGeo, sunCircleMat);
    sunCircle.renderOrder = 4;
    this.armGuidesGroup.add(sunCircle);

    // Galactic Bar reference axis
    const barHalf = 2.6 + this.params.barStrength * 4.4;
    const barGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(
        -Math.cos(GALACTIC_BAR_ANGLE_RAD) * barHalf,
        0.1,
        -Math.sin(GALACTIC_BAR_ANGLE_RAD) * barHalf
      ),
      new THREE.Vector3(
        Math.cos(GALACTIC_BAR_ANGLE_RAD) * barHalf,
        0.1,
        Math.sin(GALACTIC_BAR_ANGLE_RAD) * barHalf
      ),
    ]);
    const barMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const barLine = new THREE.Line(barGeo, barMat);
    barLine.renderOrder = 4;
    this.armGuidesGroup.add(barLine);
  }

  private syncOverlayVisibility(): void {
    const inMerger = this.params.andromedaMerger;
    if (this.nebulaPoints) this.nebulaPoints.visible = this.params.showNebulae;
    this.diskContinuumMesh.visible = this.params.showNebulae;
    if (this.dustPoints) this.dustPoints.visible = this.params.showDustLanes;
    if (this.haloPoints) this.haloPoints.visible = this.params.showGlobularHalo;
    this.armGuidesGroup.visible = this.params.showArmGuides && !inMerger;
    this.solarMarkerGroup.visible = this.params.showSolarMarker && !inMerger;
    this.sgrAMarkerGroup.visible = this.params.showArmGuides && !inMerger;
    this.andromedaPivot.visible = inMerger;
  }

  public setMergerProgress(progress: number): void {
    this.mergerProgress = Math.max(0, Math.min(1, progress));
    if (this.params.andromedaMerger) {
      this.applyMergerPose(true);
    }
  }

  public replayMerger(): void {
    this.mergerProgress = 0;
    if (this.params.andromedaMerger) {
      this.applyMergerPose(true);
    }
  }

  private resetSingleGalaxyPose(): void {
    this.galaxyGroup.position.set(0, 0, 0);
    this.galaxyGroup.scale.setScalar(1);
    this.andromedaPivot.visible = false;
    this.starMaterial.uniforms.uTidalStrength.value = 0;
    this.starMaterial.uniforms.uCoalescence.value = 0;
    this.starMaterial.uniforms.uStarburst.value = 0;
    this.nebulaMaterial.uniforms.uTidalStrength.value = 0;
    this.nebulaMaterial.uniforms.uCoalescence.value = 0;
    this.nebulaMaterial.uniforms.uStarburst.value = 0;
    this.currentMergerState = null;
  }

  private applyMergerPose(forceEmit = false): void {
    const state = computeGalaxyMergerState(
      this.mergerProgress,
      this.params.mergerInitialSeparation
    );
    this.currentMergerState = state;

    this.galaxyGroup.position.set(state.mwPos[0], state.mwPos[1], state.mwPos[2]);
    this.andromedaPivot.position.set(state.m31Pos[0], state.m31Pos[1], state.m31Pos[2]);
    this.andromedaPivot.scale.setScalar(state.m31Scale);

    // Direction from Milky Way -> Andromeda in world space, converted into each galaxy's local frame
    _tmpDir
      .set(
        state.m31Pos[0] - state.mwPos[0],
        state.m31Pos[1] - state.mwPos[1],
        state.m31Pos[2] - state.mwPos[2]
      );
    if (_tmpDir.lengthSq() > 1e-5) {
      _tmpDir.normalize();
    } else {
      _tmpDir.set(Math.cos(state.orbitalAngle), 0, Math.sin(state.orbitalAngle));
    }

    // Transform attractor direction into Milky Way local space
    _invQuat.copy(this.galaxyGroup.quaternion).invert();
    const mwLocalDir = _tmpDir.clone().applyQuaternion(_invQuat).normalize();
    this.starMaterial.uniforms.uTidalStrength.value = state.tidalStrength;
    this.starMaterial.uniforms.uTidalDir.value.copy(mwLocalDir);
    this.starMaterial.uniforms.uCoalescence.value = state.coalescenceFactor;
    this.starMaterial.uniforms.uStarburst.value = state.starburstIntensity;
    this.nebulaMaterial.uniforms.uTidalStrength.value = state.tidalStrength;
    this.nebulaMaterial.uniforms.uTidalDir.value.copy(mwLocalDir);
    this.nebulaMaterial.uniforms.uCoalescence.value = state.coalescenceFactor;
    this.nebulaMaterial.uniforms.uStarburst.value = state.starburstIntensity;

    // Transform opposite direction into Andromeda local space
    if (this.m31StarMaterial && this.m31NebulaMaterial) {
      this.andromedaGroup.updateMatrixWorld();
      this.andromedaGroup.getWorldQuaternion(_invQuat).invert();
      const m31LocalDir = _tmpDir.clone().negate().applyQuaternion(_invQuat).normalize();
      this.m31StarMaterial.uniforms.uTidalStrength.value = state.tidalStrength;
      this.m31StarMaterial.uniforms.uTidalDir.value.copy(m31LocalDir);
      this.m31StarMaterial.uniforms.uCoalescence.value = state.coalescenceFactor;
      this.m31StarMaterial.uniforms.uStarburst.value = state.starburstIntensity;
      this.m31NebulaMaterial.uniforms.uTidalStrength.value = state.tidalStrength;
      this.m31NebulaMaterial.uniforms.uTidalDir.value.copy(m31LocalDir);
      this.m31NebulaMaterial.uniforms.uCoalescence.value = state.coalescenceFactor;
      this.m31NebulaMaterial.uniforms.uStarburst.value = state.starburstIntensity;
    }

    // Fade flat continuum planes smoothly during final elliptical coalescence so 3D stars/nebulae dominate Milkomeda
    const diskVis = 1 - state.coalescenceFactor * 0.55;
    this.diskContinuumMaterial.uniforms.uNebulaIntensity.value =
      this.params.nebulaIntensity * diskVis;
    this.coreGlowMaterial.uniforms.uCoreBrightness.value =
      this.params.coreBrightness * (1 + state.starburstIntensity * 0.45);
    if (this.m31CoreMaterial && this.m31DiskMaterial) {
      this.m31CoreMaterial.uniforms.uCoreBrightness.value =
        this.params.coreBrightness * (1.08 + state.starburstIntensity * 0.4);
      this.m31DiskMaterial.uniforms.uNebulaIntensity.value =
        this.params.nebulaIntensity * 1.05 * diskVis;
    }

    const now = performance.now();
    if (forceEmit || now - this.lastMergerStateEmit > 85) {
      this.lastMergerStateEmit = now;
      this.callbacks.onMergerStateUpdated?.(state);
    }
  }

  public updateParams(next: MilkyWayParams): void {
    const geometryChanged =
      next.armCount !== this.params.armCount ||
      Math.abs(next.spiralTightness - this.params.spiralTightness) > 1e-4 ||
      Math.abs(next.barStrength - this.params.barStrength) > 1e-4;
    const mergerToggled = next.andromedaMerger !== this.params.andromedaMerger;

    this.params = { ...next };

    this.starMaterial.uniforms.uCoreBrightness.value = this.params.coreBrightness;
    this.nebulaMaterial.uniforms.uNebulaIntensity.value = this.params.nebulaIntensity;
    this.nebulaMaterial.uniforms.uCoreBrightness.value = this.params.coreBrightness;
    this.dustMaterial.uniforms.uDustIntensity.value = this.params.dustIntensity;
    this.coreGlowMaterial.uniforms.uCoreBrightness.value = this.params.coreBrightness;

    this.diskContinuumMaterial.uniforms.uArmCount.value = this.params.armCount;
    this.diskContinuumMaterial.uniforms.uSpiralTightness.value = this.params.spiralTightness;
    this.diskContinuumMaterial.uniforms.uBarStrength.value = this.params.barStrength;
    this.diskContinuumMaterial.uniforms.uCoreBrightness.value = this.params.coreBrightness;
    this.diskContinuumMaterial.uniforms.uNebulaIntensity.value = this.params.nebulaIntensity;

    if (this.m31StarMaterial && this.m31NebulaMaterial && this.m31DiskMaterial && this.m31CoreMaterial) {
      this.m31StarMaterial.uniforms.uCoreBrightness.value = this.params.coreBrightness * 1.08;
      this.m31NebulaMaterial.uniforms.uNebulaIntensity.value = this.params.nebulaIntensity * 1.05;
      this.m31NebulaMaterial.uniforms.uCoreBrightness.value = this.params.coreBrightness * 1.05;
      this.m31DiskMaterial.uniforms.uCoreBrightness.value = this.params.coreBrightness * 1.08;
      this.m31DiskMaterial.uniforms.uNebulaIntensity.value = this.params.nebulaIntensity * 1.05;
      this.m31CoreMaterial.uniforms.uCoreBrightness.value = this.params.coreBrightness * 1.1;
    }

    if (geometryChanged) {
      this.rebuildGalaxyGeometry();
    }

    if (this.params.andromedaMerger) {
      this.ensureAndromedaBuilt();
      if (mergerToggled) {
        this.mergerProgress = 0;
        const wide = MILKY_WAY_CAMERA_PRESETS.find((p) => p.id === 'merger-wide');
        if (wide) this.setCameraPreset(wide);
      }
      this.applyMergerPose(true);
    } else if (mergerToggled) {
      this.resetSingleGalaxyPose();
      this.setCameraPreset(MILKY_WAY_CAMERA_PRESETS[0]);
    }

    this.syncOverlayVisibility();
  }

  public setCameraPreset(preset: MilkyWayCameraPreset): void {
    // Rotate Solar System preset target/camera with current galaxy rotation so it always lands on the Sun!
    if (preset.id === 'solar') {
      const [sx, sy, sz] = getSolarSystemPosition();
      _tmpWorldPos.set(sx, sy, sz);
      this.galaxyGroup.localToWorld(_tmpWorldPos);
      _targetControlsTarget.copy(_tmpWorldPos);
      const radial = _tmpWorldPos.clone().normalize();
      _targetCamPos
        .copy(_tmpWorldPos)
        .addScaledVector(radial, 10.5)
        .add(new THREE.Vector3(0, 6.2, 0));
    } else {
      _targetCamPos.set(preset.position[0], preset.position[1], preset.position[2]);
      _targetControlsTarget.set(preset.target[0], preset.target[1], preset.target[2]);
    }

    if (this.isSoftwareGl) {
      this.camera.position.copy(_targetCamPos);
      this.controls.target.copy(_targetControlsTarget);
      this.controls.update();
      this.cameraTransitionActive = false;
    } else {
      this.cameraTransitionActive = true;
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.pixelRatio = this.isSoftwareGl ? 0.8 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.starMaterial.uniforms.uPixelRatio.value = this.pixelRatio;
    this.haloMaterial.uniforms.uPixelRatio.value = this.pixelRatio;
    this.nebulaMaterial.uniforms.uPixelRatio.value = this.pixelRatio;
    this.dustMaterial.uniforms.uPixelRatio.value = this.pixelRatio;
    if (this.m31StarMaterial) this.m31StarMaterial.uniforms.uPixelRatio.value = this.pixelRatio;
    if (this.m31NebulaMaterial) this.m31NebulaMaterial.uniforms.uPixelRatio.value = this.pixelRatio;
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

  private projectWorldPoint(
    id: string,
    label: string,
    detail: string,
    accent: 'gold' | 'cyan' | 'rose' | 'slate',
    worldPos: THREE.Vector3,
    width: number,
    height: number,
    visibleFlag: boolean
  ): ProjectedLandmark {
    if (!visibleFlag) {
      return { id, label, detail, accent, x: 0, y: 0, visible: false };
    }
    _tmpProj.copy(worldPos).project(this.camera);
    const inFront = _tmpProj.z > -1 && _tmpProj.z < 1;
    const x = (_tmpProj.x * 0.5 + 0.5) * width;
    const y = (-_tmpProj.y * 0.5 + 0.5) * height;
    const inBounds = x > 60 && x < width - 60 && y > 68 && y < height - 120;
    return {
      id,
      label,
      detail,
      accent,
      x,
      y,
      visible: inFront && inBounds,
    };
  }

  private projectLandmarks(): void {
    if (!this.callbacks.onLandmarksProjected) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const show = this.params.showLabels;
    const inMerger = this.params.andromedaMerger;

    const projected: ProjectedLandmark[] = this.landmarks.map((lm) => {
      const canShow =
        show && !inMerger && !(lm.id === 'solar' && !this.params.showSolarMarker);
      _tmpWorldPos.set(lm.position[0], lm.position[1], lm.position[2]);
      this.galaxyGroup.localToWorld(_tmpWorldPos);
      return this.projectWorldPoint(
        lm.id,
        lm.label,
        lm.detail,
        lm.accent,
        _tmpWorldPos,
        width,
        height,
        canShow
      );
    });

    // Dynamic merger callouts: Milky Way, Andromeda (M31), or coalesced Milkomeda remnant
    const coalesced = inMerger && (this.currentMergerState?.coalescenceFactor ?? 0) > 0.78;
    _tmpWorldPos.copy(this.galaxyGroup.position).add(new THREE.Vector3(0, 1.5, 0));
    projected.push(
      this.projectWorldPoint(
        'mw-core',
        'Milky Way',
        '1.15T M☉ · SBbc',
        'gold',
        _tmpWorldPos,
        width,
        height,
        show && inMerger && !coalesced
      )
    );

    _tmpWorldPos.copy(this.andromedaPivot.position).add(new THREE.Vector3(0, 2.2, 0));
    projected.push(
      this.projectWorldPoint(
        'm31-core',
        'Andromeda (M31)',
        '1.50T M☉ · SA(s)b',
        'cyan',
        _tmpWorldPos,
        width,
        height,
        show && inMerger && !coalesced
      )
    );

    _tmpWorldPos.set(0, 2.8, 0);
    projected.push(
      this.projectWorldPoint(
        'milkomeda',
        'Milkomeda Remnant',
        '2.65T M☉ · Giant Elliptical',
        'rose',
        _tmpWorldPos,
        width,
        height,
        show && inMerger && coalesced
      )
    );

    this.callbacks.onLandmarksProjected(projected);
  }

  private tick = (): void => {
    if (this.disposed || this.contextLost) return;
    if (document.hidden) {
      this.lastNow = performance.now();
      this.timeoutId = window.setTimeout(this.tick, 250);
      return;
    }

    const now = performance.now();
    const dt = Math.min(0.08, Math.max(0.001, (now - this.lastNow) * 0.001));
    this.lastNow = now;

    if (!this.params.paused) {
      this.simTime += dt;
      // Smooth Lin-Shu density wave pattern rotation (clockwise viewed from galactic north)
      this.galaxyGroup.rotation.y -= dt * 0.048 * this.params.rotationSpeed;

      if (this.params.andromedaMerger) {
        this.andromedaGroup.rotation.y += dt * 0.042 * this.params.rotationSpeed;
        // Full merger plays smoothly over ~24 seconds at 1.0x speed, holding briefly at Milkomeda remnant
        if (this.mergerProgress < 1) {
          this.mergerProgress = Math.min(1, this.mergerProgress + dt * 0.042 * this.params.mergerSpeed);
        }
        this.applyMergerPose(false);
      }
    }

    this.starMaterial.uniforms.uTime.value = this.simTime;
    this.haloMaterial.uniforms.uTime.value = this.simTime;
    if (this.m31StarMaterial) {
      this.m31StarMaterial.uniforms.uTime.value = this.simTime;
    }

    // Gentle orbital breathing on Solar System outer locator ring (subtle scale, not a pulsing dot)
    const ringScale = 1.0 + 0.06 * Math.sin(this.simTime * 1.6);
    this.solarPulseRing.scale.setScalar(ringScale);

    // Smooth camera preset damping
    if (this.cameraTransitionActive) {
      const alpha = 1 - Math.exp(-5.0 * dt);
      this.camera.position.lerp(_targetCamPos, alpha);
      this.controls.target.lerp(_targetControlsTarget, alpha);
      if (
        this.camera.position.distanceTo(_targetCamPos) < 0.05 &&
        this.controls.target.distanceTo(_targetControlsTarget) < 0.05
      ) {
        this.camera.position.copy(_targetCamPos);
        this.controls.target.copy(_targetControlsTarget);
        this.cameraTransitionActive = false;
      }
    }

    this.controls.update();
    this.galaxyGroup.updateMatrixWorld();
    if (this.params.andromedaMerger) {
      this.andromedaPivot.updateMatrixWorld();
    }
    this.renderer.render(this.scene, this.camera);
    this.projectLandmarks();

    // Keep GALAXY_RADIUS_UNITS referenced cleanly for bounds sanity
    void GALAXY_RADIUS_UNITS;

    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.timeoutId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.clearDynamicGeometry();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];

    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

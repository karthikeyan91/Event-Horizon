import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BinaryMergerState,
  computeBinaryMergerState,
  MERGER_CYCLE_DURATION_SEC,
  MergerPhase,
} from '../physics/binaryMerger';
import {
  BlackHoleParams,
  CameraPreset,
  computeBlackHoleMetrics,
} from '../physics/blackHolePhysics';
import {
  buildBurstRays,
  buildEmitterLaunchRay,
  clampEmitterOrigin,
  EmitterRay,
  emitterRayFromPositions,
  PhotonTrajectory,
  shooterAnglesFromRay,
  tracePhotonGeodesic,
  Vec3,
  vNormalize,
} from '../physics/geodesics';
import { createBlackHoleShaderMaterial } from './blackHoleShader';
import { createPhotonEmitterProbe, EmitterProbeRig } from './emitterProbe';

export type ShooterDragMode = 'idle' | 'emitter' | 'aim';

export interface DraggedShooterAngles {
  impactParamRs: number;
  elevationDeg: number;
  azimuthDeg: number;
  launchDistanceRs: number;
}

export interface ShooterConfig {
  enabled: boolean;
  impactParamRs: number;
  elevationDeg: number;
  azimuthDeg: number;
  launchDistanceRs: number;
  clickToShoot: boolean;
}

export interface EngineCallbacks {
  onPhotonFired?: (trajectories: PhotonTrajectory[]) => void;
  onPreviewUpdated?: (preview: PhotonTrajectory) => void;
  onShooterDragged?: (angles: DraggedShooterAngles) => void;
  onDragStateChange?: (dragMode: ShooterDragMode, hoverMode: ShooterDragMode) => void;
  onBinaryStateUpdated?: (state: BinaryMergerState) => void;
  onMergerCoalescence?: () => void;
  onCameraInteraction?: () => void;
  onContextStatusChange?: (lost: boolean) => void;
}

interface ActiveBeamVisual {
  trajectory: PhotonTrajectory;
  group: THREE.Group;
  trailLine: THREE.Line;
  trailGeometry: THREE.BufferGeometry;
  trailMaterial: THREE.LineBasicMaterial;
  headMesh: THREE.Mesh;
  progress: number; // 0..1 along samples
  finished: boolean;
}

// Pre-allocated scratch math objects (zero GC in animation loop)
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetControlsTarget = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _aimPlane = new THREE.Plane();
const _hitPoint = new THREE.Vector3();
const _probeOrigin = new THREE.Vector3();
const _aimDir = new THREE.Vector3();
const _lookTarget = new THREE.Vector3(0, 0, 0);
const _tmpVec = new THREE.Vector3();
const _dragPlane = new THREE.Plane();
const _dragOffset = new THREE.Vector3();
const _emitterDragAnchor = new THREE.Vector3();
const _screenProj = new THREE.Vector3();

const AIM_HANDLE_DISTANCE = 3.2;

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function redshiftToColor(redshift: number, target: THREE.Color): THREE.Color {
  // redshift 1.0 = flat space (electric cyan #67e8f9), 0.5 = amber (#fbbf24), 0.0 = crimson (#ef4444)
  const r = THREE.MathUtils.clamp(redshift, 0, 1);
  if (r >= 0.55) {
    const t = (r - 0.55) / 0.45;
    target.setRGB(
      THREE.MathUtils.lerp(0.98, 0.42, t),
      THREE.MathUtils.lerp(0.75, 0.92, t),
      THREE.MathUtils.lerp(0.18, 0.99, t)
    );
  } else {
    const t = r / 0.55;
    target.setRGB(
      THREE.MathUtils.lerp(0.94, 0.98, t),
      THREE.MathUtils.lerp(0.24, 0.75, t),
      THREE.MathUtils.lerp(0.22, 0.18, t)
    );
  }
  return target;
}

export class BlackHoleEngine {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private shaderQuad: THREE.Mesh;
  private shaderMaterial: THREE.ShaderMaterial;
  private horizonOccluder: THREE.Mesh;
  private horizonOccluder2: THREE.Mesh;

  private emitterRig: EmitterProbeRig;
  private aimHandleGroup: THREE.Group;
  private aimHitProxy: THREE.Mesh;
  private aimRingMaterial: THREE.MeshBasicMaterial;
  private previewLine: THREE.Line;
  private previewGeometry: THREE.BufferGeometry;
  private previewMaterial: THREE.LineBasicMaterial;

  private photonSphereGroup: THREE.Group;
  private iscoRing: THREE.LineLoop;
  private spacetimeGrid: THREE.LineSegments;
  private spacetimeGridGeo: THREE.BufferGeometry;

  private beamsGroup: THREE.Group;
  private activeBeams: ActiveBeamVisual[] = [];
  private sharedHeadGeo: THREE.SphereGeometry;
  private sharedHeadMatCaptured: THREE.MeshBasicMaterial;
  private sharedHeadMatEscaped: THREE.MeshBasicMaterial;

  private params: BlackHoleParams;
  private shooterConfig: ShooterConfig;
  private callbacks: EngineCallbacks;

  private customOrigin: Vec3 | null = null;
  private customDirection: Vec3 | null = null;
  private dragMode: ShooterDragMode = 'idle';
  private hoverMode: ShooterDragMode = 'idle';
  private dragMoved = false;
  private activePointerId: number | null = null;
  private lastEmitterXyStr = '';
  private lastAimXyStr = '';
  private lastPreviewCaptured = false;

  private mergerProgress = 0;
  private currentBinaryState: BinaryMergerState | null = null;
  private lastBinaryPhase: MergerPhase = 'inspiral';
  private lastBinaryNotifyMs = 0;
  private lastBinaryPreviewMs = 0;

  private simTime = 0;
  private lastTimestamp = 0;
  private frameId = 0;
  private disposed = false;
  private probeFlash = 0;

  private cameraTransitionActive = false;
  private pointerDownPos = { x: 0, y: 0 };

  private disposables: Array<{ dispose: () => void }> = [];
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  constructor(
    container: HTMLElement,
    initialParams: BlackHoleParams,
    initialShooter: ShooterConfig,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.params = { ...initialParams };
    this.shooterConfig = { ...initialShooter };
    this.callbacks = callbacks;

    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 0.5 : Math.min(window.devicePixelRatio || 1, 1.25)
    );

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070b);
    this.scene.fog = new THREE.FogExp2(0x05070b, 0.003);

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 800);
    this.camera.position.set(0, 3.1, 17.5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 130.0;
    this.controls.enablePan = false;
    this.controls.target.set(0, 0, 0);

    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
      this.callbacks.onCameraInteraction?.();
    });

    // Studio environment map for PBR Photon Emitter Probe reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Balanced 3-point warm/cool lighting rig
    const keyLight = new THREE.DirectionalLight(0xffdeb8, 2.3);
    keyLight.position.set(12, 16, 14);
    this.scene.add(keyLight);

    const hemiFill = new THREE.HemisphereLight(0x7dd3fc, 0x0b101b, 0.9);
    this.scene.add(hemiFill);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.25);
    rimLight.position.set(-14, -6, -12);
    this.scene.add(rimLight);

    // 1. Full-screen ray marching black hole background quad
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.shaderMaterial = createBlackHoleShaderMaterial(this.isSoftwareGl);
    this.shaderQuad = new THREE.Mesh(quadGeo, this.shaderMaterial);
    this.shaderQuad.frustumCulled = false;
    this.shaderQuad.renderOrder = -10;
    this.scene.add(this.shaderQuad);
    this.disposables.push(quadGeo, this.shaderMaterial);

    // 2. Invisible depth-only event horizon occluder spheres so 3D lines behind horizons occlude cleanly
    const occGeo = new THREE.SphereGeometry(1, 24, 18);
    const occMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
    });
    this.horizonOccluder = new THREE.Mesh(occGeo, occMat);
    this.horizonOccluder.renderOrder = -5;
    this.scene.add(this.horizonOccluder);

    this.horizonOccluder2 = new THREE.Mesh(occGeo, occMat);
    this.horizonOccluder2.renderOrder = -5;
    this.horizonOccluder2.visible = false;
    this.scene.add(this.horizonOccluder2);
    this.disposables.push(occGeo, occMat);

    // 3. Relativistic Reference Overlays (Photon Sphere, ISCO, Spacetime Curvature Well)
    this.photonSphereGroup = this.createPhotonSphereOverlay();
    this.scene.add(this.photonSphereGroup);

    this.iscoRing = this.createIscoRingOverlay();
    this.scene.add(this.iscoRing);

    const { grid, geometry: gridGeo } = this.createSpacetimeGrid();
    this.spacetimeGrid = grid;
    this.spacetimeGridGeo = gridGeo;
    this.scene.add(this.spacetimeGrid);

    // 4. Composite 8-part 3D Photon Emitter Probe + 3D Aim Reticle Handle + Live Geodesic Preview
    this.emitterRig = createPhotonEmitterProbe(this.isSoftwareGl);
    this.scene.add(this.emitterRig.group);

    const aimHandle = this.createAimReticleHandle();
    this.aimHandleGroup = aimHandle.group;
    this.aimHitProxy = aimHandle.hitProxy;
    this.aimRingMaterial = aimHandle.ringMaterial;
    this.scene.add(this.aimHandleGroup);

    this.previewGeometry = new THREE.BufferGeometry();
    this.previewMaterial = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.previewLine = new THREE.Line(this.previewGeometry, this.previewMaterial);
    this.previewLine.frustumCulled = false;
    this.scene.add(this.previewLine);
    this.disposables.push(this.previewGeometry, this.previewMaterial);

    // 5. Fired Photon Geodesic Beams container & shared head geometries
    this.beamsGroup = new THREE.Group();
    this.scene.add(this.beamsGroup);

    this.sharedHeadGeo = new THREE.SphereGeometry(0.105, 12, 10);
    this.sharedHeadMatCaptured = new THREE.MeshBasicMaterial({ color: 0xfb923c });
    this.sharedHeadMatEscaped = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
    this.disposables.push(
      this.sharedHeadGeo,
      this.sharedHeadMatCaptured,
      this.sharedHeadMatEscaped
    );

    // Sync initial geometry & shader uniforms
    this.syncShooterVisibility();
    this.syncPhysicsOverlays();
    this.syncShaderUniforms(width / height);
    this.updateEmitterAndPreview();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.lastTimestamp = performance.now();
    this.tick();
  }

  private createAimReticleHandle(): {
    group: THREE.Group;
    hitProxy: THREE.Mesh;
    ringMaterial: THREE.MeshBasicMaterial;
  } {
    const group = new THREE.Group();
    group.name = 'AimReticleHandle';

    const ringGeo = new THREE.TorusGeometry(0.42, 0.032, 10, 32);
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMaterial);
    group.add(ringMesh);

    const coreGeo = new THREE.SphereGeometry(0.085, 10, 8);
    const coreMesh = new THREE.Mesh(coreGeo, ringMaterial);
    group.add(coreMesh);

    const tickGeo = new THREE.BoxGeometry(0.2, 0.026, 0.026);
    const tickOffsets: Array<[number, number, number]> = [
      [0.56, 0, 0],
      [-0.56, 0, 0],
      [0, 0.56, Math.PI / 2],
      [0, -0.56, Math.PI / 2],
    ];
    for (const [x, y, rotZ] of tickOffsets) {
      const tick = new THREE.Mesh(tickGeo, ringMaterial);
      tick.position.set(x, y, 0);
      tick.rotation.z = rotZ;
      group.add(tick);
    }

    const hitGeo = new THREE.SphereGeometry(1.28, 12, 10);
    const hitMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    const hitProxy = new THREE.Mesh(hitGeo, hitMat);
    hitProxy.name = 'AimHandleHitProxy';
    group.add(hitProxy);

    this.disposables.push(ringGeo, coreGeo, tickGeo, hitGeo, ringMaterial, hitMat);
    return { group, hitProxy, ringMaterial };
  }

  private createPhotonSphereOverlay(): THREE.Group {
    const group = new THREE.Group();
    const ringMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const segments = 64;
    const ptsEq: THREE.Vector3[] = [];
    const ptsMer1: THREE.Vector3[] = [];
    const ptsMer2: THREE.Vector3[] = [];

    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      ptsEq.push(new THREE.Vector3(c, 0, s));
      ptsMer1.push(new THREE.Vector3(c, s, 0));
      ptsMer2.push(new THREE.Vector3(0, s, c));
    }

    const g1 = new THREE.BufferGeometry().setFromPoints(ptsEq);
    const g2 = new THREE.BufferGeometry().setFromPoints(ptsMer1);
    const g3 = new THREE.BufferGeometry().setFromPoints(ptsMer2);
    this.disposables.push(ringMat, g1, g2, g3);

    group.add(new THREE.LineLoop(g1, ringMat));
    group.add(new THREE.LineLoop(g2, ringMat));
    group.add(new THREE.LineLoop(g3, ringMat));
    return group;
  }

  private createIscoRingOverlay(): THREE.LineLoop {
    const segments = 80;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.disposables.push(geo, mat);
    return new THREE.LineLoop(geo, mat);
  }

  private createSpacetimeGrid(): {
    grid: THREE.LineSegments;
    geometry: THREE.BufferGeometry;
  } {
    const radialRings = 16;
    const spokes = 28;
    const vertexCount = radialRings * spokes * 2 + spokes * (radialRings - 1) * 2;
    const positions = new Float32Array(vertexCount * 3);
    const colors = new Float32Array(vertexCount * 3);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.disposables.push(geo, mat);

    const grid = new THREE.LineSegments(geo, mat);
    grid.frustumCulled = false;
    return { grid, geometry: geo };
  }

  private updateSpacetimeGridGeometry(
    rs: number,
    lensing: number,
    binary: BinaryMergerState | null = null
  ): void {
    const posAttr = this.spacetimeGridGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.spacetimeGridGeo.getAttribute('color') as THREE.BufferAttribute;

    const radialRings = 16;
    const spokes = 28;
    const minR = binary ? rs * 0.45 : rs * 0.96;
    const maxR = binary
      ? Math.max(rs * 8.5, binary.separation * 0.78 + rs * 6.0, 16.0)
      : Math.max(rs * 8.5, 16.0);
    const baseY = -rs * 1.15;
    const wellDepth = rs * (1.7 + 1.1 * lensing);

    const evalPoint = (ringIdx: number, spokeIdx: number): [number, number, number, number] => {
      const t = ringIdx / (radialRings - 1);
      const r = THREE.MathUtils.lerp(minR, maxR, Math.pow(t, 1.38));
      const angle = (spokeIdx / spokes) * Math.PI * 2;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      let y: number;
      if (binary) {
        const d1 = Math.hypot(x - binary.bh1Pos.x, z - binary.bh1Pos.z);
        const w1 = wellDepth * (binary.rs1 / Math.max(0.1, rs)) * Math.sqrt(rs / Math.max(d1, rs * 0.52));
        let w2 = 0;
        if (binary.rs2 > 0.02) {
          const d2 = Math.hypot(x - binary.bh2Pos.x, z - binary.bh2Pos.z);
          w2 = wellDepth * (binary.rs2 / Math.max(0.1, rs)) * Math.sqrt(rs / Math.max(d2, rs * 0.52));
        }
        // Add subtle gravitational wave ripple to the curvature sheet during merger/ringdown
        let waveOffset = 0;
        if (binary.gwRippleRadius > 0.4 && binary.gwStrain > 0.02) {
          const delta = r - binary.gwRippleRadius;
          waveOffset =
            Math.exp(-(delta * delta) / (rs * rs * 0.65)) *
            Math.cos(2 * angle - this.simTime * 4.5) *
            binary.gwStrain *
            rs *
            0.35;
        }
        y = baseY - (w1 + w2) + waveOffset;
      } else {
        y = baseY - wellDepth * Math.sqrt(rs / Math.max(r, rs * 0.72));
      }
      return [x, y, z, t];
    };

    let ptr = 0;
    const cTmp = new THREE.Color();
    const pushVertex = (x: number, y: number, z: number, t: number) => {
      posAttr.setXYZ(ptr, x, y, z);
      // Warm amber near throat -> slate cyan far away
      cTmp.setRGB(
        THREE.MathUtils.lerp(0.95, 0.22, Math.pow(t, 0.55)),
        THREE.MathUtils.lerp(0.58, 0.36, Math.pow(t, 0.55)),
        THREE.MathUtils.lerp(0.16, 0.52, Math.pow(t, 0.55))
      );
      colAttr.setXYZ(ptr, cTmp.r, cTmp.g, cTmp.b);
      ptr++;
    };

    // Concentric rings
    for (let r = 0; r < radialRings; r++) {
      for (let s = 0; s < spokes; s++) {
        const [x1, y1, z1, t1] = evalPoint(r, s);
        const [x2, y2, z2, t2] = evalPoint(r, (s + 1) % spokes);
        pushVertex(x1, y1, z1, t1);
        pushVertex(x2, y2, z2, t2);
      }
    }

    // Radial spokes
    for (let s = 0; s < spokes; s++) {
      for (let r = 0; r < radialRings - 1; r++) {
        const [x1, y1, z1, t1] = evalPoint(r, s);
        const [x2, y2, z2, t2] = evalPoint(r + 1, s);
        pushVertex(x1, y1, z1, t1);
        pushVertex(x2, y2, z2, t2);
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.spacetimeGridGeo.computeBoundingSphere();
  }

  private evaluateBinaryState(): BinaryMergerState {
    return computeBinaryMergerState(this.mergerProgress, {
      totalMass: this.params.mass,
      massRatio: this.params.binaryMassRatio,
      initialSeparationRs: this.params.binarySeparationRs,
      spin: this.params.spin,
    });
  }

  private syncPhysicsOverlays(): void {
    const metrics = computeBlackHoleMetrics(this.params);
    const rs = metrics.schwarzschildRadius;

    if (this.params.binaryMerger) {
      const bin = this.currentBinaryState ?? this.evaluateBinaryState();
      this.currentBinaryState = bin;

      this.horizonOccluder.position.set(bin.bh1Pos.x, bin.bh1Pos.y, bin.bh1Pos.z);
      this.horizonOccluder.scale.setScalar(Math.max(0.25, bin.horizon1 * 0.94));

      if (bin.horizon2 > 0.04) {
        this.horizonOccluder2.visible = true;
        this.horizonOccluder2.position.set(bin.bh2Pos.x, bin.bh2Pos.y, bin.bh2Pos.z);
        this.horizonOccluder2.scale.setScalar(Math.max(0.2, bin.horizon2 * 0.94));
      } else {
        this.horizonOccluder2.visible = false;
      }

      // Single-BH centered rings hide while separated, reappear cleanly around merged remnant
      const showCenteredRings = bin.separation < rs * 0.25;
      this.photonSphereGroup.visible = this.params.showPhotonSphere && showCenteredRings;
      this.photonSphereGroup.scale.setScalar(1.5 * bin.rs1);

      this.iscoRing.visible = this.params.showIsco && showCenteredRings;
      this.iscoRing.scale.setScalar(metrics.iscoRadius);

      this.spacetimeGrid.visible = this.params.showSpacetimeGrid;
      if (this.params.showSpacetimeGrid) {
        this.updateSpacetimeGridGeometry(rs, this.params.lensingStrength, bin);
      }
      return;
    }

    this.currentBinaryState = null;
    this.horizonOccluder.position.set(0, 0, 0);
    this.horizonOccluder.scale.setScalar(Math.max(0.4, metrics.eventHorizonRadius * 0.96));
    this.horizonOccluder2.visible = false;

    this.photonSphereGroup.visible = this.params.showPhotonSphere;
    this.photonSphereGroup.scale.setScalar(metrics.photonSphereRadius);

    this.iscoRing.visible = this.params.showIsco;
    this.iscoRing.scale.setScalar(metrics.iscoRadius);

    this.spacetimeGrid.visible = this.params.showSpacetimeGrid;
    if (this.params.showSpacetimeGrid) {
      this.updateSpacetimeGridGeometry(rs, this.params.lensingStrength, null);
    }
  }

  private syncShaderUniforms(aspect: number): void {
    const metrics = computeBlackHoleMetrics(this.params);
    const u = this.shaderMaterial.uniforms;

    u.uTime.value = this.simTime;
    u.uAspect.value = aspect;
    u.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5);

    u.uSchwarzschildRadius.value = metrics.schwarzschildRadius;
    u.uEventHorizonRadius.value = metrics.eventHorizonRadius;
    u.uIscoRadius.value = metrics.iscoRadius;
    u.uDiskOuterRadius.value = this.params.diskOuterRs * metrics.schwarzschildRadius;

    u.uSpin.value = this.params.spin;
    u.uLensingStrength.value = this.params.lensingStrength;
    u.uDiskDensity.value = this.params.diskDensity;
    u.uDiskTemperature.value = this.params.diskTemperature;
    u.uDopplerStrength.value = this.params.dopplerStrength;
    u.uShowDisk.value = this.params.showDisk ? 1.0 : 0.0;
    u.uShowStarfield.value = this.params.showStarfield ? 1.0 : 0.0;
    u.uShowCelestialGrid.value = this.params.showCelestialGrid ? 1.0 : 0.0;

    if (this.params.binaryMerger) {
      const bin = this.currentBinaryState ?? this.evaluateBinaryState();
      u.uBinaryActive.value = 1.0;
      (u.uBh1Pos.value as THREE.Vector3).set(bin.bh1Pos.x, bin.bh1Pos.y, bin.bh1Pos.z);
      u.uBh1Rs.value = bin.rs1;
      u.uBh1Horizon.value = bin.horizon1;
      (u.uBh2Pos.value as THREE.Vector3).set(bin.bh2Pos.x, bin.bh2Pos.y, bin.bh2Pos.z);
      u.uBh2Rs.value = bin.rs2;
      u.uBh2Horizon.value = bin.horizon2;
      u.uBinarySeparation.value = bin.separation;
      u.uGwRippleRadius.value = bin.gwRippleRadius;
      u.uGwStrain.value = bin.gwStrain;
      u.uRingdownOsc.value = bin.ringdownOsc;
    } else {
      u.uBinaryActive.value = 0.0;
      u.uGwRippleRadius.value = 0.0;
      u.uGwStrain.value = 0.0;
      u.uRingdownOsc.value = 0.0;
    }
  }

  private getActiveLaunchRay(): EmitterRay {
    const metrics = computeBlackHoleMetrics(this.params);
    const rs = metrics.schwarzschildRadius;

    if (this.customOrigin && this.customDirection) {
      const safeOrigin = clampEmitterOrigin(this.customOrigin, rs);
      const dir = vNormalize(this.customDirection);
      const hx = safeOrigin.y * dir.z - safeOrigin.z * dir.y;
      const hy = safeOrigin.z * dir.x - safeOrigin.x * dir.z;
      const hz = safeOrigin.x * dir.y - safeOrigin.y * dir.x;
      const impactParameter = Math.sqrt(hx * hx + hy * hy + hz * hz);
      return {
        origin: safeOrigin,
        direction: dir,
        impactParameter,
        impactParameterInRs: impactParameter / Math.max(1e-5, rs),
      };
    }

    return buildEmitterLaunchRay(
      this.shooterConfig.impactParamRs,
      this.shooterConfig.elevationDeg,
      this.shooterConfig.azimuthDeg,
      this.shooterConfig.launchDistanceRs,
      rs
    );
  }

  private syncInteractiveVisuals(): void {
    const emitterState =
      this.dragMode === 'emitter'
        ? 'dragging'
        : this.hoverMode === 'emitter'
          ? 'hover'
          : 'idle';
    this.emitterRig.setInteractiveState(emitterState);

    const aimActive = this.dragMode === 'aim';
    const aimHovered = this.hoverMode === 'aim';
    const baseColor = this.lastPreviewCaptured ? 0xf59e0b : 0x38bdf8;
    const highlightColor = this.lastPreviewCaptured ? 0xfbbf24 : 0x7dd3fc;

    this.aimRingMaterial.color.setHex(aimActive || aimHovered ? highlightColor : baseColor);
    this.aimRingMaterial.opacity = aimActive ? 1.0 : aimHovered ? 0.94 : 0.72;
    this.aimHandleGroup.scale.setScalar(aimActive ? 1.24 : aimHovered ? 1.14 : 1.0);
  }

  private syncShooterVisibility(): void {
    const visible = this.shooterConfig.enabled;
    this.emitterRig.group.visible = visible;
    this.aimHandleGroup.visible = visible;
    this.previewLine.visible = visible;
    this.beamsGroup.visible = visible;

    if (!visible && (this.dragMode !== 'idle' || this.hoverMode !== 'idle')) {
      this.dragMode = 'idle';
      this.hoverMode = 'idle';
      this.controls.enabled = true;
      window.removeEventListener('pointermove', this.handleWindowPointerMove);
      window.removeEventListener('pointerup', this.handleWindowPointerUp);
      window.removeEventListener('pointercancel', this.handleWindowPointerUp);
      this.syncInteractiveVisuals();
      this.callbacks.onDragStateChange?.('idle', 'idle');
    }
  }

  private updateEmitterAndPreview(): void {
    this.syncShooterVisibility();
    if (!this.shooterConfig.enabled) return;

    const metrics = computeBlackHoleMetrics(this.params);
    const rs = metrics.schwarzschildRadius;
    const ray = this.getActiveLaunchRay();

    this.emitterRig.group.position.set(ray.origin.x, ray.origin.y, ray.origin.z);
    _lookTarget.set(
      ray.origin.x + ray.direction.x,
      ray.origin.y + ray.direction.y,
      ray.origin.z + ray.direction.z
    );
    this.emitterRig.group.lookAt(_lookTarget);

    // Position 3D Aim Reticle Handle ahead of the emitter barrel
    this.aimHandleGroup.position.set(
      ray.origin.x + ray.direction.x * AIM_HANDLE_DISTANCE,
      ray.origin.y + ray.direction.y * AIM_HANDLE_DISTANCE,
      ray.origin.z + ray.direction.z * AIM_HANDLE_DISTANCE
    );

    // Trace preview geodesic curve (accounts for both black holes in binary merger mode)
    const originDist = Math.sqrt(
      ray.origin.x * ray.origin.x +
        ray.origin.y * ray.origin.y +
        ray.origin.z * ray.origin.z
    );
    const previewTrace = tracePhotonGeodesic(ray.origin, ray.direction, this.params, {
      maxSteps: 260,
      escapeRadius: Math.max(rs * 18, originDist * 1.45),
      binaryState: this.params.binaryMerger ? this.currentBinaryState : null,
    });

    const pts = previewTrace.samples.map(
      (s) => new THREE.Vector3(s.position.x, s.position.y, s.position.z)
    );
    this.previewGeometry.setFromPoints(pts);

    const isCap =
      previewTrace.fate === 'captured' || previewTrace.fate === 'orbited-captured';
    this.lastPreviewCaptured = isCap;
    this.previewMaterial.color.setHex(isCap ? 0xf59e0b : 0x38bdf8);
    this.syncInteractiveVisuals();
    this.callbacks.onPreviewUpdated?.(previewTrace);
  }

  private frameBinaryMergerCamera(): void {
    const metrics = computeBlackHoleMetrics(this.params);
    const rsTot = metrics.schwarzschildRadius;
    const sepInitial = Math.max(3.0, this.params.binarySeparationRs) * rsTot;
    // Pull camera cleanly back and elevated so both distant black holes and their spiral disks
    // sit comfortably inside the viewport on initial approach
    const camDist = Math.max(24.0, sepInitial * 1.12 + rsTot * 4.4);
    _targetCamPos.set(0, camDist * 0.34, camDist * 0.94);
    _targetControlsTarget.set(0, 0, 0);
    if (this.isSoftwareGl) {
      this.camera.position.copy(_targetCamPos);
      this.controls.target.copy(_targetControlsTarget);
      this.controls.update();
      this.cameraTransitionActive = false;
    } else {
      this.cameraTransitionActive = true;
    }
  }

  public updateParams(next: BlackHoleParams): void {
    const toggledBinaryOn = !this.params.binaryMerger && next.binaryMerger;
    const toggledBinaryOff = this.params.binaryMerger && !next.binaryMerger;
    const separationChanged =
      next.binaryMerger && next.binarySeparationRs !== this.params.binarySeparationRs;
    const binaryChanged =
      next.binaryMerger !== this.params.binaryMerger ||
      next.binaryMassRatio !== this.params.binaryMassRatio ||
      next.binarySeparationRs !== this.params.binarySeparationRs;

    const physicsChanged =
      binaryChanged ||
      next.mass !== this.params.mass ||
      next.spin !== this.params.spin ||
      next.lensingStrength !== this.params.lensingStrength ||
      next.showPhotonSphere !== this.params.showPhotonSphere ||
      next.showIsco !== this.params.showIsco ||
      next.showSpacetimeGrid !== this.params.showSpacetimeGrid;

    this.params = { ...next };

    if (toggledBinaryOn) {
      this.mergerProgress = 0;
      this.lastBinaryPhase = 'inspiral';
      this.frameBinaryMergerCamera();
    } else if (toggledBinaryOff) {
      _targetCamPos.set(0, 3.1, 17.5);
      _targetControlsTarget.set(0, 0, 0);
      if (this.isSoftwareGl) {
        this.camera.position.copy(_targetCamPos);
        this.controls.target.copy(_targetControlsTarget);
        this.controls.update();
        this.cameraTransitionActive = false;
      } else {
        this.cameraTransitionActive = true;
      }
    } else if (separationChanged && this.mergerProgress < 0.25) {
      this.frameBinaryMergerCamera();
    }

    if (physicsChanged) {
      if (this.params.binaryMerger) {
        const bin = this.evaluateBinaryState();
        this.currentBinaryState = bin;
        this.callbacks.onBinaryStateUpdated?.(bin);
      }
      this.syncPhysicsOverlays();
      this.updateEmitterAndPreview();
    }
  }

  public setMergerProgress(progress: number): void {
    this.mergerProgress = THREE.MathUtils.clamp(progress, 0, 1);
    if (!this.params.binaryMerger) return;
    const bin = this.evaluateBinaryState();
    this.currentBinaryState = bin;
    this.lastBinaryPhase = bin.phase;
    this.syncPhysicsOverlays();
    this.updateEmitterAndPreview();
    this.callbacks.onBinaryStateUpdated?.(bin);
  }

  public replayMerger(): void {
    this.mergerProgress = 0;
    this.lastBinaryPhase = 'inspiral';
    if (!this.params.binaryMerger) return;
    this.frameBinaryMergerCamera();
    const bin = this.evaluateBinaryState();
    this.currentBinaryState = bin;
    this.syncPhysicsOverlays();
    this.updateEmitterAndPreview();
    this.callbacks.onBinaryStateUpdated?.(bin);
  }

  public clearCustomDragPose(): void {
    this.customOrigin = null;
    this.customDirection = null;
  }

  public updateShooterConfig(next: ShooterConfig, clearCustomPose = false): void {
    if (clearCustomPose) {
      this.customOrigin = null;
      this.customDirection = null;
    }
    this.shooterConfig = { ...next };
    this.syncShooterVisibility();
    this.updateEmitterAndPreview();
  }

  public setCameraPreset(preset: CameraPreset): void {
    _targetCamPos.set(preset.position[0], preset.position[1], preset.position[2]);
    _targetControlsTarget.set(preset.target[0], preset.target[1], preset.target[2]);
    if (this.isSoftwareGl) {
      this.camera.position.copy(_targetCamPos);
      this.controls.target.copy(_targetControlsTarget);
      this.controls.update();
      this.cameraTransitionActive = false;
    } else {
      this.cameraTransitionActive = true;
    }
  }

  public fireSinglePhoton(customOrigin?: Vec3, customDirection?: Vec3): PhotonTrajectory | null {
    if (!this.shooterConfig.enabled) return null;

    const metrics = computeBlackHoleMetrics(this.params);
    const rs = metrics.schwarzschildRadius;

    let origin: Vec3;
    let direction: Vec3;

    if (customOrigin && customDirection) {
      origin = customOrigin;
      direction = customDirection;
    } else {
      const ray = this.getActiveLaunchRay();
      origin = ray.origin;
      direction = ray.direction;
    }

    const originDist = Math.sqrt(
      origin.x * origin.x + origin.y * origin.y + origin.z * origin.z
    );
    const trace = tracePhotonGeodesic(origin, direction, this.params, {
      maxSteps: 460,
      escapeRadius: Math.max(rs * 22, originDist * 1.55),
      binaryState: this.params.binaryMerger ? this.currentBinaryState : null,
    });

    this.spawnBeamVisual(trace);
    this.probeFlash = 1.0;
    this.callbacks.onPhotonFired?.([trace]);
    return trace;
  }

  public firePhotonBurst(): PhotonTrajectory[] {
    if (!this.shooterConfig.enabled) return [];

    const metrics = computeBlackHoleMetrics(this.params);
    const rs = metrics.schwarzschildRadius;
    let rays: EmitterRay[];

    if (this.customOrigin && this.customDirection) {
      // Fan 7 rays directly out of the dragged emitter's orbital plane spanning sub- to super-critical b
      const activeRay = this.getActiveLaunchRay();
      const o = activeRay.origin;
      const d = activeRay.direction;
      const R = Math.max(rs * 2.2, Math.sqrt(o.x * o.x + o.y * o.y + o.z * o.z));
      const uIn: Vec3 = { x: -o.x / R, y: -o.y / R, z: -o.z / R };

      // Component of d orthogonal to uIn defines the lateral sweep axis
      const dDotU = d.x * uIn.x + d.y * uIn.y + d.z * uIn.z;
      let lat: Vec3 = {
        x: d.x - dDotU * uIn.x,
        y: d.y - dDotU * uIn.y,
        z: d.z - dDotU * uIn.z,
      };
      const latLen = Math.sqrt(lat.x * lat.x + lat.y * lat.y + lat.z * lat.z);
      if (latLen < 1e-4) {
        // Fallback perpendicular vector in XZ or XY
        lat = vNormalize({ x: -uIn.z, y: 0, z: uIn.x });
      } else {
        lat = { x: lat.x / latLen, y: lat.y / latLen, z: lat.z / latLen };
      }

      const criticalRs =
        ((3 * Math.sqrt(3)) / 2) * Math.sqrt(Math.max(0.1, this.params.lensingStrength));
      const offsets = [-0.85, -0.32, -0.05, 0.04, 0.26, 0.72, 1.45];
      const anchor =
        Math.abs(activeRay.impactParameterInRs - criticalRs) < 1.5
          ? criticalRs
          : activeRay.impactParameterInRs;

      rays = offsets.map((delta) => {
        const bRs = Math.max(0.4, Math.min((R / rs) * 0.94, anchor + delta));
        const sinTheta = Math.min(0.96, (bRs * rs) / R);
        const cosTheta = Math.sqrt(Math.max(0.01, 1 - sinTheta * sinTheta));
        const dir = vNormalize({
          x: uIn.x * cosTheta + lat.x * sinTheta,
          y: uIn.y * cosTheta + lat.y * sinTheta,
          z: uIn.z * cosTheta + lat.z * sinTheta,
        });
        return {
          origin: o,
          direction: dir,
          impactParameter: bRs * rs,
          impactParameterInRs: bRs,
        };
      });
    } else {
      rays = buildBurstRays(
        this.shooterConfig.impactParamRs,
        this.shooterConfig.elevationDeg,
        this.shooterConfig.azimuthDeg,
        this.shooterConfig.launchDistanceRs,
        rs,
        this.params.lensingStrength
      );
    }

    const traces = rays.map((ray) => {
      const originDist = Math.sqrt(
        ray.origin.x * ray.origin.x +
          ray.origin.y * ray.origin.y +
          ray.origin.z * ray.origin.z
      );
      return tracePhotonGeodesic(ray.origin, ray.direction, this.params, {
        maxSteps: 440,
        escapeRadius: Math.max(rs * 20, originDist * 1.5),
        binaryState: this.params.binaryMerger ? this.currentBinaryState : null,
      });
    });

    traces.forEach((t) => this.spawnBeamVisual(t));
    this.probeFlash = 1.0;
    this.callbacks.onPhotonFired?.(traces);
    return traces;
  }

  public clearPhotons(): void {
    for (const beam of this.activeBeams) {
      this.beamsGroup.remove(beam.group);
      beam.trailGeometry.dispose();
      beam.trailMaterial.dispose();
    }
    this.activeBeams = [];
  }

  private spawnBeamVisual(trajectory: PhotonTrajectory): void {
    // Cap active trails at 28 to keep GPU/SwiftShader effortless
    while (this.activeBeams.length >= 28) {
      const oldest = this.activeBeams.shift();
      if (oldest) {
        this.beamsGroup.remove(oldest.group);
        oldest.trailGeometry.dispose();
        oldest.trailMaterial.dispose();
      }
    }

    const count = trajectory.samples.length;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const c = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const s = trajectory.samples[i];
      positions[i * 3] = s.position.x;
      positions[i * 3 + 1] = s.position.y;
      positions[i * 3 + 2] = s.position.z;

      redshiftToColor(s.redshift, c);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setDrawRange(0, 1);

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });

    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;

    const isCap =
      trajectory.fate === 'captured' || trajectory.fate === 'orbited-captured';
    const headMat = isCap ? this.sharedHeadMatCaptured : this.sharedHeadMatEscaped;
    const headMesh = new THREE.Mesh(this.sharedHeadGeo, headMat);
    headMesh.position.set(
      trajectory.samples[0].position.x,
      trajectory.samples[0].position.y,
      trajectory.samples[0].position.z
    );

    const group = new THREE.Group();
    group.add(line);
    group.add(headMesh);
    this.beamsGroup.add(group);

    this.activeBeams.push({
      trajectory,
      group,
      trailLine: line,
      trailGeometry: geo,
      trailMaterial: mat,
      headMesh,
      progress: 0,
      finished: false,
    });
  }

  private setPointerNdcFromEvent(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    _pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  private raycastShooterHandles(e: PointerEvent): ShooterDragMode {
    if (!this.shooterConfig.enabled) return 'idle';
    this.setPointerNdcFromEvent(e);
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    const hits = _raycaster.intersectObjects([this.aimHitProxy, this.emitterRig.hitProxy], false);
    if (hits.length === 0) return 'idle';
    return hits[0].object === this.aimHitProxy ? 'aim' : 'emitter';
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
    this.dragMoved = false;

    if (!this.shooterConfig.enabled || e.button !== 0) return;

    const hitTarget = this.raycastShooterHandles(e);
    if (hitTarget === 'idle') return;

    this.dragMode = hitTarget;
    this.hoverMode = hitTarget;
    this.activePointerId = e.pointerId;
    this.controls.enabled = false;
    this.cameraTransitionActive = false;

    this.camera.getWorldDirection(_camForward);
    const anchorPos =
      hitTarget === 'aim' ? this.aimHandleGroup.position : this.emitterRig.group.position;
    _dragPlane.setFromNormalAndCoplanarPoint(_camForward, anchorPos);

    if (_raycaster.ray.intersectPlane(_dragPlane, _hitPoint)) {
      _dragOffset.copy(anchorPos).sub(_hitPoint);
    } else {
      _dragOffset.set(0, 0, 0);
    }

    if (hitTarget === 'emitter') {
      const ray = this.getActiveLaunchRay();
      const projDist = -(
        ray.origin.x * ray.direction.x +
        ray.origin.y * ray.direction.y +
        ray.origin.z * ray.direction.z
      );
      const anchorDist = THREE.MathUtils.clamp(projDist, 2.6, 15.0);
      _emitterDragAnchor.set(
        ray.origin.x + ray.direction.x * anchorDist,
        ray.origin.y + ray.direction.y * anchorDist,
        ray.origin.z + ray.direction.z * anchorDist
      );
    }

    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events may not support pointer capture
    }

    window.addEventListener('pointermove', this.handleWindowPointerMove);
    window.addEventListener('pointerup', this.handleWindowPointerUp);
    window.addEventListener('pointercancel', this.handleWindowPointerUp);

    this.syncInteractiveVisuals();
    this.callbacks.onDragStateChange?.(this.dragMode, this.hoverMode);
  };

  private applyActiveDrag(e: PointerEvent): void {
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 9) {
      this.dragMoved = true;
    }

    this.setPointerNdcFromEvent(e);
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    if (!_raycaster.ray.intersectPlane(_dragPlane, _hitPoint)) return;

    const metrics = computeBlackHoleMetrics(this.params);
    const rs = metrics.schwarzschildRadius;

    if (this.dragMode === 'emitter') {
      _tmpVec.copy(_hitPoint).add(_dragOffset);
      const safeOrigin = clampEmitterOrigin(
        { x: _tmpVec.x, y: _tmpVec.y, z: _tmpVec.z },
        rs
      );
      // Keep the emitter trained toward its near-horizon anchor as the user orbits/repositions it
      const distToAnchorSq =
        (_emitterDragAnchor.x - safeOrigin.x) ** 2 +
        (_emitterDragAnchor.y - safeOrigin.y) ** 2 +
        (_emitterDragAnchor.z - safeOrigin.z) ** 2;
      const aimTarget: Vec3 =
        distToAnchorSq > 1.5
          ? {
              x: _emitterDragAnchor.x,
              y: _emitterDragAnchor.y,
              z: _emitterDragAnchor.z,
            }
          : { x: 0, y: 0, z: 0 };

      const ray = emitterRayFromPositions(safeOrigin, aimTarget, rs);
      this.customOrigin = ray.origin;
      this.customDirection = ray.direction;
      this.updateEmitterAndPreview();
      this.callbacks.onShooterDragged?.(
        shooterAnglesFromRay(ray.origin, ray.direction, rs)
      );
    } else if (this.dragMode === 'aim') {
      const currentRay = this.getActiveLaunchRay();
      const ray = emitterRayFromPositions(
        currentRay.origin,
        { x: _hitPoint.x, y: _hitPoint.y, z: _hitPoint.z },
        rs
      );
      this.customOrigin = ray.origin;
      this.customDirection = ray.direction;
      this.updateEmitterAndPreview();
      this.callbacks.onShooterDragged?.(
        shooterAnglesFromRay(ray.origin, ray.direction, rs)
      );
    }
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.dragMode !== 'idle') return;
    const nextHover = this.raycastShooterHandles(e);
    if (nextHover !== this.hoverMode) {
      this.hoverMode = nextHover;
      this.syncInteractiveVisuals();
      this.callbacks.onDragStateChange?.(this.dragMode, this.hoverMode);
    }
  };

  private handleWindowPointerMove = (e: PointerEvent): void => {
    if (this.dragMode === 'idle') return;
    this.applyActiveDrag(e);
  };

  private finishActiveDrag = (e: PointerEvent): void => {
    if (this.dragMode === 'idle') return;

    const finishedMode = this.dragMode;
    const moved = this.dragMoved;

    this.dragMode = 'idle';
    this.controls.enabled = true;

    if (this.activePointerId !== null) {
      try {
        this.renderer.domElement.releasePointerCapture(this.activePointerId);
      } catch {
        // Ignore if capture was already released
      }
      this.activePointerId = null;
    }

    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    window.removeEventListener('pointercancel', this.handleWindowPointerUp);

    this.hoverMode = this.raycastShooterHandles(e);
    this.syncInteractiveVisuals();
    this.callbacks.onDragStateChange?.(this.dragMode, this.hoverMode);

    // Releasing the Aim Reticle Handle after aiming fires a photon along the dragged geodesic
    if (finishedMode === 'aim' && moved) {
      this.fireSinglePhoton();
    }
  };

  private handleWindowPointerUp = (e: PointerEvent): void => {
    this.finishActiveDrag(e);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.dragMode !== 'idle') {
      this.finishActiveDrag(e);
      return;
    }

    if (!this.shooterConfig.enabled || !this.shooterConfig.clickToShoot || e.button !== 0) return;

    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 25) {
      // User dragged to orbit camera, do not fire photon
      return;
    }

    this.setPointerNdcFromEvent(e);
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    this.camera.getWorldDirection(_camForward);
    _aimPlane.setFromNormalAndCoplanarPoint(_camForward, _lookTarget);

    if (_raycaster.ray.intersectPlane(_aimPlane, _hitPoint)) {
      _probeOrigin.copy(this.emitterRig.group.position);
      _aimDir.copy(_hitPoint).sub(_probeOrigin);
      if (_aimDir.lengthSq() > 0.01) {
        const metrics = computeBlackHoleMetrics(this.params);
        const rs = metrics.schwarzschildRadius;
        const ray = emitterRayFromPositions(
          { x: _probeOrigin.x, y: _probeOrigin.y, z: _probeOrigin.z },
          { x: _hitPoint.x, y: _hitPoint.y, z: _hitPoint.z },
          rs
        );
        this.customOrigin = ray.origin;
        this.customDirection = ray.direction;
        this.updateEmitterAndPreview();
        this.callbacks.onShooterDragged?.(
          shooterAnglesFromRay(ray.origin, ray.direction, rs)
        );
        this.fireSinglePhoton(ray.origin, ray.direction);
      }
    }
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextStatusChange?.(true);
  };

  private handleContextRestored = (): void => {
    this.callbacks.onContextStatusChange?.(false);
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    if (document.hidden) {
      this.lastTimestamp = performance.now();
      this.frameId = window.setTimeout(this.tick, 250);
      return;
    }

    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(rawDt, 0.08);

    if (!this.params.paused) {
      this.simTime += dt * this.params.timeScale;
      if (this.params.binaryMerger && this.mergerProgress < 1) {
        this.mergerProgress = Math.min(
          1,
          this.mergerProgress + (dt * this.params.timeScale) / MERGER_CYCLE_DURATION_SEC
        );
      }
    }

    // Advance binary black hole inspiral -> merger -> ringdown state
    if (this.params.binaryMerger) {
      const bin = this.evaluateBinaryState();
      this.currentBinaryState = bin;

      const phaseChanged = bin.phase !== this.lastBinaryPhase;
      if (phaseChanged) {
        if (this.lastBinaryPhase === 'inspiral' && bin.phase === 'merger') {
          this.callbacks.onMergerCoalescence?.();
        }
        this.lastBinaryPhase = bin.phase;
      }

      this.syncPhysicsOverlays();

      if (phaseChanged || now - this.lastBinaryNotifyMs > 65) {
        this.lastBinaryNotifyMs = now;
        this.callbacks.onBinaryStateUpdated?.(bin);
      }

      if (
        this.shooterConfig.enabled &&
        !this.params.paused &&
        this.mergerProgress < 1 &&
        now - this.lastBinaryPreviewMs > 95
      ) {
        this.lastBinaryPreviewMs = now;
        this.updateEmitterAndPreview();
      }
    }

    // Smooth camera preset damping
    if (this.cameraTransitionActive) {
      const alpha = 1 - Math.exp(-5.5 * dt);
      this.camera.position.lerp(_targetCamPos, alpha);
      this.controls.target.lerp(_targetControlsTarget, alpha);
      if (this.camera.position.distanceTo(_targetCamPos) < 0.03) {
        this.camera.position.copy(_targetCamPos);
        this.controls.target.copy(_targetControlsTarget);
        this.cameraTransitionActive = false;
      }
    }

    this.controls.update();

    // Update Emitter Probe flash decay
    if (this.probeFlash > 0.001) {
      this.probeFlash = Math.max(0, this.probeFlash - dt * 3.5);
      this.emitterRig.setFlashIntensity(this.probeFlash);
    }

    // Advance propagating photon wavepackets along precomputed RK4 geodesics
    for (const beam of this.activeBeams) {
      if (beam.finished) continue;
      const samples = beam.trajectory.samples;
      const totalLen = Math.max(1, beam.trajectory.totalLength);
      // Travel speed ~ 24 units/sec so curved geodesics sweep swiftly around the singularity
      const advance = (dt * 24.0 * Math.max(0.25, this.params.timeScale || 1)) / totalLen;
      beam.progress = Math.min(1, beam.progress + advance);

      const maxIdx = samples.length - 1;
      const floatIdx = beam.progress * maxIdx;
      const idx0 = Math.min(maxIdx, Math.floor(floatIdx));
      const idx1 = Math.min(maxIdx, idx0 + 1);
      const frac = floatIdx - idx0;

      const s0 = samples[idx0];
      const s1 = samples[idx1];
      _tmpVec.set(
        THREE.MathUtils.lerp(s0.position.x, s1.position.x, frac),
        THREE.MathUtils.lerp(s0.position.y, s1.position.y, frac),
        THREE.MathUtils.lerp(s0.position.z, s1.position.z, frac)
      );
      beam.headMesh.position.copy(_tmpVec);
      beam.trailGeometry.setDrawRange(0, Math.max(2, idx1 + 1));

      if (beam.progress >= 1) {
        beam.finished = true;
        beam.trailGeometry.setDrawRange(0, samples.length);
        // Hide wavepacket head if captured inside event horizon
        if (
          beam.trajectory.fate === 'captured' ||
          beam.trajectory.fate === 'orbited-captured'
        ) {
          beam.headMesh.visible = false;
        }
      }
    }

    // Keep 3D Aim Reticle Handle billboarded toward camera for crisp ring visibility
    this.aimHandleGroup.quaternion.copy(this.camera.quaternion);

    // Extract camera basis vectors directly from matrixWorld for ray marching shader
    this.camera.updateMatrixWorld();
    this.camera.matrixWorld.extractBasis(_camRight, _camUp, _camForward);
    _camForward.negate(); // Three.js camera looks down -Z

    // Update projected viewport coordinates for interactive handle hit verification (no-op when static)
    const viewW = Math.max(1, this.container.clientWidth);
    const viewH = Math.max(1, this.container.clientHeight);

    _screenProj.copy(this.emitterRig.group.position).project(this.camera);
    const ex = Math.round((_screenProj.x * 0.5 + 0.5) * viewW);
    const ey = Math.round((-_screenProj.y * 0.5 + 0.5) * viewH);
    const emitterXy = `${ex},${ey}`;
    if (emitterXy !== this.lastEmitterXyStr) {
      this.lastEmitterXyStr = emitterXy;
      this.container.dataset.emitterXy = emitterXy;
    }

    _screenProj.copy(this.aimHandleGroup.position).project(this.camera);
    const ax = Math.round((_screenProj.x * 0.5 + 0.5) * viewW);
    const ay = Math.round((-_screenProj.y * 0.5 + 0.5) * viewH);
    const aimXy = `${ax},${ay}`;
    if (aimXy !== this.lastAimXyStr) {
      this.lastAimXyStr = aimXy;
      this.container.dataset.aimXy = aimXy;
    }

    const u = this.shaderMaterial.uniforms;
    (u.uCameraPos.value as THREE.Vector3).copy(this.camera.position);
    (u.uCameraRight.value as THREE.Vector3).copy(_camRight);
    (u.uCameraUp.value as THREE.Vector3).copy(_camUp);
    (u.uCameraForward.value as THREE.Vector3).copy(_camForward);

    const aspect = viewW / viewH;
    this.syncShaderUniforms(aspect);

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    window.removeEventListener('pointercancel', this.handleWindowPointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestored
    );

    this.clearPhotons();
    this.emitterRig.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.envRenderTarget?.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

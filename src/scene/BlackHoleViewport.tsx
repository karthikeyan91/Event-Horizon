import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BlackHoleParams,
  CAMERA_PRESETS,
  CameraPreset,
  computeBlackHoleMetrics,
} from '../physics/blackHolePhysics';
import {
  buildBurstRays,
  buildEmitterLaunchRay,
  EmitterRay,
  PhotonFate,
  PhotonTrajectory,
  tracePhotonGeodesic,
  vNormalize,
} from '../physics/geodesics';
import { createBlackHoleShaderMaterial } from './blackHoleShader';
import { createPhotonEmitterProbe } from './emitterProbe';

export type InteractionMode = 'orbit' | 'shoot';

export interface ShooterConfig {
  impactParamRs: number;
  elevationDeg: number;
  azimuthDeg: number;
  launchDistanceRs: number;
}

export interface PhotonTelemetry {
  id: number;
  fate: PhotonFate;
  deflectionDeg: number;
  closestApproachInRs: number;
  impactParameterInRs: number;
  windingDeg: number;
}

export interface BlackHoleViewportHandle {
  fireSingle: () => void;
  fireCritical: () => void;
  fireBurst: () => void;
  clearPhotons: () => void;
  applyCameraPreset: (presetId: string) => void;
}

interface BlackHoleViewportProps {
  params: BlackHoleParams;
  shooter: ShooterConfig;
  interactionMode: InteractionMode;
  onShooterChange: (partial: Partial<ShooterConfig>) => void;
  onPhotonUpdate: (activeCount: number, latest: PhotonTelemetry | null) => void;
}

interface ActivePhotonBeam {
  trajectory: PhotonTrajectory;
  line: THREE.Line;
  geometry: THREE.BufferGeometry;
  material: THREE.LineBasicMaterial;
  /** Progress along sample array [0..samples.length - 1] */
  headIndex: number;
  /** Total elapsed age in seconds */
  age: number;
  /** Whether pulse head has reached the end of trajectory */
  finished: boolean;
  /** Cumulative arc lengths for smooth constant-speed motion */
  arcLengths: Float32Array;
  distanceTraveled: number;
}

// Pre-allocated module-scope scratch objects for zero-GC render loop
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _targetProbePos = new THREE.Vector3();
const _probeLookTarget = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetCamLook = new THREE.Vector3();
const _pulsePos = new THREE.Vector3();
const _pulseScale = new THREE.Vector3();
const _pulseQuat = new THREE.Quaternion();
const _pulseMat4 = new THREE.Matrix4();
const _pulseColor = new THREE.Color();
const _raycaster = new THREE.Raycaster();
const _ndcMouse = new THREE.Vector2();
const _planeHit = new THREE.Vector3();
const _equatorialPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const MAX_ACTIVE_PHOTONS = 28;
const MAX_PULSE_INSTANCES = 32;

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function colorForPhotonSample(fate: PhotonFate, redshift: number, outColor: THREE.Color): void {
  const z = THREE.MathUtils.clamp(redshift, 0, 1);
  if (fate === 'captured') {
    // Cyan-white -> amber -> deep redshifted crimson near horizon
    if (z > 0.65) {
      outColor.setRGB(
        THREE.MathUtils.lerp(1.0, 0.38, (z - 0.65) / 0.35),
        THREE.MathUtils.lerp(0.68, 0.85, (z - 0.65) / 0.35),
        THREE.MathUtils.lerp(0.24, 1.0, (z - 0.65) / 0.35)
      );
    } else {
      outColor.setRGB(
        THREE.MathUtils.lerp(0.92, 1.0, z / 0.65),
        THREE.MathUtils.lerp(0.18, 0.68, z / 0.65),
        THREE.MathUtils.lerp(0.14, 0.24, z / 0.65)
      );
    }
  } else if (fate === 'orbited-captured' || fate === 'orbited-escaped') {
    // Luminous amber-gold for photon-sphere orbiting rays
    outColor.setRGB(
      THREE.MathUtils.lerp(1.0, 1.0, z),
      THREE.MathUtils.lerp(0.54, 0.86, z),
      THREE.MathUtils.lerp(0.16, 0.45, z)
    );
  } else {
    // Crisp laser cyan-white for deflected escaping rays
    outColor.setRGB(
      THREE.MathUtils.lerp(0.65, 0.28, z),
      THREE.MathUtils.lerp(0.88, 0.82, z),
      THREE.MathUtils.lerp(1.0, 1.0, z)
    );
  }
}

/**
 * Builds a dynamic Flamm's paraboloid spacetime curvature funnel mesh
 * representing the Schwarzschild spatial embedding geometry below the disk.
 */
function buildSpacetimeGridGeometry(rs: number): THREE.BufferGeometry {
  const radialRings = 12;
  const spokes = 28;
  const rMin = rs * 1.05;
  const rMax = rs * 7.8;
  const yOffset = -rs * 1.9;
  const positions: number[] = [];

  const embeddingY = (r: number) => {
    const flamm = 2 * Math.sqrt(rs * Math.max(0.01, r - rs));
    const maxFlamm = 2 * Math.sqrt(rs * (rMax - rs));
    // Invert so funnel dips deeper near the event horizon
    return yOffset - (maxFlamm - flamm) * 0.48;
  };

  // Concentric rings
  for (let i = 0; i <= radialRings; i++) {
    const t = i / radialRings;
    const r = rMin + (rMax - rMin) * Math.pow(t, 1.45);
    const y = embeddingY(r);
    for (let s = 0; s < spokes; s++) {
      const a0 = (s / spokes) * Math.PI * 2;
      const a1 = ((s + 1) / spokes) * Math.PI * 2;
      positions.push(Math.cos(a0) * r, y, Math.sin(a0) * r);
      positions.push(Math.cos(a1) * r, y, Math.sin(a1) * r);
    }
  }

  // Radial geodesics dipping into the gravity well
  for (let s = 0; s < spokes; s++) {
    const angle = (s / spokes) * Math.PI * 2;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    for (let i = 0; i < radialRings; i++) {
      const t0 = i / radialRings;
      const t1 = (i + 1) / radialRings;
      const r0 = rMin + (rMax - rMin) * Math.pow(t0, 1.45);
      const r1 = rMin + (rMax - rMin) * Math.pow(t1, 1.45);
      positions.push(ca * r0, embeddingY(r0), sa * r0);
      positions.push(ca * r1, embeddingY(r1), sa * r1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

export const BlackHoleViewport = forwardRef<BlackHoleViewportHandle, BlackHoleViewportProps>(
  function BlackHoleViewport(
    { params, shooter, interactionMode, onShooterChange, onPhotonUpdate },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextError, setContextError] = useState<string | null>(null);

    // Keep latest React state & callbacks in refs so WebGL lifecycle never remounts
    const paramsRef = useRef<BlackHoleParams>(params);
    const shooterRef = useRef<ShooterConfig>(shooter);
    const modeRef = useRef<InteractionMode>(interactionMode);
    const onShooterChangeRef = useRef(onShooterChange);
    const onPhotonUpdateRef = useRef(onPhotonUpdate);

    paramsRef.current = params;
    shooterRef.current = shooter;
    modeRef.current = interactionMode;
    onShooterChangeRef.current = onShooterChange;
    onPhotonUpdateRef.current = onPhotonUpdate;

    // Imperative bridge into the active Three.js scene
    const sceneApiRef = useRef<{
      fireRay: (ray: EmitterRay) => void;
      clearAll: () => void;
      goToPreset: (preset: CameraPreset) => void;
      rebuildPreview: () => void;
      syncOverlays: () => void;
    } | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        fireSingle() {
          const p = paramsRef.current;
          const s = shooterRef.current;
          const metrics = computeBlackHoleMetrics(p);
          const ray = buildEmitterLaunchRay(
            s.impactParamRs,
            s.elevationDeg,
            s.azimuthDeg,
            s.launchDistanceRs,
            metrics.schwarzschildRadius
          );
          sceneApiRef.current?.fireRay(ray);
        },
        fireCritical() {
          const p = paramsRef.current;
          const s = shooterRef.current;
          const metrics = computeBlackHoleMetrics(p);
          const criticalInRs = metrics.criticalImpactParam / metrics.schwarzschildRadius + 0.035;
          onShooterChangeRef.current({ impactParamRs: Number(criticalInRs.toFixed(2)) });
          const ray = buildEmitterLaunchRay(
            criticalInRs,
            s.elevationDeg,
            s.azimuthDeg,
            s.launchDistanceRs,
            metrics.schwarzschildRadius
          );
          sceneApiRef.current?.fireRay(ray);
        },
        fireBurst() {
          const p = paramsRef.current;
          const s = shooterRef.current;
          const metrics = computeBlackHoleMetrics(p);
          const rays = buildBurstRays(
            s.impactParamRs,
            s.elevationDeg,
            s.azimuthDeg,
            s.launchDistanceRs,
            metrics.schwarzschildRadius,
            p.lensingStrength
          );
          rays.forEach((ray) => sceneApiRef.current?.fireRay(ray));
        },
        clearPhotons() {
          sceneApiRef.current?.clearAll();
        },
        applyCameraPreset(presetId: string) {
          const preset = CAMERA_PRESETS.find((c) => c.id === presetId);
          if (preset) {
            sceneApiRef.current?.goToPreset(preset);
          }
        },
      }),
      []
    );

    // Sync aim preview & reference overlays whenever params or shooter sliders change
    useEffect(() => {
      sceneApiRef.current?.rebuildPreview();
      sceneApiRef.current?.syncOverlays();
    }, [
      params.mass,
      params.spin,
      params.lensingStrength,
      params.showPhotonSphere,
      params.showIsco,
      params.showSpacetimeGrid,
      shooter.impactParamRs,
      shooter.elevationDeg,
      shooter.azimuthDeg,
      shooter.launchDistanceRs,
    ]);

    // Mount Three.js WebGLRenderer once
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
        });
      } catch {
        setContextError('WebGL2 is unavailable in this browser environment.');
        return;
      }

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x05070b);
      scene.fog = new THREE.FogExp2(0x05070b, 0.0065);

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;
      const camera = new THREE.PerspectiveCamera(50, width / Math.max(1, height), 0.1, 300);
      const initialPreset = CAMERA_PRESETS[0];
      camera.position.set(...initialPreset.position);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(...initialPreset.target);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.enablePan = false;
      controls.minDistance = 5.2;
      controls.maxDistance = 42;
      controls.update();

      // Studio PBR Environment + Warm/Cool Lighting Rig for 3D Emitter Probe
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTexture;
      pmremGenerator.dispose();

      // Warm key light radiating from accretion disk direction
      const keyLight = new THREE.DirectionalLight(0xffcb85, 2.2);
      keyLight.position.set(4, 6, 5);
      scene.add(keyLight);

      // Cool deep-space hemisphere fill
      const hemiFill = new THREE.HemisphereLight(0x88b4e8, 0x161b29, 0.85);
      scene.add(hemiFill);

      // Subtle rim accent
      const rimLight = new THREE.DirectionalLight(0x56b4e9, 0.9);
      rimLight.position.set(-10, -4, -8);
      scene.add(rimLight);

      // 1. Full-screen Relativistic Ray-Marching Black Hole Backdrop Quad
      const quadGeo = new THREE.PlaneGeometry(2, 2);
      const bhMaterial = createBlackHoleShaderMaterial(isSoftwareGl);
      const bhQuad = new THREE.Mesh(quadGeo, bhMaterial);
      bhQuad.frustumCulled = false;
      bhQuad.renderOrder = -10;
      scene.add(bhQuad);

      // 2. Invisible Depth-Occlusion Sphere matching the Event Horizon Shadow
      // Ensures 3D photon curves passing BEHIND the black hole are physically occluded!
      const occluderGeo = new THREE.SphereGeometry(1, 32, 24);
      const occluderMat = new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: true,
      });
      const horizonOccluder = new THREE.Mesh(occluderGeo, occluderMat);
      horizonOccluder.renderOrder = 0;
      scene.add(horizonOccluder);

      // 3. Relativistic Reference Overlays (Photon Sphere, ISCO Ring, Flamm Curvature Grid)
      const photonSphereGeo = new THREE.IcosahedronGeometry(1, 2);
      const photonSphereMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        wireframe: true,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      const photonSphereMesh = new THREE.Mesh(photonSphereGeo, photonSphereMat);
      photonSphereMesh.visible = false;
      photonSphereMesh.renderOrder = 1;
      scene.add(photonSphereMesh);

      const iscoRingGeo = new THREE.RingGeometry(0.985, 1.015, 96);
      iscoRingGeo.rotateX(-Math.PI / 2);
      const iscoRingMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const iscoRingMesh = new THREE.Mesh(iscoRingGeo, iscoRingMat);
      iscoRingMesh.visible = false;
      iscoRingMesh.renderOrder = 1;
      scene.add(iscoRingMesh);

      const spacetimeGridMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      let lastGridRs = -1;
      let spacetimeGridLines = new THREE.LineSegments(
        buildSpacetimeGridGeometry(2.0),
        spacetimeGridMat
      );
      spacetimeGridLines.visible = false;
      spacetimeGridLines.renderOrder = 1;
      scene.add(spacetimeGridLines);

      // 4. Composite 8-Part Procedural 3D Photon Emitter Probe
      const emitterRig = createPhotonEmitterProbe(isSoftwareGl);
      emitterRig.group.renderOrder = 3;
      scene.add(emitterRig.group);

      // Initialize probe at starting emitter position
      const initMetrics = computeBlackHoleMetrics(paramsRef.current);
      const initRay = buildEmitterLaunchRay(
        shooterRef.current.impactParamRs,
        shooterRef.current.elevationDeg,
        shooterRef.current.azimuthDeg,
        shooterRef.current.launchDistanceRs,
        initMetrics.schwarzschildRadius
      );
      emitterRig.group.position.set(initRay.origin.x, initRay.origin.y, initRay.origin.z);
      _probeLookTarget.set(
        initRay.origin.x + initRay.direction.x * 4,
        initRay.origin.y + initRay.direction.y * 4,
        initRay.origin.z + initRay.direction.z * 4
      );
      emitterRig.group.lookAt(_probeLookTarget);

      // 5. Live Aim Preview Geodesic Line
      const previewGeo = new THREE.BufferGeometry();
      const previewMat = new THREE.LineDashedMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.48,
        dashSize: 0.45,
        gapSize: 0.28,
        depthWrite: false,
      });
      const previewLine = new THREE.Line(previewGeo, previewMat);
      previewLine.frustumCulled = false;
      previewLine.renderOrder = 2;
      scene.add(previewLine);

      // 6. Active Fired Photons Group + InstancedMesh for Luminous Photon Pulse Cores
      const photonsGroup = new THREE.Group();
      photonsGroup.renderOrder = 4;
      scene.add(photonsGroup);

      const pulseGeo = new THREE.SphereGeometry(0.18, 12, 10);
      const pulseMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pulseInstanced = new THREE.InstancedMesh(pulseGeo, pulseMat, MAX_PULSE_INSTANCES);
      pulseInstanced.frustumCulled = false;
      pulseInstanced.count = 0;
      pulseInstanced.renderOrder = 5;
      scene.add(pulseInstanced);

      const activeBeams: ActivePhotonBeam[] = [];
      let emitterFlash = 0;

      // Camera transition state (cancelled on OrbitControls 'start')
      let camTransitionActive = false;
      controls.addEventListener('start', () => {
        camTransitionActive = false;
      });

      const disposeBeam = (beam: ActivePhotonBeam) => {
        photonsGroup.remove(beam.line);
        beam.geometry.dispose();
        beam.material.dispose();
      };

      const fireRay = (ray: EmitterRay) => {
        const p = paramsRef.current;
        const trajectory = tracePhotonGeodesic(ray.origin, ray.direction, p, {
          maxSteps: 420,
        });

        // Cap active photons to keep scene crisp & bounded
        while (activeBeams.length >= MAX_ACTIVE_PHOTONS) {
          const oldest = activeBeams.shift();
          if (oldest) disposeBeam(oldest);
        }

        const count = trajectory.samples.length;
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const arcLengths = new Float32Array(count);

        let runningDist = 0;
        const tmpColor = new THREE.Color();
        for (let i = 0; i < count; i++) {
          const s = trajectory.samples[i];
          positions[i * 3] = s.position.x;
          positions[i * 3 + 1] = s.position.y;
          positions[i * 3 + 2] = s.position.z;

          if (i > 0) {
            const prev = trajectory.samples[i - 1].position;
            const dx = s.position.x - prev.x;
            const dy = s.position.y - prev.y;
            const dz = s.position.z - prev.z;
            runningDist += Math.sqrt(dx * dx + dy * dy + dz * dz);
          }
          arcLengths[i] = runningDist;

          colorForPhotonSample(trajectory.fate, s.redshift, tmpColor);
          colors[i * 3] = tmpColor.r;
          colors[i * 3 + 1] = tmpColor.g;
          colors[i * 3 + 2] = tmpColor.b;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geo.setDrawRange(0, Math.min(2, count));

        const mat = new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });

        const line = new THREE.Line(geo, mat);
        line.frustumCulled = false;
        photonsGroup.add(line);

        activeBeams.push({
          trajectory,
          line,
          geometry: geo,
          material: mat,
          headIndex: 1,
          age: 0,
          finished: false,
          arcLengths,
          distanceTraveled: 0,
        });

        emitterFlash = 1.0;

        onPhotonUpdateRef.current(activeBeams.length, {
          id: trajectory.id,
          fate: trajectory.fate,
          deflectionDeg: trajectory.deflectionDeg,
          closestApproachInRs: trajectory.closestApproachInRs,
          impactParameterInRs: trajectory.impactParameterInRs,
          windingDeg: (trajectory.windingRad * 180) / Math.PI,
        });
      };

      const clearAll = () => {
        while (activeBeams.length > 0) {
          const b = activeBeams.pop();
          if (b) disposeBeam(b);
        }
        pulseInstanced.count = 0;
        onPhotonUpdateRef.current(0, null);
      };

      const rebuildPreview = () => {
        const p = paramsRef.current;
        const s = shooterRef.current;
        const metrics = computeBlackHoleMetrics(p);
        const ray = buildEmitterLaunchRay(
          s.impactParamRs,
          s.elevationDeg,
          s.azimuthDeg,
          s.launchDistanceRs,
          metrics.schwarzschildRadius
        );
        const trace = tracePhotonGeodesic(ray.origin, ray.direction, p, { maxSteps: 260 });
        const pts = new Float32Array(trace.samples.length * 3);
        for (let i = 0; i < trace.samples.length; i++) {
          const pos = trace.samples[i].position;
          pts[i * 3] = pos.x;
          pts[i * 3 + 1] = pos.y;
          pts[i * 3 + 2] = pos.z;
        }
        previewGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
        previewGeo.computeBoundingSphere();
        previewLine.computeLineDistances();

        // Tint preview subtle amber near critical capture vs cyan when escaping
        if (trace.fate === 'captured') {
          previewMat.color.setHex(0xf87171);
        } else if (trace.fate === 'orbited-captured' || trace.fate === 'orbited-escaped') {
          previewMat.color.setHex(0xfbbf24);
        } else {
          previewMat.color.setHex(0x38bdf8);
        }
      };

      const syncOverlays = () => {
        const p = paramsRef.current;
        const metrics = computeBlackHoleMetrics(p);

        horizonOccluder.scale.setScalar(Math.max(0.2, metrics.eventHorizonRadius * 0.96));

        photonSphereMesh.visible = p.showPhotonSphere;
        photonSphereMesh.scale.setScalar(metrics.photonSphereRadius);

        iscoRingMesh.visible = p.showIsco;
        iscoRingMesh.scale.setScalar(metrics.iscoRadius);

        spacetimeGridLines.visible = p.showSpacetimeGrid;
        if (p.showSpacetimeGrid && Math.abs(metrics.schwarzschildRadius - lastGridRs) > 0.02) {
          lastGridRs = metrics.schwarzschildRadius;
          const oldGeo = spacetimeGridLines.geometry;
          spacetimeGridLines.geometry = buildSpacetimeGridGeometry(metrics.schwarzschildRadius);
          oldGeo.dispose();
        }
      };

      const goToPreset = (preset: CameraPreset) => {
        _targetCamPos.set(...preset.position);
        _targetCamLook.set(...preset.target);
        camTransitionActive = true;
      };

      sceneApiRef.current = {
        fireRay,
        clearAll,
        goToPreset,
        rebuildPreview,
        syncOverlays,
      };

      rebuildPreview();
      syncOverlays();

      // Pointer Aim & Shoot interaction when interactionMode === 'shoot'
      let lastAimUpdate = 0;
      const aimFromPointer = (clientX: number, clientY: number, fireImmediately: boolean) => {
        const rect = renderer.domElement.getBoundingClientRect();
        _ndcMouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        _ndcMouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;

        _raycaster.setFromCamera(_ndcMouse, camera);
        const hit = _raycaster.ray.intersectPlane(_equatorialPlane, _planeHit);
        if (!hit) return;

        const p = paramsRef.current;
        const metrics = computeBlackHoleMetrics(p);
        const rs = metrics.schwarzschildRadius;

        // Place emitter on the far side of the cursor or keep emitter azimuth and aim toward click
        const s = shooterRef.current;
        const currentRay = buildEmitterLaunchRay(
          s.impactParamRs,
          s.elevationDeg,
          s.azimuthDeg,
          s.launchDistanceRs,
          rs
        );
        const origin = currentRay.origin;
        const aimDir = vNormalize({
          x: _planeHit.x - origin.x,
          y: _planeHit.y - origin.y,
          z: _planeHit.z - origin.z,
        });

        // Compute resulting impact parameter b = |origin x aimDir|
        const cx = origin.y * aimDir.z - origin.z * aimDir.y;
        const cy = origin.z * aimDir.x - origin.x * aimDir.z;
        const cz = origin.x * aimDir.y - origin.y * aimDir.x;
        const impactB = Math.sqrt(cx * cx + cy * cy + cz * cz);
        const impactRs = THREE.MathUtils.clamp(impactB / rs, 0.4, 6.0);

        if (fireImmediately) {
          fireRay({
            origin,
            direction: aimDir,
            impactParameter: impactB,
            impactParameterInRs: impactRs,
          });
        } else {
          onShooterChangeRef.current({ impactParamRs: Number(impactRs.toFixed(2)) });
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (modeRef.current !== 'shoot') return;
        const now = performance.now();
        if (now - lastAimUpdate < 45) return;
        lastAimUpdate = now;
        aimFromPointer(e.clientX, e.clientY, false);
      };

      const onPointerDown = (e: PointerEvent) => {
        if (modeRef.current !== 'shoot' || e.button !== 0) return;
        aimFromPointer(e.clientX, e.clientY, true);
      };

      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerdown', onPointerDown);

      // WebGL context loss resilience
      const onContextLost = (e: Event) => {
        e.preventDefault();
        setContextError('WebGL context lost. Attempting to restore simulation...');
      };
      const onContextRestored = () => {
        setContextError(null);
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      // Responsive resize handler
      const onResize = () => {
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        camera.aspect = w / Math.max(1, h);
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        bhMaterial.uniforms.uAspect.value = camera.aspect;
      };
      window.addEventListener('resize', onResize);

      // Pre-warm shaders on GPU (skip on software WebGL)
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Animation loop with software-WebGL afterDraw pacing
      let disposed = false;
      let frameId = 0;
      let simTime = 0;
      let lastTimestamp = performance.now();

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 8);
      };

      const tick = () => {
        if (disposed) return;

        const now = performance.now();
        const rawDt = Math.min(0.1, Math.max(0.001, (now - lastTimestamp) / 1000));
        lastTimestamp = now;

        const p = paramsRef.current;
        const s = shooterRef.current;
        const metrics = computeBlackHoleMetrics(p);

        // Toggle orbit rotation cleanly based on interaction mode
        controls.enableRotate = modeRef.current === 'orbit';

        // Smooth camera preset glide with exponential damping
        if (camTransitionActive) {
          const dampK = 5.5;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, dampK, rawDt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, dampK, rawDt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, dampK, rawDt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetCamLook.x, dampK, rawDt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetCamLook.y, dampK, rawDt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetCamLook.z, dampK, rawDt);

          if (camera.position.distanceTo(_targetCamPos) < 0.08) {
            camTransitionActive = false;
          }
        }

        controls.update();
        camera.updateMatrixWorld();

        // Advance simulation clock
        const simDt = p.paused ? 0 : rawDt * p.timeScale;
        simTime += simDt;

        // Smoothly damp emitter probe to target launch ray
        const targetRay = buildEmitterLaunchRay(
          s.impactParamRs,
          s.elevationDeg,
          s.azimuthDeg,
          s.launchDistanceRs,
          metrics.schwarzschildRadius
        );
        _targetProbePos.set(targetRay.origin.x, targetRay.origin.y, targetRay.origin.z);
        const probeDamp = 8.0;
        emitterRig.group.position.x = THREE.MathUtils.damp(emitterRig.group.position.x, _targetProbePos.x, probeDamp, rawDt);
        emitterRig.group.position.y = THREE.MathUtils.damp(emitterRig.group.position.y, _targetProbePos.y, probeDamp, rawDt);
        emitterRig.group.position.z = THREE.MathUtils.damp(emitterRig.group.position.z, _targetProbePos.z, probeDamp, rawDt);
        _probeLookTarget.set(
          emitterRig.group.position.x + targetRay.direction.x * 5,
          emitterRig.group.position.y + targetRay.direction.y * 5,
          emitterRig.group.position.z + targetRay.direction.z * 5
        );
        emitterRig.group.lookAt(_probeLookTarget);

        // Decay emitter aperture firing flash
        if (emitterFlash > 0.001) {
          emitterFlash = THREE.MathUtils.damp(emitterFlash, 0, 7.5, rawDt);
          emitterRig.setFlashIntensity(emitterFlash);
        }

        // Update animated 3D photon beams & instanced photon pulse heads
        const photonSpeed = Math.max(7.5, metrics.schwarzschildRadius * 6.5);
        let pulseCount = 0;

        for (let i = 0; i < activeBeams.length; i++) {
          const beam = activeBeams[i];
          const samples = beam.trajectory.samples;
          const lastIdx = samples.length - 1;
          beam.age += rawDt;

          if (!beam.finished && simDt > 0) {
            beam.distanceTraveled += photonSpeed * simDt;
            while (
              beam.headIndex < lastIdx &&
              beam.arcLengths[beam.headIndex] < beam.distanceTraveled
            ) {
              beam.headIndex++;
            }
            beam.geometry.setDrawRange(0, Math.min(samples.length, beam.headIndex + 1));
            if (beam.headIndex >= lastIdx) {
              beam.finished = true;
            }
          }

          // Render luminous photon pulse core at current head position while in flight
          if (!beam.finished && pulseCount < MAX_PULSE_INSTANCES && beam.headIndex < samples.length) {
            const sample = samples[beam.headIndex];
            _pulsePos.set(sample.position.x, sample.position.y, sample.position.z);
            const scale = 0.85 + 0.35 * sample.redshift;
            _pulseScale.setScalar(scale);
            _pulseMat4.compose(_pulsePos, _pulseQuat, _pulseScale);
            pulseInstanced.setMatrixAt(pulseCount, _pulseMat4);

            colorForPhotonSample(beam.trajectory.fate, sample.redshift, _pulseColor);
            _pulseColor.multiplyScalar(1.35);
            pulseInstanced.setColorAt(pulseCount, _pulseColor);
            pulseCount++;
          }
        }

        pulseInstanced.count = pulseCount;
        if (pulseCount > 0) {
          pulseInstanced.instanceMatrix.needsUpdate = true;
          if (pulseInstanced.instanceColor) {
            pulseInstanced.instanceColor.needsUpdate = true;
          }
        }

        // Sync ray-marching shader uniforms with exact Three.js PerspectiveCamera basis
        const u = bhMaterial.uniforms;
        u.uTime.value = simTime;
        (u.uCameraPos.value as THREE.Vector3).copy(camera.position);

        // Extract orthonormal camera basis from camera.matrixWorld
        _camRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
        _camUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
        camera.getWorldDirection(_camForward).normalize();

        (u.uCameraRight.value as THREE.Vector3).copy(_camRight);
        (u.uCameraUp.value as THREE.Vector3).copy(_camUp);
        (u.uCameraForward.value as THREE.Vector3).copy(_camForward);
        u.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
        u.uAspect.value = camera.aspect;

        u.uSchwarzschildRadius.value = metrics.schwarzschildRadius;
        u.uEventHorizonRadius.value = metrics.eventHorizonRadius;
        u.uIscoRadius.value = metrics.iscoRadius;
        u.uDiskOuterRadius.value = p.diskOuterRs * metrics.schwarzschildRadius;
        u.uSpin.value = p.spin;
        u.uLensingStrength.value = p.lensingStrength;
        u.uDiskDensity.value = p.diskDensity;
        u.uDiskTemperature.value = p.diskTemperature;
        u.uDopplerStrength.value = p.dopplerStrength;
        u.uShowDisk.value = p.showDisk ? 1.0 : 0.0;
        u.uShowStarfield.value = p.showStarfield ? 1.0 : 0.0;
        u.uShowCelestialGrid.value = p.showCelestialGrid ? 1.0 : 0.0;

        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        window.clearTimeout(frameId);
        window.removeEventListener('resize', onResize);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

        controls.dispose();
        clearAll();
        emitterRig.dispose();
        quadGeo.dispose();
        bhMaterial.dispose();
        occluderGeo.dispose();
        occluderMat.dispose();
        photonSphereGeo.dispose();
        photonSphereMat.dispose();
        iscoRingGeo.dispose();
        iscoRingMat.dispose();
        spacetimeGridLines.geometry.dispose();
        spacetimeGridMat.dispose();
        previewGeo.dispose();
        previewMat.dispose();
        pulseGeo.dispose();
        pulseMat.dispose();
        envTexture.dispose();
        renderer.dispose();

        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        sceneApiRef.current = null;
      };
    }, []);

    return (
      <div
        className={`relative w-full h-full ${
          interactionMode === 'shoot' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
        data-testid="blackhole-canvas"
      >
        <div ref={mountRef} className="w-full h-full" />
        {contextError && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#05070B] p-6 z-20">
            <div className="max-w-md border border-white/10 bg-[#0B0F17] p-6 text-center rounded-lg">
              <h2 className="text-base font-semibold text-slate-100">
                WebGL Renderer Unavailable
              </h2>
              <p className="mt-2 text-sm text-slate-400">{contextError}</p>
            </div>
          </div>
        )}
      </div>
    );
  }
);

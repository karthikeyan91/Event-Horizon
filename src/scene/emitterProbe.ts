import * as THREE from 'three';

export type EmitterInteractiveState = 'idle' | 'hover' | 'dragging';

export interface EmitterProbeRig {
  group: THREE.Group;
  hitProxy: THREE.Mesh;
  apertureGlowMaterial: THREE.MeshStandardMaterial;
  setFlashIntensity: (amount: number) => void;
  setInteractiveState: (state: EmitterInteractiveState) => void;
  dispose: () => void;
}

/**
 * Generates a subtle brushed-metal procedural CanvasTexture bump/roughness map
 * with zero external file dependencies.
 */
function createBrushedMetalMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y++) {
      const shade = 110 + Math.floor((Math.sin(y * 1.7) * 0.5 + 0.5) * 38);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, 128, 1);
    }
    for (let i = 0; i < 240; i++) {
      const y = (i * 29) % 128;
      const x = (i * 53) % 128;
      const len = 18 + (i % 42);
      const val = 95 + (i % 70);
      ctx.fillStyle = `rgba(${val},${val},${val},0.35)`;
      ctx.fillRect(x, y, len, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * Builds a composite 8-part procedural 3D Relativistic Photon Emitter Probe (`THREE.Group`)
 * aligned so its firing barrel points along +Z in local space (`lookAt` aims the laser!).
 *
 * Parts across 3 silhouette scales:
 * 1. Primary silhouette: LatheGeometry tapered collimator hull
 * 2. Secondary read: Beveled ExtrudeGeometry radial stabilizing fins (x3)
 * 3. Secondary read: Dual machined brass/gold magnetic containment collars
 * 4. Secondary read: Rear thermal radiator manifold & heat-sink cap
 * 5. Accent detail: Recessed optical focusing lens (MeshPhysicalMaterial)
 * 6. Accent detail: Luminous cyan Cherenkov emitter core ring
 * 7. Accent detail: Forward aiming calibration shroud prongs (x3)
 */
export function createPhotonEmitterProbe(isSoftwareGl: boolean): EmitterProbeRig {
  const group = new THREE.Group();
  group.name = 'PhotonEmitterProbe';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const brushedMap = createBrushedMetalMap();

  // Calibrated PBR materials with >= 0.25 roughness contrast across adjacent parts
  const matteHullMat = new THREE.MeshStandardMaterial({
    color: 0x1e2532,
    metalness: 0.35,
    roughness: 0.72,
    bumpMap: brushedMap,
    bumpScale: 0.015,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.88,
    roughness: 0.24,
    bumpMap: brushedMap,
    bumpScale: 0.01,
  });

  const brassAccentMat = new THREE.MeshStandardMaterial({
    color: 0xd99b38,
    metalness: 0.92,
    roughness: 0.22,
  });

  const opticalLensMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    metalness: 0.05,
    roughness: 0.08,
    clearcoat: 1.0,
    ior: 1.75,
    thickness: 0.4,
    transmission: isSoftwareGl ? 0 : 0.88,
    transparent: true,
    opacity: isSoftwareGl ? 0.55 : 0.96,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.45,
  });

  const apertureGlowMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.2,
    roughness: 0.2,
    metalness: 0.1,
  });

  materials.push(matteHullMat, titaniumMat, brassAccentMat, opticalLensMat, apertureGlowMat);

  // 1. Primary Silhouette: Tapered LatheGeometry collimator barrel (rotated to align along +Z)
  const hullPoints = [
    new THREE.Vector2(0.0, -0.78),
    new THREE.Vector2(0.24, -0.76),
    new THREE.Vector2(0.32, -0.52),
    new THREE.Vector2(0.34, -0.12),
    new THREE.Vector2(0.27, 0.26),
    new THREE.Vector2(0.29, 0.34),
    new THREE.Vector2(0.21, 0.62),
    new THREE.Vector2(0.16, 0.62),
    new THREE.Vector2(0.14, 0.42),
    new THREE.Vector2(0.0, 0.42),
  ];
  const hullGeo = new THREE.LatheGeometry(hullPoints, 28);
  hullGeo.rotateX(Math.PI / 2);
  geometries.push(hullGeo);
  const hullMesh = new THREE.Mesh(hullGeo, matteHullMat);
  group.add(hullMesh);

  // 2. Machined magnetic containment rings (front & mid collars)
  const midRingGeo = new THREE.TorusGeometry(0.345, 0.036, 12, 32);
  geometries.push(midRingGeo);
  const midRing = new THREE.Mesh(midRingGeo, brassAccentMat);
  midRing.position.z = -0.18;
  group.add(midRing);

  const frontRingGeo = new THREE.TorusGeometry(0.285, 0.028, 12, 28);
  geometries.push(frontRingGeo);
  const frontRing = new THREE.Mesh(frontRingGeo, titaniumMat);
  frontRing.position.z = 0.31;
  group.add(frontRing);

  // 3. Three beveled ExtrudeGeometry radial stabilizing radiator fins
  const finShape = new THREE.Shape();
  finShape.moveTo(0, -0.45);
  finShape.lineTo(0.46, -0.58);
  finShape.lineTo(0.42, -0.22);
  finShape.lineTo(0.18, 0.08);
  finShape.lineTo(0, 0.08);
  finShape.closePath();

  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  finGeo.translate(0, 0, -0.018);
  geometries.push(finGeo);

  for (let i = 0; i < 3; i++) {
    const finAnchor = new THREE.Group();
    finAnchor.rotation.z = (i * Math.PI * 2) / 3 + Math.PI / 6;
    const finMesh = new THREE.Mesh(finGeo, titaniumMat);
    // Extrude lies in XY; rotate so fin extends radially along +X and lengthwise along Z
    finMesh.rotation.y = -Math.PI / 2;
    finMesh.rotation.x = Math.PI / 2;
    finMesh.position.set(0.26, 0, -0.05);
    finAnchor.add(finMesh);
    group.add(finAnchor);
  }

  // 4. Rear thermal radiator core cap
  const rearCapGeo = new THREE.CylinderGeometry(0.16, 0.21, 0.22, 18);
  rearCapGeo.rotateX(Math.PI / 2);
  geometries.push(rearCapGeo);
  const rearCap = new THREE.Mesh(rearCapGeo, titaniumMat);
  rearCap.position.z = -0.84;
  group.add(rearCap);

  // 5. Recessed optical focusing lens
  const lensGeo = new THREE.SphereGeometry(0.155, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
  lensGeo.rotateX(Math.PI / 2);
  geometries.push(lensGeo);
  const lensMesh = new THREE.Mesh(lensGeo, opticalLensMat);
  lensMesh.position.z = 0.44;
  group.add(lensMesh);

  // 6. Luminous Cherenkov emitter core ring
  const emitterRingGeo = new THREE.TorusGeometry(0.175, 0.02, 10, 24);
  geometries.push(emitterRingGeo);
  const emitterRing = new THREE.Mesh(emitterRingGeo, apertureGlowMat);
  emitterRing.position.z = 0.61;
  group.add(emitterRing);

  // 7. Three forward aiming calibration shroud prongs
  const prongGeo = new THREE.BoxGeometry(0.032, 0.055, 0.34);
  geometries.push(prongGeo);
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const prong = new THREE.Mesh(prongGeo, brassAccentMat);
    prong.position.set(Math.cos(angle) * 0.225, Math.sin(angle) * 0.225, 0.56);
    prong.rotation.z = angle;
    group.add(prong);
  }

  // 8. Interactive grab-affordance halo ring & generous invisible hit-proxy sphere
  const grabHaloGeo = new THREE.TorusGeometry(0.68, 0.022, 10, 36);
  const grabHaloMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  geometries.push(grabHaloGeo);
  materials.push(grabHaloMat);
  const grabHalo = new THREE.Mesh(grabHaloGeo, grabHaloMat);
  grabHalo.position.z = -0.08;
  group.add(grabHalo);

  const hitProxyGeo = new THREE.SphereGeometry(1.75, 14, 12);
  const hitProxyMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });
  geometries.push(hitProxyGeo);
  materials.push(hitProxyMat);
  const hitProxy = new THREE.Mesh(hitProxyGeo, hitProxyMat);
  hitProxy.name = 'EmitterHitProxy';
  group.add(hitProxy);

  // Subtle scale suitable for geometric unit space (r_s ~ 2.0)
  group.scale.setScalar(0.85);

  let currentFlash = 0;
  let currentInteractive: EmitterInteractiveState = 'idle';

  const applyGlow = () => {
    const hoverBoost =
      currentInteractive === 'dragging' ? 2.4 : currentInteractive === 'hover' ? 1.15 : 0;
    apertureGlowMat.emissiveIntensity = 2.0 + hoverBoost + currentFlash * 5.0;
    if (currentInteractive === 'dragging') {
      grabHaloMat.color.setHex(0x7dd3fc);
      grabHaloMat.opacity = 0.92;
      grabHalo.scale.setScalar(1.12);
    } else if (currentInteractive === 'hover') {
      grabHaloMat.color.setHex(0x38bdf8);
      grabHaloMat.opacity = 0.72;
      grabHalo.scale.setScalar(1.06);
    } else {
      grabHaloMat.color.setHex(0x38bdf8);
      grabHaloMat.opacity = 0.34;
      grabHalo.scale.setScalar(1.0);
    }
  };

  return {
    group,
    hitProxy,
    apertureGlowMaterial: apertureGlowMat,
    setFlashIntensity(amount: number) {
      currentFlash = amount;
      applyGlow();
    },
    setInteractiveState(state: EmitterInteractiveState) {
      if (currentInteractive === state) return;
      currentInteractive = state;
      applyGlow();
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      brushedMap.dispose();
    },
  };
}

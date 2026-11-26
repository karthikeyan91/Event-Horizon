import * as THREE from 'three';

export interface BlackHoleUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uCameraPos: THREE.IUniform<THREE.Vector3>;
  uCameraRight: THREE.IUniform<THREE.Vector3>;
  uCameraUp: THREE.IUniform<THREE.Vector3>;
  uCameraForward: THREE.IUniform<THREE.Vector3>;
  uTanHalfFov: THREE.IUniform<number>;
  uAspect: THREE.IUniform<number>;
  uSchwarzschildRadius: THREE.IUniform<number>;
  uEventHorizonRadius: THREE.IUniform<number>;
  uIscoRadius: THREE.IUniform<number>;
  uDiskOuterRadius: THREE.IUniform<number>;
  uSpin: THREE.IUniform<number>;
  uLensingStrength: THREE.IUniform<number>;
  uDiskDensity: THREE.IUniform<number>;
  uDiskTemperature: THREE.IUniform<number>;
  uDopplerStrength: THREE.IUniform<number>;
  uShowDisk: THREE.IUniform<number>;
  uShowStarfield: THREE.IUniform<number>;
  uShowCelestialGrid: THREE.IUniform<number>;
  uMaxSteps: THREE.IUniform<number>;
  uBinaryActive: THREE.IUniform<number>;
  uBh1Pos: THREE.IUniform<THREE.Vector3>;
  uBh1Rs: THREE.IUniform<number>;
  uBh1Horizon: THREE.IUniform<number>;
  uBh2Pos: THREE.IUniform<THREE.Vector3>;
  uBh2Rs: THREE.IUniform<number>;
  uBh2Horizon: THREE.IUniform<number>;
  uBinarySeparation: THREE.IUniform<number>;
  uGwRippleRadius: THREE.IUniform<number>;
  uGwStrain: THREE.IUniform<number>;
  uRingdownOsc: THREE.IUniform<number>;
}

const VERTEX_SHADER = /* glsl */ `
varying vec2 vNdc;

void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec2 vNdc;

uniform float uTime;
uniform vec3 uCameraPos;
uniform vec3 uCameraRight;
uniform vec3 uCameraUp;
uniform vec3 uCameraForward;
uniform float uTanHalfFov;
uniform float uAspect;

uniform float uSchwarzschildRadius;
uniform float uEventHorizonRadius;
uniform float uIscoRadius;
uniform float uDiskOuterRadius;
uniform float uSpin;
uniform float uLensingStrength;
uniform float uDiskDensity;
uniform float uDiskTemperature;
uniform float uDopplerStrength;
uniform float uShowDisk;
uniform float uShowStarfield;
uniform float uShowCelestialGrid;
uniform float uMaxSteps;

uniform float uBinaryActive;
uniform vec3 uBh1Pos;
uniform float uBh1Rs;
uniform float uBh1Horizon;
uniform vec3 uBh2Pos;
uniform float uBh2Rs;
uniform float uBh2Horizon;
uniform float uBinarySeparation;
uniform float uGwRippleRadius;
uniform float uGwStrain;
uniform float uRingdownOsc;

const float PI = 3.14159265359;
const float TWO_PI = 6.28318530718;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);

  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));

  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Fast 3-octave FBM for turbulent plasma eddies
float fbm2D(vec2 p) {
  float value = 0.0;
  float amp = 0.54;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    value += amp * valueNoise2D(p);
    p = rot * p * 2.07 + vec2(17.1, 31.7);
    amp *= 0.48;
  }
  return value;
}

// Physically inspired blackbody thermal plasma ramp (linear HDR space)
vec3 blackbodyRamp(float temp) {
  float t = clamp(temp, 0.0, 2.2);
  vec3 cCold   = vec3(0.45, 0.06, 0.015);
  vec3 cWarm   = vec3(1.00, 0.30, 0.045);
  vec3 cAmber  = vec3(1.22, 0.68, 0.20);
  vec3 cHot    = vec3(1.38, 1.14, 0.82);
  vec3 cBlue   = vec3(1.00, 1.18, 1.55);

  vec3 col = mix(cCold, cWarm, smoothstep(0.0, 0.40, t));
  col = mix(col, cAmber, smoothstep(0.36, 0.82, t));
  col = mix(col, cHot, smoothstep(0.78, 1.35, t));
  col = mix(col, cBlue, smoothstep(1.32, 2.05, t));
  return col;
}

// Procedural deep-space starfield, galactic dust band, and optional lensed celestial grid
vec3 sampleSky(vec3 dir) {
  vec3 d = normalize(dir);
  vec3 col = vec3(0.008, 0.011, 0.020);

  float phi = atan(d.z, d.x);
  float theta = acos(clamp(d.y, -1.0, 1.0));

  if (uShowStarfield > 0.5) {
    // Subtle tilted galactic dust lane
    float galPlane = dot(d, normalize(vec3(0.24, 0.91, -0.34)));
    float band = exp(-galPlane * galPlane * 14.0);
    float dustNoise = valueNoise2D(vec2(phi * 2.8, d.y * 5.2)) * 0.65
                    + valueNoise2D(vec2(phi * 6.4, d.y * 11.4)) * 0.35;
    float dustRift = smoothstep(0.28, 0.76, dustNoise);
    vec3 warmNebula = vec3(0.062, 0.044, 0.036);
    vec3 coolNebula = vec3(0.024, 0.040, 0.072);
    col += mix(coolNebula, warmNebula, dustRift) * band * (0.45 + 0.95 * dustNoise);

    // Dual-layer procedural pinpoint stars
    vec3 cell1 = floor(d * 145.0);
    float r1 = hash13(cell1);
    if (r1 > 0.986) {
      vec3 localPos = fract(d * 145.0) - 0.5;
      float star = smoothstep(0.38, 0.04, length(localPos));
      float mag = pow((r1 - 0.986) / 0.014, 1.45);
      float tintSeed = hash13(cell1 + 19.3);
      vec3 starCol = mix(vec3(0.74, 0.86, 1.0), vec3(1.0, 0.86, 0.66), tintSeed);
      col += starCol * star * (0.45 + 1.65 * mag);
    }

    vec3 cell2 = floor(d * 270.0 + 7.13);
    float r2 = hash13(cell2);
    if (r2 > 0.990) {
      vec3 localPos2 = fract(d * 270.0 + 7.13) - 0.5;
      float star2 = smoothstep(0.35, 0.05, length(localPos2));
      col += vec3(0.66, 0.76, 0.95) * star2 * 0.52;
    }
  }

  // Optional gravitationally lensed celestial RA/Dec reference grid
  if (uShowCelestialGrid > 0.5) {
    float lonLines = abs(fract((phi / TWO_PI) * 18.0 + 0.5) - 0.5);
    float latLines = abs(fract((theta / PI) * 10.0 + 0.5) - 0.5);
    float lonMask = 1.0 - smoothstep(0.008, 0.028, lonLines);
    float latMask = 1.0 - smoothstep(0.010, 0.030, latLines);
    float eqMask  = 1.0 - smoothstep(0.005, 0.016, abs(d.y));
    float grid = max(lonMask * 0.55, latMask * 0.55);
    col += vec3(0.16, 0.54, 0.82) * grid * 0.72;
    col += vec3(0.34, 0.82, 1.00) * eqMask * 0.58;
  }

  return col;
}

// Evaluates relativistic Keplerian accretion disk emission & optical opacity at equatorial point p.
// Uses coherent logarithmic spiral density waves + dual-phase periodic flow advection so the
// spiral never winds up or becomes jagged/jarred even after hours of runtime.
vec4 sampleAccretionDisk(vec3 p, vec3 rayDir, float rs, float rInner, float rOuter) {
  float r = length(p.xz);
  if (r < rInner * 0.90 || r > rOuter * 1.04) {
    return vec4(0.0);
  }

  float radialT = clamp((r - rInner) / max(0.001, rOuter - rInner), 0.0, 1.0);

  // Inner cutoff (plunging region) and smooth outer fade
  float innerEdge = smoothstep(rInner * 0.90, rInner * 1.15, r);
  float outerEdge = 1.0 - smoothstep(0.60, 1.0, radialT);

  float angle = atan(p.z, p.x);
  float logR = log(max(0.15, r / rs));
  float spinBoost = 0.70 + 0.55 * uSpin;

  // 1. Coherent rotating logarithmic spiral pattern (constant pattern speed => zero radial wind-up!)
  float patternAngle = angle - uTime * 0.42 * spinBoost;
  float spiralPhase = patternAngle + logR * 3.45;

  // Smooth multi-arm logarithmic spiral structure (all harmonics share the exact same pitch angle)
  float primaryArms = 0.60 + 0.24 * sin(spiralPhase * 2.0) + 0.16 * sin(spiralPhase * 3.0 + 1.05);
  float fineStreaks = 0.82 + 0.18 * sin(spiralPhase * 5.0 + 0.4);

  // 2. Dual-phase periodic Keplerian shear advection (bounded shear [-0.75, +0.75] => zero Moire!)
  // Inner plasma orbits faster than outer plasma, cross-fading invisibly before any shear tangles.
  float omegaDiff = (0.95 * spinBoost) / pow(max(r / rs, 0.90), 1.12);
  float cycleRate = 0.13;
  float phase0 = fract(uTime * cycleRate);
  float phase1 = fract(uTime * cycleRate + 0.5);

  // Smoothstepped triangle blend: 0.0 at phase0 wrap seams (0 & 1), 1.0 at phase0 midpoint (0.5)
  float rawWeight = 1.0 - abs(2.0 * phase0 - 1.0);
  float weight0 = rawWeight * rawWeight * (3.0 - 2.0 * rawWeight);

  float tau0 = (phase0 - 0.5) * 1.5;
  float tau1 = (phase1 - 0.5) * 1.5;

  float advAngle0 = patternAngle - omegaDiff * tau0 + logR * 3.45;
  float advAngle1 = patternAngle - omegaDiff * tau1 + logR * 3.45;

  float radialScale = 1.55 + logR * 1.15;
  vec2 coord0 = vec2(cos(advAngle0), sin(advAngle0)) * radialScale + vec2(radialT * 1.15, 0.0);
  vec2 coord1 = vec2(cos(advAngle1), sin(advAngle1)) * radialScale + vec2(radialT * 1.15, 7.13);

  float n0 = fbm2D(coord0);
  float n1 = fbm2D(coord1);
  float plasmaNoise = mix(n1, n0, weight0);

  // Blend smooth logarithmic spiral arms with advected plasma filaments
  float filaments = mix(0.40, 1.36, smoothstep(0.14, 0.84, plasmaNoise));
  float density = innerEdge * outerEdge * primaryArms * fineStreaks * filaments;

  if (density < 0.003) {
    return vec4(0.0);
  }

  // Relativistic Keplerian orbital velocity & Doppler beaming
  vec3 tangent = normalize(vec3(-p.z, 0.0, p.x));
  float beta = clamp(sqrt(0.48 * rs / max(r, rs * 0.72)) * (0.72 + 0.28 * uSpin), 0.0, 0.68);
  float gamma = inversesqrt(max(0.08, 1.0 - beta * beta));
  float cosAlpha = dot(tangent, -normalize(rayDir));
  float doppler = 1.0 / (gamma * (1.0 - beta * cosAlpha));

  // Gravitational redshift factor sqrt(1 - r_s / r)
  float gravRedshift = sqrt(clamp(1.0 - (rs * 0.78) / max(r, rs * 0.80), 0.12, 1.0));
  float gFactor = mix(1.0, doppler * gravRedshift, clamp(uDopplerStrength, 0.0, 1.5));

  // Thermal blackbody temperature peaks near inner stable orbit and cools outward
  float baseTemp = mix(1.28, 0.30, pow(radialT, 0.58)) * uDiskTemperature;
  baseTemp += 0.28 * exp(-radialT * 8.0) * uDiskTemperature;
  float observedTemp = baseTemp * pow(max(0.28, gFactor), 0.52);

  vec3 emissionColor = blackbodyRamp(observedTemp);

  // Relativistic beaming intensity boost
  float beaming = pow(max(0.25, gFactor), 2.05);
  float luminance = density * uDiskDensity * beaming * (1.45 + 0.75 * exp(-radialT * 3.8));

  return vec4(emissionColor * luminance, clamp(density * 0.86, 0.0, 0.94));
}

// Evaluates individual spiral accretion disks at long range, smoothly forming a tidal plasma bridge
// and circumbinary spiral disk as the two black holes pull together, plus expanding GW wavefront.
vec4 sampleBinaryAccretionDisk(vec3 p, vec3 rayDir, float rsTot, float rOuter) {
  float r = length(p.xz);
  vec3 totalRgb = vec3(0.0);
  float totalAlpha = 0.0;

  // Circumbinary outer spiral disk fades in smoothly as the pair tightens below ~10 r_s (and stays full after merger)
  float circumbinaryBlend = (uBh2Horizon > 0.03)
    ? (1.0 - smoothstep(rsTot * 4.8, rsTot * 10.5, uBinarySeparation))
    : 1.0;

  if (circumbinaryBlend > 0.01) {
    float rOuterBin = max(rOuter * 1.25, min(uBinarySeparation * 1.25, rsTot * 8.0) + rsTot * 3.8);
    float cavityInner = max(uIscoRadius * 0.65, uBinarySeparation * 0.64 + max(uBh1Horizon, uBh2Horizon) * 1.12);
    if (r > cavityInner * 0.85 && r < rOuterBin * 1.05) {
      vec4 outerSample = sampleAccretionDisk(p, rayDir, rsTot, cavityInner, rOuterBin);
      totalRgb += outerSample.rgb * circumbinaryBlend;
      totalAlpha = max(totalAlpha, outerSample.a * circumbinaryBlend);
    }
  }

  // Individual accretion disks around BH1 and BH2 (full-sized spiral disks at wide range,
  // tidally truncated into hot mini-disks as separation shrinks) plus emerging tidal plasma bridge
  if (uBh2Horizon > 0.03) {
    // Tidal truncation radius grows naturally with separation so distant BHs carry grand spiral disks
    float maxDiskCap = max(rsTot * 1.35, uBinarySeparation * 0.44);

    // BH1 individual spiral accretion disk
    vec2 d1 = p.xz - uBh1Pos.xz;
    float r1 = length(d1);
    float m1In = max(0.24, uBh1Horizon * 1.24);
    float m1Out = min(max(m1In + 0.75, uBh1Horizon * 4.55), max(m1In + 0.65, maxDiskCap));
    if (r1 > m1In * 0.88 && r1 < m1Out) {
      float t1 = clamp((r1 - m1In) / max(0.05, m1Out - m1In), 0.0, 1.0);
      float edge1 = smoothstep(m1In * 0.88, m1In * 1.15, r1) * (1.0 - smoothstep(0.42, 1.0, t1));
      float logR1 = log(max(0.18, r1 / max(0.2, uBh1Rs)));
      float ang1 = atan(d1.y, d1.x) - uTime * 1.45 + logR1 * 3.1;
      float swirl1 = 0.62 + 0.24 * sin(ang1 * 2.0) + 0.14 * sin(ang1 * 3.0 + 0.9);
      // Local Doppler beaming around BH1
      vec3 tan1 = normalize(vec3(-d1.y, 0.0, d1.x));
      float doppler1 = 1.0 + 0.34 * uDopplerStrength * dot(tan1, -normalize(rayDir)) * (1.0 - 0.5 * t1);
      float lum1 = edge1 * swirl1 * uDiskDensity * max(0.35, doppler1 * doppler1) * (1.85 + 0.65 * exp(-t1 * 3.5));
      vec3 col1 = blackbodyRamp((1.38 - 0.85 * pow(t1, 0.62)) * uDiskTemperature * clamp(doppler1, 0.65, 1.35));
      totalRgb += col1 * lum1;
      totalAlpha = clamp(totalAlpha + edge1 * 0.82, 0.0, 0.94);
    }

    // BH2 individual spiral accretion disk
    vec2 d2 = p.xz - uBh2Pos.xz;
    float r2 = length(d2);
    float m2In = max(0.22, uBh2Horizon * 1.24);
    float m2Out = min(max(m2In + 0.70, uBh2Horizon * 4.55), max(m2In + 0.60, maxDiskCap));
    if (r2 > m2In * 0.88 && r2 < m2Out) {
      float t2 = clamp((r2 - m2In) / max(0.05, m2Out - m2In), 0.0, 1.0);
      float edge2 = smoothstep(m2In * 0.88, m2In * 1.15, r2) * (1.0 - smoothstep(0.42, 1.0, t2));
      float logR2 = log(max(0.18, r2 / max(0.2, uBh2Rs)));
      float ang2 = atan(d2.y, d2.x) - uTime * 1.75 + logR2 * 3.1;
      float swirl2 = 0.62 + 0.24 * sin(ang2 * 2.0) + 0.14 * sin(ang2 * 3.0 + 1.4);
      vec3 tan2 = normalize(vec3(-d2.y, 0.0, d2.x));
      float doppler2 = 1.0 + 0.34 * uDopplerStrength * dot(tan2, -normalize(rayDir)) * (1.0 - 0.5 * t2);
      float lum2 = edge2 * swirl2 * uDiskDensity * max(0.35, doppler2 * doppler2) * (1.85 + 0.65 * exp(-t2 * 3.5));
      vec3 col2 = blackbodyRamp((1.44 - 0.84 * pow(t2, 0.62)) * uDiskTemperature * clamp(doppler2, 0.65, 1.35));
      totalRgb += col2 * lum2;
      totalAlpha = clamp(totalAlpha + edge2 * 0.82, 0.0, 0.94);
    }

    // Tidal plasma stream ignites smoothly once the two black holes pull within ~8.5 r_s
    float bridgeBlend = 1.0 - smoothstep(rsTot * 3.8, rsTot * 8.5, uBinarySeparation);
    if (bridgeBlend > 0.01) {
      vec2 seg = uBh2Pos.xz - uBh1Pos.xz;
      float segLenSq = max(0.01, dot(seg, seg));
      float proj = clamp(dot(p.xz - uBh1Pos.xz, seg) / segLenSq, 0.0, 1.0);
      vec2 closest = uBh1Pos.xz + seg * proj;
      float distBridge = length(p.xz - closest);
      float bridgeWidth = max(0.32, (uBh1Horizon + uBh2Horizon) * 0.28);
      float bridgeGlow = exp(-pow(distBridge / bridgeWidth, 2.0)) * sin(proj * PI);
      float clearCore = smoothstep(uBh1Horizon * 1.05, uBh1Horizon * 1.35, r1)
                      * smoothstep(uBh2Horizon * 1.05, uBh2Horizon * 1.35, r2);
      float bridgeMask = bridgeGlow * clearCore * bridgeBlend;
      if (bridgeMask > 0.02) {
        float bridgeIntensity = bridgeMask * uDiskDensity * (0.90 + 0.80 * uGwStrain);
        totalRgb += blackbodyRamp(1.48 * uDiskTemperature) * bridgeIntensity;
        totalAlpha = clamp(totalAlpha + bridgeMask * 0.44, 0.0, 0.92);
      }
    }
  }

  // 3. Expanding Gravitational-Wave Quadrupole Spacetime Wavefront during Merger & Ringdown
  if (uGwRippleRadius > 0.2 && uGwStrain > 0.02) {
    float waveDist = abs(r - uGwRippleRadius);
    float waveWidth = max(0.65, rsTot * 0.45);
    float waveRing = exp(-pow(waveDist / waveWidth, 2.0));
    float phi = atan(p.z, p.x);
    // Quadrupole h_+ cos(2*phi) angular pattern characteristic of gravitational radiation
    float quadPattern = 0.55 + 0.45 * cos(2.0 * phi - uTime * 4.5);
    float waveLum = waveRing * quadPattern * uGwStrain * 1.15;
    vec3 waveCol = vec3(0.42, 0.78, 1.35);
    totalRgb += waveCol * waveLum;
    totalAlpha = clamp(totalAlpha + waveRing * uGwStrain * 0.25, 0.0, 0.94);
  }

  return vec4(totalRgb, totalAlpha);
}

// Evaluates two-body superposed relativistic geodesic acceleration at position p
vec3 evalBinaryAccel(vec3 p, vec3 v, float lensing, float spin) {
  vec3 d1 = p - uBh1Pos;
  float r1 = max(0.05, length(d1));
  vec3 h1 = cross(d1, v);
  float h1Sq = dot(h1, h1);
  float invR1 = 1.0 / r1;
  float invR1_3 = invR1 * invR1 * invR1;
  float invR1_5 = invR1_3 * invR1 * invR1;
  vec3 acc = d1 * (-1.5 * uBh1Rs * lensing * h1Sq * invR1_5);

  if (spin > 0.005) {
    float r1Safe = max(0.2, r1);
    float invR1Safe3 = 1.0 / (r1Safe * r1Safe * r1Safe);
    acc += vec3(-v.z, 0.0, v.x) * (spin * uBh1Rs * uBh1Rs * 0.22 * lensing * invR1Safe3);
  }

  if (uBh2Rs > 0.01) {
    vec3 d2 = p - uBh2Pos;
    float r2 = max(0.05, length(d2));
    vec3 h2 = cross(d2, v);
    float h2Sq = dot(h2, h2);
    float invR2 = 1.0 / r2;
    float invR2_5 = invR2 * invR2 * invR2 * invR2 * invR2;
    acc += d2 * (-1.5 * uBh2Rs * lensing * h2Sq * invR2_5);

    if (spin > 0.005) {
      float r2Safe = max(0.2, r2);
      float invR2Safe3 = 1.0 / (r2Safe * r2Safe * r2Safe);
      acc += vec3(-v.z, 0.0, v.x) * (spin * uBh2Rs * uBh2Rs * 0.22 * lensing * invR2Safe3);
    }
  }

  return acc;
}

void main() {
  vec3 rayDir = normalize(
    uCameraForward +
    vNdc.x * uAspect * uTanHalfFov * uCameraRight +
    vNdc.y * uTanHalfFov * uCameraUp
  );

  float rs = uSchwarzschildRadius;
  float rHorizon = max(uEventHorizonRadius * 0.98, rs * 0.62);
  float rPhoton = 1.5 * rs;
  float rInner = max(uIscoRadius * 0.65, rs * (1.48 - 0.32 * uSpin));
  float rOuter = max(rInner + rs * 1.6, uDiskOuterRadius);

  vec3 pos = uCameraPos;
  vec3 vel = rayDir;

  // Conserved specific angular momentum h = r x v (used in single-BH fast path)
  vec3 hVec = cross(pos, vel);
  float h2 = dot(hVec, hVec);

  bool isBinary = uBinaryActive > 0.5;
  float maxBhExtent = max(
    length(uBh1Pos) + uBh1Horizon * 4.8,
    length(uBh2Pos) + uBh2Horizon * 4.8
  );
  float activeRadius = isBinary
    ? max(rOuter * 1.55, max(maxBhExtent + rs * 6.0, uGwRippleRadius + rs * 3.5))
    : max(rOuter * 1.45, rs * 9.5);

  // Analytical vacuum fast-forward: jump straight to the gravitational active sphere
  float camDist = length(pos);
  if (camDist > activeRadius) {
    float bDot = dot(pos, vel);
    float cTerm = camDist * camDist - activeRadius * activeRadius;
    float disc = bDot * bDot - cTerm;
    if (disc > 0.0) {
      float tEnter = -bDot - sqrt(disc);
      if (tEnter > 0.0) {
        pos += vel * tEnter;
      }
    } else {
      vec3 skyCol = sampleSky(vel);
      gl_FragColor = vec4(skyCol, 1.0);
      return;
    }
  }

  vec3 accumLight = vec3(0.0);
  float transmittance = 1.0;
  bool captured = false;
  float minRadius = length(pos);
  float minRelPhotonDist = 100.0;

  int maxStepsInt = int(uMaxSteps);
  float escapeDist = activeRadius * 1.35;

  if (!isBinary) {
    for (int i = 0; i < 96; i++) {
      if (i >= maxStepsInt) break;

      float r2 = dot(pos, pos);
      float r = sqrt(r2);
      minRadius = min(minRadius, r);

      if (r <= rHorizon) {
        captured = true;
        break;
      }

      if (i > 4 && r > escapeDist && dot(pos, vel) > 0.0) {
        break;
      }

      // Adaptive affine step size
      float distToHorizon = max(0.05 * rs, r - rHorizon);
      float dt = clamp(distToHorizon * 0.165, 0.055 * rs, 0.85 * rs);

      // Exact GR Schwarzschild null geodesic acceleration: a = -1.5 * rs * L * (h^2 / r^5) * r
      float invR = 1.0 / max(r, 0.001);
      float invR3 = invR * invR * invR;
      float invR5 = invR3 * invR * invR;
      vec3 acc = pos * (-1.5 * rs * uLensingStrength * h2 * invR5);

      // Kerr spin frame-dragging perturbation around +Y spin axis
      if (uSpin > 0.005) {
        float spinFactor = uSpin * rs * rs * 0.28 * uLensingStrength * invR3;
        acc += vec3(-vel.z, 0.0, vel.x) * spinFactor;
      }

      vec3 prevPos = pos;
      // Symplectic midpoint / leapfrog update
      vec3 midVel = vel + acc * (0.5 * dt);
      pos += midVel * dt;

      float rNext = length(pos);
      float invRNext = 1.0 / max(rNext, 0.001);
      float invRNext5 = invRNext * invRNext * invRNext * invRNext * invRNext;
      vec3 accNext = pos * (-1.5 * rs * uLensingStrength * h2 * invRNext5);
      vel = midVel + accNext * (0.5 * dt);

      // Exact equatorial plane crossing evaluation for razor-sharp & fast volumetric disk
      if (uShowDisk > 0.5 && transmittance > 0.03 && prevPos.y * pos.y <= 0.0) {
        float denom = max(1e-5, abs(prevPos.y) + abs(pos.y));
        float frac = abs(prevPos.y) / denom;
        vec3 crossPos = mix(prevPos, pos, frac);
        vec4 diskSample = sampleAccretionDisk(crossPos, vel, rs, rInner, rOuter);
        if (diskSample.a > 0.001) {
          accumLight += transmittance * diskSample.rgb * 0.92;
          transmittance *= (1.0 - diskSample.a * 0.72);
        }
      }
    }

    // Crisp n >= 1 photon-ring grazing corona hugging r_ph = 1.5 * r_s
    if (uShowDisk > 0.5) {
      float targetR = rPhoton * (1.0 - 0.07 * uSpin);
      float photonRingDist = abs(minRadius - targetR);
      float ringBand = exp(-pow(photonRingDist / (rs * 0.09), 2.0));
      float ringScale = captured ? 0.34 : 0.62;
      vec3 ringColor = blackbodyRamp(1.42 * uDiskTemperature);
      accumLight += transmittance * ringColor * ringBand * ringScale * uDiskDensity * 0.72;
    }
  } else {
    // Binary Black Hole Merger Ray-Marching Path
    float h1EffBase = max(0.15, uBh1Horizon * 0.96);
    float h2Eff = max(0.0, uBh2Horizon * 0.96);
    float minR1 = 1000.0;
    float minR2 = 1000.0;

    for (int i = 0; i < 96; i++) {
      if (i >= maxStepsInt) break;

      float r = length(pos);
      vec3 d1 = pos - uBh1Pos;
      float r1 = length(d1);
      minR1 = min(minR1, r1);

      // Quadrupole QNM ringdown wobble on merged remnant horizon
      float qnmScale = 1.0;
      if (abs(uRingdownOsc) > 0.005 && h2Eff < 0.05) {
        vec3 n1 = d1 / max(0.001, r1);
        float quad = 2.0 * n1.x * n1.x - 1.0;
        qnmScale = 1.0 + uRingdownOsc * 0.085 * quad;
      }
      float h1Eff = h1EffBase * qnmScale;

      float pot = pow(h1Eff / max(0.01, r1), 3.0);
      float distToHorizon = max(0.04 * rs, r1 - h1Eff);

      if (h2Eff > 0.03) {
        float r2 = length(pos - uBh2Pos);
        minR2 = min(minR2, r2);
        pot += pow(h2Eff / max(0.01, r2), 3.0);
        distToHorizon = min(distToHorizon, max(0.04 * rs, r2 - h2Eff));
      }

      if (pot >= 1.0) {
        captured = true;
        break;
      }

      if (i > 4 && r > escapeDist && dot(pos, vel) > 0.0) {
        break;
      }

      float maxDt = clamp(distToHorizon * 0.28, 0.88 * rs, 4.2 * rs);
      float dt = clamp(distToHorizon * 0.20, 0.045 * rs, maxDt);

      vec3 acc = evalBinaryAccel(pos, vel, uLensingStrength, uSpin);
      vec3 prevPos = pos;
      vec3 midVel = vel + acc * (0.5 * dt);
      pos += midVel * dt;
      vec3 accNext = evalBinaryAccel(pos, midVel, uLensingStrength, uSpin);
      vel = normalize(midVel + accNext * (0.5 * dt));

      // Smooth gravitational-wave quadrupole strain ripple without hard threshold discontinuities
      if (uGwRippleRadius > 0.4 && uGwStrain > 0.03) {
        float waveDelta = r - uGwRippleRadius;
        float env = exp(-(waveDelta * waveDelta) / (rs * rs * 0.22)) * uGwStrain;
        if (env > 0.005) {
          vec3 radialDir = pos / max(0.01, r);
          float qWave = cos(2.0 * atan(pos.z, pos.x) - uTime * 4.5);
          vel = normalize(vel + vec3(-radialDir.z, radialDir.y * 0.45, radialDir.x) * (env * qWave * 0.025));
        }
      }

      if (uShowDisk > 0.5 && transmittance > 0.03 && prevPos.y * pos.y <= 0.0) {
        float denom = max(1e-5, abs(prevPos.y) + abs(pos.y));
        float frac = abs(prevPos.y) / denom;
        vec3 crossPos = mix(prevPos, pos, frac);
        vec4 diskSample = sampleBinaryAccretionDisk(crossPos, vel, rs, rOuter);
        if (diskSample.a > 0.001) {
          accumLight += transmittance * diskSample.rgb * 0.92;
          transmittance *= (1.0 - diskSample.a * 0.72);
        }
      }
    }

    // Crisp twin photon-ring coronas evaluated from closest approach (zero haze inside shadows!)
    if (uShowDisk > 0.5 && !captured) {
      float relPh1 = abs(minR1 - 1.48 * uBh1Rs) / max(0.18, uBh1Rs);
      float relPh2 = (h2Eff > 0.03)
        ? (abs(minR2 - 1.48 * uBh2Rs) / max(0.18, uBh2Rs))
        : 100.0;
      minRelPhotonDist = min(relPh1, relPh2);
      float ringBand = exp(-pow(minRelPhotonDist / 0.11, 2.0));
      vec3 ringColor = blackbodyRamp((1.42 + 0.15 * uGwStrain) * uDiskTemperature);
      accumLight += transmittance * ringColor * ringBand * 0.68 * uDiskDensity * 0.72;
    }
  }

  // Background gravitationally lensed sky for escaped rays
  if (!captured) {
    vec3 skyCol = sampleSky(vel);
    accumLight += transmittance * skyCol;
  }

  // Smooth HDR rolloff before Three.js ACES tone mapping
  vec3 finalColor = accumLight / (1.0 + accumLight * 0.30);

  gl_FragColor = vec4(finalColor, 1.0);
}
`;

export function createBlackHoleShaderMaterial(isSoftwareGl: boolean): THREE.ShaderMaterial {
  const uniforms: BlackHoleUniforms = {
    uTime: { value: 0 },
    uCameraPos: { value: new THREE.Vector3(0, 3.1, 17.5) },
    uCameraRight: { value: new THREE.Vector3(1, 0, 0) },
    uCameraUp: { value: new THREE.Vector3(0, 1, 0) },
    uCameraForward: { value: new THREE.Vector3(0, 0, -1) },
    uTanHalfFov: { value: Math.tan(THREE.MathUtils.degToRad(50) * 0.5) },
    uAspect: { value: 16 / 9 },
    uSchwarzschildRadius: { value: 2.0 },
    uEventHorizonRadius: { value: 1.76 },
    uIscoRadius: { value: 3.6 },
    uDiskOuterRadius: { value: 12.4 },
    uSpin: { value: 0.65 },
    uLensingStrength: { value: 1.0 },
    uDiskDensity: { value: 1.15 },
    uDiskTemperature: { value: 1.0 },
    uDopplerStrength: { value: 1.0 },
    uShowDisk: { value: 1.0 },
    uShowStarfield: { value: 1.0 },
    uShowCelestialGrid: { value: 0.0 },
    uMaxSteps: { value: isSoftwareGl ? 46 : 88 },
    uBinaryActive: { value: 0.0 },
    uBh1Pos: { value: new THREE.Vector3(-2.0, 0, 0) },
    uBh1Rs: { value: 1.0 },
    uBh1Horizon: { value: 0.9 },
    uBh2Pos: { value: new THREE.Vector3(2.0, 0, 0) },
    uBh2Rs: { value: 1.0 },
    uBh2Horizon: { value: 0.9 },
    uBinarySeparation: { value: 4.0 },
    uGwRippleRadius: { value: 0.0 },
    uGwStrain: { value: 0.0 },
    uRingdownOsc: { value: 0.0 },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,
    toneMapped: true,
  });
}

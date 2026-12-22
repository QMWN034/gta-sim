import * as THREE from 'three';
import type { TimeOfDay } from '@/components/SimControlsHud';

export interface SkyAtmosphereRig {
  dome: THREE.Mesh;
  applyTimeOfDay: (
    time: TimeOfDay,
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    sun: THREE.DirectionalLight,
    hemi: THREE.HemisphereLight,
    rim: THREE.DirectionalLight
  ) => void;
  updateCenter: (x: number, z: number, elapsed: number) => void;
  dispose: () => void;
}

interface AtmospherePreset {
  zenith: string;
  mid: string;
  horizon: string;
  fog: string;
  fogDensity: number;
  sunDir: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  sunGlowColor: string;
  sunDiscStrength: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  exposure: number;
  stars: number;
}

const PRESETS: Record<TimeOfDay, AtmospherePreset> = {
  day: {
    zenith: '#2563a8',
    mid: '#6ba8db',
    horizon: '#d8e8f5',
    fog: '#c9dceb',
    fogDensity: 0.00052,
    sunDir: [0.48, 0.72, -0.5],
    sunColor: '#fff6e5',
    sunIntensity: 2.15,
    sunGlowColor: '#ffe9b8',
    sunDiscStrength: 0.65,
    hemiSky: '#a8d1f7',
    hemiGround: '#4b5563',
    hemiIntensity: 1.05,
    rimColor: '#93c5fd',
    rimIntensity: 0.45,
    exposure: 1.05,
    stars: 0,
  },
  sunset: {
    zenith: '#1e2849',
    mid: '#6f4c69',
    horizon: '#e89566',
    fog: '#b87660',
    fogDensity: 0.00062,
    sunDir: [-0.82, 0.19, 0.54],
    sunColor: '#ffb578',
    sunIntensity: 1.85,
    sunGlowColor: '#ffcf96',
    sunDiscStrength: 1.15,
    hemiSky: '#d9907d',
    hemiGround: '#2e3342',
    hemiIntensity: 0.85,
    rimColor: '#7aa2d8',
    rimIntensity: 0.55,
    exposure: 1.08,
    stars: 0.15,
  },
  night: {
    zenith: '#050914',
    mid: '#0d172e',
    horizon: '#20304f',
    fog: '#121c33',
    fogDensity: 0.00072,
    sunDir: [-0.4, 0.55, -0.7],
    sunColor: '#9ec5fe',
    sunIntensity: 0.58,
    sunGlowColor: '#dceafe',
    sunDiscStrength: 0.38,
    hemiSky: '#3b4e7a',
    hemiGround: '#1a1e29',
    hemiIntensity: 0.62,
    rimColor: '#f5b971',
    rimIntensity: 0.32,
    exposure: 1.16,
    stars: 1.0,
  },
};

const VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunGlow;
  uniform float uSunStrength;
  uniform float uStars;
  uniform float uTime;
  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -0.15, 1.0);

    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, max(h, 0.0)));
    col = mix(col, uZenith, smoothstep(0.24, 0.88, max(h, 0.0)));

    // Below horizon blends softly into fog color
    if (h < 0.0) {
      col = mix(uHorizon, uHorizon * 0.72, clamp(-h * 4.0, 0.0, 1.0));
    }

    // Subtle procedural cirrus haze bands
    if (h > 0.02) {
      vec2 cloudUv = dir.xz / (h + 0.22);
      float band = sin(cloudUv.x * 2.1 + uTime * 0.018) * cos(cloudUv.y * 1.4 - uTime * 0.012);
      float wispy = smoothstep(0.25, 0.85, band * 0.5 + 0.5) * (1.0 - smoothstep(0.45, 0.9, h));
      col = mix(col, mix(uHorizon, uSunGlow, 0.35), wispy * 0.14);
    }

    // Sun / moon glow + crisp disc
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float halo = pow(sunDot, 7.0) * 0.42 * uSunStrength;
    float tightGlow = pow(sunDot, 72.0) * 0.75 * uSunStrength;
    float disc = smoothstep(0.9982, 0.9994, sunDot) * 1.6 * uSunStrength;
    col += uSunGlow * (halo + tightGlow + disc);

    // Night stars
    if (uStars > 0.01 && h > 0.08) {
      vec2 cell = floor(dir.xz / (h + 0.35) * 160.0);
      float rnd = hash(cell);
      if (rnd > 0.994) {
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + rnd * 90.0);
        col += vec3(0.86, 0.92, 1.0) * twinkle * uStars * smoothstep(0.08, 0.4, h);
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createSkyAtmosphere(initial: TimeOfDay = 'sunset'): SkyAtmosphereRig {
  const p = PRESETS[initial];
  const uniforms = {
    uZenith: { value: new THREE.Color(p.zenith) },
    uMid: { value: new THREE.Color(p.mid) },
    uHorizon: { value: new THREE.Color(p.horizon) },
    uSunDir: { value: new THREE.Vector3(...p.sunDir).normalize() },
    uSunGlow: { value: new THREE.Color(p.sunGlowColor) },
    uSunStrength: { value: p.sunDiscStrength },
    uStars: { value: p.stars },
    uTime: { value: 0 },
  };

  const geo = new THREE.SphereGeometry(2200, 32, 20);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const dome = new THREE.Mesh(geo, mat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;

  let activePreset = initial;

  const applyTimeOfDay = (
    time: TimeOfDay,
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    sun: THREE.DirectionalLight,
    hemi: THREE.HemisphereLight,
    rim: THREE.DirectionalLight
  ) => {
    activePreset = time;
    const pr = PRESETS[time];
    uniforms.uZenith.value.set(pr.zenith);
    uniforms.uMid.value.set(pr.mid);
    uniforms.uHorizon.value.set(pr.horizon);
    uniforms.uSunDir.value.set(...pr.sunDir).normalize();
    uniforms.uSunGlow.value.set(pr.sunGlowColor);
    uniforms.uSunStrength.value = pr.sunDiscStrength;
    uniforms.uStars.value = pr.stars;

    scene.background = new THREE.Color(pr.fog);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.set(pr.fog);
      scene.fog.density = pr.fogDensity;
    }
    sun.color.set(pr.sunColor);
    sun.intensity = pr.sunIntensity;
    hemi.color.set(pr.hemiSky);
    hemi.groundColor.set(pr.hemiGround);
    hemi.intensity = pr.hemiIntensity;
    rim.color.set(pr.rimColor);
    rim.intensity = pr.rimIntensity;
    renderer.toneMappingExposure = pr.exposure;
  };

  const updateCenter = (x: number, z: number, elapsed: number) => {
    dome.position.set(x, -40, z);
    uniforms.uTime.value = elapsed;
    void activePreset;
  };

  const dispose = () => {
    geo.dispose();
    mat.dispose();
  };

  return { dome, applyTimeOfDay, updateCenter, dispose };
}

export function getSunDirection(time: TimeOfDay): THREE.Vector3 {
  const pr = PRESETS[time];
  return new THREE.Vector3(...pr.sunDir).normalize();
}

import * as THREE from '../vendor/three.module.min.js';

// Same visual footprint as the original river. The promenade (z < 22), pier,
// collision, boat transforms and fish/ring simulation remain owned by world/extras.
export const RIVER_V3 = Object.freeze({
  x: 30, y: -0.55, z: 50, width: 280, length: 56, shoreZ: 22, waveHeight: 0.035,
});

// Wave speeds are multiples of 0.05 radians/s, making this wrap phase-continuous.
const WAVE_PERIOD = Math.PI * 40;

const PALETTES = Object.freeze({
  morning: {
    deep: 0x245d65, shore: 0x708b79, zenith: 0x82bbdf, horizon: 0xd5dcd0,
    light: 0xffefcf, dir: [0.28, 0.24, -0.93], glint: 0.52,
  },
  evening: {
    deep: 0x334456, shore: 0x69716b, zenith: 0x7e85a8, horizon: 0xe2a879,
    light: 0xffbb79, dir: [0.35, 0.11, -0.93], glint: 0.75,
  },
  night: {
    deep: 0x162d3f, shore: 0x30474c, zenith: 0x233958, horizon: 0x455975,
    light: 0xb7d0ff, dir: [0.22, 0.36, -0.90], glint: 0.34,
  },
});

const vertexShader = `
  #include <fog_pars_vertex>
  uniform float uTime;
  uniform float uWaveHeight;
  varying vec3 vRiverWorld;

  void main() {
    vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
    float phase1 = dot(p.xz, vec2(0.43, 0.75)) + uTime * 1.1;
    float phase2 = dot(p.xz, vec2(-0.29, 1.34)) + uTime * 1.55;
    p.y += uWaveHeight * (sin(phase1) * 0.63 + sin(phase2) * 0.37);
    vRiverWorld = p;
    vec4 mvPosition = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fragmentShader = `
  #include <fog_pars_fragment>
  uniform float uTime;
  uniform float uShoreZ;
  uniform vec3 uDeep;
  uniform vec3 uShore;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uLightColor;
  uniform vec3 uLightDir;
  uniform float uGlint;
  varying vec3 vRiverWorld;

  void main() {
    vec2 p = vRiverWorld.xz;
    vec3 toEye = cameraPosition - vRiverWorld;
    float distanceToEye = max(length(toEye), 0.001);
    vec3 V = toEye / distanceToEye;

    // Directional wave slopes instead of an animated texture or planar render.
    // Ripples elongate along the current; distance fade keeps them from shimmering
    // into aliasing as the camera leaves the waterfront.
    vec2 longWave = vec2(0.43, 0.75);
    vec2 crossWave = vec2(-0.29, 1.34);
    vec2 rippleA = vec2(0.87, 4.6);
    vec2 rippleB = vec2(-1.72, 7.1);
    float a = cos(dot(p, longWave) + uTime * 1.1);
    float b = cos(dot(p, crossWave) + uTime * 1.55);
    float c = cos(dot(p, rippleA) + uTime * 2.0 + 0.4 * a);
    float d = cos(dot(p, rippleB) + uTime * 2.7 + 0.5 * b);
    float rippleFade = 1.0 - smoothstep(22.0, 74.0, distanceToEye);
    vec2 slope = longWave * a * 0.054 + crossWave * b * 0.035;
    slope += rippleFade * (rippleA * c * 0.025 + rippleB * d * 0.009);
    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

    float facing = max(dot(N, V), 0.0);
    float oneMinus = 1.0 - facing;
    float square = oneMinus * oneMinus;
    // Schlick's approximation (~2% reflectance when viewed from above).
    float fresnel = 0.02 + 0.98 * square * square * oneMinus;
    vec3 R = reflect(-V, N);
    float skyHeight = smoothstep(0.0, 0.7, max(R.y, 0.0));
    vec3 sky = mix(uHorizon, uZenith, skyHeight);
    float shallowness = 1.0 - smoothstep(0.35, 13.0, p.y - uShoreZ);
    vec3 waterBody = mix(uDeep, uShore, shallowness);
    waterBody *= 0.94 + 0.045 * a + 0.030 * b + rippleFade * 0.035 * c;
    vec3 color = mix(waterBody, sky, 0.14 + fresnel * 0.74);

    vec3 H = normalize(V + uLightDir + vec3(0.0, 0.001, 0.0));
    float nh = max(dot(N, H), 0.0);
    float sunGlint = pow(nh, 70.0) * (0.48 + 0.52 * rippleFade);
    float broadSheen = pow(nh, 12.0) * 0.09;
    color += uLightColor * uGlint * (sunGlint + broadSheen);
    // Thin light seam at the actual waterline (not an opaque painted stripe).
    float shoreSeam = 1.0 - smoothstep(0.15, 1.65, p.y - uShoreZ);
    color += uHorizon * shoreSeam * (0.025 + 0.025 * a) * rippleFade;

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

/**
 * Mount once after world creation; remove the old surface at its source. The
 * result deliberately has no collision, no scene render pass and no per-frame
 * geometry mutation. Keep the original additive lantern/bridge reflections.
 *
 * update(elapsedSeconds) consumes main.js's existing absolute elapsed time.
 */
export function buildRiverV3(scene) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uShoreZ: { value: RIVER_V3.shoreZ },
    uWaveHeight: { value: RIVER_V3.waveHeight },
    uDeep: { value: new THREE.Color() }, uShore: { value: new THREE.Color() },
    uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
    uLightColor: { value: new THREE.Color() }, uLightDir: { value: new THREE.Vector3() },
    uGlint: { value: 0 },
  }]);
  const geometry = new THREE.PlaneGeometry(RIVER_V3.width, RIVER_V3.length, 40, 14);
  geometry.rotateX(-Math.PI / 2);
  geometry.computeBoundingBox();
  geometry.boundingBox.min.y = -RIVER_V3.waveHeight;
  geometry.boundingBox.max.y = RIVER_V3.waveHeight;
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += RIVER_V3.waveHeight;

  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, fog: true, transparent: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Mae Klong River V3';
  mesh.position.set(RIVER_V3.x, RIVER_V3.y, RIVER_V3.z);
  scene.add(mesh);

  function setTimeOfDay(mode) {
    const p = Object.hasOwn(PALETTES, mode) ? PALETTES[mode] : PALETTES.morning;
    uniforms.uDeep.value.setHex(p.deep);
    uniforms.uShore.value.setHex(p.shore);
    uniforms.uZenith.value.setHex(p.zenith);
    uniforms.uHorizon.value.setHex(p.horizon);
    uniforms.uLightColor.value.setHex(p.light);
    uniforms.uLightDir.value.set(...p.dir).normalize();
    uniforms.uGlint.value = p.glint;
  }

  setTimeOfDay('morning');
  return {
    mesh,
    setTimeOfDay,
    update(elapsedSeconds) {
      if (Number.isFinite(elapsedSeconds)) uniforms.uTime.value = elapsedSeconds % WAVE_PERIOD;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

import * as THREE from '../vendor/three.module.min.js';

const UP = new THREE.Vector3(0, 1, 0);
const KEY_DISTANCE = 82;
const SHADOW_HALF_SPAN = 44;

// Keep the scene's own palette and light intensities. Match the key's azimuth to
// the visible sun/moon, with a minimum elevation so low sunset silhouettes do
// not disappear from the single shadow camera when tall buildings occlude it.
const MIN_LIGHT_ELEVATION = {
  morning: Math.sin(31 * Math.PI / 180),
  evening: Math.sin(21 * Math.PI / 180),
  night: Math.sin(29 * Math.PI / 180),
};

/**
 * Controls an existing directional key light; does not add any lights.
 * Set after the scene's time preset, then call follow on each world update.
 * The orthographic shadow grid is locked in light-space, rather than jogging
 * with every fractional player step across the corridor.
 */
export function buildLightingV3(sunLight, { mapSize = 2048 } = {}) {
  const shadow = sunLight.shadow;
  const camera = shadow.camera;
  const configuredMapSize = mapSize === 1024 ? 1024 : 2048;
  const texel = (2 * SHADOW_HALF_SPAN) / configuredMapSize;

  sunLight.castShadow = true;
  shadow.mapSize.set(configuredMapSize, configuredMapSize);
  shadow.bias = -0.0004;
  shadow.normalBias = 0.035;
  shadow.radius = 2.5;
  camera.near = 4;
  camera.far = 175;
  camera.left = camera.bottom = -SHADOW_HALF_SPAN;
  camera.right = camera.top = SHADOW_HALF_SPAN;
  camera.updateProjectionMatrix();

  const dir = new THREE.Vector3();
  const cameraRight = new THREE.Vector3();
  const cameraUp = new THREE.Vector3();
  const playerFocus = new THREE.Vector3();
  let lastX = 0;
  let lastZ = 0;

  function follow(playerX, playerZ) {
    if (!Number.isFinite(playerX) || !Number.isFinite(playerZ)) return;
    lastX = playerX;
    lastZ = playerZ;
    playerFocus.set(playerX, 0, playerZ);
    const rightProjection = playerFocus.dot(cameraRight);
    const upProjection = playerFocus.dot(cameraUp);
    sunLight.target.position.copy(playerFocus)
      .addScaledVector(cameraRight, Math.round(rightProjection / texel) * texel - rightProjection)
      .addScaledVector(cameraUp, Math.round(upProjection / texel) * texel - upProjection);
    sunLight.position.copy(sunLight.target.position).addScaledVector(dir, KEY_DISTANCE);
    sunLight.target.updateMatrixWorld();
  }

  function setSkyDirection(mode, direction) {
    const [x, y, z] = direction;
    if (![x, y, z].every(Number.isFinite)) return;
    const horizontal = Math.hypot(x, z);
    if (horizontal < 1e-5) return;
    const safeVertical = Math.min(0.90, Math.max(
      MIN_LIGHT_ELEVATION[mode] ?? MIN_LIGHT_ELEVATION.morning,
      y / Math.hypot(x, y, z),
    ));
    const horizontalScale = Math.sqrt(1 - safeVertical * safeVertical) / horizontal;
    dir.set(x * horizontalScale, safeVertical, z * horizontalScale);
    cameraRight.crossVectors(UP, dir).normalize();
    cameraUp.crossVectors(dir, cameraRight).normalize();
    follow(lastX, lastZ);
  }

  setSkyDirection('morning', [0.28, 0.24, -0.93]);
  return { follow, setSkyDirection };
}

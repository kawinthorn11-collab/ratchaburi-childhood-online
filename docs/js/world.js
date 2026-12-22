import * as THREE from '../vendor/three.module.min.js';
import { buildCityUpgrade } from './city-upgrade.js';
import { buildNeighborhoodV3, NEIGHBORHOOD_RESERVATIONS, NEIGHBORHOOD_PORTALS } from './neighborhood-v3.js';
import { buildRiverV3 } from './river-v3.js';
import { buildLightingV3 } from './lighting-v3.js';

function makeCanvasTexture(size, painter, repeatX = 1, repeatY = 1, widthOverride = null) {
  const canvas = document.createElement('canvas');
  canvas.width = widthOverride || size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  painter(ctx, canvas.width, canvas.height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBumpTexture(size, painter, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  painter(ctx, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function makeSignTexture(title, subtitle = '', bg = '#1e5b8c', fg = '#ffffff') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 140);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 44px Sarabun, Tahoma, sans-serif';
  ctx.fillText(title, 256, subtitle ? 64 : 82, 460);
  if (subtitle) {
    ctx.font = 'bold 26px Sarabun, Tahoma, sans-serif';
    ctx.fillStyle = '#ffeaa7';
    ctx.fillText(subtitle, 256, 118, 460);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Atmospheric Procedural Sky Dome (Rich zenith-to-warm-horizon gradient + Sun halo + drifting cirrus clouds)
function createAtmosphericSkyDome() {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.28, 0.24, -0.93).normalize() },
    uHorizon: { value: new THREE.Color(0xfcebd0) },
    uLower: { value: new THREE.Color(0xaddbf7) },
    uMid: { value: new THREE.Color(0x59abeb) },
    uZenith: { value: new THREE.Color(0x2970c7) },
    uSunColor: { value: new THREE.Color(0xfff0cc) },
    uCloudLit: { value: new THREE.Color(0xfffdf5) },
    uCloudShadow: { value: new THREE.Color(0xb3cce6) },
    uStarStrength: { value: 0.0 },
  };

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vWorldDir;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uHorizon;
      uniform vec3 uLower;
      uniform vec3 uMid;
      uniform vec3 uZenith;
      uniform vec3 uSunColor;
      uniform vec3 uCloudLit;
      uniform vec3 uCloudShadow;
      uniform float uStarStrength;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);

        vec3 col = mix(uHorizon, uLower, smoothstep(0.0, 0.16, h));
        col = mix(col, uMid, smoothstep(0.14, 0.46, h));
        col = mix(col, uZenith, smoothstep(0.42, 0.92, h));

        // Sun / Moon glow & disc
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunDot, 7.0) * 0.34;
        col += uSunColor * pow(sunDot, 64.0) * 0.62;
        col += mix(uSunColor, vec3(1.0), 0.55) * smoothstep(0.9975, 0.9992, sunDot) * 1.1;

        // Twinkling night starfield when uStarStrength > 0
        if (uStarStrength > 0.01 && d.y > 0.06) {
          vec2 starUv = d.xz / (d.y + 0.12) * 34.0;
          vec2 cell = floor(starUv);
          vec2 local = fract(starUv) - 0.5;
          float rnd = hash(cell);
          if (rnd > 0.965) {
            float dist = length(local);
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + rnd * 90.0);
            float star = smoothstep(0.22, 0.02, dist) * twinkle * smoothstep(0.06, 0.28, d.y);
            col += vec3(0.95, 0.97, 1.0) * star * uStarStrength * 1.25;
          }
        }

        // Layered cumulus + high wispy cirrus clouds
        if (d.y > 0.012) {
          vec2 uv = d.xz / (d.y + 0.26);
          float c1 = fbm(uv * 0.85 + vec2(uTime * 0.012, uTime * 0.005));
          float c2 = fbm(uv * 2.2 - vec2(uTime * 0.009, -uTime * 0.004));
          float cumulus = smoothstep(0.41, 0.69, c1 * 0.72 + c2 * 0.36);
          float cirrus = smoothstep(0.50, 0.78, fbm(vec2(uv.x * 0.65, uv.y * 2.4) + vec2(uTime * 0.018, 0.0)));
          float horizonFade = smoothstep(0.012, 0.11, d.y);

          col = mix(col, mix(uCloudLit, vec3(1.0), 0.15), cirrus * horizonFade * (0.34 - uStarStrength * 0.16));

          vec3 cloudLit = mix(uCloudLit, uSunColor, pow(sunDot, 2.0) * 0.55);
          float litFactor = smoothstep(0.36, 0.74, c2 * 0.85 + pow(sunDot, 3.0) * 0.35);
          vec3 cloudCol = mix(uCloudShadow, cloudLit, litFactor);
          col = mix(col, cloudCol, cumulus * horizonFade * (0.90 - uStarStrength * 0.35));
        }

        // Subtle mist right at horizon
        col = mix(col, uHorizon, (1.0 - smoothstep(0.0, 0.07, h)) * 0.45);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(310, 28, 20), skyMat);
  return { mesh, uniforms };
}

export const MEMORY_ITEMS_DEF = [
  {
    id: 'marbles',
    name: 'ลูกแก้วสีรุ้ง',
    place: 'ลานหอนาฬิการาชบุรี (0 ม.)',
    desc: 'ลูกแก้วลายริ้วสีฟ้า-ทอง ยอดฮิตหลังเลิกเรียน ไว้ดีดลงหลุมกับเพื่อน',
    pos: [-6.5, 0.9, 6.2],
    color: 0x4bc8f0,
  },
  {
    id: 'rubberband',
    name: 'หนังยางเป่ากบ / โดดยาง',
    place: 'หน้าตึกแถวตลาดโคยกี๊ (35 ม.)',
    desc: 'หนังยางวงร้อยยาวไว้โดดยางหน้าโรงเรียน หรือเป่ากบกินกอง',
    pos: [7.1, 0.9, -35],
    color: 0xf6c344,
  },
  {
    id: 'icepop',
    name: 'ไอติมหลอด & น้ำแข็งไส',
    place: 'เขื่อนรัฐประชาพัฒนา ริมแม่กลอง',
    desc: 'หวานเย็นสีแดง-เขียว ราดนมข้นฉ่ำ ๆ กินรับลมเย็นริมแม่น้ำ',
    pos: [-5.5, 0.9, 16.5],
    color: 0xf77fb0,
  },
  {
    id: 'gachapon',
    name: 'ไข่หมุนร้านโชห่วย',
    place: 'ตลาดสนามหญ้า · ถ.อัมรินทร์ (240 ม.)',
    desc: 'ตู้หยอดเหรียญ 5–10 บาท ไข่พลาสติกแดง-น้ำเงิน ลุ้นของเล่นจิ๋ว',
    pos: [-11.5, 0.9, -238],
    color: 0xef6358,
  },
  {
    id: 'squishy',
    name: 'สกุชชี่ขนมปังสโลว์',
    place: 'ย่านถนนศรีสุริยวงศ์ (560 ม.)',
    desc: 'ของเล่นบีบคลายเครียดกลิ่นหอมเนย ฮิตสุดช่วงปี 2014–2018',
    pos: [10.2, 0.9, -560],
    color: 0xf8ad64,
  },
  {
    id: 'eraser',
    name: 'ยางลบซิ่ง & การ์ดสะสม',
    place: 'ลานหน้าโรบินสัน ราชบุรี (1,170 ม.)',
    desc: 'ยางลบติดลูกแม็กซ์ไว้ดีดแข่งบนโต๊ะเรียน คู่กับการ์ดแวนการ์ด',
    pos: [6.0, 0.9, -1168],
    color: 0x74c668,
  },
  {
    id: 'dragon_jar_mini',
    name: 'โอ่งมังกรจิ๋ว & ขนมไทยริมน้ำ',
    place: 'ตลาดเก่าโคยกี๊ ริมน้ำแม่กลอง',
    desc: 'ของฝากคู่เมืองราชบุรีและขนมไทยถาดทองเหลืองที่ขายคู่ริมน้ำแม่กลองมานานหลายสิบปี',
    pos: [56.0, 0.9, 10.5],
    color: 0xd97a3a,
  },
];

export const QUESTS_DEF = [
  {
    id: 'q_snamya',
    title: 'ปั่นรับลมสู่ตลาดสนามหญ้า',
    desc: 'รับเควสแล้วเดินหรือปั่นจักรยานตามถนนศรีสุริยวงศ์ไปยังจุดเช็กอิน ตลาดสนามหญ้า (240 ม.)',
    type: 'reach',
    target: { x: -8, z: -240, radius: 14, label: 'ตลาดสนามหญ้า (240 ม.)' },
  },
  {
    id: 'q_robinson',
    title: 'ตะลุย 1:1 ถึงโรบินสัน ราชบุรี!',
    desc: 'เดินทางหรือนั่งซ้อนท้ายเพื่อนตามเส้นทางจริง 1.2 กม. ไปเช็กอินหน้า โรบินสัน ราชบุรี',
    type: 'reach',
    target: { x: 0, z: -1172, radius: 18, label: 'ลานหน้าโรบินสัน ราชบุรี (1,200 ม.)' },
  },
  {
    id: 'q_koikee',
    title: 'เดินเที่ยวตลาดริมน้ำโคยกี๊',
    desc: 'เดินลอดซุ้มประตูแดงฝั่งตะวันออกของหอนาฬิกา ชมตลาดเก่าโคยกี๊และร้านของขายโบราณริมแม่น้ำแม่กลอง',
    type: 'reach',
    target: { x: 56, z: 10.5, radius: 14, label: 'ตลาดเก่าโคยกี๊ ริมน้ำแม่กลอง' },
  },
  {
    id: 'q_memories',
    title: 'ตามหาของเล่นความทรงจำ (3 ชิ้น)',
    desc: 'เก็บของเล่นวัยเด็กยุค 2010–2020 ที่กระจายอยู่ตามเมืองราชบุรีให้ได้อย่างน้อย 3 ชิ้น',
    type: 'collect',
    goalCount: 3,
  },
];

export function buildRatchaburiWorld(scene, sunLight) {
  const colliders = [];
  const chunks = [];
  const marketStalls = [];
  const diningTables = [];
  const nightLights = [];
  const lightPos = new THREE.Vector3();
  let lastLightX = Infinity, lastLightZ = Infinity;
  let refreshLights = true;
  const animated = {
    waterReflections: [],
    porchHalos: [],
    fireflies: null,
    steamPuffs: [],
    clouds: [],
    boats: [],
    vendors: [],
    fountainDrops: [],
    clockHands: [],
    collectibles: [],
    beacons: {},
  };

  // Rich sunlit atmospheric Sky Dome + warm horizon haze fog
  const skyDome = createAtmosphericSkyDome();
  scene.add(skyDome.mesh);
  scene.fog = new THREE.Fog(0xe4edf2, 105, 305);

  const hemi = new THREE.HemisphereLight(0xfff9ea, 0x7db36b, 1.02);
  scene.add(hemi);

  const lightingV3 = buildLightingV3(sunLight);
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Luminous bounce fill light from opposite sky so shadows have rich color depth
  const fillLight = new THREE.DirectionalLight(0xa8cff5, 0.34);
  fillLight.position.set(-38, 28, 36);
  scene.add(fillLight);

  // --- High-Detail Procedural Building & Street Textures ---
  const asphaltTex = makeCanvasTexture(512, (ctx, w, h) => {
    ctx.fillStyle = '#464c54';
    ctx.fillRect(0, 0, w, h);
    // Subtle dark tire-wear tracks in both lanes
    ctx.fillStyle = 'rgba(28, 32, 38, 0.22)';
    ctx.fillRect(w * 0.2, 0, w * 0.14, h);
    ctx.fillRect(w * 0.66, 0, w * 0.14, h);
    // Crisp asphalt mineral aggregate flecks
    for (let i = 0; i < 6500; i++) {
      const g = 54 + Math.floor(Math.random() * 44);
      ctx.fillStyle = `rgb(${g},${g + 2},${g + 5})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    // Subtle hairline surface cracks
    ctx.strokeStyle = 'rgba(25, 28, 32, 0.35)';
    ctx.lineWidth = 1.5;
    for (let c = 0; c < 6; c++) {
      ctx.beginPath();
      let cx = 60 + Math.random() * (w - 120);
      let cy = Math.random() * h;
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += (Math.random() - 0.5) * 26;
        cy += 14 + Math.random() * 18;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
    // Double yellow centerline + crisp white edge lines
    ctx.fillStyle = '#f2c138';
    ctx.fillRect(w / 2 - 10, 0, 6, h);
    ctx.fillRect(w / 2 + 4, 0, 6, h);
    ctx.fillStyle = '#edf2f7';
    ctx.fillRect(18, 0, 9, h);
    ctx.fillRect(w - 27, 0, 9, h);
  }, 1, 90);

  const asphaltBump = makeCanvasTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const v = 90 + Math.floor(Math.random() * 80);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  }, 1, 90);

  const sidewalkTex = makeCanvasTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#dfd2bc';
    ctx.fillRect(0, 0, w, h);
    // Subtle concrete stone grain
    for (let i = 0; i < 2600; i++) {
      const shade = Math.random() > 0.5 ? 'rgba(255,250,240,0.22)' : 'rgba(130,112,88,0.16)';
      ctx.fillStyle = shade;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    // Recessed concrete tile grid with bevel shadow
    ctx.strokeStyle = '#b9a68a';
    ctx.lineWidth = 3;
    for (let y = 0; y < h; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    for (let x = 0; x < w; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    // Classic red-white Thai curbstone stripes
    ctx.fillStyle = '#cf4844';
    ctx.fillRect(0, 0, 16, 128);
    ctx.fillStyle = '#f8f5ed';
    ctx.fillRect(0, 128, 16, 128);
  }, 1, 140);

  const sidewalkBump = makeCanvasTexture(128, (ctx, w, h) => {
    ctx.fillStyle = '#d4d4d4';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#404040';
    ctx.lineWidth = 3;
    for (let y = 0; y < h; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    for (let x = 0; x < w; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
  }, 1, 140);

  const grassTex = makeCanvasTexture(128, (ctx, w, h) => {
    ctx.fillStyle = '#73be58';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#84cc67' : '#63ac4a';
      ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }
  }, 24, 160);

  // Upgraded 512x512 Detailed Thai Shophouse Facade Texture (Plaster, Cornices, Louvers, Balconies, AC Units, Rolling Shutters, Shop Sign)
  const shophouseTex = makeCanvasTexture(512, (ctx, w, h) => {
    // Base warm stucco with fine plaster grain
    ctx.fillStyle = '#f3e8d4';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5500; i++) {
      const a = 0.03 + Math.random() * 0.05;
      ctx.fillStyle = i % 2 === 0 ? `rgba(120,90,60,${a})` : `rgba(255,255,255,${a})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }

    // Subtle vertical pilaster columns dividing 2 Thai shophouse bays
    ctx.fillStyle = '#e3d3b8';
    for (const px of [0, 248, 496]) {
      ctx.fillRect(px, 0, 16, h);
      ctx.fillStyle = 'rgba(70,48,28,0.12)';
      ctx.fillRect(px + 14, 0, 3, h);
      ctx.fillStyle = '#e3d3b8';
    }

    // Molded horizontal floor ledges + soft drop shadow underneath
    for (const ly of [14, 174, 334]) {
      ctx.fillStyle = '#fff9ec';
      ctx.fillRect(0, ly, w, 8);
      ctx.fillStyle = '#cbb796';
      ctx.fillRect(0, ly + 8, w, 6);
      ctx.fillStyle = 'rgba(60,40,22,0.16)';
      ctx.fillRect(0, ly + 14, w, 8);
    }

    // Floors 2 & 3: Recessed windows, sky reflection, wooden louvered shutters, metal balcony railings, AC compressor units
    const drawWindowBay = (bx, by) => {
      // Recessed window frame
      ctx.fillStyle = '#c4ae8c';
      ctx.fillRect(bx - 5, by - 5, 86, 102);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx, by, 76, 92);
      // Reflective glass gradient
      const grad = ctx.createLinearGradient(bx, by, bx + 76, by + 92);
      grad.addColorStop(0, '#5a83a1');
      grad.addColorStop(0.5, '#7ea8c4');
      grad.addColorStop(1, '#446882');
      ctx.fillStyle = grad;
      ctx.fillRect(bx + 5, by + 5, 66, 82);
      // Diagonal sunlit reflection streak
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.moveTo(bx + 8, by + 8);
      ctx.lineTo(bx + 36, by + 8);
      ctx.lineTo(bx + 18, by + 84);
      ctx.lineTo(bx + 8, by + 84);
      ctx.closePath();
      ctx.fill();
      // Window mullions
      ctx.fillStyle = '#f8f5ed';
      ctx.fillRect(bx + 36, by + 5, 4, 82);
      ctx.fillRect(bx + 5, by + 44, 66, 4);
      // Wooden shutter side panels
      ctx.fillStyle = '#7c5534';
      ctx.fillRect(bx - 16, by, 14, 92);
      ctx.fillRect(bx + 78, by, 14, 92);
      ctx.fillStyle = '#5e3e23';
      for (let sy = by + 6; sy < by + 88; sy += 8) {
        ctx.fillRect(bx - 14, sy, 10, 2);
        ctx.fillRect(bx + 80, sy, 10, 2);
      }
      // Balcony metal railing across lower third
      ctx.fillStyle = '#4a5560';
      ctx.fillRect(bx - 18, by + 72, 112, 4);
      ctx.fillRect(bx - 18, by + 94, 112, 4);
      for (let rx = bx - 14; rx <= bx + 92; rx += 10) {
        ctx.fillRect(rx, by + 72, 3, 24);
      }
    };

    for (const rowY of [42, 202]) {
      drawWindowBay(42, rowY);
      drawWindowBay(152, rowY);
      drawWindowBay(292, rowY);
      drawWindowBay(402, rowY);
    }

    // Outdoor Air Conditioner compressor boxes (classic Thai shophouse detail!)
    for (const [ax, ay] of [[120, 294], [372, 134]]) {
      ctx.fillStyle = '#e7e9eb';
      ctx.fillRect(ax, ay, 34, 24);
      ctx.strokeStyle = '#9aa3ab';
      ctx.lineWidth = 2;
      ctx.strokeRect(ax, ay, 34, 24);
      ctx.fillStyle = '#5a636b';
      ctx.beginPath();
      ctx.arc(ax + 12, ay + 12, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ground floor: Colorful Thai shop signboard + corrugated metal rolling shutter doors
    const drawGroundBay = (gx, signColor, accent) => {
      // Signboard
      ctx.fillStyle = signColor;
      ctx.fillRect(gx, 354, 210, 32);
      ctx.strokeStyle = '#fff8e6';
      ctx.lineWidth = 3;
      ctx.strokeRect(gx + 3, 357, 204, 26);
      ctx.fillStyle = accent;
      ctx.fillRect(gx + 14, 365, 110, 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(gx + 132, 365, 62, 8);

      // Recessed shopfront + metal rolling shutter slats
      ctx.fillStyle = '#594230';
      ctx.fillRect(gx, 392, 210, 120);
      ctx.fillStyle = '#c8c3b8';
      ctx.fillRect(gx + 10, 400, 190, 112);
      ctx.fillStyle = '#9e998f';
      for (let sy = 408; sy < 512; sy += 9) {
        ctx.fillRect(gx + 10, sy, 190, 2);
      }
      // Warm lit open doorway slice
      ctx.fillStyle = '#ffdf9e';
      ctx.fillRect(gx + 22, 434, 58, 78);
      ctx.fillStyle = '#6f4e32';
      ctx.fillRect(gx + 22, 434, 58, 6);
    };
    drawGroundBay(26, '#c7463c', '#ffe47a');
    drawGroundBay(276, '#2b6f9c', '#ffffff');
  }, 1, 1);

  // Matching Bump Map for Shophouses (gives physical depth to window recesses, ledges, and shutters!)
  const shophouseBump = makeBumpTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2000; i++) {
      const v = 118 + Math.floor(Math.random() * 20);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    // Raised ledges & pilasters
    ctx.fillStyle = '#dcdcdc';
    for (const ly of [7, 87, 167]) ctx.fillRect(0, ly, w, 7);
    for (const px of [0, 124, 248]) ctx.fillRect(px, 0, 8, h);
    // Recessed windows & doorways
    ctx.fillStyle = '#383838';
    for (const ry of [21, 101]) {
      for (const bx of [21, 76, 146, 201]) ctx.fillRect(bx, ry, 38, 46);
    }
    ctx.fillRect(13, 196, 105, 60);
    ctx.fillRect(138, 196, 105, 60);
  }, 1, 1);

  // Detailed Robinson Facade Cladding Texture (Aluminum composite panels + subtle architectural joints)
  const robinsonWallTex = makeCanvasTexture(512, (ctx, w, h) => {
    ctx.fillStyle = '#f2f3f0';
    ctx.fillRect(0, 0, w, h);
    // Architectural panel grid
    ctx.strokeStyle = '#d3d7d2';
    ctx.lineWidth = 2;
    for (let x = 0; x < w; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    // Decorative warm wood-tone & green vertical architectural accent louvers on side wings
    for (let x = 16; x < 128; x += 12) {
      ctx.fillStyle = '#d6c19e';
      ctx.fillRect(x, 96, 5, 310);
    }
    for (let x = 384; x < 496; x += 12) {
      ctx.fillStyle = '#d6c19e';
      ctx.fillRect(x, 96, 5, 310);
    }
    // Ground-level illuminated showcase display windows
    for (const wx of [24, 124, 344, 424]) {
      ctx.fillStyle = '#5a7e94';
      ctx.fillRect(wx, 380, 68, 96);
      ctx.fillStyle = 'rgba(255, 240, 196, 0.42)';
      ctx.fillRect(wx + 6, 388, 56, 82);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeRect(wx, 380, 68, 96);
    }
  }, 1, 1);

  // Glass Curtain Wall Texture for Robinson Atrium
  const glassAtriumTex = makeCanvasTexture(256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#7dc4e6');
    g.addColorStop(0.55, '#a8dcf0');
    g.addColorStop(1, '#588aa8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Diagonal sky reflection
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(20, 0); ctx.lineTo(95, 0); ctx.lineTo(40, h); ctx.lineTo(0, h);
    ctx.closePath(); ctx.fill();
    // Aluminum curtain-wall mullions
    ctx.fillStyle = '#dde5eb';
    for (let x = 0; x < w; x += 42) ctx.fillRect(x, 0, 4, h);
    for (let y = 0; y < h; y += 52) ctx.fillRect(0, y, w, 4);
    // Warm lit mall entrance automatic doors at bottom
    ctx.fillStyle = '#ffebb8';
    ctx.fillRect(72, h - 78, 112, 78);
    ctx.fillStyle = '#48606e';
    ctx.fillRect(126, h - 78, 4, 78);
  }, 1, 1);

  // Clock Tower Stucco Texture
  const stuccoTex = makeCanvasTexture(128, (ctx, w, h) => {
    ctx.fillStyle = '#f6df96';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(160,120,40,0.08)' : 'rgba(255,255,255,0.12)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    ctx.strokeStyle = '#fff5d1';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);
  }, 1, 2);

  const roofTex = makeCanvasTexture(64, (ctx, w, h) => {
    ctx.fillStyle = '#c85f42';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ad4d33';
    for (let y = 0; y < h; y += 12) ctx.fillRect(0, y, w, 3);
    ctx.fillStyle = '#db7456';
    for (let y = 4; y < h; y += 12) ctx.fillRect(0, y, w, 2);
  }, 4, 2);

  const awningRedTex = makeCanvasTexture(64, (ctx, w, h) => {
    for (let x = 0; x < w; x += 16) {
      ctx.fillStyle = (x / 16) % 2 === 0 ? '#dc544b' : '#fbf6e8';
      ctx.fillRect(x, 0, 16, h);
    }
  }, 2, 1);

  // --- Ground & 1,200m Si Suriyawong Road Corridor ---
  const baseTerrain = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 1280),
    new THREE.MeshLambertMaterial({ map: grassTex })
  );
  baseTerrain.rotation.x = -Math.PI / 2;
  baseTerrain.position.set(20, -0.04, -618);
  baseTerrain.receiveShadow = true;
  scene.add(baseTerrain);

  const mainRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 1210),
    new THREE.MeshStandardMaterial({ map: asphaltTex, bumpMap: asphaltBump, bumpScale: 0.08, roughness: 0.88, metalness: 0.05 })
  );
  mainRoad.rotation.x = -Math.PI / 2;
  mainRoad.position.set(0, 0.02, -615);
  mainRoad.receiveShadow = true;
  scene.add(mainRoad);

  const sidewalkMat = new THREE.MeshStandardMaterial({ map: sidewalkTex, bumpMap: sidewalkBump, bumpScale: 0.09, roughness: 0.86, metalness: 0.03 });
  for (const sx of [-8.8, 8.8]) {
    // Keep the continuous sidewalk except at newly walkable side streets and
    // the Robinson plaza (its top plane was exactly coplanar and flickered).
    let spans=[[-1155,-12]];
    for(const portal of NEIGHBORHOOD_PORTALS.filter(p=>Math.sign(p.minX+p.maxX)===Math.sign(sx))) {
      const mouthLo=portal.minZ+.30,mouthHi=portal.maxZ-.30;
      spans=spans.flatMap(([lo,hi])=>mouthLo>=hi||mouthHi<=lo ? [[lo,hi]] :
        [[lo,Math.min(hi,mouthLo)],[Math.max(lo,mouthHi),hi]].filter(([a,b])=>b-a>0.05));
    }
    for(const [lo,hi] of spans){
      const geo = new THREE.BoxGeometry(4.6,.14,hi-lo);
      const {uv,normal,position}=geo.attributes;
      for(let i=0;i<uv.count;i++) if(normal.getY(i)>.9) uv.setY(i,(-12-(position.getZ(i)+(lo+hi)/2))/1200);
      const sw = new THREE.Mesh(geo, sidewalkMat);
      sw.position.set(sx,0.05,(lo+hi)/2);
      sw.receiveShadow=true;
      scene.add(sw);
    }
  }

  const plazaMat = new THREE.MeshLambertMaterial({ color: 0xe6d6b8 });
  const clockPlaza = new THREE.Mesh(new THREE.BoxGeometry(58, 0.12, 36), plazaMat);
  clockPlaza.position.set(0, 0.04, 4);
  clockPlaza.receiveShadow = true;
  scene.add(clockPlaza);

  const riverWall = new THREE.Mesh(
    new THREE.BoxGeometry(240, 2.2, 1.4),
    new THREE.MeshLambertMaterial({ color: 0xd9cbb1 })
  );
  riverWall.position.set(30, -0.95, 22.0);
  scene.add(riverWall);

  const riverV3 = buildRiverV3(scene);

  const farBank = new THREE.Mesh(
    new THREE.BoxGeometry(280, 2.2, 26),
    new THREE.MeshLambertMaterial({ color: 0x6cb258 })
  );
  farBank.position.set(30, -0.2, 86);
  scene.add(farBank);

  // --- Origin Landmarks (0 m) ---
  buildClockTower(scene, 0, 1.5, stuccoTex, roofTex, animated.clockHands, colliders);
  buildDragonJarLandmark(scene, 10.5, 17.8, animated.fountainDrops, colliders);
  buildRiversidePavilion(scene, -16.5, 17.8, roofTex);
  buildRiverRailing(scene, -28, 88);
  buildChulalongkornBridge(scene, 38);
  buildRoadSign(scene, 8.2, -16, 'ถ.ศรีสุริยวงศ์ → โรบินสัน ราชบุรี', 'ระยะทางจริง 1.2 กม. (สเกล 1:1)');

  // --- Riverside Heritage Market Zone (ตลาดเก่าโคยกี๊ · ริมน้ำแม่กลอง) ---
  buildRiversideHeritageMarket(scene, roofTex, awningRedTex, animated, colliders, marketStalls, diningTables, nightLights);

  // --- Cozy Seated Grandpas & Grandmas Selling Noodles & Food in Front of Houses ---
  buildFrontHouseElderlyShops(scene, awningRedTex, animated, colliders, marketStalls, diningTables, nightLights);

  // --- INSTANCED 1:1 CORRIDOR PROPS ---
  const dummy = new THREE.Object3D();

  const shopPositions = [];
  const shopColors = [0xffffff, 0xf2faf6, 0xfff3eb, 0xfcfbe8, 0xf4f1fb, 0xfdf2f4];
  for (let z = -34; z >= -1115; z -= 14) {
    if (z > -268 && z < -212) {
      shopPositions.push({ x: 17.5, z, rot: -Math.PI / 2, col: shopColors[Math.abs(z) % shopColors.length], hScale: 1.0 + (Math.abs(z) % 3) * 0.08 });
      continue;
    }
    if (z > -916 && z < -882) {
      shopPositions.push({ x: -17.5, z, rot: Math.PI / 2, col: shopColors[Math.abs(z) % shopColors.length], hScale: 1.0 + (Math.abs(z) % 3) * 0.08 });
      continue;
    }
    shopPositions.push({ x: -17.5, z, rot: Math.PI / 2, col: shopColors[Math.abs(z) % shopColors.length], hScale: 0.96 + (Math.abs(z) % 3) * 0.09 });
    shopPositions.push({ x: 17.5, z, rot: -Math.PI / 2, col: shopColors[(Math.abs(z) + 2) % shopColors.length], hScale: 0.96 + ((Math.abs(z) + 1) % 3) * 0.09 });
  }

  const neighborhood = buildNeighborhoodV3(scene);
  colliders.push(...neighborhood.colliders);
  const cityUpgrade = buildCityUpgrade(scene, { shopPositions, reservations: NEIGHBORHOOD_RESERVATIONS, portals: NEIGHBORHOOD_PORTALS });
  colliders.push(...cityUpgrade.colliders);
  const tmpColor = new THREE.Color();

  // Parked vehicles at alternating curb pockets: three shared meshes per batch.
  // Keep the central 12 m lane clear and expose each footprint to collision.
  const carSpecs=[[-8.65,-77,0xb7b9bf],[8.65,-119,0x8c4241],[-8.65,-161,0x486f80],
    [8.65,-305,0xc2ab70],[-8.65,-409,0xb4bcc7],[8.65,-655,0x507b67],
    [-8.65,-773,0x926e55],[8.65,-1038,0x747a8c]];
  const carBody=new THREE.InstancedMesh(new THREE.BoxGeometry(1.66,.63,3.42),
    new THREE.MeshLambertMaterial({color:0xffffff}),carSpecs.length);
  const carCabin=new THREE.InstancedMesh(new THREE.BoxGeometry(1.43,.58,1.75),
    new THREE.MeshLambertMaterial({color:0x536b70}),carSpecs.length);
  const carWheels=new THREE.InstancedMesh(new THREE.CylinderGeometry(.34,.34,.17,10),
    new THREE.MeshLambertMaterial({color:0x28282a}),carSpecs.length*4);
  let wi=0;
  carSpecs.forEach(([x,z,color],i)=>{
    dummy.position.set(x,.61,z);dummy.rotation.set(0,0,0);dummy.scale.set(1,1,1);dummy.updateMatrix();
    carBody.setMatrixAt(i,dummy.matrix);carBody.setColorAt(i,tmpColor.setHex(color));
    dummy.position.set(x,1.19,z+.05);dummy.updateMatrix();carCabin.setMatrixAt(i,dummy.matrix);
    for(const dx of [-.76,.76])for(const dz of [-1.06,1.06]){
      dummy.position.set(x+dx,.35,z+dz);dummy.rotation.set(0,0,Math.PI/2);dummy.updateMatrix();
      carWheels.setMatrixAt(wi++,dummy.matrix);
    }
    colliders.push({minX:x-.85,maxX:x+.85,minZ:z-1.73,maxZ:z+1.73});
  });
  for(const m of [carBody,carCabin,carWheels]) {m.instanceMatrix.needsUpdate=true;scene.add(m);}
  carBody.receiveShadow=true; carBody.castShadow=true;
  if(carBody.instanceColor) carBody.instanceColor.needsUpdate=true;

  // Tropical Sidewalk Trees (Instanced)
  const treeCoords = [];
  for (let z = -26; z >= -1140; z -= 22) {
    treeCoords.push([-10.4, z, 0.9 + ((Math.abs(z) % 5) * 0.08)]);
    treeCoords.push([10.4, z - 10, 0.95 + ((Math.abs(z) % 4) * 0.08)]);
  }
  for (let x = -34; x <= 34; x += 14) {
    if (Math.abs(x) > 10) treeCoords.push([x, -1148, 1.15]);
  }
  const barkTex = makeCanvasTexture(64, (ctx, w, h) => {
    ctx.fillStyle = '#6e4e37';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 6) {
      ctx.fillStyle = x % 12 === 0 ? '#573c28' : '#7d5a40';
      ctx.fillRect(x, 0, 3, h);
    }
  });
  const leafTex = makeCanvasTexture(128, (ctx, w, h) => {
    ctx.fillStyle = '#529c44';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = i % 3 === 0 ? '#6fc257' : i % 3 === 1 ? '#3e7f34' : '#80cf65';
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, 4 + Math.random() * 7, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  const planterInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.75, 0.82, 0.34, 10),
    new THREE.MeshStandardMaterial({ color: 0xb87654, roughness: 0.88 }),
    treeCoords.length
  );
  const trunkInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.18, 0.32, 3.0, 9),
    new THREE.MeshStandardMaterial({ map: barkTex, bumpMap: barkTex, bumpScale: 0.08, roughness: 0.92 }),
    treeCoords.length
  );
  // 3 layered foliage clusters per tree for natural organic silhouette!
  const crownInst = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1.42, 1),
    new THREE.MeshStandardMaterial({ map: leafTex, bumpMap: leafTex, bumpScale: 0.1, roughness: 0.84 }),
    treeCoords.length * 3
  );
  const treePalette = [0x88c973, 0x9cd685, 0x72b560, 0xf28c5c, 0xf5cf5b];
  let crownIdx = 0;
  treeCoords.forEach(([tx, tz, sc], i) => {
    dummy.position.set(tx, 0.22, tz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    planterInst.setMatrixAt(i, dummy.matrix);
    colliders.push({ minX: tx-.75, maxX: tx+.75, minZ: tz-.75, maxZ: tz+.75 });

    dummy.position.set(tx, 1.5 * sc, tz);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    const isBlossom = i % 9 === 0;
    const baseHex = isBlossom ? treePalette[3 + (i % 2)] : treePalette[i % 3];
    const offsets = [
      [0, 3.7 * sc, 0, 1.15, 0.88, 1.15],
      [0.72 * sc, 3.25 * sc, 0.45 * sc, 0.85, 0.76, 0.85],
      [-0.68 * sc, 3.35 * sc, -0.48 * sc, 0.88, 0.78, 0.88],
    ];
    for (const [ox, oy, oz, sx, sy, sz] of offsets) {
      dummy.position.set(tx + ox, oy, tz + oz);
      dummy.rotation.set(ox * 0.4, i + ox, oz * 0.4);
      const slender = i%5===0 ? .72 : i%3===0 ? 1.22 : 1;
      dummy.scale.set(sc * sx * slender, sc * sy / Math.sqrt(slender), sc * sz * (i%4===0?.8:1));
      dummy.updateMatrix();
      crownInst.setMatrixAt(crownIdx, dummy.matrix);
      crownInst.setColorAt(crownIdx, tmpColor.setHex(baseHex));
      crownIdx++;
    }
  });
  planterInst.castShadow = true;
  planterInst.receiveShadow = true;
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  crownInst.castShadow = true;
  crownInst.receiveShadow = true;
  planterInst.instanceMatrix.needsUpdate = true;
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  scene.add(planterInst, trunkInst, crownInst);

  // Authentic Thai Concrete Utility Poles + Crossarms + Overhead Powerlines & Hanging Shop Signs
  buildThaiStreetscapeDetails(scene);
  buildShophouseFrontProps(scene, animated, nightLights);
  buildWaterNightReflections(scene, animated);
  buildAmbientFireflies(scene, animated);

  // Thai Concrete Utility Poles & Streetlights (Instanced)
  const poleCoords = [];
  for (let z = -20; z >= -1160; z -= 28) {
    poleCoords.push([-7.3, z, 1]);
    poleCoords.push([7.3, z, -1]);
  }
  const poleInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.22, 6.8, 0.22),
    new THREE.MeshLambertMaterial({ color: 0xb7b9bc }),
    poleCoords.length
  );
  const lampHeadInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.1, 0.16, 0.26),
    new THREE.MeshBasicMaterial({ color: 0xfff3c4 }),
    poleCoords.length
  );
  poleCoords.forEach(([px, pz, dir], i) => {
    dummy.position.set(px, 3.4, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
    colliders.push({ minX: px-.11, maxX: px+.11, minZ: pz-.11, maxZ: pz+.11 });

    dummy.position.set(px + dir * 0.55, 6.5, pz);
    dummy.updateMatrix();
    lampHeadInst.setMatrixAt(i, dummy.matrix);
  });
  poleInst.instanceMatrix.needsUpdate = true;
  lampHeadInst.instanceMatrix.needsUpdate = true;
  scene.add(poleInst, lampHeadInst);

  // --- Chunked Real Landmarks along the 1,200m Route ---
  const chunkSnamYa = new THREE.Group();
  buildSnamYaMarket(chunkSnamYa, -16, -240, awningRedTex, animated, nightLights, colliders, marketStalls, diningTables);
  buildRoadSign(chunkSnamYa, -8.5, -218, 'ตลาดสนามหญ้า · ถ.อัมรินทร์', 'อีก 960 ม. ถึงโรบินสัน ราชบุรี');
  scene.add(chunkSnamYa);
  chunks.push({ zCenter: -240, group: chunkSnamYa });

  const chunkMid = new THREE.Group();
  buildCrosswalkAndTrafficLight(chunkMid, -560);
  buildRoadSign(chunkMid, 8.5, -545, 'ถนนศรีสุริยวงศ์ · ซอย 1', 'อีก 640 ม. ถึงโรบินสัน ราชบุรี');
  scene.add(chunkMid);
  chunks.push({ zCenter: -560, group: chunkMid });

  const chunkSeven = new THREE.Group();
  buildConvenienceStore(chunkSeven, 16.2, -900);
  colliders.push({ minX: 11.25, maxX: 20.95, minZ: -906.1, maxZ: -893.9 });
  buildRoadSign(chunkSeven, -8.5, -882, 'ย่านชุมชนชาวดิน · ถ.ศรีสุริยวงศ์', 'อีก 300 ม. ถึงโรบินสัน ราชบุรี');
  scene.add(chunkSeven);
  chunks.push({ zCenter: -900, group: chunkSeven });

  // --- Destination (1,200 m): Detailed Robinson Lifestyle Ratchaburi ---
  buildRobinsonRatchaburi(scene, 0, -1200, robinsonWallTex, glassAtriumTex, colliders, animated, nightLights);
  buildVendorFoodAndSteamDetails(scene, animated);

  // --- Shaded 3D Cumulus Clouds drifting in sky ---
  for (let i = 0; i < 20; i++) {
    const cloud = buildShadedCloud();
    cloud.position.set(-85 + (i % 5) * 44, 34 + (i % 3) * 6, 30 - i * 66);
    scene.add(cloud);
    animated.clouds.push({ mesh: cloud, speed: 0.75 + (i % 3) * 0.22 });
  }

  // --- 6 Childhood Memory Collectibles ---
  for (const def of MEMORY_ITEMS_DEF) {
    const group = new THREE.Group();
    group.position.set(def.pos[0], def.pos[1], def.pos[2]);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.65, 16),
      new THREE.MeshBasicMaterial({ color: 0xffe47a, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.78;
    group.add(ring);

    const token = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.38, 1),
      new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.35, metalness: 0.15, emissive: def.color, emissiveIntensity: 0.22 })
    );
    token.castShadow = true;
    group.add(token);

    scene.add(group);
    animated.collectibles.push({ def, group, token, ring, collected: false });
  }

  // --- Quest Checkpoint Beacons ---
  for (const q of QUESTS_DEF) {
    if (q.type !== 'reach') continue;
    const beacon = new THREE.Group();
    beacon.position.set(q.target.x, 0.12, q.target.z);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.8, 1.8, 16, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.24, side: THREE.DoubleSide })
    );
    beam.position.y = 8;
    const pad = new THREE.Mesh(
      new THREE.RingGeometry(1.6, 2.2, 24),
      new THREE.MeshBasicMaterial({ color: 0xffc107, side: THREE.DoubleSide })
    );
    pad.rotation.x = -Math.PI / 2;
    beacon.add(beam, pad);
    beacon.visible = false;
    scene.add(beacon);
    animated.beacons[q.id] = beacon;
  }

  return {
    colliders,
    marketStalls,
    diningTables,
    animated,
    cityUpgrade,
    neighborhood,
    riverV3,
    registerNightLight(light, morning = 0, evening = 0.75, night = 1.65) {
      nightLights.push({ light, morning, evening, night });
      refreshLights = true;
      light.intensity = this.currentTimeMode === 'night' ? night : this.currentTimeMode === 'evening' ? evening : morning;
    },
    createElderVendor(cfg) {
      const v = buildElderlyVendor(cfg);
      animated.vendors.push({
        head: v.head,
        rightArm: v.rightArm,
        bubble: v.bubble,
        bubbleBaseY: v.bubbleBaseY,
        phase: (cfg.phase ?? Math.random() * 6.28),
      });
      return v;
    },
    bounds: { minX: -28, maxX: 86, minZ: -1190, maxZ: 20.5 },
    isInsidePlayableArea(nx, nz) {
      if (neighborhood.insideExtension(nx,nz)) return true;
      if (nz < -1190) return false;
      if (nz > 20.5) return Math.abs(nx - 62) <= 1.6 && nz <= 26;
      if (nx > 28 && nx <= 86 && nz >= -11 && nz < -1) return true;
      if (nx >= -28 && nx <= 28) return true;
      // Expanded east riverside market promenade (ตลาดเก่าโคยกี๊ ริมน้ำแม่กลอง)
      if (nx > 28 && nx <= 86 && nz >= -1.0 && nz <= 20.5) return true;
      return false;
    },
    currentTimeMode: 'morning',
    setTimeOfDay(mode) {
      const presets = {
        morning: {
          horizon: 0xfcebd0,
          lower: 0xaddbf7,
          mid: 0x59abeb,
          zenith: 0x2970c7,
          sunColor: 0xfff0cc,
          cloudLit: 0xfffdf5,
          cloudShadow: 0xb3cce6,
          starStrength: 0.0,
          sunDir: [0.28, 0.24, -0.93],
          fogColor: 0xe4edf2,
          sunLightCol: 0xfff4d6,
          sunIntensity: 1.3,
          hemiSky: 0xfff9ea,
          hemiGround: 0x7db36b,
          hemiIntensity: 1.02,
        },
        evening: {
          horizon: 0xff9b54,
          lower: 0xffbe7d,
          mid: 0xb0759c,
          zenith: 0x3b4880,
          sunColor: 0xffb366,
          cloudLit: 0xffd7b0,
          cloudShadow: 0x7d6585,
          starStrength: 0.25,
          sunDir: [0.35, 0.11, -0.93],
          fogColor: 0xebb998,
          sunLightCol: 0xffb066,
          sunIntensity: 1.05,
          hemiSky: 0xffcfa3,
          hemiGround: 0x6b5c4d,
          hemiIntensity: 0.78,
        },
        night: {
          horizon: 0x243359,
          lower: 0x182547,
          mid: 0x0f1936,
          zenith: 0x070d21,
          sunColor: 0xd9e6ff,
          cloudLit: 0x4b5c80,
          cloudShadow: 0x1c2742,
          starStrength: 1.0,
          sunDir: [0.22, 0.36, -0.90],
          fogColor: 0x18223d,
          sunLightCol: 0x9ab8e8,
          sunIntensity: 0.42,
          hemiSky: 0x425b91,
          hemiGround: 0x1e2433,
          hemiIntensity: 0.48,
        },
      };
      const p = presets[mode] || presets.morning;
      this.currentTimeMode = presets[mode] ? mode : 'morning';
      cityUpgrade.setTimeOfDay(this.currentTimeMode);
      riverV3.setTimeOfDay(this.currentTimeMode);
      lightingV3.setSkyDirection(this.currentTimeMode, p.sunDir);
      skyDome.uniforms.uHorizon.value.setHex(p.horizon);
      skyDome.uniforms.uLower.value.setHex(p.lower);
      skyDome.uniforms.uMid.value.setHex(p.mid);
      skyDome.uniforms.uZenith.value.setHex(p.zenith);
      skyDome.uniforms.uSunColor.value.setHex(p.sunColor);
      skyDome.uniforms.uCloudLit.value.setHex(p.cloudLit);
      skyDome.uniforms.uCloudShadow.value.setHex(p.cloudShadow);
      skyDome.uniforms.uStarStrength.value = p.starStrength;
      skyDome.uniforms.uSunDir.value.set(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
      scene.fog.color.setHex(p.fogColor);
      sunLight.color.setHex(p.sunLightCol);
      sunLight.intensity = p.sunIntensity;
      hemi.color.setHex(p.hemiSky);
      hemi.groundColor.setHex(p.hemiGround);
      hemi.intensity = p.hemiIntensity;
      fillLight.intensity = this.currentTimeMode === 'night' ? 0.16 : this.currentTimeMode === 'evening' ? 0.28 : 0.36;
      fillLight.color.setHex(this.currentTimeMode === 'night' ? 0x4b6ba8 : this.currentTimeMode === 'evening' ? 0xffb38a : 0xa8cff5);
      refreshLights = true;
      for (const nl of nightLights) {
        nl.light.intensity = nl[this.currentTimeMode] ?? 0.5;
      }
      const reflScale = this.currentTimeMode === 'night' ? 0.94 : this.currentTimeMode === 'evening' ? 0.58 : 0.06;
      for (const wr of animated.waterReflections) {
        wr.targetOpacity = wr.baseOpacity * reflScale;
      }
      const haloOpacity = this.currentTimeMode === 'night' ? 0.92 : this.currentTimeMode === 'evening' ? 0.52 : 0.06;
      for (const ph of animated.porchHalos) {
        ph.material.opacity = haloOpacity;
      }
      if (animated.fireflies) {
        animated.fireflies.material.opacity = this.currentTimeMode === 'night' ? 0.92 : this.currentTimeMode === 'evening' ? 0.48 : 0.16;
      }
      return this.currentTimeMode;
    },
    setActiveQuestBeacon(questId) {
      for (const [id, b] of Object.entries(animated.beacons)) {
        b.visible = id === questId;
      }
    },
    getDistanceToRobinson(z) {
      return Math.max(0, Math.round(z - (-1172)));
    },
    getZoneName(x, z) {
      if (Math.abs(x)>28 && neighborhood.insideExtension(x,z) && z < -20) return `ซอยชุมชน · ราชบุรี (${Math.abs(Math.round(z))} ม.)`;
      if (z <= -1120) return 'โรบินสัน ไลฟ์สไตล์ ราชบุรี (1,200 ม.)';
      if (z <= -840) return 'ย่านชุมชนชาวดิน · ถ.ศรีสุริยวงศ์ (900 ม.)';
      if (z <= -480) return 'ถนนศรีสุริยวงศ์ · ซอย 1 (560 ม.)';
      if (z <= -190 && z >= -300) return 'ตลาดสนามหญ้า · ถ.อัมรินทร์ (240 ม.)';
      if (z < -20) return `ถนนศรีสุริยวงศ์ (${Math.abs(Math.round(z))} ม.)`;
      if (x > 25 && z > -15) return 'ตลาดเก่าโคยกี๊ · ตลาดริมน้ำแม่กลอง';
      if (z > 13.5 && x > 6) return 'ลานโอ่งมังกรยักษ์ · ริมแม่น้ำแม่กลอง';
      if (z > 13.0) return 'เขื่อนรัฐประชาพัฒนา · แม่น้ำแม่กลอง';
      return 'หอนาฬิการาชบุรี · จุดเริ่มต้น (0 ม.)';
    },
    update(dt, elapsed, playerX, playerZ) {
      cityUpgrade.update(playerX, playerZ);
      neighborhood.update(playerX, playerZ);
      riverV3.update(elapsed);
      // Keep atmospheric sky dome centered on player
      skyDome.mesh.position.set(playerX, 0, playerZ);
      skyDome.uniforms.uTime.value = elapsed;

      lightingV3.follow(playerX, playerZ);

      for (const ch of chunks) {
        ch.group.visible = Math.abs(playerZ - ch.zCenter) < 320;
      }
      // Only lights close enough to affect the player and nearby view enter
      // the material light list. Lantern meshes/halos remain visible at distance.
      if (refreshLights || Math.hypot(playerX-lastLightX, playerZ-lastLightZ) > 7) {
        for (const nl of nightLights) {
          nl.light.getWorldPosition(lightPos);
          const reach = (nl.light.distance || 40) + 28;
          nl.light.visible = nl.light.intensity > 0 && (!nl.light.isPointLight || Math.hypot(playerX-lightPos.x,playerZ-lightPos.z) <= reach);
        }
        lastLightX=playerX; lastLightZ=playerZ; refreshLights=false;
      }

      for (const wr of animated.waterReflections) {
        const ripple = Math.sin(elapsed * wr.speed + wr.phase);
        wr.mesh.scale.x = 1.0 + ripple * 0.16;
        wr.mesh.position.x = wr.baseX + Math.sin(elapsed * (wr.speed * 0.65) + wr.phase) * 0.22;
        wr.mesh.material.opacity = wr.targetOpacity * (0.84 + 0.16 * Math.sin(elapsed * 2.4 + wr.phase));
      }
      for (const sp of animated.steamPuffs) {
        sp.t = (sp.t + dt * sp.speed) % 1;
        const u = sp.t;
        sp.sprite.position.set(
          sp.ox + Math.sin(elapsed * 2.1 + sp.phase + u * 4.0) * 0.12 * u,
          sp.oy + u * sp.rise,
          sp.oz + Math.cos(elapsed * 1.7 + sp.phase + u * 3.5) * 0.10 * u
        );
        const s = sp.baseSize * (0.55 + u * 1.15);
        sp.sprite.scale.set(s, s, 1);
        const fade = u < 0.25 ? (u / 0.25) : Math.max(0, 1 - (u - 0.25) / 0.75);
        sp.sprite.material.opacity = fade * sp.maxOpacity;
      }
      if (animated.fireflies) {
        const pos = animated.fireflies.geometry.attributes.position;
        const base = animated.fireflies.userData.basePositions;
        const phases = animated.fireflies.userData.phases;
        for (let i = 0; i < phases.length; i++) {
          const ph = phases[i];
          pos.setXYZ(
            i,
            base[i * 3] + Math.sin(elapsed * 0.65 + ph) * 0.45,
            base[i * 3 + 1] + Math.sin(elapsed * 1.15 + ph * 1.7) * 0.32,
            base[i * 3 + 2] + Math.cos(elapsed * 0.55 + ph * 1.3) * 0.45
          );
        }
        pos.needsUpdate = true;
      }

      for (const c of animated.clouds) {
        c.mesh.position.x += c.speed * dt;
        if (c.mesh.position.x > 105) c.mesh.position.x = -105;
      }
      for (const b of animated.boats) {
        b.mesh.position.y = b.baseY + Math.sin(elapsed * 1.4 + b.phase) * 0.08;
        b.mesh.rotation.z = Math.sin(elapsed * 1.1 + b.phase) * 0.035;
      }
      for (const v of animated.vendors) {
        // Gentle warm breathing, friendly nod, and slow greeting wave
        v.head.rotation.x = Math.sin(elapsed * 1.6 + v.phase) * 0.07;
        v.head.rotation.y = Math.sin(elapsed * 0.9 + v.phase) * 0.14;
        v.rightArm.rotation.z = -0.35 - Math.abs(Math.sin(elapsed * 2.2 + v.phase)) * 0.45;
        if (v.bubble) {
          v.bubble.position.y = v.bubbleBaseY + Math.sin(elapsed * 1.8 + v.phase) * 0.06;
        }
      }

      if (playerZ > -80 || playerZ < -1100) {
        for (const drop of animated.fountainDrops) {
          drop.t = (drop.t + dt * 0.85) % 1;
          const u = drop.t;
          drop.mesh.position.set(
            drop.ox + drop.dx * u,
            drop.oy + 1.15 * Math.sin(u * Math.PI) - u * 1.35,
            drop.oz + drop.dz * u
          );
        }
      }

      if (playerZ > -140) {
        const now = new Date();
        const minA = -((now.getMinutes() + now.getSeconds() / 60) / 60) * Math.PI * 2;
        const hrA = -(((now.getHours() % 12) + now.getMinutes() / 60) / 12) * Math.PI * 2;
        for (const h of animated.clockHands) {
          h.minute.rotation.z = minA;
          h.hour.rotation.z = hrA;
        }
      }

      for (const item of animated.collectibles) {
        if (item.collected) continue;
        item.token.rotation.y = elapsed * 2.0;
        item.token.position.y = Math.sin(elapsed * 2.8 + item.def.pos[2]) * 0.14;
      }
    },
  };
}

function buildClockTower(scene, x, z, stuccoTex, roofTex, clockHands, colliders) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 3.8, 0.5, 16),
    new THREE.MeshStandardMaterial({ color: 0xe6d6b8, roughness: 0.85 })
  );
  base.position.y = 0.25;
  g.add(base);

  const garden = new THREE.Mesh(
    new THREE.CylinderGeometry(2.7, 2.9, 0.45, 16),
    new THREE.MeshLambertMaterial({ color: 0x62b250 })
  );
  garden.position.y = 0.55;
  g.add(garden);

  const shaft = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 6.4, 2.2),
    new THREE.MeshStandardMaterial({ map: stuccoTex, roughness: 0.8 })
  );
  shaft.position.y = 3.7;
  shaft.castShadow = true;
  g.add(shaft);

  // Decorative cornice moldings
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xfff8e6, roughness: 0.7 });
  for (const ty of [1.4, 4.9, 6.85]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.24, 2.52), trimMat);
    trim.position.y = ty;
    g.add(trim);
  }

  const clockBox = new THREE.Mesh(
    new THREE.BoxGeometry(2.45, 2.2, 2.45),
    new THREE.MeshStandardMaterial({ map: stuccoTex, roughness: 0.75 })
  );
  clockBox.position.y = 8.0;
  g.add(clockBox);

  const dirs = [
    [0, 1.25, 0], [0, -1.25, Math.PI], [1.25, 0, Math.PI / 2], [-1.25, 0, -Math.PI / 2],
  ];
  for (const [dx, dz, ry] of dirs) {
    const fg = new THREE.Group();
    fg.position.set(dx, 8.0, dz);
    fg.rotation.y = ry;
    const dial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.72, 0.08, 16),
      new THREE.MeshLambertMaterial({ color: 0xfffef8 })
    );
    dial.rotation.x = Math.PI / 2;
    fg.add(dial);

    const minP = new THREE.Group();
    minP.position.z = 0.06;
    const mh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.03), new THREE.MeshBasicMaterial({ color: 0x2f1d11 }));
    mh.position.y = 0.22;
    minP.add(mh);

    const hrP = new THREE.Group();
    hrP.position.z = 0.07;
    const hh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.03), new THREE.MeshBasicMaterial({ color: 0xb73d2e }));
    hh.position.y = 0.14;
    hrP.add(hh);

    fg.add(minP, hrP);
    clockHands.push({ minute: minP, hour: hrP });
    g.add(fg);
  }

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(2.2, 2.4, 4),
    new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.8 })
  );
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 10.3;
  g.add(roof);

  const spire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.18, 1.5, 8),
    new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.3, metalness: 0.5 })
  );
  spire.position.y = 11.9;
  g.add(spire);

  scene.add(g);
  colliders.push({ minX: x - 2.8, maxX: x + 2.8, minZ: z - 2.8, maxZ: z + 2.8 });
}

function buildDragonJarLandmark(scene, x, z, fountainDrops, colliders) {
  const g = new THREE.Group();
  g.position.set(x, 0.1, z);

  const ped = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.5, 0.6, 16),
    new THREE.MeshLambertMaterial({ color: 0xe6d4b3 })
  );
  ped.position.y = 0.3;
  g.add(ped);

  const jarMat = new THREE.MeshStandardMaterial({ color: 0x7c4322, roughness: 0.32, metalness: 0.18 });
  const jarBody = new THREE.Mesh(new THREE.SphereGeometry(1.55, 16, 12), jarMat);
  jarBody.scale.set(1, 1.2, 1);
  jarBody.position.y = 1.85;
  jarBody.castShadow = true;
  g.add(jarBody);

  const goldRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.45, 0.16, 8, 20),
    new THREE.MeshStandardMaterial({ color: 0xf2bf42, roughness: 0.28, metalness: 0.45 })
  );
  goldRing.rotation.x = Math.PI / 2;
  goldRing.position.y = 2.05;
  g.add(goldRing);

  const dropMat = new THREE.MeshBasicMaterial({ color: 0xd9f7ff });
  for (let i = 0; i < 8; i++) {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), dropMat);
    scene.add(drop);
    fountainDrops.push({ mesh: drop, t: i / 8, ox: x, oy: 2.55, oz: z + 1.55, dx: (i % 2 ? 0.12 : -0.12), dz: 2.5 });
  }

  scene.add(g);
  colliders.push({ minX: x - 2.3, maxX: x + 2.3, minZ: z - 2.3, maxZ: z + 2.3 });
}

function buildRiversidePavilion(scene, x, z, roofTex) {
  const g = new THREE.Group();
  g.position.set(x, 0.1, z);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.25, 5.5), new THREE.MeshLambertMaterial({ color: 0xb78352 }));
  deck.position.y = 0.12;
  g.add(deck);
  const pMat = new THREE.MeshLambertMaterial({ color: 0x7c4c29 });
  for (const px of [-2.2, 2.2]) {
    for (const pz of [-2.2, 2.2]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 3.1, 8), pMat);
      p.position.set(px, 1.7, pz);
      g.add(p);
    }
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.9, 4), new THREE.MeshLambertMaterial({ map: roofTex }));
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 4.1;
  g.add(roof);
  scene.add(g);
}

function buildRiverRailing(scene, x1, x2) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xf7f2e7 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, 0.14, 0.18), mat);
  top.position.set((x1 + 60.2) / 2, 1.05, 21.3);
  top.scale.x = (60.2 - x1) / (x2 - x1);
  const east = top.clone();
  east.position.x = (63.8 + x2) / 2;
  east.scale.x = (x2 - 63.8) / (x2 - x1);
  scene.add(top, east);
}

function buildChulalongkornBridge(scene, z) {
  const mat = new THREE.MeshLambertMaterial({ color: 0x9aa9b5 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(120, 1.0, 2.4), mat);
  deck.position.set(0, 3.6, z);
  scene.add(deck);
  for (let bx = -40; bx <= 40; bx += 20) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.38, 6, 14, Math.PI), mat);
    arch.position.set(bx, 3.9, z);
    scene.add(arch);
  }
}

function buildRoadSign(parent, x, z, title, subtitle) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, 3.4, 8),
    new THREE.MeshLambertMaterial({ color: 0x6c757d })
  );
  pole.position.y = 1.7;
  g.add(pole);

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 1.35, 0.12),
    new THREE.MeshBasicMaterial({ map: makeSignTexture(title, subtitle) })
  );
  board.position.y = 3.55;
  g.add(board);
  parent.add(g);
}

function buildSnamYaMarket(parent, x, z, awningTex, animated, nightLights, colliders, marketStalls, diningTables) {
  const mg = new THREE.Group();
  mg.position.set(x, 0, z);

  // Textured concrete paver plaza with shadow reception
  const paverTex = makeCanvasTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#ddd0b8';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(110,94,72,0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= w; i += 32) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
    }
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(90,75,55,0.06)' : 'rgba(255,255,255,0.07)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }
  }, 4, 10);

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(17.5, 0.14, 44),
    new THREE.MeshStandardMaterial({ map: paverTex, roughness: 0.88 })
  );
  pad.position.set(0, 0.06, 0);
  pad.receiveShadow = true;
  mg.add(pad);

  // Market Entrance Archway facing Srisuriyawong Road (+X side)
  const archPostMat = new THREE.MeshStandardMaterial({ color: 0x8f2920, roughness: 0.55 });
  for (const az of [-6.2, 6.2]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.6, 0.42), archPostMat);
    post.position.set(7.6, 2.3, az);
    post.castShadow = true;
    mg.add(post);
    colliders.push({ minX: x+7.39, maxX: x+7.81, minZ: z+az-.21, maxZ: z+az+.21 });
  }
  const archSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 1.55, 13.0),
    new THREE.MeshBasicMaterial({
      map: makeSignTexture('ตลาดสนามหญ้า · ราชบุรี', 'แหล่งของอร่อยยามเย็น · ผัดไทย ข้าวหมูแดง ก๋วยเตี๋ยวเป็ด น้ำเต้าหู้', '#8c261d', '#fff6dc'),
    })
  );
  archSign.position.set(7.6, 4.45, 0);
  archSign.castShadow = true;
  mg.add(archSign);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4b5159, roughness: 0.5, metalness: 0.5 });
  const counterMat = new THREE.MeshStandardMaterial({ color: 0x9c6b3e, roughness: 0.78 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd4dbe0, roughness: 0.28, metalness: 0.72 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xd9f2ff, transparent: true, opacity: 0.42, roughness: 0.12 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff1ba });
  const wokMat = new THREE.MeshStandardMaterial({ color: 0x222529, roughness: 0.45, metalness: 0.65 });

  const stallMenus = [
    { name: 'ข้าวหมูแดง-หมูกรอบ', bg: '#8c2d23', kind: 'charsiu', steam: false },
    { name: 'ผัดไทย-หอยทอดกระทะร้อน', bg: '#9e531b', kind: 'padthai', steam: true },
    { name: 'ผลไม้สด & มะม่วงน้ำปลาหวาน', bg: '#276e43', kind: 'fruit', steam: false },
    { name: 'ก๋วยเตี๋ยวเป็ด & ต้มเลือดหมู', bg: '#733622', kind: 'ducknoodle', steam: true },
    { name: 'น้ำเต้าหู้ ปาท่องโก๋ร้อน ๆ', bg: '#2b547e', kind: 'soymilk', steam: true },
  ];

  const ozList = [-14, -7, 0, 7, 14];
  ozList.forEach((oz, idx) => {
    const info = stallMenus[idx];
    const sg = new THREE.Group();
    sg.position.set(-1.2, 0, oz);

    for (const [px, pz] of [[-2.5, -2.2], [2.5, -2.2], [-2.5, 2.2], [2.5, 2.2]]) {
      const pMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.9, 6), poleMat);
      pMesh.position.set(px, 1.45, pz);
      pMesh.castShadow = true;
      sg.add(pMesh);
    }

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.16, 5.2),
      new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.72 })
    );
    canopy.position.set(0, 2.95, 0);
    canopy.rotation.z = -0.06;
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    sg.add(canopy);

    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.52, 4.4),
      new THREE.MeshBasicMaterial({ map: makeSignTexture(info.name, 'อร่อยเก่าแก่ ตลาดสนามหญ้า', info.bg, '#fff8e3') })
    );
    banner.position.set(2.65, 2.55, 0);
    sg.add(banner);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), bulbMat);
    bulb.position.set(1.6, 2.62, 0);
    sg.add(bulb);
    const halo = makeWarmHaloSprite(0xffcf6e, 1.15);
    halo.position.set(1.6, 2.62, 0);
    halo.material.opacity = 0.06;
    sg.add(halo);
    if (animated && animated.porchHalos) animated.porchHalos.push(halo);

    const table = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.88, 4.2), counterMat);
    table.position.set(0.8, 0.50, 0);
    table.castShadow = true;
    table.receiveShadow = true;
    sg.add(table);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.06, 4.28), steelMat);
    top.position.set(0.8, 0.96, 0);
    top.receiveShadow = true;
    sg.add(top);

    if (info.kind === 'charsiu') {
      const caseBox = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 1.6), glassMat);
      caseBox.position.set(1.1, 1.42, -0.7);
      sg.add(caseBox);
      for (const mz of [-1.05, -0.7, -0.35]) {
        const meat = new THREE.Mesh(new THREE.CapsuleGeometry(0.10, 0.30, 4, 6), new THREE.MeshStandardMaterial({ color: 0xa62c1c, roughness: 0.35 }));
        meat.position.set(1.1, 1.52, mz);
        sg.add(meat);
      }
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.34, 12), steelMat);
      pot.position.set(0.8, 1.16, 1.0);
      sg.add(pot);
    } else if (info.kind === 'padthai') {
      const wok = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.32, 0.22, 14), wokMat);
      wok.position.set(0.95, 1.10, 0);
      sg.add(wok);
      const noodles = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), new THREE.MeshStandardMaterial({ color: 0xd98636, roughness: 0.72 }));
      noodles.scale.set(1.0, 0.45, 1.0);
      noodles.position.set(0.95, 1.20, 0);
      sg.add(noodles);
      for (const pz of [-1.2, 1.2]) {
        const tray = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.12, 0.85), steelMat);
        tray.position.set(1.0, 1.05, pz);
        sg.add(tray);
      }
    } else if (info.kind === 'fruit') {
      const fruitCase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.65, 2.8), glassMat);
      fruitCase.position.set(1.0, 1.32, 0);
      sg.add(fruitCase);
      const fCols = [0x4fa83b, 0xe84855, 0xf2c94c, 0x8cc949];
      for (let fi = 0; fi < 4; fi++) {
        const pile = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), new THREE.MeshStandardMaterial({ color: fCols[fi], roughness: 0.55 }));
        pile.scale.set(1.0, 0.65, 1.0);
        pile.position.set(1.0, 1.12, -1.05 + fi * 0.7);
        sg.add(pile);
      }
    } else if (info.kind === 'ducknoodle') {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.48, 12), steelMat);
      pot.position.set(0.9, 1.23, -0.6);
      sg.add(pot);
      const bowlStack = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.16, 0.36, 10), new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.3 }));
      bowlStack.position.set(1.0, 1.16, 0.9);
      sg.add(bowlStack);
      const caseBox = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.82, 1.2), glassMat);
      caseBox.position.set(1.1, 1.40, 0.1);
      sg.add(caseBox);
    } else {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.32, 0.44, 12), steelMat);
      pot.position.set(0.9, 1.21, -0.7);
      sg.add(pot);
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.30, 0.24, 10), new THREE.MeshStandardMaterial({ color: 0xc29355, roughness: 0.85 }));
      basket.position.set(1.0, 1.11, 0.6);
      sg.add(basket);
      for (let pi = 0; pi < 5; pi++) {
        const patong = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.14, 4, 6), new THREE.MeshStandardMaterial({ color: 0xd99238, roughness: 0.7 }));
        patong.rotation.z = 0.6;
        patong.position.set(0.9 + (pi % 2) * 0.14, 1.24, 0.45 + pi * 0.08);
        sg.add(patong);
      }
    }

    if (info.steam && animated && animated.steamPuffs) {
      addSteamSource(sg, 0.9, 1.48, info.kind === 'padthai' ? 0 : -0.65, animated.steamPuffs, 5);
    }

    const dTable = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 1.15), new THREE.MeshStandardMaterial({ color: 0xd9e4eb, roughness: 0.45 }));
    dTable.position.set(4.5, 0.74, 0);
    dTable.castShadow = true;
    const dLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.72, 6), poleMat);
    dLeg.position.set(4.5, 0.36, 0);
    sg.add(dTable, dLeg);
    for (const sz of [-0.72, 0.72]) {
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.42, 8), new THREE.MeshStandardMaterial({ color: idx % 2 === 0 ? 0x2c6eb5 : 0xc94134, roughness: 0.55 }));
      stool.position.set(4.5, 0.21, sz);
      stool.castShadow = true;
      sg.add(stool);
    }

    // World-space footprints follow the same offsets used for the meshes.
    const sx = x - 1.2, sz = z + oz;
    colliders.push({minX:sx-.34,maxX:sx+1.94,minZ:sz-2.14,maxZ:sz+2.14});
    for (const [px,pz] of [[-2.5,-2.2],[2.5,-2.2],[-2.5,2.2],[2.5,2.2]]) {
      colliders.push({minX:sx+px-.09,maxX:sx+px+.09,minZ:sz+pz-.09,maxZ:sz+pz+.09});
    }
    const tx=sx+4.5;
    colliders.push({minX:tx-.575,maxX:tx+.575,minZ:sz-.575,maxZ:sz+.575});
    const foodTypes={charsiu:'rice',padthai:'padthai',fruit:'fruit',ducknoodle:'noodle',soymilk:'soymilk'};
    marketStalls.push({id:'snamya_'+info.kind,name:info.name,x:sx+2.75,z:sz,foodType:foodTypes[info.kind],foodLabel:info.name,story:'ของกินเก่าแก่ตลาดสนามหญ้า'});
    diningTables.push({id:'snamya_table_'+info.kind,x:tx,z:sz,seatX:tx,seatZ:sz-.85,seatRot:0,mealX:tx,mealY:.79,mealZ:sz-.16,exitX:tx,exitZ:sz-1.45,label:'โต๊ะตลาดสนามหญ้า'});
    mg.add(sg);
  });

  if (nightLights) {
    for (const lz of [-10, 0, 10]) {
      const pl = new THREE.PointLight(0xffbe66, 0, 22, 1.65);
      pl.position.set(2.5, 3.8, lz);
      mg.add(pl);
      nightLights.push({ light: pl, morning: 0.0, evening: 0.85, night: 1.75 });
    }
  }

  parent.add(mg);
}

function buildCrosswalkAndTrafficLight(parent, z) {
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf7f9fb });
  for (let sx = -5.2; sx <= 5.2; sx += 1.6) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 3.8), stripeMat);
    s.rotation.x = -Math.PI / 2;
    s.position.set(sx, 0.04, z);
    parent.add(s);
  }
  const gantry = new THREE.Mesh(
    new THREE.BoxGeometry(16, 0.25, 0.25),
    new THREE.MeshLambertMaterial({ color: 0x5c646b })
  );
  gantry.position.set(0, 5.8, z - 4);
  parent.add(gantry);

  const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.65, 0.45), new THREE.MeshLambertMaterial({ color: 0x262a2e }));
  box.position.set(0, 5.7, z - 3.8);
  parent.add(box);
  const green = new THREE.Mesh(new THREE.CircleGeometry(0.18, 12), new THREE.MeshBasicMaterial({ color: 0x38d975 }));
  green.position.set(0.35, 5.7, z - 3.55);
  parent.add(green);
}

function buildConvenienceStore(parent, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const body = new THREE.Mesh(new THREE.BoxGeometry(9.5, 4.8, 12), new THREE.MeshLambertMaterial({ color: 0xfbfbfb }));
  body.position.y = 2.4;
  g.add(body);
  const colors = [0xe86c2c, 0x168a53, 0xd93831];
  colors.forEach((c, idx) => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 12.2), new THREE.MeshBasicMaterial({ color: c }));
    band.position.set(-4.8, 3.8 - idx * 0.3, 0);
    g.add(band);
  });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.5, 8.6), new THREE.MeshLambertMaterial({ color: 0x9cd4eb }));
  glass.position.set(-4.8, 1.35, 0);
  g.add(glass);
  parent.add(g);
}

function buildRobinsonRatchaburi(scene, x, z, wallTex, glassTex, colliders, animated, nightLights) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  // Parking plaza with painted parking bay lines
  const plazaTex = makeCanvasTexture(256, (ctx, w, h) => {
    ctx.fillStyle = '#d4cec2';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(90,85,75,0.06)' : 'rgba(255,255,255,0.07)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 4;
    for (let x = 24; x < w; x += 48) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
  }, 4, 2);

  const plaza = new THREE.Mesh(
    new THREE.BoxGeometry(84, 0.14, 58),
    new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.9 })
  );
  plaza.position.set(0, 0.05, 16);
  plaza.receiveShadow = true;
  g.add(plaza);

  // Main modern Robinson Lifestyle Ratchaburi building with panel cladding texture
  const mainBody = new THREE.Mesh(
    new THREE.BoxGeometry(68, 15.5, 28),
    new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.65, metalness: 0.08 })
  );
  mainBody.position.set(0, 7.8, -12);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  g.add(mainBody);

  // Signature Robinson Emerald Green upper band + crisp white parapet trim
  const greenBand = new THREE.Mesh(
    new THREE.BoxGeometry(69, 3.2, 28.8),
    new THREE.MeshStandardMaterial({ color: 0x1a7844, roughness: 0.42, metalness: 0.1 })
  );
  greenBand.position.set(0, 14.2, -12);
  g.add(greenBand);

  const roofTrim = new THREE.Mesh(
    new THREE.BoxGeometry(69.6, 0.55, 29.2),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })
  );
  roofTrim.position.set(0, 16.0, -12);
  g.add(roofTrim);

  // Central glass curtain-wall atrium with aluminum mullions
  const atrium = new THREE.Mesh(
    new THREE.BoxGeometry(21, 11.2, 4.8),
    new THREE.MeshStandardMaterial({ map: glassTex, roughness: 0.18, metalness: 0.3 })
  );
  atrium.position.set(0, 5.6, 3.6);
  g.add(atrium);

  // Covered drop-off canopy + structural entrance pillars
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(25, 0.65, 8.8),
    new THREE.MeshStandardMaterial({ color: 0xfafaf8, roughness: 0.45 })
  );
  canopy.position.set(0, 5.2, 7.8);
  canopy.castShadow = true;
  g.add(canopy);

  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe6e8e5, roughness: 0.5 });
  for (const px of [-10.5, 10.5]) {
    const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 5.1, 12), pillarMat);
    pil.position.set(px, 2.55, 10.8);
    pil.castShadow = true;
    g.add(pil);
  }

  // ROBINSON ราชบุรี Sign
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(22.5, 4.2, 0.45),
    new THREE.MeshBasicMaterial({
      map: makeSignTexture('ROBINSON ราชบุรี', 'โรบินสัน ไลฟ์สไตล์ · 265 ถ.ศรีสุริยวงศ์', '#1a7844', '#ffffff'),
    })
  );
  sign.position.set(0, 13.7, 2.9);
  g.add(sign);

  // Instanced parked cars
  const carSpots = [
    [-24, 18], [-19, 18], [-14, 18], [14, 18], [19, 18], [24, 18],
    [-24, 28], [-19, 28], [19, 28], [24, 28],
  ];
  const carBodyInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.1, 0.9, 4.3),
    new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }),
    carSpots.length
  );
  const carTopInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.8, 0.65, 2.2),
    new THREE.MeshStandardMaterial({ color: 0xd9eef8, roughness: 0.2 }),
    carSpots.length
  );
  const carColors = [0xf5f5f5, 0x3b82c4, 0xd94848, 0xe8b942, 0x5c6873, 0x62a87c];
  const d = new THREE.Object3D();
  const c = new THREE.Color();
  carSpots.forEach(([cx, cz], i) => {
    d.position.set(cx, 0.65, cz);
    d.rotation.set(0, 0, 0);
    d.updateMatrix();
    carBodyInst.setMatrixAt(i, d.matrix);
    carBodyInst.setColorAt(i, c.setHex(carColors[i % carColors.length]));

    d.position.set(cx, 1.35, cz - 0.15);
    d.updateMatrix();
    carTopInst.setMatrixAt(i, d.matrix);
  });
  carBodyInst.instanceMatrix.needsUpdate = true;
  if (carBodyInst.instanceColor) carBodyInst.instanceColor.needsUpdate = true;
  carTopInst.instanceMatrix.needsUpdate = true;
  carBodyInst.castShadow = true;
  carBodyInst.receiveShadow = true;
  carTopInst.castShadow = true;
  g.add(carBodyInst, carTopInst);

  // --- Enhanced Robinson Lifestyle Ratchaburi Forecourt Details ---
  const zebraMat = new THREE.MeshBasicMaterial({ color: 0xf7f9fb });
  for (let zx = -6.0; zx <= 6.0; zx += 1.5) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 3.4), zebraMat);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(zx, 0.14, 13.5);
    g.add(stripe);
  }

  // Central Illuminated Forecourt Fountain & Landscaped Island (น้ำพุหน้าห้างโรบินสัน)
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xdcd6c8, roughness: 0.72 });
  const poolWaterMat = new THREE.MeshStandardMaterial({ color: 0x3ba8c4, roughness: 0.14, metalness: 0.25 });
  const fountainRim = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.85, 0.62, 24), stoneMat);
  fountainRim.position.set(0, 0.42, 22.5);
  fountainRim.castShadow = true;
  fountainRim.receiveShadow = true;
  const fountainWater = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.25, 0.56, 24), poolWaterMat);
  fountainWater.position.set(0, 0.42, 22.5);
  const fountainPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.95, 1.45, 14), stoneMat);
  fountainPedestal.position.set(0, 0.95, 22.5);
  fountainPedestal.castShadow = true;
  const fountainBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 0.55, 0.35, 16), stoneMat);
  fountainBowl.position.set(0, 1.65, 22.5);
  fountainBowl.castShadow = true;
  g.add(fountainRim, fountainWater, fountainPedestal, fountainBowl);

  if (animated && animated.fountainDrops) {
    const dropMat = new THREE.MeshBasicMaterial({ color: 0xd9f6ff, transparent: true, opacity: 0.85 });
    const dropGeo = new THREE.SphereGeometry(0.09, 6, 6);
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const drop = new THREE.Mesh(dropGeo, dropMat);
      g.add(drop);
      animated.fountainDrops.push({
        mesh: drop,
        ox: 0,
        oy: 1.85,
        oz: 22.5,
        dx: Math.cos(ang) * 2.1,
        dz: Math.sin(ang) * 2.1,
        t: (i / 16),
      });
    }
  }

  // Outdoor Cafe Terrace, Landscaped Palms, Modern Benches, Event Flags, and Lamp Posts
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a562d, roughness: 0.72 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2e353d, roughness: 0.45, metalness: 0.6 });
  const umbGreen = new THREE.MeshStandardMaterial({ color: 0x1a7844, roughness: 0.65 });
  const umbCream = new THREE.MeshStandardMaterial({ color: 0xf6efe0, roughness: 0.68 });
  const leafGreen = new THREE.MeshStandardMaterial({ color: 0x3d823b, roughness: 0.82 });
  const flowerPink = new THREE.MeshStandardMaterial({ color: 0xe35488, roughness: 0.6 });

  for (const side of [-1, 1]) {
    for (const [px, pz] of [[side * 12.8, 8.8], [side * 12.8, 14.5], [side * 7.5, 22.5]]) {
      const planter = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 2.2), stoneMat);
      planter.position.set(px, 0.38, pz);
      planter.castShadow = true;
      planter.receiveShadow = true;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.8, 8), woodMat);
      trunk.position.set(px, 1.9, pz);
      trunk.castShadow = true;
      const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), leafGreen);
      crown1.position.set(px, 3.35, pz);
      crown1.castShadow = true;
      const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 0), leafGreen);
      crown2.position.set(px + side * 0.45, 3.75, pz - 0.25);
      crown2.castShadow = true;
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.42, 7, 7), flowerPink);
      bush.position.set(px - side * 0.45, 0.82, pz + 0.45);
      g.add(planter, trunk, crown1, crown2, bush);
    }

    const cx = side * 16.5;
    const cz = 8.6;
    const cTable = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.08, 14), woodMat);
    cTable.position.set(cx, 0.84, cz);
    cTable.castShadow = true;
    const cPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.7, 8), darkMetal);
    cPole.position.set(cx, 1.45, cz);
    const cUmb = new THREE.Mesh(new THREE.ConeGeometry(1.65, 0.55, 10), side < 0 ? umbGreen : umbCream);
    cUmb.position.set(cx, 2.82, cz);
    cUmb.castShadow = true;
    g.add(cTable, cPole, cUmb);

    for (const [ox, oz] of [[-0.95, 0], [0.95, 0], [0, -0.95], [0, 0.95]]) {
      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.46, 0.44), darkMetal);
      ch.position.set(cx + ox, 0.34, cz + oz);
      ch.castShadow = true;
      g.add(ch);
    }

    const bx = side * 5.2;
    const bz = 22.5;
    const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.08, 2.1), woodMat);
    benchSeat.position.set(bx, 0.54, bz);
    benchSeat.castShadow = true;
    const benchBase = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.44, 1.8), stoneMat);
    benchBase.position.set(bx, 0.30, bz);
    benchBase.castShadow = true;
    g.add(benchSeat, benchBase);

    for (const fz of [16, 26, 36]) {
      const fx = side * 10.2;
      const fPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 5.2, 8), darkMetal);
      fPole.position.set(fx, 2.6, fz);
      fPole.castShadow = true;
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 2.1, 0.72),
        new THREE.MeshStandardMaterial({ color: fz === 26 ? 0xe5a935 : 0x1a7844, roughness: 0.55 })
      );
      flag.position.set(fx - side * 0.42, 3.9, fz);
      flag.castShadow = true;
      g.add(fPole, flag);
    }

    for (const lz of [11, 24, 36]) {
      const lx = side * 13.8;
      const lPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 5.8, 8), darkMetal);
      lPole.position.set(lx, 2.9, lz);
      lPole.castShadow = true;
      const lHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfff3cc }));
      lHead.position.set(lx, 5.9, lz);
      g.add(lPole, lHead);
      const lHalo = makeWarmHaloSprite(0xffde8a, 1.9);
      lHalo.position.set(lx, 5.9, lz);
      lHalo.material.opacity = 0.06;
      g.add(lHalo);
      if (animated && animated.porchHalos) animated.porchHalos.push(lHalo);
    }
  }

  if (nightLights) {
    for (const [lx, ly, lz, dist] of [[-7, 4.7, 9.0, 26], [7, 4.7, 9.0, 26], [0, 3.2, 22.5, 24]]) {
      const pl = new THREE.PointLight(0xffd280, 0, dist, 1.5);
      pl.position.set(lx, ly, lz);
      g.add(pl);
      nightLights.push({ light: pl, morning: 0.0, evening: 0.9, night: 2.1 });
    }
  }

  scene.add(g);
  colliders.push({ minX: x - 34, maxX: x + 34, minZ: z - 26, maxZ: z + 5 });
}

function buildShadedCloud() {
  const g = new THREE.Group();
  const topMat = new THREE.MeshLambertMaterial({ color: 0xfffdf8, transparent: true, opacity: 0.94 });
  const baseMat = new THREE.MeshLambertMaterial({ color: 0xd9e8f5, transparent: true, opacity: 0.9 });
  const s1 = new THREE.Mesh(new THREE.SphereGeometry(4.0, 12, 10), topMat);
  s1.scale.set(1.75, 0.72, 1.05);
  const s2 = new THREE.Mesh(new THREE.SphereGeometry(3.0, 12, 10), topMat);
  s2.position.set(3.4, 0.75, 0.3);
  const s3 = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 10), topMat);
  s3.position.set(-3.4, 0.45, -0.2);
  const under = new THREE.Mesh(new THREE.SphereGeometry(3.8, 10, 8), baseMat);
  under.scale.set(1.8, 0.32, 1.0);
  under.position.set(0, -0.95, 0);
  g.add(s1, s2, s3, under);
  return g;
}


// =========================================================================
// RIVERSIDE HERITAGE MARKET ZONE (ตลาดเก่าโคยกี๊ · ตลาดริมน้ำแม่กลอง)
// =========================================================================
function createBrickPromenadeTexture() {
  return makeCanvasTexture(128, (ctx) => {
    ctx.fillStyle = '#d9c2a3';
    ctx.fillRect(0, 0, 128, 128);
    const tones = ['#cfa984', '#c69a74', '#d7b590', '#be916b'];
    const rowH = 16;
    const brickW = 32;
    for (let r = 0; r < 8; r++) {
      const offset = (r % 2) * 16;
      for (let c = -1; c < 5; c++) {
        ctx.fillStyle = tones[(r * 3 + c + 8) % tones.length];
        ctx.fillRect(c * brickW + offset + 1, r * rowH + 1, brickW - 2, rowH - 2);
      }
    }
    ctx.strokeStyle = 'rgba(92, 64, 42, 0.25)';
    ctx.lineWidth = 1;
    for (let y = 0; y < 128; y += rowH) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(128, y);
      ctx.stroke();
    }
  });
}

function makeVendorBubbleSprite(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');

  // Warm classic cream parchment speech pill with teak border
  ctx.fillStyle = 'rgba(255, 250, 236, 0.96)';
  ctx.strokeStyle = '#7d4f2a';
  ctx.lineWidth = 7;
  const r = 24;
  ctx.beginPath();
  ctx.moveTo(r + 12, 12);
  ctx.lineTo(500 - r, 12);
  ctx.quadraticCurveTo(500, 12, 500, 12 + r);
  ctx.lineTo(500, 86 - r);
  ctx.quadraticCurveTo(500, 86, 500 - r, 86);
  ctx.lineTo(274, 86);
  ctx.lineTo(256, 104);
  ctx.lineTo(238, 86);
  ctx.lineTo(r + 12, 86);
  ctx.quadraticCurveTo(12, 86, 12, 86 - r);
  ctx.lineTo(12, 12 + r);
  ctx.quadraticCurveTo(12, 12, r + 12, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#4a2e16';
  ctx.font = 'bold 30px Sarabun, Tahoma, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 49, 464);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.85, 0.62, 1);
  return sprite;
}

function buildElderlyVendor(cfg) {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4cfa9, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: cfg.hairColor || 0xe3e1dc, roughness: 0.85 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: cfg.shirtColor, roughness: 0.8 });
  const apronMat = new THREE.MeshStandardMaterial({ color: cfg.apronColor || 0xfaf3e3, roughness: 0.85 });
  const lowerMat = new THREE.MeshStandardMaterial({ color: cfg.lowerColor || 0x5c4a3d, roughness: 0.85 });
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x2b1d14 });
  const cheekMat = new THREE.MeshBasicMaterial({ color: 0xf29c9c });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x8a6d3b, metalness: 0.55, roughness: 0.3 });

  // Torso (warm gentle proportions matching player characters)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.62, 12), shirtMat);
  torso.position.y = 0.94;
  torso.castShadow = true;
  root.add(torso);

  // Cozy front apron + optional traditional Thai Phakhaoma shoulder sash for grandpas
  const apron = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.46, 0.08), apronMat);
  apron.position.set(0, 0.86, 0.22);
  root.add(apron);
  if (cfg.hairStyle === 'hat') {
    const sash = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.56, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xa63a2b, roughness: 0.8 })
    );
    sash.position.set(-0.18, 0.98, 0.02);
    sash.rotation.z = -0.14;
    root.add(sash);
  }

  // Lower garment (ผ้าถุง / กางเกงผ้า)
  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.3, 0.62, 12), lowerMat);
  lower.position.y = 0.32;
  root.add(lower);

  // Head group (cute round head, kindly smiling eyes, rosy cheeks, tiny round spectacles)
  const head = new THREE.Group();
  head.position.set(0, 1.5, 0);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), skinMat);

  // Warm dual-sparkle catchlights, gentle arched eyebrows, and tiny cute nose
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const browMat = new THREE.MeshStandardMaterial({ color: 0x8c8780, roughness: 0.85 });
  for (const side of [-1, 1]) {
    const ex = side * 0.095;
    const g1 = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), glintMat);
    g1.position.set(ex + 0.014, 0.06, 0.285);
    const g2 = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), glintMat);
    g2.position.set(ex - 0.012, 0.036, 0.286);
    const brow = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, 5, 10, Math.PI * 0.8), browMat);
    brow.position.set(ex, 0.105, 0.258);
    brow.rotation.z = side < 0 ? 0.12 : -0.12;
    head.add(g1, g2, brow);
  }
  const tinyNose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), skinMat);
  tinyNose.position.set(0, 0.012, 0.282);
  head.add(tinyNose);
  skull.castShadow = true;
  head.add(skull);

  // Silver hair cap
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.295, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairCap.rotation.x = -0.18;
  head.add(hairCap);

  if (cfg.hairStyle === 'bun') {
    // Classic Thai grandmother silver bun (มวยผมสีเงิน)
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), hairMat);
    bun.position.set(0, 0.14, -0.24);
    head.add(bun);
    const pin = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.02, 6, 12),
      new THREE.MeshLambertMaterial({ color: 0xd96b52 })
    );
    pin.position.set(0, 0.14, -0.21);
    head.add(pin);
  } else if (cfg.hairStyle === 'hat') {
    // Woven bamboo farmer/vendor hat (หมวกสานใบเล็ก)
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.48, 0.04, 16),
      new THREE.MeshLambertMaterial({ color: 0xdcb474 })
    );
    brim.position.set(0, 0.24, 0);
    head.add(brim);
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, 0.16, 14),
      new THREE.MeshLambertMaterial({ color: 0xc99c58 })
    );
    crown.position.set(0, 0.33, 0);
    head.add(crown);
  } else if (cfg.hairStyle === 'bob') {
    const sideL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), hairMat);
    sideL.position.set(-0.24, -0.02, -0.04);
    head.add(sideL);
    const sideR = sideL.clone();
    sideR.position.x = 0.24;
    head.add(sideR);
  }

  // Kindly smiling eyes + rosy cheeks + gentle smile
  for (const ex of [-0.095, 0.095]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), darkMat);
    eye.scale.set(1.2, 0.7, 0.6);
    eye.position.set(ex, 0.03, 0.255);
    head.add(eye);

    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), cheekMat);
    cheek.scale.set(1.2, 0.65, 0.4);
    cheek.position.set(ex * 1.45, -0.045, 0.24);
    head.add(cheek);

    if (cfg.glasses) {
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.011, 6, 14), glassMat);
      frame.position.set(ex, 0.03, 0.27);
      head.add(frame);
    }
  }
  if (cfg.glasses) {
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.014, 0.014), glassMat);
    bridge.position.set(0, 0.035, 0.275);
    head.add(bridge);
  }
  // Warm smile arc
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.045, 0.01, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0xa64b3c })
  );
  smile.rotation.z = Math.PI;
  smile.position.set(0, -0.065, 0.26);
  head.add(smile);

  root.add(head);

  // Arms (right arm gently waves / holds a woven fan!)
  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.34, 4, 8), skinMat);
  leftArm.position.set(-0.31, 0.94, 0.05);
  leftArm.rotation.z = 0.22;
  root.add(leftArm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.3, 1.12, 0.05);
  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.34, 4, 8), skinMat);
  rightArm.position.set(0, -0.18, 0);
  rightArmPivot.add(rightArm);

  if (cfg.holdsFan) {
    // Traditional Thai woven bamboo hand fan (พัดสาน)
    const fan = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.14, 0.025, 10),
      new THREE.MeshLambertMaterial({ color: 0xe6c07b })
    );
    fan.rotation.x = Math.PI / 2;
    fan.position.set(0.04, -0.42, 0.1);
    rightArmPivot.add(fan);
  }
  root.add(rightArmPivot);

  // Floating warm Thai greeting speech bubble
  const bubble = makeVendorBubbleSprite(cfg.greeting);
  const bubbleBaseY = 2.18;
  bubble.position.set(0, bubbleBaseY, 0.15);
  root.add(bubble);

  return { root, head, rightArm: rightArmPivot, bubble, bubbleBaseY };
}

function buildRiversideHeritageMarket(scene, roofTex, awningTex, animated, colliders, marketStalls, diningTables, nightLights) {
  const g = new THREE.Group();

  // 1) Warm Vintage Brick Promenade along Mae Klong River (x: 26..88, z: -1..21.5)
  const brickTex = createBrickPromenadeTexture();
  brickTex.repeat.set(16, 6);
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(64, 0.14, 23.5),
    new THREE.MeshStandardMaterial({ map: brickTex, bumpMap: brickTex, bumpScale: 0.12, roughness: 0.86, metalness: 0.04 })
  );
  deck.position.set(57, 0.05, 10.2);
  deck.receiveShadow = true;
  g.add(deck);

  // Soft grass backdrop behind the north row of stalls
  const backLawn = new THREE.Mesh(
    new THREE.BoxGeometry(66, 0.1, 14),
    new THREE.MeshLambertMaterial({ color: 0x7cb868 })
  );
  backLawn.position.set(57, 0.01, -7.5);
  g.add(backLawn);

  // Warm cozy golden market lights (soft in morning, glowing warm in evening, bright at night!)
  const marketLightCoords = [
    [29.5, 4.5, 10.5],
    [41.0, 4.2, 9.8],
    [56.0, 4.2, 10.2],
    [71.5, 4.2, 9.8],
  ];
  for (const [mx, my, mz] of marketLightCoords) {
    const ml = new THREE.PointLight(0xffc96b, 0.6, 36, 1.35);
    ml.position.set(mx, my, mz);
    g.add(ml);
    nightLights.push({ light: ml, morning: 0.45, evening: 2.1, night: 3.4 });
  }

  // Directional sign near Clock Tower Plaza inviting players into the market
  const signG = new THREE.Group();
  signG.position.set(21.2, 0, 5.8);
  signG.rotation.y = -Math.PI / 6;
  const sPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, 3.2, 8),
    new THREE.MeshLambertMaterial({ color: 0x6b3e26 })
  );
  sPole.position.y = 1.6;
  signG.add(sPole);
  const sBoard = new THREE.Mesh(
    new THREE.BoxGeometry(4.0, 1.25, 0.12),
    new THREE.MeshBasicMaterial({
      map: makeSignTexture('ตลาดเก่าโคยกี๊ ริมน้ำ →', 'ของกินโบราณ & ของดีเมืองโอ่ง', '#8f2424', '#fff5dc'),
    })
  );
  sBoard.position.y = 3.25;
  signG.add(sBoard);
  g.add(signG);

  // 2) Iconic Red Chinese-Thai Wooden Entrance Archway (ซุ้มประตูไม้สีแดง) at x = 28.8, z = 10.5
  const arch = new THREE.Group();
  arch.position.set(28.8, 0.12, 10.5);
  const redWood = new THREE.MeshStandardMaterial({ color: 0xa62626, roughness: 0.65 });
  const goldTrim = new THREE.MeshStandardMaterial({ color: 0xe6b84c, roughness: 0.35, metalness: 0.4 });
  const stoneBase = new THREE.MeshLambertMaterial({ color: 0xc9beab });

  for (const pz of [-4.2, 4.2]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 0.95), stoneBase);
    plinth.position.set(0, 0.32, pz);
    arch.add(plinth);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 5.8, 12), redWood);
    pillar.position.set(0, 3.4, pz);
    pillar.castShadow = true;
    arch.add(pillar);
    const lantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffcf66 })
    );
    lantern.scale.set(1, 1.25, 1);
    lantern.position.set(0, 4.35, pz + (pz > 0 ? -0.75 : 0.75));
    arch.add(lantern);
    colliders.push({ minX: 28.2, maxX: 29.4, minZ: 10.5 + pz - 0.6, maxZ: 10.5 + pz + 0.6 });
  }
  const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 9.6), redWood);
  crossBeam.position.set(0, 5.95, 0);
  arch.add(crossBeam);
  const roofLower = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 10.6), new THREE.MeshLambertMaterial({ map: roofTex }));
  roofLower.position.set(0, 6.4, 0);
  arch.add(roofLower);
  const roofUpper = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.45, 7.6), new THREE.MeshLambertMaterial({ map: roofTex }));
  roofUpper.position.set(0, 6.9, 0);
  arch.add(roofUpper);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 8.0), goldTrim);
  ridge.position.set(0, 7.18, 0);
  arch.add(ridge);

  // Clean unobstructed archway signboard below the crossbeam
  const archSignMat = new THREE.MeshBasicMaterial({
    map: makeSignTexture('ตลาดเก่าโคยกี๊ · ริมน้ำแม่กลอง', 'ของขายโบราณคู่เมืองราชบุรี', '#7d1c1c', '#ffe8a3'),
  });
  const archSign = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 6.4), archSignMat);
  archSign.position.set(0, 4.95, 0);
  arch.add(archSign);
  g.add(arch);

  // 3) High Overhead Festival String Lights & Warm Paper Lanterns (raised to 5.8m so they frame the sky cleanly)
  const postMat = new THREE.MeshLambertMaterial({ color: 0x6b4426 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x3b2c22 });
  const lanternColors = [0xffd466, 0xf2795a, 0xffe8a6, 0xf7ae59];
  for (let lx = 33; lx <= 79; lx += 11.5) {
    for (const lz of [1.4, 19.2]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 5.8, 8), postMat);
      pole.position.set(lx, 2.95, lz);
      g.add(pole);
    }
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const pz = 1.4 + t * 17.8;
      const sag = Math.sin(t * Math.PI) * 0.45;
      pts.push(new THREE.Vector3(lx, 5.75 - sag, pz));
      if (i > 0 && i < 8) {
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.17, 8, 6),
          new THREE.MeshBasicMaterial({ color: lanternColors[(i + Math.round(lx)) % lanternColors.length] })
        );
        bulb.position.set(lx, 5.55 - sag, pz);
        g.add(bulb);
        const halo = makeWarmHaloSprite(lanternColors[(i + Math.round(lx)) % lanternColors.length], 1.15);
        halo.position.set(lx, 5.55 - sag, pz);
        g.add(halo);
        (animated.lanterns ||= []).push({ parts: [bulb, halo], x: lx, y: 5.55 - sag, z: pz, phase: lx * 0.7 + pz });
      }
    }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
  }

  // 4) 6 Detailed Long-Standing Heritage Stalls + Cute Warm Elderly Vendors (คุณตา คุณยาย อาม่า อาแปะ)
  const stallDefs = [
    {
      id: 'thai_sweets',
      x: 37.5,
      z: 3.6,
      rotY: 0,
      title: 'ขนมไทยโบราณ ยายละไม',
      subtitle: 'ฝอยทอง · เม็ดขนุน · ขนมหม้อแกง',
      story: 'ยายละไมทำขนมไทยถาดทองเหลืองสูตรกะทิสด ขายคู่ริมน้ำแม่กลองมากว่า 40 ปี',
      signBg: '#7a2b1d',
      canopyColor: 0xc94a38,
      kind: 'sweets',
      vendor: {
        hairStyle: 'bun',
        glasses: true,
        holdsFan: true,
        shirtColor: 0xd4a5d9,
        apronColor: 0xfff6e5,
        lowerColor: 0x5d3d54,
        greeting: 'ขนมไทยหอม ๆ จ้าลูก~',
      },
    },
    {
      id: 'dragon_jars',
      x: 50.0,
      z: 3.6,
      rotY: 0,
      title: 'โอ่งมังกรจิ๋ว ตาสมชาย',
      subtitle: 'ของดีเมืองโอ่ง · ปั้นมือดั้งเดิม',
      story: 'ตาสมชายปั้นโอ่งมังกรจิ๋วและเครื่องปั้นดินเผาจากเตาเผาเก่าแก่ของราชบุรี',
      signBg: '#6b3e1b',
      canopyColor: 0xb56934,
      kind: 'jars',
      vendor: {
        hairStyle: 'short',
        glasses: true,
        holdsFan: false,
        shirtColor: 0xe8dcc2,
        apronColor: 0x8f623d,
        lowerColor: 0x4b3f36,
        greeting: 'โอ่งมังกรปั้นมือนะหลาน',
      },
    },
    {
      id: 'toast_oliang',
      x: 62.5,
      z: 3.6,
      rotY: 0,
      title: 'ปังปิ้งเตาถ่าน อาม่าเหมย',
      subtitle: 'สังขยาใบเตย · โอเลี้ยงโบราณ',
      story: 'อาม่าเหมยปิ้งขนมปังเตาถ่านหอมกรุ่น ชงโอเลี้ยงกับชาเย็นจากหม้อต้มโบราณ',
      signBg: '#2e5d40',
      canopyColor: 0x3b7a57,
      kind: 'oliang',
      vendor: {
        hairStyle: 'bob',
        glasses: false,
        holdsFan: true,
        shirtColor: 0x9cd1b2,
        apronColor: 0xfbf4e4,
        lowerColor: 0x3d4d44,
        greeting: 'ปังปิ้งสังขยาร้อน ๆ จ้า',
      },
    },
    {
      id: 'egg_noodle',
      x: 75.0,
      z: 3.6,
      rotY: 0,
      title: 'บะหมี่เกี๊ยว อาแปะเฮง',
      subtitle: 'ก๋วยเตี๋ยวไข่โบราณ · ชามละ 30 บาท',
      story: 'อาแปะเฮงลวกบะหมี่เกี๊ยวและก๋วยเตี๋ยวไข่ยางมะตูมเจ้าเก่าที่คนราชบุรีกินมาตั้งแต่เด็ก',
      signBg: '#8c2d23',
      canopyColor: 0xd96b27,
      kind: 'noodle',
      vendor: {
        hairStyle: 'short',
        glasses: true,
        holdsFan: false,
        shirtColor: 0xcfe2f2,
        apronColor: 0x5c3c28,
        lowerColor: 0x3b444f,
        greeting: 'บะหมี่เกี๊ยวร้อน ๆ มั้ยลูก',
      },
    },
    {
      id: 'tokyo_squid',
      x: 43.5,
      z: 16.5,
      rotY: Math.PI,
      title: 'โตเกียว & หมึกบด ยายนิด',
      subtitle: 'โตเกียวเตาถ่าน · ปลาหมึกปิ้งหอม ๆ',
      story: 'ยายนิดทำขนมโตเกียวแป้งนุ่มและปิ้งปลาหมึกบดเตาถ่าน ขายอยู่ริมแม่กลองมาหลายสิบปี',
      signBg: '#2b4c7e',
      canopyColor: 0x3866a3,
      kind: 'squid',
      vendor: {
        hairStyle: 'bun',
        glasses: false,
        holdsFan: true,
        shirtColor: 0xf2b5a7,
        apronColor: 0xfff8eb,
        lowerColor: 0x4f4359,
        greeting: 'โตเกียวไส้แน่น ๆ จ้า~',
      },
    },
    {
      id: 'retro_toys',
      x: 68.5,
      z: 16.5,
      rotY: Math.PI,
      title: 'ข้าวเกรียบว่าว ตาบุญมี',
      subtitle: 'ข้าวเกรียบปิ้ง · ของเล่นวันวาน',
      story: 'ตาบุญมีปิ้งข้าวเกรียบว่าวแผ่นใหญ่กรอบหอม คู่ของเล่นวัยเด็กยุค 2010–2020',
      signBg: '#6e3b6e',
      canopyColor: 0x8f4d8a,
      kind: 'toys',
      vendor: {
        hairStyle: 'hat',
        glasses: true,
        holdsFan: false,
        shirtColor: 0xe6c88a,
        apronColor: 0x7c5938,
        lowerColor: 0x4c453a,
        greeting: 'ข้าวเกรียบปิ้งใหม่ ๆ เลยหลาน',
      },
    },
  ];

  const woodDark = new THREE.MeshStandardMaterial({ color: 0x6f4728, roughness: 0.85 });
  const woodCounter = new THREE.MeshStandardMaterial({ color: 0xa67346, roughness: 0.8 });
  const clothCream = new THREE.MeshLambertMaterial({ color: 0xf6ebd4 });
  const potTerracotta = new THREE.MeshStandardMaterial({ color: 0xb85d38, roughness: 0.75 });
  const marigoldMat = new THREE.MeshLambertMaterial({ color: 0xffb72b });
  const foliageMat = new THREE.MeshLambertMaterial({ color: 0x4d9448 });

  stallDefs.forEach((s, idx) => {
    const sg = new THREE.Group();
    sg.position.set(s.x, 0.12, s.z);
    sg.rotation.y = s.rotY;

    // 4 wooden posts (slightly taller so signboards sit cleanly under canopy)
    for (const px of [-2.4, 2.4]) {
      for (const pz of [-1.4, 1.4]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 3.3, 8), woodDark);
        post.position.set(px, 1.65, pz);
        post.castShadow = true;
        sg.add(post);
      }
    }

    // Sloped canvas/wood canopy roof (raised cleanly above signboard)
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 0.14, 3.7),
      new THREE.MeshStandardMaterial({ color: s.canopyColor, roughness: 0.85 })
    );
    canopy.position.set(0, 3.4, 0);
    canopy.rotation.x = 0.08;
    canopy.castShadow = true;
    sg.add(canopy);

    // Front wooden signboard (unobstructed & crisp)
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.92, 0.1),
      new THREE.MeshBasicMaterial({ map: makeSignTexture(s.title, s.subtitle, s.signBg, '#fff6df') })
    );
    signBoard.position.set(0, 2.74, 1.56);
    sg.add(signBoard);

    // Warm hanging pendant light bulb under canopy
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe89e })
    );
    bulb.position.set(0, 2.75, 0.4);
    sg.add(bulb);

    // Wooden counter + vintage table cloth skirt
    const counter = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.95, 1.4), woodCounter);
    counter.position.set(0, 0.48, 0.58);
    counter.castShadow = true;
    counter.receiveShadow = true;
    sg.add(counter);

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.72, 0.08), clothCream);
    skirt.position.set(0, 0.38, 1.3);
    sg.add(skirt);

    // Cute potted marigold flower pot next to each stall for cozy homely warmth
    const fPot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.34, 10), potTerracotta);
    fPot.position.set(2.55, 0.17, 1.25);
    sg.add(fPot);
    const fBush = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), foliageMat);
    fBush.position.set(2.55, 0.45, 1.25);
    sg.add(fBush);
    for (const [fx, fy, fz] of [[0.1, 0.16, 0.1], [-0.1, 0.18, 0.06], [0.0, 0.22, -0.06]]) {
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), marigoldMat);
      fl.position.set(2.55 + fx, 0.45 + fy, 1.25 + fz);
      sg.add(fl);
    }

    // Add the cute warm elderly vendor standing kindly behind the counter!
    const vObj = buildElderlyVendor(s.vendor);
    vObj.root.position.set(0.0, 0.16, -0.25);
    sg.add(vObj.root);
    animated.vendors.push({
      head: vObj.head,
      rightArm: vObj.rightArm,
      bubble: vObj.bubble,
      bubbleBaseY: vObj.bubbleBaseY,
      phase: idx * 1.15,
    });

    // Traditional 3D goods on each stall counter
    if (s.kind === 'sweets') {
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a73e, metalness: 0.5, roughness: 0.35 });
      const leafMat = new THREE.MeshLambertMaterial({ color: 0x3b8c3e });
      const sweetColors = [0xf5a623, 0xffc83d, 0x5cb85c, 0xd47a2a];
      for (let i = 0; i < 4; i++) {
        const tx = -1.5 + i * 1.0;
        const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.34, 0.08, 14), brassMat);
        tray.position.set(tx, 1.0, 0.65);
        sg.add(tray);
        const leaf = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.02, 12), leafMat);
        leaf.position.set(tx, 1.05, 0.65);
        sg.add(leaf);
        const mound = new THREE.Mesh(
          new THREE.ConeGeometry(0.28, 0.24, 10),
          new THREE.MeshLambertMaterial({ color: sweetColors[i] })
        );
        mound.position.set(tx, 1.18, 0.65);
        sg.add(mound);
      }
    } else if (s.kind === 'jars') {
      const glazeMat = new THREE.MeshStandardMaterial({ color: 0x9c4a21, roughness: 0.3, metalness: 0.15 });
      const bandMat = new THREE.MeshStandardMaterial({ color: 0xe6b44c, roughness: 0.35, metalness: 0.35 });
      for (let i = 0; i < 5; i++) {
        const jx = -1.6 + i * 0.8;
        const jar = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), glazeMat);
        jar.scale.set(1, 1.15, 1);
        jar.position.set(jx, 1.2, 0.62);
        sg.add(jar);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.03, 6, 12), bandMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(jx, 1.22, 0.62);
        sg.add(ring);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.08, 10), glazeMat);
        rim.position.set(jx, 1.48, 0.62);
        sg.add(rim);
      }
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 0.55), woodDark);
      shelf.position.set(0, 1.35, -1.25);
      sg.add(shelf);
      for (let i = 0; i < 4; i++) {
        const pot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), glazeMat);
        pot.position.set(-1.35 + i * 0.9, 1.6, -1.25);
        sg.add(pot);
      }
    } else if (s.kind === 'oliang') {
      const grill = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.65), new THREE.MeshLambertMaterial({ color: 0x3a3a3a }));
      grill.position.set(-1.2, 1.1, 0.6);
      sg.add(grill);
      const embers = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.5), new THREE.MeshBasicMaterial({ color: 0xff5a26 }));
      embers.position.set(-1.2, 1.25, 0.6);
      sg.add(embers);
      const toastMat = new THREE.MeshLambertMaterial({ color: 0xdda254 });
      for (const tx of [-1.45, -1.15, -0.85]) {
        const toast = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.24), toastMat);
        toast.position.set(tx, 1.31, 0.6);
        sg.add(toast);
      }
      const boiler = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.3, 0.72, 12),
        new THREE.MeshStandardMaterial({ color: 0xd6dde2, metalness: 0.7, roughness: 0.25 })
      );
      boiler.position.set(0.1, 1.32, 0.55);
      sg.add(boiler);
      const drinkCols = [0x3d2314, 0xe87a24, 0x52a854];
      for (let i = 0; i < 3; i++) {
        const jar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.16, 0.42, 10),
          new THREE.MeshLambertMaterial({ color: drinkCols[i] })
        );
        jar.position.set(0.95 + i * 0.45, 1.18, 0.65);
        sg.add(jar);
      }
    } else if (s.kind === 'noodle') {
      const glassBox = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.95, 0.7),
        new THREE.MeshStandardMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.65, roughness: 0.15 })
      );
      glassBox.position.set(-1.0, 1.44, 0.55);
      sg.add(glassBox);
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.34, 0.52, 14),
        new THREE.MeshStandardMaterial({ color: 0xc9c2b8, metalness: 0.6, roughness: 0.3 })
      );
      pot.position.set(0.4, 1.22, 0.55);
      sg.add(pot);
      const bowlMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      for (let b = 0; b < 4; b++) {
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.1, 0.08, 12), bowlMat);
        bowl.position.set(1.35, 1.02 + b * 0.07, 0.65);
        sg.add(bowl);
      }
    } else if (s.kind === 'squid') {
      const griddle = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.8), new THREE.MeshLambertMaterial({ color: 0x2c2f33 }));
      griddle.position.set(-0.9, 1.02, 0.6);
      sg.add(griddle);
      for (let i = 0; i < 5; i++) {
        const roll = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 0.32, 8),
          new THREE.MeshLambertMaterial({ color: 0xe6b45c })
        );
        roll.rotation.x = Math.PI / 2;
        roll.position.set(-1.4 + i * 0.25, 1.12, 0.6);
        sg.add(roll);
      }
      const rackBar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.08), woodDark);
      rackBar.position.set(1.0, 2.05, 0.65);
      sg.add(rackBar);
      for (let i = 0; i < 5; i++) {
        const squid = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.42, 0.04),
          new THREE.MeshLambertMaterial({ color: 0xe8cfb0 })
        );
        squid.position.set(0.4 + i * 0.3, 1.75, 0.65);
        sg.add(squid);
      }
    } else if (s.kind === 'toys') {
      const crackerMat = new THREE.MeshLambertMaterial({ color: 0xf2dfb6 });
      for (let i = 0; i < 3; i++) {
        const cr = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 16), crackerMat);
        cr.position.set(-1.1, 1.02 + i * 0.05, 0.6);
        sg.add(cr);
      }
      const toyCols = [0xef6c6c, 0x5aa9e6, 0xffcf56, 0x7bc96f];
      for (let i = 0; i < 4; i++) {
        const toy = new THREE.Mesh(
          new THREE.SphereGeometry(0.2, 10, 8),
          new THREE.MeshLambertMaterial({ color: toyCols[i] })
        );
        toy.position.set(0.0 + i * 0.5, 1.18, 0.65);
        sg.add(toy);
      }
    }

    g.add(sg);
    colliders.push({ minX: s.x - 2.5, maxX: s.x + 2.5, minZ: s.z - 1.5, maxZ: s.z + 1.5 });
    const potX = s.x + 2.55*Math.cos(s.rotY) + 1.25*Math.sin(s.rotY);
    const potZ = s.z - 2.55*Math.sin(s.rotY) + 1.25*Math.cos(s.rotY);
    colliders.push({minX:potX-.25,maxX:potX+.25,minZ:potZ-.25,maxZ:potZ+.25});
    const foodMap = {
      sweets: { foodType: 'sweets', foodLabel: 'ขนมไทยโบราณ' },
      jars: { foodType: 'jar', foodLabel: 'โอ่งมังกรจิ๋ว' },
      oliang: { foodType: 'drink', foodLabel: 'โอเลี้ยง & ปังปิ้ง' },
      noodle: { foodType: 'noodle', foodLabel: 'บะหมี่เกี๊ยวร้อน ๆ' },
      squid: { foodType: 'skewer', foodLabel: 'โตเกียว & หมึกบด' },
      toys: { foodType: 'snack', foodLabel: 'ข้าวเกรียบว่าว' },
    };
    const fm = foodMap[s.kind] || { foodType: 'snack', foodLabel: 'ของอร่อย' };
    marketStalls.push({ id: s.id, x: s.x, z: s.z, name: s.title, story: s.story, foodType: fm.foodType, foodLabel: fm.foodLabel });
  });

  // 5) Riverside Wooden Dining Tables & Benches overlooking Mae Klong River
  for (const tx of [56.0, 81.0]) {
    const tg = new THREE.Group();
    tg.position.set(tx, 0.12, 17.5);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 1.1), woodCounter);
    top.position.y = 0.78;
    top.castShadow = true;
    tg.add(top);
    for (const lx of [-1.0, 1.0]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.76, 0.9), woodDark);
      leg.position.set(lx, 0.38, 0);
      tg.add(leg);
    }
    for (const bz of [-0.95, 0.95]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 0.38), woodCounter);
      bench.position.set(0, 0.44, bz);
      tg.add(bench);
    }
    g.add(tg);
    colliders.push({ minX: tx - 1.3, maxX: tx + 1.3, minZ: 16.85, maxZ: 18.15 });
    diningTables.push({
      id: `river_table_${tx}`,
      x: tx,
      z: 17.5,
      seatX: tx,
      seatZ: 16.5,
      seatRot: 0,
      mealX: tx, mealY: .97, mealZ: 17.25, exitX: tx, exitZ: 15.7,
      label: 'โต๊ะไม้ริมน้ำแม่กลอง',
    });
  }

  // 6) 2 Gently Bobbing Traditional Wooden River Boats on Mae Klong River
  const boatWood = new THREE.MeshStandardMaterial({ color: 0x7a4c28, roughness: 0.8 });
  const boatTrim = new THREE.MeshLambertMaterial({ color: 0xd94b38 });
  for (const bInfo of [
    { x: 45, z: 27.5, phase: 0.0 },
    { x: 71, z: 29.0, phase: 2.1 },
  ]) {
    const bg = new THREE.Group();
    bg.position.set(bInfo.x, -0.32, bInfo.z);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.55, 1.65), boatWood);
    bg.add(hull);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.14, 1.72), boatTrim);
    stripe.position.y = 0.2;
    bg.add(stripe);
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.12, 1.8),
      new THREE.MeshLambertMaterial({ map: awningTex })
    );
    canopy.position.set(-0.3, 1.35, 0);
    bg.add(canopy);
    for (const px of [-1.4, 1.0]) {
      for (const pz of [-0.75, 0.75]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 6), woodDark);
        p.position.set(px, 0.8, pz);
        bg.add(p);
      }
    }
    g.add(bg);
    animated.boats.push({ mesh: bg, baseY: -0.32, phase: bInfo.phase });
  }

  scene.add(g);
}


// =========================================================================
// COZY SEATED GRANDPAS & GRANDMAS IN FRONT OF HOUSES (คุณตาคุณยายนั่งหน้าบ้านขายของ)
// =========================================================================
function buildSeatedElderlyVendor(cfg) {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4cfa9, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: cfg.hairColor || 0xe6e4de, roughness: 0.85 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: cfg.shirtColor, roughness: 0.8 });
  const apronMat = new THREE.MeshStandardMaterial({ color: cfg.apronColor || 0xfaf3e3, roughness: 0.85 });
  const lowerMat = new THREE.MeshStandardMaterial({ color: cfg.lowerColor || 0x5c4a3d, roughness: 0.85 });
  const stoolMat = new THREE.MeshStandardMaterial({ color: cfg.stoolColor || 0x9c6639, roughness: 0.78 });
  const sandalMat = new THREE.MeshLambertMaterial({ color: 0x6e472b });
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x2b1d14 });
  const cheekMat = new THREE.MeshBasicMaterial({ color: 0xf29a9a });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x8a6d3b, metalness: 0.55, roughness: 0.3 });

  // Classic low wooden/plastic stool
  const stoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.06, 12), stoolMat);
  stoolSeat.position.set(0, 0.44, 0);
  stoolSeat.castShadow = true;
  root.add(stoolSeat);
  for (const [lx, lz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.44, 6), stoolMat);
    leg.position.set(lx, 0.22, lz);
    root.add(leg);
  }

  // Seated hips & bent legs resting comfortably forward
  const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.27, 0.22, 12), lowerMat);
  hips.position.set(0, 0.56, 0.02);
  root.add(hips);

  for (const side of [-0.13, 0.13]) {
    // Thigh going forward
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.09, 0.38, 10), lowerMat);
    thigh.rotation.x = Math.PI / 2;
    thigh.position.set(side, 0.56, 0.22);
    root.add(thigh);
    // Lower leg down to ground
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.42, 10), lowerMat);
    shin.position.set(side, 0.33, 0.39);
    root.add(shin);
    // Cozy slipper/sandal
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.22), sandalMat);
    foot.position.set(side, 0.06, 0.43);
    root.add(foot);
  }

  // Slightly cozy rounded torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.27, 0.56, 12), shirtMat);
  torso.position.set(0, 0.9, 0);
  torso.castShadow = true;
  root.add(torso);

  // Warm apron tied at front
  const apron = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.38, 0.07), apronMat);
  apron.position.set(0, 0.84, 0.22);
  root.add(apron);

  // Cute round head with silver hair, rosy cheeks, spectacles & warm smile
  const head = new THREE.Group();
  head.position.set(0, 1.42, 0.02);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), skinMat);

  // Warm dual-sparkle catchlights, gentle arched eyebrows, and tiny cute nose
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const browMat = new THREE.MeshStandardMaterial({ color: 0x8c8780, roughness: 0.85 });
  for (const side of [-1, 1]) {
    const ex = side * 0.095;
    const g1 = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), glintMat);
    g1.position.set(ex + 0.014, 0.06, 0.285);
    const g2 = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), glintMat);
    g2.position.set(ex - 0.012, 0.036, 0.286);
    const brow = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, 5, 10, Math.PI * 0.8), browMat);
    brow.position.set(ex, 0.105, 0.258);
    brow.rotation.z = side < 0 ? 0.12 : -0.12;
    head.add(g1, g2, brow);
  }
  const tinyNose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), skinMat);
  tinyNose.position.set(0, 0.012, 0.282);
  head.add(tinyNose);
  skull.castShadow = true;
  head.add(skull);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.295, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairCap.rotation.x = -0.18;
  head.add(hairCap);

  if (cfg.hairStyle === 'bun') {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), hairMat);
    bun.position.set(0, 0.14, -0.24);
    head.add(bun);
    const pin = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.02, 6, 12),
      new THREE.MeshLambertMaterial({ color: 0xd96b52 })
    );
    pin.position.set(0, 0.14, -0.21);
    head.add(pin);
  } else if (cfg.hairStyle === 'hat') {
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.48, 0.04, 16),
      new THREE.MeshLambertMaterial({ color: 0xdcb474 })
    );
    brim.position.set(0, 0.24, 0);
    head.add(brim);
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, 0.16, 14),
      new THREE.MeshLambertMaterial({ color: 0xc99c58 })
    );
    crown.position.set(0, 0.33, 0);
    head.add(crown);
  } else if (cfg.hairStyle === 'bob') {
    for (const sx of [-0.24, 0.24]) {
      const side = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), hairMat);
      side.position.set(sx, -0.02, -0.04);
      head.add(side);
    }
  }

  for (const ex of [-0.095, 0.095]) {
    // Kindly curved smiling eyes
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), darkMat);
    eye.scale.set(1.25, 0.7, 0.6);
    eye.position.set(ex, 0.03, 0.255);
    head.add(eye);

    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), cheekMat);
    cheek.scale.set(1.25, 0.65, 0.4);
    cheek.position.set(ex * 1.45, -0.045, 0.24);
    head.add(cheek);

    if (cfg.glasses) {
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.012, 6, 14), glassMat);
      frame.position.set(ex, 0.03, 0.27);
      head.add(frame);
    }
  }
  if (cfg.glasses) {
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.014, 0.014), glassMat);
    bridge.position.set(0, 0.035, 0.275);
    head.add(bridge);
  }
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.048, 0.011, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0xa64b3c })
  );
  smile.rotation.z = Math.PI;
  smile.position.set(0, -0.065, 0.26);
  head.add(smile);

  root.add(head);

  // Arms: left resting near knee, right waving warmly / holding fan or ladle
  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.3, 4, 8), skinMat);
  leftArm.position.set(-0.29, 0.84, 0.14);
  leftArm.rotation.x = -0.45;
  leftArm.rotation.z = 0.2;
  root.add(leftArm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.28, 1.06, 0.06);
  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.32, 4, 8), skinMat);
  rightArm.position.set(0, -0.16, 0.04);
  rightArmPivot.add(rightArm);

  if (cfg.holdsFan) {
    const fan = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.14, 0.025, 10),
      new THREE.MeshLambertMaterial({ color: 0xe6c07b })
    );
    fan.rotation.x = Math.PI / 2;
    fan.position.set(0.04, -0.38, 0.12);
    rightArmPivot.add(fan);
  } else if (cfg.holdsLadle) {
    const ladleHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.36, 6),
      new THREE.MeshStandardMaterial({ color: 0xc9d0d6, metalness: 0.7, roughness: 0.3 })
    );
    ladleHandle.rotation.x = 0.8;
    ladleHandle.position.set(0.02, -0.32, 0.18);
    rightArmPivot.add(ladleHandle);
    const ladleCup = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xc9d0d6, metalness: 0.7, roughness: 0.3 })
    );
    ladleCup.scale.set(1, 0.55, 1);
    ladleCup.position.set(0.02, -0.42, 0.31);
    rightArmPivot.add(ladleCup);
  }
  root.add(rightArmPivot);

  const bubble = makeVendorBubbleSprite(cfg.greeting);
  const bubbleBaseY = 2.08;
  bubble.position.set(0, bubbleBaseY, 0.08);
  root.add(bubble);

  return { root, head, rightArm: rightArmPivot, bubble, bubbleBaseY };
}

function buildFrontHouseElderlyShops(scene, awningRedTex, animated, colliders, marketStalls, diningTables, nightLights) {
  const spots = [
    {
      id: 'house_noodle_jam',
      x: -9.8,
      z: -34,
      rotY: Math.PI / 2,
      title: 'ก๋วยเตี๋ยวหน้าบ้าน ยายแจ่ม',
      story: 'ยายแจ่มนั่งหน้าบ้านต้มน้ำซุปกระดูกหมูหอมกรุ่น ขายก๋วยเตี๋ยวให้เด็กแถวนี้มานานกว่า 30 ปี',
      kind: 'noodle_cart',
      signBg: '#8c2d23',
      umbrellaCol: 0xc94a38,
      vendor: {
        hairStyle: 'bun',
        glasses: true,
        holdsLadle: true,
        shirtColor: 0xf2b5c4,
        apronColor: 0xfff8eb,
        lowerColor: 0x5c3e52,
        stoolColor: 0x2c6eb5,
        greeting: 'ก๋วยเตี๋ยวร้อน ๆ นั่งกินก่อนลูก~',
      },
    },
    {
      id: 'house_khanomkrok_boon',
      x: 9.8,
      z: -34,
      rotY: -Math.PI / 2,
      title: 'ขนมครก & ชาเย็น ตาบุญ',
      story: 'ตาบุญนั่งหน้าบ้านแคะขนมครกเตาถ่านกรอบนอกนุ่มใน คู่ชาเย็นหวานกำลังดี',
      kind: 'khanom_krok',
      signBg: '#2e5d40',
      umbrellaCol: 0x3b7a57,
      vendor: {
        hairStyle: 'hat',
        glasses: true,
        holdsFan: true,
        shirtColor: 0xe6d7b8,
        apronColor: 0x7a5436,
        lowerColor: 0x453e35,
        stoolColor: 0xb54434,
        greeting: 'ขนมครกร้อน ๆ เพิ่งแคะเลยจ้า',
      },
    },
    {
      id: 'house_meatball_kham',
      x: -9.8,
      z: -48,
      rotY: Math.PI / 2,
      title: 'ลูกชิ้นปิ้งหน้าบ้าน ยายคำ',
      story: 'ยายคำปิ้งลูกชิ้นไม้ละ 5 บาท น้ำจิ้มมะขามเคี่ยวเองหน้าตึกแถวทุกเย็นหลังเลิกเรียน',
      kind: 'meatball',
      signBg: '#6b3e1b',
      umbrellaCol: 0xd97b29,
      vendor: {
        hairStyle: 'bob',
        glasses: false,
        holdsFan: true,
        shirtColor: 0xa6d8b9,
        apronColor: 0xfcf5e6,
        lowerColor: 0x3d4d44,
        stoolColor: 0x9c6639,
        greeting: 'ลูกชิ้นปิ้งน้ำจิ้มเด็ดนะหลาน',
      },
    },
    {
      id: 'house_shavedice_sri',
      x: 9.8,
      z: -62,
      rotY: -Math.PI / 2,
      title: 'น้ำแข็งไสหน้าบ้าน ยายศรี',
      story: 'ยายศรีหมุนเครื่องไสน้ำแข็งโบราณ ราดน้ำแดงเฮลซ์บลูบอยใส่นมข้นเย็นชื่นใจ',
      kind: 'shaved_ice',
      signBg: '#2b4c7e',
      umbrellaCol: 0x3866a3,
      vendor: {
        hairStyle: 'bun',
        glasses: true,
        holdsFan: true,
        shirtColor: 0xcfe2f5,
        apronColor: 0xfff8eb,
        lowerColor: 0x444b5e,
        stoolColor: 0xd96b27,
        greeting: 'น้ำแข็งไสเย็น ๆ ดับร้อนจ้า~',
      },
    },
    {
      id: 'house_bamee_ama',
      x: -9.8,
      z: -90,
      rotY: Math.PI / 2,
      title: 'บะหมี่เกี๊ยวหน้าบ้าน อาม่าอ้วน',
      story: 'อาม่าอ้วนนั่งเฝ้ารถเข็นบะหมี่เกี๊ยวหมูแดงสีแดงสด พิเศษลูกชิ้นให้หลาน ๆ เสมอ',
      kind: 'noodle_cart',
      signBg: '#8c2d23',
      umbrellaCol: 0xa62626,
      vendor: {
        hairStyle: 'bob',
        glasses: true,
        holdsLadle: true,
        shirtColor: 0xf5d78e,
        apronColor: 0xfaf3e3,
        lowerColor: 0x4c4036,
        stoolColor: 0x2c6eb5,
        greeting: 'บะหมี่เกี๊ยวหมูแดงพิเศษให้เลย',
      },
    },
    {
      id: 'house_banana_noi',
      x: 9.8,
      z: -202,
      rotY: -Math.PI / 2,
      title: 'กล้วยทอดหน้าบ้าน ยายน้อย',
      story: 'ยายน้อยทอดกล้วยแขกและมันทอดกรอบ ๆ หอมงาขาว อยู่หน้าบ้านใกล้ตลาดสนามหญ้า',
      kind: 'khanom_krok',
      signBg: '#7a451c',
      umbrellaCol: 0xc96e2c,
      vendor: {
        hairStyle: 'bun',
        glasses: false,
        holdsFan: true,
        shirtColor: 0xd4a5d9,
        apronColor: 0xfff8eb,
        lowerColor: 0x523d52,
        stoolColor: 0x9c6639,
        greeting: 'กล้วยทอดกรอบ ๆ จ้าลูก',
      },
    },
  ];

  const woodDark = new THREE.MeshStandardMaterial({ color: 0x6f4728, roughness: 0.85 });
  const woodLight = new THREE.MeshStandardMaterial({ color: 0xb5814f, roughness: 0.78 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd6dde2, metalness: 0.65, roughness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xe3f6ff, transparent: true, opacity: 0.62, roughness: 0.15 });
  const potMat = new THREE.MeshStandardMaterial({ color: 0xb85d38, roughness: 0.75 });
  const flowerMat = new THREE.MeshLambertMaterial({ color: 0xffb72b });

  spots.forEach((sp, idx) => {
    const g = new THREE.Group();
    g.position.set(sp.x, 0.12, sp.z);
    g.rotation.y = sp.rotY;

    // 1) Cute seated grandpa/grandma sitting slightly beside/behind the front-of-house cart
    const vObj = buildSeatedElderlyVendor(sp.vendor);
    vObj.root.position.set(-0.95, 0, -0.25);
    vObj.root.rotation.y = 0.25;
    g.add(vObj.root);
    animated.vendors.push({
      head: vObj.head,
      rightArm: vObj.rightArm,
      bubble: vObj.bubble,
      bubbleBaseY: vObj.bubbleBaseY,
      phase: 2.0 + idx * 1.1,
    });

    // 2) Food Cart / Cooking Table right in front of the house
    if (sp.kind === 'noodle_cart') {
      const cartBody = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, 0.82, 0.92),
        new THREE.MeshStandardMaterial({ color: 0x9e3226, roughness: 0.75 })
      );
      cartBody.position.set(0.35, 0.56, 0.15);
      cartBody.castShadow = true;
      g.add(cartBody);

      // Tiny spoked cart wheels
      for (const wx of [-0.3, 1.0]) {
        const wheel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12),
          new THREE.MeshLambertMaterial({ color: 0x333333 })
        );
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(wx, 0.24, 0.62);
        g.add(wheel);
      }

      // Glass noodle display cabinet
      const glassBox = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.68, 0.58), glassMat);
      glassBox.position.set(0.0, 1.31, 0.12);
      g.add(glassBox);

      // Steaming noodle broth pot
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.36, 12), steelMat);
      pot.position.set(0.8, 1.15, 0.16);
      g.add(pot);

      // Stacked ceramic noodle bowls
      const bowlMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      for (let b = 0; b < 3; b++) {
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.08, 0.07, 10), bowlMat);
        bowl.position.set(0.8, 1.0 + b * 0.06, -0.18);
        g.add(bowl);
      }

      // Cute wooden sign on front of noodle cart
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.44, 0.06),
        new THREE.MeshBasicMaterial({ map: makeSignTexture(sp.title, '', sp.signBg, '#ffeaa7') })
      );
      sign.position.set(0.35, 0.62, 0.64);
      g.add(sign);
    } else if (sp.kind === 'khanom_krok') {
      const table = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.72, 0.85), woodLight);
      table.position.set(0.35, 0.36, 0.15);
      table.castShadow = true;
      g.add(table);
      // Black cast-iron Khanom Krok pan / wok
      const pan = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.32, 0.14, 14),
        new THREE.MeshLambertMaterial({ color: 0x2c2e33 })
      );
      pan.position.set(0.1, 0.79, 0.15);
      g.add(pan);
      // Bamboo basket of golden crispy snacks
      const basket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.22, 0.12, 12),
        new THREE.MeshLambertMaterial({ color: 0xd9b36c })
      );
      basket.position.set(0.75, 0.78, 0.15);
      g.add(basket);
      const snacks = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 8, 6),
        new THREE.MeshLambertMaterial({ color: 0xf2ba49 })
      );
      snacks.scale.set(1, 0.55, 1);
      snacks.position.set(0.75, 0.86, 0.15);
      g.add(snacks);
    } else if (sp.kind === 'meatball') {
      const table = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.74, 0.82), woodLight);
      table.position.set(0.35, 0.37, 0.15);
      table.castShadow = true;
      g.add(table);
      const grill = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.18, 0.44),
        new THREE.MeshLambertMaterial({ color: 0x3b3b3b })
      );
      grill.position.set(0.15, 0.83, 0.15);
      g.add(grill);
      const embers = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.04, 0.36),
        new THREE.MeshBasicMaterial({ color: 0xff5a26 })
      );
      embers.position.set(0.15, 0.93, 0.15);
      g.add(embers);
      const jar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.28, 10),
        new THREE.MeshLambertMaterial({ color: 0xd9534f })
      );
      jar.position.set(0.82, 0.88, 0.15);
      g.add(jar);
    } else if (sp.kind === 'shaved_ice') {
      const table = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.74, 0.82), woodLight);
      table.position.set(0.35, 0.37, 0.15);
      table.castShadow = true;
      g.add(table);
      // Colorful syrup bottles (น้ำแดง น้ำเขียว น้ำส้ม)
      const sCols = [0xe84855, 0x4caf50, 0xf5a623];
      for (let i = 0; i < 3; i++) {
        const bot = new THREE.Mesh(
          new THREE.CylinderGeometry(0.065, 0.07, 0.32, 8),
          new THREE.MeshLambertMaterial({ color: sCols[i] })
        );
        bot.position.set(0.0 + i * 0.24, 0.9, 0.15);
        g.add(bot);
      }
      const machine = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.42, 10), steelMat);
      machine.position.set(0.82, 0.95, 0.15);
      g.add(machine);
    }

    // 3) Little customer folding stool & warm patio umbrella shading grandma/grandpa
    const cStool = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.18, 0.38, 10),
      new THREE.MeshLambertMaterial({ color: 0x3b82c4 })
    );
    cStool.position.set(0.55, 0.19, 1.05);
    g.add(cStool);

    const umbPole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.75, 8), woodDark);
    umbPole.position.set(-0.25, 1.38, -0.35);
    g.add(umbPole);
    const umbTop = new THREE.Mesh(
      new THREE.ConeGeometry(1.75, 0.65, 10),
      new THREE.MeshStandardMaterial({ color: sp.umbrellaCol, roughness: 0.8 })
    );
    umbTop.position.set(-0.25, 2.85, -0.35);
    umbTop.castShadow = true;
    g.add(umbTop);

    // 4) Potted marigold flowers for homely Thai warmth
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.26, 8), potMat);
    pot.position.set(-1.55, 0.13, 0.3);
    g.add(pot);
    const flower = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), flowerMat);
    flower.position.set(-1.55, 0.35, 0.3);
    g.add(flower);

    // Warm bulb under umbrella for evening/night cozy roadside glow
    const shopBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe494 })
    );
    shopBulb.position.set(-0.25, 2.48, -0.35);
    g.add(shopBulb);
    if (idx < 4) {
      const sl = new THREE.PointLight(0xffcf78, 0.2, 24, 1.4);
      sl.position.set(sp.x, 2.6, sp.z);
      scene.add(sl);
      nightLights.push({ light: sl, morning: 0.15, evening: 1.5, night: 2.6 });
    }
    scene.add(g);
    // rotated cart, vendor and low props; canopy stays overhead.
    const corners = [[-1.75,-.75],[-1.75,1.25],[1.25,-.75],[1.25,1.25]].map(([lx,lz])=>[
      sp.x+lx*Math.cos(sp.rotY)+lz*Math.sin(sp.rotY),
      sp.z-lx*Math.sin(sp.rotY)+lz*Math.cos(sp.rotY)]);
    colliders.push({minX:Math.min(...corners.map(p=>p[0])),maxX:Math.max(...corners.map(p=>p[0])),minZ:Math.min(...corners.map(p=>p[1])),maxZ:Math.max(...corners.map(p=>p[1]))});
    const hFoodMap = {
      noodle_cart: { foodType: 'noodle', foodLabel: 'ก๋วยเตี๋ยวร้อน ๆ' },
      khanom_krok: { foodType: 'snack', foodLabel: 'ขนมครก/กล้วยทอด' },
      meatball: { foodType: 'skewer', foodLabel: 'ลูกชิ้นปิ้งไม้ละ 5 บาท' },
      shaved_ice: { foodType: 'shaved_ice', foodLabel: 'น้ำแข็งไสน้ำแดง' },
    };
    const hfm = hFoodMap[sp.kind] || { foodType: 'snack', foodLabel: 'ของกินหน้าบ้าน' };
    marketStalls.push({ id: sp.id, x: sp.x, z: sp.z, name: sp.title, story: sp.story, foodType: hfm.foodType, foodLabel: hfm.foodLabel });

    // 5) Cozy Roadside Dining Table with Condiment Caddy (พวงเครื่องปรุง) & 2 Plastic Stools right beside the shop!
    const dtz = sp.z + 2.9;
    const dtg = new THREE.Group();
    dtg.position.set(sp.x, 0.12, dtz);

    const foldTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.08, 1.35),
      new THREE.MeshStandardMaterial({ color: idx % 2 === 0 ? 0xe8eff5 : 0xf2e4cc, roughness: 0.45, metalness: 0.15 })
    );
    foldTop.position.y = 0.72;
    foldTop.castShadow = true;
    foldTop.receiveShadow = true;
    dtg.add(foldTop);

    for (const [lx, lz] of [[-0.45, -0.52], [0.45, -0.52], [-0.45, 0.52], [0.45, 0.52]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 6), steelMat);
      leg.position.set(lx, 0.36, lz);
      dtg.add(leg);
    }

    // Mini Thai condiment caddy (พวงเครื่องปรุง 4 ช่อง: พริกป่น น้ำตาล น้ำส้ม น้ำปลา)
    const caddyBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 10), steelMat);
    caddyBase.position.set(0, 0.78, 0);
    dtg.add(caddyBase);
    const jarCols = [0xc93b2b, 0xfaf7f0, 0xf0d68a, 0x7a421d];
    for (let j = 0; j < 4; j++) {
      const ang = (j / 4) * Math.PI * 2;
      const cJar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.036, 0.1, 8),
        new THREE.MeshLambertMaterial({ color: jarCols[j] })
      );
      cJar.position.set(Math.cos(ang) * 0.065, 0.84, Math.sin(ang) * 0.065);
      dtg.add(cJar);
    }

    // 2 plastic stools (north & south of table)
    const stoolCol = idx % 2 === 0 ? 0x3b82c4 : 0xd9534f;
    for (const sz of [-0.92, 0.92]) {
      const st = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.18, 0.42, 10),
        new THREE.MeshLambertMaterial({ color: stoolCol })
      );
      st.position.set(0, 0.21, sz);
      dtg.add(st);
    }

    scene.add(dtg);
    colliders.push({ minX: sp.x - 0.62, maxX: sp.x + 0.62, minZ: dtz - 0.72, maxZ: dtz + 0.72 });
    diningTables.push({
      id: `road_table_${sp.id}`,
      x: sp.x,
      z: dtz,
      seatX: sp.x,
      seatZ: dtz + 0.92,
      seatRot: Math.PI,
      mealX: sp.x, mealY: .88, mealZ: dtz+.20, exitX: sp.x, exitZ: dtz+1.55,
      label: `โต๊ะนั่งกินข้างร้าน${sp.title.split(' ').pop()}`,
    });
  });
}


// =========================================================================
// WARM LANTERN GLOW HALOS & AUTHENTIC THAI STREETSCAPE DETAILS
// =========================================================================
let _sharedHaloTex = null;
function makeWarmHaloSprite(hexColor = 0xffcf66, size = 1.2) {
  if (!_sharedHaloTex) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 248, 220, 0.85)');
    grad.addColorStop(0.35, 'rgba(255, 205, 110, 0.42)');
    grad.addColorStop(1, 'rgba(255, 180, 80, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    _sharedHaloTex = new THREE.CanvasTexture(c);
  }
  const mat = new THREE.SpriteMaterial({
    map: _sharedHaloTex,
    color: hexColor,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(size, size, 1);
  return sp;
}

function buildThaiStreetscapeDetails(scene) {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xbab7b0, roughness: 0.9 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x4e545c, roughness: 0.6, metalness: 0.4 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x2b2d30 });

  // 1) Classic Thai concrete utility poles + crossarms + sagging powerlines along Si Suriyawong Rd
  const poleZList = [];
  for (let z = -22; z >= -262; z -= 24) poleZList.push(z);

  for (const side of [-1, 1]) {
    const px = side * 11.4;
    for (let i = 0; i < poleZList.length; i++) {
      const pz = poleZList[i];
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.24, 7.6, 0.24), concreteMat);
      pole.position.set(px, 3.8, pz);
      pole.castShadow = true;
      g.add(pole);

      // Upper & lower utility crossarms
      for (const cy of [6.9, 6.2]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.1), ironMat);
        arm.position.set(px, cy, pz);
        g.add(arm);
      }

      // Sagging powerlines between consecutive poles
      if (i < poleZList.length - 1) {
        const nextZ = poleZList[i + 1];
        for (const [wxOff, wy] of [[-0.5, 6.92], [0.5, 6.92], [0.0, 6.22]]) {
          const pts = [];
          for (let s = 0; s <= 6; s++) {
            const t = s / 6;
            const wz = pz + (nextZ - pz) * t;
            const sag = Math.sin(t * Math.PI) * 0.42;
            pts.push(new THREE.Vector3(px + wxOff, wy - sag, wz));
          }
          g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
        }
      }
    }
  }

  // 2) Vertical Protruding Thai Shophouse Signboards (ป้ายร้านยื่นริมถนนศรีสุริยวงศ์)
  const signCatalog = [
    { title: 'ร้านยา', sub: 'เภสัชกร', bg: '#1f6f50' },
    { title: 'ตัดผมชาย', sub: 'คลาสสิก', bg: '#244f8c' },
    { title: 'กาแฟโบราณ', sub: 'โอเลี้ยง', bg: '#6e3d1e' },
    { title: 'เครื่องเขียน', sub: 'สมุด-ดินสอ', bg: '#8c2d23' },
    { title: 'โชห่วย', sub: 'ของชำ', bg: '#7a4b1e' },
    { title: 'ซ่อมจักรยาน', sub: 'เติมลม', bg: '#325a75' },
  ];
  let sIdx = 0;
  for (let z = -34; z >= -202; z -= 28) {
    for (const side of [-1, 1]) {
      const info = signCatalog[sIdx % signCatalog.length];
      sIdx++;
      const sx = side * 11.75;
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), ironMat);
      bracket.position.set(sx + side * 0.45, 5.15, z);
      g.add(bracket);
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(1.35, 0.72, 0.14),
        new THREE.MeshBasicMaterial({ map: makeSignTexture(info.title, info.sub, info.bg, '#fff8e0') })
      );
      board.position.set(sx, 5.15, z);
      board.castShadow = true;
      g.add(board);
    }
  }

  scene.add(g);
}


function makeWaterReflectionTexture(hexColor = 0xffc864) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  const col = new THREE.Color(hexColor);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);

  const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
  vGrad.addColorStop(0.0, `rgba(${r},${g},${b},0.85)`);
  vGrad.addColorStop(0.35, `rgba(${r},${g},${b},0.48)`);
  vGrad.addColorStop(0.75, `rgba(${r},${g},${b},0.16)`);
  vGrad.addColorStop(1.0, `rgba(${r},${g},${b},0.0)`);
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, 128, 256);

  // Horizontal shimmering water-ripple bands
  ctx.globalCompositeOperation = 'destination-in';
  for (let y = 0; y < 256; y += 6) {
    const t = y / 256;
    const bandW = (0.36 + 0.52 * (1 - t * 0.65)) * 128;
    const wobble = Math.sin(y * 0.37) * 10;
    const x0 = (128 - bandW) * 0.5 + wobble;
    const hGrad = ctx.createLinearGradient(x0, 0, x0 + bandW, 0);
    hGrad.addColorStop(0, 'rgba(255,255,255,0)');
    hGrad.addColorStop(0.5, `rgba(255,255,255,${(0.9 - t * 0.55).toFixed(2)})`);
    hGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(x0, y, bandW, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildWaterNightReflections(scene, animated) {
  const g = new THREE.Group();
  const warmTex = makeWaterReflectionTexture(0xffc966);
  const coralTex = makeWaterReflectionTexture(0xff8e6b);
  const lanternTex = makeWaterReflectionTexture(0xffe082);
  const bridgeTex = makeWaterReflectionTexture(0xa8c9ff);

  const specs = [
    // Riverside Heritage Market (ตลาดเก่าโคยกี๊) glowing lantern & stall reflections
    { x: 28, z: 28.5, w: 3.4, len: 11.5, tex: warmTex, baseOpacity: 0.78 },
    { x: 34, z: 29.5, w: 4.0, len: 13.0, tex: coralTex, baseOpacity: 0.74 },
    { x: 40, z: 28.8, w: 3.6, len: 12.0, tex: lanternTex, baseOpacity: 0.80 },
    { x: 46, z: 30.0, w: 4.2, len: 13.5, tex: warmTex, baseOpacity: 0.76 },
    { x: 52, z: 29.2, w: 3.5, len: 12.2, tex: coralTex, baseOpacity: 0.72 },
    { x: 58, z: 29.8, w: 4.1, len: 13.2, tex: lanternTex, baseOpacity: 0.78 },
    { x: 64, z: 29.0, w: 3.6, len: 11.8, tex: warmTex, baseOpacity: 0.75 },
    { x: 70, z: 29.6, w: 3.8, len: 12.8, tex: coralTex, baseOpacity: 0.70 },
    { x: 76, z: 28.8, w: 3.4, len: 11.2, tex: lanternTex, baseOpacity: 0.72 },
    { x: 82, z: 29.2, w: 3.5, len: 11.6, tex: warmTex, baseOpacity: 0.68 },
    // Clock Tower & Riverside Pavilion promenade reflections
    { x: -16.5, z: 28.2, w: 3.8, len: 11.0, tex: warmTex, baseOpacity: 0.65 },
    { x: 0, z: 29.5, w: 4.8, len: 13.5, tex: lanternTex, baseOpacity: 0.72 },
    { x: 10.5, z: 28.6, w: 3.6, len: 11.5, tex: warmTex, baseOpacity: 0.66 },
    // Chulalongkorn railway bridge arch reflections further out in the river
    { x: -12, z: 42.5, w: 5.5, len: 14.0, tex: bridgeTex, baseOpacity: 0.42 },
    { x: 6, z: 42.5, w: 5.5, len: 14.0, tex: bridgeTex, baseOpacity: 0.42 },
    { x: 24, z: 42.5, w: 5.5, len: 14.0, tex: bridgeTex, baseOpacity: 0.42 },
    { x: 42, z: 42.5, w: 5.5, len: 14.0, tex: bridgeTex, baseOpacity: 0.42 },
  ];

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const mat = new THREE.MeshBasicMaterial({
      map: s.tex,
      transparent: true,
      opacity: s.baseOpacity * 0.06,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.len), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(s.x, -0.44, s.z);
    g.add(mesh);
    animated.waterReflections.push({
      mesh,
      baseX: s.x,
      baseOpacity: s.baseOpacity,
      targetOpacity: s.baseOpacity * 0.06,
      phase: i * 0.85,
      speed: 1.35 + (i % 4) * 0.25,
    });
  }
  scene.add(g);
}

function buildShophouseFrontProps(scene, animated, nightLights) {
  const g = new THREE.Group();
  const terraMat = new THREE.MeshStandardMaterial({ color: 0xb85c38, roughness: 0.78 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.95 });
  const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x3b7a37, roughness: 0.85 });
  const leafMidMat = new THREE.MeshStandardMaterial({ color: 0x4d9444, roughness: 0.82 });
  const bougPinkMat = new THREE.MeshStandardMaterial({ color: 0xd93878, roughness: 0.65 });
  const bougWarmMat = new THREE.MeshStandardMaterial({ color: 0xf27d3b, roughness: 0.65 });
  const teakMat = new THREE.MeshStandardMaterial({ color: 0x7d4c27, roughness: 0.75 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x2f353b, roughness: 0.5, metalness: 0.55 });
  const jarGlazeMat = new THREE.MeshStandardMaterial({ color: 0x6b3216, roughness: 0.26, metalness: 0.18 });
  const jarGoldMat = new THREE.MeshStandardMaterial({ color: 0xd9a23b, roughness: 0.35, metalness: 0.35 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x232528, roughness: 0.85 });
  const bikePaintMats = [
    new THREE.MeshStandardMaterial({ color: 0x2e7d8f, roughness: 0.4, metalness: 0.25 }),
    new THREE.MeshStandardMaterial({ color: 0xc94f3d, roughness: 0.4, metalness: 0.25 }),
    new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.4, metalness: 0.25 }),
  ];
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });

  // Helper: potted terracotta plant with leafy bush + optional bougainvillea flowers
  function addPottedPlant(x, z, hasFlowers, warmFlower) {
    const pg = new THREE.Group();
    pg.position.set(x, 0.12, z);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.20, 0.38, 10), terraMat);
    pot.position.y = 0.19;
    pot.castShadow = true;
    pot.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.30, 0.06, 10), terraMat);
    rim.position.y = 0.38;
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.04, 8), soilMat);
    soil.position.y = 0.37;
    pg.add(pot, rim, soil);

    const b1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), leafDarkMat);
    b1.position.set(0, 0.62, 0);
    b1.castShadow = true;
    const b2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), leafMidMat);
    b2.position.set(0.14, 0.82, 0.08);
    b2.castShadow = true;
    pg.add(b1, b2);

    if (hasFlowers) {
      const fMat = warmFlower ? bougWarmMat : bougPinkMat;
      for (const [fx, fy, fz] of [[-0.14, 0.84, 0.12], [0.16, 0.92, -0.06], [0.02, 0.72, 0.22], [-0.1, 0.68, -0.15]]) {
        const fl = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 6), fMat);
        fl.position.set(fx, fy, fz);
        pg.add(fl);
      }
    }
    g.add(pg);
  }

  // Helper: classic Thai wooden slatted bench
  function addWoodenBench(x, z, rotY) {
    const bg = new THREE.Group();
    bg.position.set(x, 0.12, z);
    bg.rotation.y = rotY;
    for (const lx of [-0.62, 0.62]) {
      const legF = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.06), ironMat);
      legF.position.set(lx, 0.22, 0.18);
      legF.castShadow = true;
      const legB = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.86, 0.06), ironMat);
      legB.position.set(lx, 0.43, -0.18);
      legB.castShadow = true;
      bg.add(legF, legB);
    }
    for (const sz of [-0.12, 0.0, 0.12]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.045, 0.095), teakMat);
      slat.position.set(0, 0.44, sz);
      slat.castShadow = true;
      slat.receiveShadow = true;
      bg.add(slat);
    }
    for (const by of [0.64, 0.79]) {
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.09, 0.045), teakMat);
      back.position.set(0, by, -0.18);
      back.castShadow = true;
      bg.add(back);
    }
    g.add(bg);
  }

  // Helper: iconic Ratchaburi glazed dragon jar sitting outside a house
  function addHouseDragonJar(x, z) {
    const jg = new THREE.Group();
    jg.position.set(x, 0.12, z);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), jarGlazeMat);
    body.scale.set(1.0, 1.18, 1.0);
    body.position.y = 0.42;
    body.castShadow = true;
    body.receiveShadow = true;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.032, 6, 14), jarGoldMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.44;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.10, 10), jarGlazeMat);
    rim.position.y = 0.84;
    jg.add(body, band, rim);
    g.add(jg);
  }

  // Helper: parked vintage Thai bicycle leaning beside shophouse
  function addParkedBicycle(x, z, rotY, colorIdx) {
    const cg = new THREE.Group();
    cg.position.set(x, 0.12, z);
    cg.rotation.y = rotY;
    cg.rotation.z = 0.12;
    const fMat = bikePaintMats[colorIdx % bikePaintMats.length];
    for (const wx of [-0.46, 0.46]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.035, 6, 14), tireMat);
      wheel.position.set(wx, 0.30, 0);
      wheel.castShadow = true;
      cg.add(wheel);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.92, 6), fMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.50, 0);
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.56, 6), fMat);
    fork.position.set(0.42, 0.56, 0);
    fork.rotation.z = 0.22;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 6), ironMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0.36, 0.82, 0);
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.20, 0.28), teakMat);
    basket.position.set(0.50, 0.72, 0);
    basket.castShadow = true;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.06, 0.12), ironMat);
    seat.position.set(-0.22, 0.74, 0);
    cg.add(bar, fork, handle, basket, seat);
    g.add(cg);
  }

  // Place varied props cleanly along shophouse fronts (x = ±12.2..12.6, keeping clear of vendor zones)
  let pIdx = 0;
  for (let z = -31; z >= -205; z -= 14) {
    for (const side of [-1, 1]) {
      const px = side * 11.15;
      const rotY = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      const kind = pIdx % 4;
      if (kind === 0) {
        addPottedPlant(px, z - 2.2, true, (pIdx % 8) === 0);
        addWoodenBench(px - side * 0.15, z + 1.8, rotY);
      } else if (kind === 1) {
        addHouseDragonJar(px, z - 1.8);
        addPottedPlant(px, z + 2.4, false, false);
      } else if (kind === 2) {
        addParkedBicycle(px - side * 0.65, z + 0.6, rotY + (side * 0.2), pIdx);
        addPottedPlant(px, z - 2.6, true, true);
      } else {
        addWoodenBench(px - side * 0.15, z - 1.6, rotY);
        addHouseDragonJar(px, z + 2.2);
      }

      // Warm hanging filament bulb + glow halo under each shophouse awning
      const bulbX = side * 11.25;
      const bulbY = 3.05;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 6), bulbMat);
      bulb.position.set(bulbX, bulbY, z);
      g.add(bulb);

      const halo = makeWarmHaloSprite(0xffd27d, 1.05);
      halo.position.set(bulbX, bulbY, z);
      halo.material.opacity = 0.06;
      g.add(halo);
      animated.porchHalos.push(halo);

      pIdx++;
    }
  }

  // Warm cozy street/porch PointLights illuminating elderly vendors & shophouse fronts at evening/night
  const avenueLightCoords = [
    [-9.8, -26],
    [9.8, -46],
    [-9.8, -72],
    [9.8, -102],
    [-9.8, -134],
  ];
  for (const [lx, lz] of avenueLightCoords) {
    const pl = new THREE.PointLight(0xffb85c, 0, 22, 1.7);
    pl.position.set(lx, 3.6, lz);
    scene.add(pl);
    nightLights.push({ light: pl, morning: 0.0, evening: 0.68, night: 1.55 });
  }

  scene.add(g);
}

function buildAmbientFireflies(scene, animated) {
  const count = 90;
  const positions = new Float32Array(count * 3);
  const basePositions = new Float32Array(count * 3);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    let x, y, z;
    if (i < 55) {
      // Clustered along Mae Klong Riverfront & Koikee Heritage Market
      x = -20 + Math.random() * 104;
      y = 0.7 + Math.random() * 3.4;
      z = 4 + Math.random() * 20;
    } else {
      // Drifting gently along Srisuriyawong Avenue trees & elderly vendor stalls
      x = (Math.random() < 0.5 ? -1 : 1) * (7.5 + Math.random() * 5.0);
      y = 0.9 + Math.random() * 3.2;
      z = -15 - Math.random() * 130;
    }
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;
    phases[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 248, 195, 1.0)');
  grad.addColorStop(0.35, 'rgba(255, 212, 102, 0.75)');
  grad.addColorStop(1, 'rgba(255, 190, 60, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const dotTex = new THREE.CanvasTexture(c);

  const mat = new THREE.PointsMaterial({
    map: dotTex,
    size: 0.42,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.userData = { basePositions, phases };
  scene.add(points);
  animated.fireflies = points;
}


let _sharedSteamTex = null;
function getSteamTexture() {
  if (_sharedSteamTex) return _sharedSteamTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255, 253, 246, 0.76)');
  g.addColorStop(0.45, 'rgba(248, 245, 238, 0.40)');
  g.addColorStop(1.0, 'rgba(248, 245, 238, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  _sharedSteamTex = new THREE.CanvasTexture(c);
  return _sharedSteamTex;
}

function addSteamSource(parent, x, y, z, steamPuffs, count = 5, rise = 1.45, baseSize = 0.42) {
  const tex = getSteamTexture();
  for (let i = 0; i < count; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(baseSize, baseSize, 1);
    parent.add(sprite);
    steamPuffs.push({
      sprite,
      ox: x,
      oy: y,
      oz: z,
      t: i / count,
      speed: 0.34 + (i % 3) * 0.05,
      rise,
      baseSize,
      maxOpacity: 0.58,
      phase: i * 1.4 + x * 0.3,
    });
  }
}

function buildVendorFoodAndSteamDetails(scene, animated) {
  if (!animated || !animated.steamPuffs) return;
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xdce2e6, roughness: 0.25, metalness: 0.75 });
  const brothMat = new THREE.MeshStandardMaterial({ color: 0x8c5624, roughness: 0.2, metalness: 0.1 });
  const bowlMat = new THREE.MeshStandardMaterial({ color: 0xfaf7ef, roughness: 0.35 });
  const noodleYellowMat = new THREE.MeshStandardMaterial({ color: 0xf2cb57, roughness: 0.65 });
  const porkRedMat = new THREE.MeshStandardMaterial({ color: 0xb33022, roughness: 0.38 });
  const herbGreenMat = new THREE.MeshStandardMaterial({ color: 0x4b993d, roughness: 0.7 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a4b25, roughness: 0.75 });
  const glassJarMat = new THREE.MeshStandardMaterial({ color: 0xe6f4fa, transparent: true, opacity: 0.55, roughness: 0.15 });

  // Detailed Noodle Cart Toppings & Rising Broth Steam for ยายแจ่ม (-9.8, -34) and อาม่าอ้วน (-9.8, -90)
  for (const [nx, nz] of [[-9.8, -34], [-9.8, -90]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.34, 12), steelMat);
    pot.position.set(nx + 0.72, 1.16, nz - 0.32);
    pot.castShadow = true;
    const broth = new THREE.Mesh(new THREE.CircleGeometry(0.21, 12), brothMat);
    broth.rotation.x = -Math.PI / 2;
    broth.position.set(nx + 0.72, 1.335, nz - 0.32);
    const ladle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.46, 6), steelMat);
    ladle.position.set(nx + 0.80, 1.44, nz - 0.26);
    ladle.rotation.z = -0.38;
    g.add(pot, broth, ladle);

    // Rising warm noodle broth steam right out of the pot!
    addSteamSource(g, nx + 0.72, 1.38, nz - 0.32, animated.steamPuffs, 7, 1.8, 0.52);

    for (let bi = 0; bi < 3; bi++) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.09, 0.09, 10), bowlMat);
      bowl.position.set(nx + 0.72, 1.04 + bi * 0.065, nz + 0.35);
      g.add(bowl);
    }
    const noodlePile = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), noodleYellowMat);
    noodlePile.scale.set(1.0, 0.6, 1.0);
    noodlePile.position.set(nx + 0.68, 1.24, nz + 0.02);
    const porkStrip = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 4, 6), porkRedMat);
    porkStrip.position.set(nx + 0.74, 1.56, nz + 0.14);
    const herbBowl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), herbGreenMat);
    herbBowl.scale.set(1.0, 0.45, 1.0);
    herbBowl.position.set(nx + 0.92, 1.05, nz + 0.12);
    g.add(noodlePile, porkStrip, herbBowl);

    for (const jz of [0.54, 0.68]) {
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.13, 8), glassJarMat);
      jar.position.set(nx + 0.92, 1.06, nz + jz);
      g.add(jar);
    }
  }

  // Charcoal steam / warm aroma wisps for ตาบุญ (ขนมครก), ยายคำ (ลูกชิ้นปิ้ง), ยายน้อย (กล้วยทอด)
  addSteamSource(g, 9.05, 1.24, -34.0, animated.steamPuffs, 5, 1.35, 0.40);
  addSteamSource(g, -9.05, 1.26, -48.0, animated.steamPuffs, 6, 1.55, 0.44);
  addSteamSource(g, 9.05, 1.24, -202.0, animated.steamPuffs, 5, 1.35, 0.40);

  const krokTray = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 12), woodMat);
  krokTray.position.set(9.05, 1.04, -33.65);
  g.add(krokTray);
  for (let ki = 0; ki < 6; ki++) {
    const a = (ki / 6) * Math.PI * 2;
    const krok = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), new THREE.MeshStandardMaterial({ color: 0xf7e4a8, roughness: 0.6 }));
    krok.scale.set(1, 0.55, 1);
    krok.position.set(9.05 + Math.cos(a) * 0.12, 1.08, -33.65 + Math.sin(a) * 0.12);
    g.add(krok);
  }

  // Rising steam at Koikee Riverside Market (อาแปะเฮง ก๋วยเตี๋ยวเรือ & ยายนิด โตเกียวเตาถ่าน)
  addSteamSource(g, 58.0, 1.35, 14.5, animated.steamPuffs, 6, 1.65, 0.46);
  addSteamSource(g, 42.0, 1.30, 14.5, animated.steamPuffs, 5, 1.35, 0.40);

  scene.add(g);
}

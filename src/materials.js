// Materiales realistas de la mesa: madera lacada, metal cepillado, cromo, plásticos y gomas.
// Las fotos de madera y el HDRI de estudio son de Poly Haven (CC0), en public/textures/.
// El metal cepillado se genera aquí con ruido, así no hace falta otra textura.
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

const BASE = `${import.meta.env.BASE_URL}textures/`;
const loader = new THREE.TextureLoader();
const cache = new Map();

// Textura cargada una sola vez; cada material se lleva su copia con su propia repetición
// (las copias comparten la imagen y se actualizan cuando termina de cargar).
function tex(name, { srgb = false, repeat = [1, 1], rotation = 0 } = {}) {
  let entry = cache.get(name);
  if (!entry) {
    entry = { clones: [] };
    entry.base = loader.load(BASE + name, () => entry.clones.forEach((c) => (c.needsUpdate = true)));
    cache.set(name, entry);
  }
  const t = entry.base.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.repeat.set(...repeat);
  t.rotation = rotation;
  t.center.set(0.5, 0.5);
  if (entry.base.image) t.needsUpdate = true;
  entry.clones.push(t);
  return t;
}

// Rayas finas en una dirección: rugosidad de metal cepillado.
let brushed = null;
function brushedTexture() {
  if (brushed) return brushed;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#7a7a7a';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const y = Math.random() * 256;
    const v = 90 + Math.random() * 90;
    g.strokeStyle = `rgba(${v},${v},${v},${0.15 + Math.random() * 0.35})`;
    g.lineWidth = Math.random() * 1.2;
    g.beginPath();
    const x = Math.random() * 256;
    g.moveTo(x - 200, y);
    g.lineTo(x + 200, y + (Math.random() - 0.5) * 2);
    g.stroke();
  }
  brushed = new THREE.CanvasTexture(c);
  brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping;
  return brushed;
}

export function makeMaterials(accent) {
  const brushedMap = brushedTexture();
  const m = {};

  // Tablero: contrachapado de abedul con barniz brillante (la "whitewood" de las máquinas).
  m.playfield = new THREE.MeshPhysicalMaterial({
    map: tex('plywood_diff_1k.jpg', { srgb: true, repeat: [1, 2], rotation: Math.PI / 2 }),
    normalMap: tex('plywood_nor_gl_1k.jpg', { repeat: [1, 2], rotation: Math.PI / 2 }),
    normalScale: new THREE.Vector2(0.25, 0.25),
    roughnessMap: tex('plywood_rough_1k.jpg', { repeat: [1, 2], rotation: Math.PI / 2 }),
    roughness: 0.75,
    color: 0xffffff,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
  });

  // Mueble: madera oscura.
  m.cabinet = new THREE.MeshPhysicalMaterial({
    map: tex('dark_wood_diff_1k.jpg', { srgb: true, repeat: [0.3, 2] }),
    normalMap: tex('dark_wood_nor_gl_1k.jpg', { repeat: [0.3, 2] }),
    roughnessMap: tex('dark_wood_rough_1k.jpg', { repeat: [0.3, 2] }),
    color: 0x9a8070,
    clearcoat: 0.6,
    clearcoatRoughness: 0.25,
  });
  m.cabinetSide = m.cabinet.clone();
  m.cabinetSide.map = tex('dark_wood_diff_1k.jpg', { srgb: true, repeat: [2, 0.25] });
  m.cabinetSide.normalMap = tex('dark_wood_nor_gl_1k.jpg', { repeat: [2, 0.25] });
  m.cabinetSide.roughnessMap = tex('dark_wood_rough_1k.jpg', { repeat: [2, 0.25] });

  // Metales.
  m.steel = new THREE.MeshPhysicalMaterial({
    color: 0xa9afb9,
    metalness: 1,
    roughness: 0.5,
    roughnessMap: brushedMap,
    anisotropy: 0.6,
    envMapIntensity: 0.55,
  });
  // Raíles laterales: acero más mate (si no, reflejan los focos del estudio y deslumbran).
  m.railSteel = new THREE.MeshPhysicalMaterial({
    color: 0x7d838c,
    metalness: 1,
    roughness: 0.7,
    roughnessMap: brushedMap,
    envMapIntensity: 0.45,
  });
  m.chrome = new THREE.MeshPhysicalMaterial({ color: 0xf0f2f5, metalness: 1, roughness: 0.08, envMapIntensity: 0.9 });
  m.darkMetal = new THREE.MeshPhysicalMaterial({
    color: 0x2a2c31,
    metalness: 0.9,
    roughness: 0.45,
    roughnessMap: brushedMap,
  });
  m.brass = new THREE.MeshPhysicalMaterial({ color: 0xe8c27a, metalness: 1, roughness: 0.25 });

  // Plásticos y gomas.
  m.whitePlastic = new THREE.MeshPhysicalMaterial({ color: 0xf4f1ea, roughness: 0.35, clearcoat: 0.5 });
  m.blackPlastic = new THREE.MeshPhysicalMaterial({ color: 0x111215, roughness: 0.4, clearcoat: 0.4 });
  m.rubber = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.85 });
  m.whiteRubber = new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.8 });
  m.redRubber = new THREE.MeshStandardMaterial({ color: 0xc0182a, roughness: 0.7 });
  // Plástico translúcido del color del jugador (tapas de las gomas, cuerpo de los bumpers).
  m.accentPlastic = new THREE.MeshPhysicalMaterial({
    color: accent,
    roughness: 0.15,
    transmission: 0.75,
    thickness: 0.4,
    ior: 1.45,
    transparent: true,
    opacity: 0.75,
    emissive: accent,
    emissiveIntensity: 0.15,
  });
  // Plástico transparente (rampa).
  m.clearPlastic = new THREE.MeshPhysicalMaterial({
    color: 0xeaf6ff,
    roughness: 0.04,
    metalness: 0,
    transparent: true,
    opacity: 0.22,
    clearcoat: 1,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  m.glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0,
    transparent: true,
    opacity: 0.035,
    depthWrite: false,
  });
  return m;
}

// Plástico de un "insert" (la lucecita empotrada en el tablero). Apagado se ve su color;
// encendido brilla (y el bloom le da el halo).
export function insertMaterial(color, map = null) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color).multiplyScalar(0.55),
    map,
    emissive: color,
    emissiveIntensity: 0.05,
    emissiveMap: map,
    roughness: 0.2,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
}

// HDRI del estudio: reflejos y luz ambiente realistas. Mientras carga se usa el de RoomEnvironment.
export function loadEnvironment(renderer, onReady) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  new HDRLoader().load(`${BASE}studio_small_08_1k.hdr`, (hdr) => {
    const env = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
    onReady(env);
  });
}

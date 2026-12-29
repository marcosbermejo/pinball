// Maqueta visual de Origen en 3D: tu ser grande y centrado, y la cámara que se aleja al crecer.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const BASE = [0xff8fc8, 0xffd76b, 0x6fe0ff, 0x8dffb0]; // A U G C
const PAIR = [1, 0, 3, 2]; // A–U, G–C

// ---------- Escena ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x062033, 0.035);
// Fondo: agua profunda, más clara arriba y cálida abajo, junto a la fuente.
const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `varying vec3 vP; void main(){ float h = vP.y;
    vec3 top = vec3(0.05, 0.19, 0.30), mid = vec3(0.02, 0.08, 0.14), bot = vec3(0.16, 0.07, 0.04);
    vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.8, h)) : mix(mid, bot, smoothstep(0.0, -0.6, h));
    gl_FragColor = vec4(c, 1.0); }`,
}));
scene.add(sky);
// Rayos de luz que bajan desde la superficie.
const rayTex = (() => {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 128;
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(255,255,255,.9)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 8, 128);
  const t = new THREE.CanvasTexture(c);
  return t;
})();
const rayMat = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, map: rayTex, transparent: true, opacity: 0.06, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
for (let i = 0; i < 5; i++) {
  const r = new THREE.Mesh(new THREE.PlaneGeometry(1.6 + i * 0.4, 26), rayMat);
  r.position.set(-8 + i * 4, 5, -12 - i);
  r.rotation.z = 0.25;
  scene.add(r);
}
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
camera.position.set(0, 0.6, 8);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.45, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

scene.add(new THREE.HemisphereLight(0x9fd8ff, 0x1a0c06, 0.9));
const key = new THREE.DirectionalLight(0xcfe9ff, 1.4);
key.position.set(3, 8, 6);
scene.add(key);

// ---------- Materiales ----------
const backboneMat = new THREE.MeshStandardMaterial({ color: 0xcff4ff, emissive: 0x2a8fb3, emissiveIntensity: 0.22, roughness: 0.3, metalness: 0.1 });
const goldMat = new THREE.MeshStandardMaterial({ color: 0xffe6a0, emissive: 0xffb43c, emissiveIntensity: 0.4, roughness: 0.3, metalness: 0.2 });
const baseMats = BASE.map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55, roughness: 0.4 }));
const phosMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9fdcff, emissiveIntensity: 0.3, roughness: 0.25 });

// ---------- El ARN ----------
// Un eje curvo, y dos hebras que giran alrededor, unidas por peldaños de colores.
function axisCurve(len, seed) {
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push(new THREE.Vector3(Math.sin(t * 2.4 + seed) * 0.55, (t - 0.5) * len, Math.cos(t * 1.7 + seed) * 0.35));
  }
  return new THREE.CatmullRomCurve3(pts);
}

function makeHelix({ pairs = 18, radius = 0.42, golden = false, seed = rand(0, 6) } = {}) {
  const g = new THREE.Group();
  const len = pairs * 0.3;
  const curve = axisCurve(len, seed);
  const frames = curve.computeFrenetFrames(pairs - 1, false);
  const A = [], B = [];
  const ks = Array.from({ length: pairs }, () => Math.floor(rand(0, 4)));
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const p = curve.getPointAt(t);
    const n = frames.normals[i], b = frames.binormals[i];
    const th = i * 0.62;
    const off = (a) => n.clone().multiplyScalar(Math.cos(a) * radius).add(b.clone().multiplyScalar(Math.sin(a) * radius));
    A.push(p.clone().add(off(th)));
    B.push(p.clone().add(off(th + Math.PI * 0.85)));
  }
  // El lazo de arriba (la cadena está doblada sobre sí misma).
  const top = curve.getPointAt(1);
  const tan = curve.getTangentAt(1);
  const loop = [A[pairs - 1], top.clone().add(tan.clone().multiplyScalar(0.45)).add(A[pairs - 1].clone().sub(top).multiplyScalar(0.4)),
    top.clone().add(tan.clone().multiplyScalar(0.62)), top.clone().add(tan.clone().multiplyScalar(0.45)).add(B[pairs - 1].clone().sub(top).multiplyScalar(0.4)), B[pairs - 1]];
  const mat = golden ? goldMat : backboneMat;
  const strand = new THREE.CatmullRomCurve3([...A, ...loop.slice(1, -1), ...B.slice().reverse()]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(strand, pairs * 12, 0.075, 10, false), mat));
  // Peldaños: medio color de cada link y medio de su pareja.
  const cyl = new THREE.CylinderGeometry(0.05, 0.05, 1, 8);
  const sph = new THREE.SphereGeometry(0.11, 14, 10);
  for (let i = 0; i < pairs - 1; i++) {
    const mid = A[i].clone().add(B[i]).multiplyScalar(0.5);
    for (const [from, k] of [[A[i], ks[i]], [B[i], PAIR[ks[i]]]]) {
      const r = new THREE.Mesh(cyl, baseMats[k]);
      const d = mid.clone().sub(from);
      r.scale.set(1, d.length(), 1);
      r.position.copy(from).add(d.multiplyScalar(0.5));
      r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), mid.clone().sub(from).normalize());
      g.add(r);
    }
    for (const p of [A[i], B[i]]) {
      const s = new THREE.Mesh(sph, golden ? goldMat : phosMat);
      s.position.copy(p);
      g.add(s);
    }
  }
  // La punta donde se enganchan los links nuevos.
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 12), baseMats[ks[0]]);
  tip.position.copy(A[0]);
  g.add(tip);
  g.userData = { tip, spin: rand(0.25, 0.4) * (Math.random() < 0.5 ? -1 : 1), seed };
  return g;
}

// Hebra sencilla (antes de plegarse): un esqueleto con los links como dientes.
function makeStrand({ n = 12 } = {}) {
  const g = new THREE.Group();
  const pts = [];
  for (let i = 0; i < n; i++) pts.push(new THREE.Vector3(Math.sin(i * 0.6) * 0.5, (i - n / 2) * 0.32, Math.cos(i * 0.45) * 0.3));
  const curve = new THREE.CatmullRomCurve3(pts);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, n * 10, 0.08, 10, false), backboneMat));
  const cyl = new THREE.CylinderGeometry(0.05, 0.05, 0.42, 8);
  for (let i = 0; i < n; i++) {
    const p = curve.getPointAt(i / (n - 1));
    const k = Math.floor(rand(0, 4));
    const dir = new THREE.Vector3(Math.cos(i * 1.1), 0, Math.sin(i * 1.1));
    const r = new THREE.Mesh(cyl, baseMats[k]);
    r.position.copy(p).add(dir.clone().multiplyScalar(0.21));
    r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.add(r);
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), baseMats[k]);
    s.position.copy(p).add(dir.multiplyScalar(0.45));
    g.add(s);
  }
  g.userData = { tip: g.children[g.children.length - 1], spin: 0.3, seed: 0 };
  return g;
}

// ---------- Tu ser con muchos links ----------
// Piezas repetidas (peldaños y bolitas) con InstancedMesh para que vaya fluido aunque haya miles.
function instancer() {
  const rungs = BASE.map(() => []);
  const balls = [];
  const caps = BASE.map(() => []);
  return {
    rung(from, to, k) { rungs[k].push([from.clone(), to.clone()]); },
    ball(p) { balls.push(p.clone()); },
    cap(p, k) { caps[k].push(p.clone()); },
    build(g, mat, rr = 0.05, br = 0.11) {
      const cyl = new THREE.CylinderGeometry(rr, rr, 1, 8);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      rungs.forEach((list, k) => {
        if (!list.length) return;
        const im = new THREE.InstancedMesh(cyl, baseMats[k], list.length);
        list.forEach(([a, b], i) => {
          const d = b.clone().sub(a);
          q.setFromUnitVectors(up, d.clone().normalize());
          sc.set(1, d.length(), 1);
          m.compose(a.clone().add(d.multiplyScalar(0.5)), q, sc);
          im.setMatrixAt(i, m);
        });
        g.add(im);
      });
      if (balls.length) {
        const im = new THREE.InstancedMesh(new THREE.SphereGeometry(br, 12, 8), mat, balls.length);
        balls.forEach((p, i) => { m.makeTranslation(p.x, p.y, p.z); im.setMatrixAt(i, m); });
        g.add(im);
      }
      caps.forEach((list, k) => {
        if (!list.length) return;
        const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 12, 8), baseMats[k], list.length);
        list.forEach((p, i) => { m.makeTranslation(p.x, p.y, p.z); im.setMatrixAt(i, m); });
        g.add(im);
      });
    },
  };
}

// 1 · Cadena sencilla: corta, ondula; larga, se enrolla como un muelle (sigue siendo una forma compacta).
function buildStrand(nLinks) {
  const g = new THREE.Group();
  const n = Math.max(4, Math.min(nLinks, 260));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    if (n <= 28) pts.push(new THREE.Vector3(Math.sin(i * 0.6) * 0.5, (i - n / 2) * 0.32, Math.cos(i * 0.45) * 0.3));
    else {
      const turns = n / 22;
      const a = t * turns * TAU;
      const r = 0.9 + 0.25 * Math.sin(t * 5);
      const h = Math.min(6.5, 2.4 + n * 0.012);
      pts.push(new THREE.Vector3(Math.cos(a) * r, (t - 0.5) * h, Math.sin(a) * r));
    }
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, n * 6, 0.08, 10, false), backboneMat));
  const ins = instancer();
  for (let i = 0; i < n; i++) {
    const p = curve.getPointAt(i / (n - 1));
    const k = (i * 7 + 3) % 4;
    const dir = n <= 28 ? new THREE.Vector3(Math.cos(i * 1.1), 0, Math.sin(i * 1.1)) : new THREE.Vector3(p.x, 0, p.z).normalize();
    const end = p.clone().add(dir.clone().multiplyScalar(0.42));
    ins.rung(p, end, k);
    ins.cap(end, k);
  }
  ins.build(g, phosMat);
  g.userData = { tip: new THREE.Object3D(), spin: 0.25, seed: 0 };
  g.userData.tip.position.copy(curve.getPointAt(0));
  g.add(g.userData.tip);
  return g;
}

// Un brazo de doble hélice (con su lazo al final), desde `origin` en la dirección `dir`.
function helixArm(g, ins, origin, dir, pairs, seed) {
  const len = pairs * 0.3;
  const side = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
  const axisPts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    axisPts.push(origin.clone().add(dir.clone().multiplyScalar(t * len)).add(side.clone().multiplyScalar(Math.sin(t * 2.6 + seed) * 0.35 * t)));
  }
  const curve = new THREE.CatmullRomCurve3(axisPts);
  const frames = curve.computeFrenetFrames(Math.max(2, pairs - 1), false);
  const A = [], B = [];
  for (let i = 0; i < pairs; i++) {
    const t = i / Math.max(1, pairs - 1);
    const p = curve.getPointAt(t);
    const fi = Math.min(frames.normals.length - 1, i);
    const nrm = frames.normals[fi], bin = frames.binormals[fi];
    const th = i * 0.62 + seed;
    const off = (a) => nrm.clone().multiplyScalar(Math.cos(a) * 0.42).add(bin.clone().multiplyScalar(Math.sin(a) * 0.42));
    A.push(p.clone().add(off(th)));
    B.push(p.clone().add(off(th + Math.PI * 0.85)));
  }
  const end = curve.getPointAt(1), tan = curve.getTangentAt(1);
  const loop = [end.clone().add(tan.clone().multiplyScalar(0.45)).add(A[pairs - 1].clone().sub(end).multiplyScalar(0.4)),
    end.clone().add(tan.clone().multiplyScalar(0.62)), end.clone().add(tan.clone().multiplyScalar(0.45)).add(B[pairs - 1].clone().sub(end).multiplyScalar(0.4))];
  const strand = new THREE.CatmullRomCurve3([...A, ...loop, ...B.slice().reverse()]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(strand, pairs * 10, 0.075, 8, false), backboneMat));
  for (let i = 0; i < pairs - 1; i++) {
    const k = (i * 5 + Math.floor(seed * 3)) % 4;
    const mid = A[i].clone().add(B[i]).multiplyScalar(0.5);
    ins.rung(A[i], mid, k);
    ins.rung(B[i], mid, PAIR[k]);
    ins.ball(A[i]);
    ins.ball(B[i]);
  }
  return A[0];
}

// 2 · Plegada: hasta ~40 links, una horquilla. Con más, se pliega en brazos desde un nudo central,
// y los brazos a su vez se ramifican (como un coral): más links = una molécula más tupida, no patas más largas.
function buildFolded(nLinks) {
  const g = new THREE.Group();
  const ins = instancer();
  const pairs = Math.max(4, Math.floor(nLinks / 2));
  let tip = new THREE.Vector3();
  const knotMat = new THREE.MeshStandardMaterial({ color: 0xcff4ff, emissive: 0x2a8fb3, emissiveIntensity: 0.3, roughness: 0.35 });
  if (pairs <= 20) {
    tip = helixArm(g, ins, new THREE.Vector3(0, -pairs * 0.15, 0), new THREE.Vector3(0, 1, 0), pairs, 0.4);
  } else {
    // Tramos de unos 10-14 pares. Los primeros salen del nudo central; el resto, de las puntas de otros tramos.
    const L = pairs < 120 ? 14 : pairs < 400 ? 12 : 10;
    const segs = Math.min(110, Math.ceil(pairs / L));
    const primaries = Math.min(9, segs);
    const tips = [];
    for (let i = 0; i < primaries; i++) {
      const y = 1 - ((i + 0.5) / primaries) * 2;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.39996;
      const dir = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).normalize();
      const len = Math.max(6, Math.round(L * (0.85 + 0.3 * ((i * 37) % 10) / 10)));
      const start = dir.clone().multiplyScalar(0.6);
      const t = helixArm(g, ins, start, dir, len, i * 1.7);
      if (i === 0) tip = t;
      tips.push({ end: start.clone().add(dir.clone().multiplyScalar(len * 0.3 + 0.55)), dir, kids: 0, depth: 1 });
    }
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 2), knotMat));
    // Ramificar: cada punta puede abrir dos brazos más, girados hacia fuera.
    let made = primaries;
    let qi = 0;
    while (made < segs && qi < tips.length) {
      const parent = tips[qi];
      if (parent.kids >= 2) { qi++; continue; }
      const side = new THREE.Vector3().crossVectors(parent.dir, new THREE.Vector3(0.3, 1, 0.2).normalize()).normalize();
      const turn = (parent.kids === 0 ? 1 : -1) * 0.75;
      const dir = parent.dir.clone().applyAxisAngle(side, turn).normalize();
      const len = Math.max(5, Math.round(L * 0.8 * (0.85 + 0.3 * ((made * 53) % 10) / 10)));
      helixArm(g, ins, parent.end, dir, len, made * 1.3);
      // Un nudito donde se separan los brazos.
      if (parent.kids === 0) {
        const k = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), knotMat);
        k.position.copy(parent.end);
        g.add(k);
      }
      parent.kids++;
      tips.push({ end: parent.end.clone().add(dir.clone().multiplyScalar(len * 0.3 + 0.5)), dir, kids: 0, depth: parent.depth + 1 });
      made++;
    }
  }
  ins.build(g, phosMat);
  g.userData = { tip: new THREE.Object3D(), spin: 0.2, seed: 0.7 };
  g.userData.tip.position.copy(tip);
  g.add(g.userData.tip);
  return g;
}

// ---------- La burbuja ----------
function makeBubble(radius) {
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; uniform float uTime;
      void main() { vec3 p = position * (1.0 + 0.025 * sin(position.y * 3.0 + uTime * 1.3) + 0.02 * sin(position.x * 4.0 - uTime));
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV;
      void main() { float f = pow(1.0 - abs(dot(vN, vV)), 2.6); gl_FragColor = vec4(vec3(1.0, 0.86, 0.55) * (0.08 + 1.4 * f), 0.05 + 0.9 * f); }`,
  });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), mat));
  // Las cabecitas de grasa que forman la pared.
  const n = 520;
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffc860, emissiveIntensity: 0.45 }), n);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    m.makeTranslation(Math.cos(a) * r * radius, y * radius, Math.sin(a) * r * radius);
    heads.setMatrixAt(i, m);
  }
  g.add(heads);
  g.userData = { mat };
  return g;
}

// ---------- La fuente hidrotermal ----------
function makeVent() {
  const g = new THREE.Group();
  const geo = new THREE.ConeGeometry(2.6, 4.2, 18, 8, true);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = 0.18 * Math.sin(x * 3.1 + y * 2.3) + 0.14 * Math.sin(z * 4.7 - y * 1.9);
    pos.setXYZ(i, x * (1 + n), y, z * (1 + n));
  }
  geo.computeVertexNormals();
  const rock = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x2b211b, roughness: 0.95, flatShading: true, side: THREE.DoubleSide }));
  g.add(rock);
  const mouth = new THREE.Sprite(new THREE.SpriteMaterial({ map: softSprite('rgba(255,220,150,1)', 'rgba(255,120,50,.6)'), transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending }));
  mouth.scale.set(2.4, 1.4, 1);
  mouth.position.y = 2.1;
  g.add(mouth);
  const glow = new THREE.PointLight(0xff7a3d, 40, 14, 1.6);
  glow.position.y = 2.6;
  g.add(glow);
  g.position.set(0, -6.6, -3);
  g.userData = { glow };
  return g;
}

function softSprite(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, inner);
  gr.addColorStop(0.35, outer);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- Lo que flota: links, grasa y humo ----------
const LINKS = 160;
const linkGeo = new THREE.BufferGeometry();
const linkPos = new Float32Array(LINKS * 3);
const linkCol = new Float32Array(LINKS * 3);
const linkVel = [];
const col = new THREE.Color();
for (let i = 0; i < LINKS; i++) {
  linkPos.set([rand(-9, 9), rand(-7, 6), rand(-6, 3)], i * 3);
  col.setHex(BASE[i % 4]);
  linkCol.set([col.r, col.g, col.b], i * 3);
  linkVel.push(rand(0.15, 0.45));
}
linkGeo.setAttribute('position', new THREE.BufferAttribute(linkPos, 3));
linkGeo.setAttribute('color', new THREE.BufferAttribute(linkCol, 3));
const links = new THREE.Points(linkGeo, new THREE.PointsMaterial({ size: 0.22, vertexColors: true, map: softSprite('rgba(255,255,255,1)', 'rgba(255,255,255,.5)'),
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
scene.add(links);

const fats = [];
const fatHead = new THREE.SphereGeometry(0.13, 12, 8);
const fatTail = new THREE.CylinderGeometry(0.025, 0.02, 0.42, 6);
const fatMat = new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffb84a, emissiveIntensity: 0.35 });
for (let i = 0; i < 14; i++) {
  const f = new THREE.Group();
  f.add(new THREE.Mesh(fatHead, fatMat));
  for (const o of [-0.05, 0.05]) {
    const t = new THREE.Mesh(fatTail, fatMat);
    t.position.set(o, -0.25, 0);
    f.add(t);
  }
  f.position.set(rand(-8, 8), rand(-6, 5), rand(-4, 2));
  f.userData = { v: rand(0.2, 0.5), r: rand(-1, 1) };
  scene.add(f);
  fats.push(f);
}

const vent = makeVent();
scene.add(vent);
const smokeTex = softSprite('rgba(90,80,75,.55)', 'rgba(60,55,55,.25)');
const smoke = [];
for (let i = 0; i < 14; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.5 }));
  s.userData = { t: i / 14 };
  scene.add(s);
  smoke.push(s);
}

// ---------- Tu ser, según la etapa ----------
const being = new THREE.Group();
scene.add(being);
let stage = -1;
let parts = [];
const companions = [];
let bubble = null;
const CAM = [8.5, 13, 17, 18]; // la cámara se aleja al crecer: tu ser nunca encoge
const STATS = [
  '<b>12</b> links',
  '<b>64</b> links',
  '<b>420</b> links<i>·</i><b>7</b> copias',
  '<b>1,4K</b> links<i>·</i><b>32</b> grasa<i>·</i><b>1</b> protocélula',
];

// Cuántos links tiene tu ser (para probar cómo se ve con muchos).
let nLinks = 64;
const fmtN = (n) => (n < 1000 ? String(n) : `${(Math.floor(n / 100) / 10).toString().replace('.', ',')}K`);
let camWant = CAM[1];
// La cámara se ajusta al tamaño real de tu ser: siempre llena la pantalla, nunca se ve diminuto.
function fitCamera() {
  const box = new THREE.Box3();
  for (const p of parts) box.expandByObject(p);
  if (stage >= 2) { camWant = CAM[stage]; return; }
  const r = box.getBoundingSphere(new THREE.Sphere()).radius;
  const fov = (camera.fov * Math.PI) / 180;
  camWant = Math.max(6.5, (r / Math.sin(fov / 2)) * 1.25);
}
function rebuild() {
  const s = stage;
  stage = -1;
  setStage(s);
}
const slider = document.getElementById('links');
const toN = (v) => Math.round(10 * Math.pow(200, v / 1000));
const toV = (n) => Math.round((Math.log(n / 10) / Math.log(200)) * 1000);
let rebuildT = 0;
function setLinks(n, now) {
  nLinks = Math.max(10, Math.min(2000, n));
  slider.value = toV(nLinks);
  document.getElementById('links-n').textContent = fmtN(nLinks);
  clearTimeout(rebuildT);
  if (now) rebuild();
  else rebuildT = setTimeout(rebuild, 60);
}
slider.oninput = () => setLinks(toN(Number(slider.value)));
document.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => setLinks(nLinks + Number(b.dataset.add), true)));

function setStage(s) {
  if (s === stage) return;
  stage = s;
  for (const p of [...parts, ...companions]) being.remove(p);
  parts = [];
  companions.length = 0;
  if (bubble) { being.remove(bubble); bubble = null; }
  if (s === 0) parts.push(buildStrand(nLinks));
  else if (s === 1) parts.push(buildFolded(nLinks));
  else parts.push(makeHelix({ pairs: 18 }));
  if (s >= 2) {
    for (let i = 0; i < 7; i++) {
      const c = makeHelix({ pairs: 12 + Math.floor(rand(0, 6)), golden: i === 2 || i === 5 });
      c.scale.setScalar(0.55);
      c.userData.orbit = { a: (i / 7) * TAU, r: s === 3 ? rand(2.2, 2.9) : rand(3.4, 4.6), y: rand(-1.4, 1.4), w: rand(0.08, 0.16) };
      companions.push(c);
    }
  }
  if (s === 3) { bubble = makeBubble(3.6); being.add(bubble); }
  for (const p of [...parts, ...companions]) being.add(p);
  document.getElementById('stats').innerHTML = s <= 1 ? `<b>${fmtN(nLinks)}</b> links` : STATS[s];
  document.getElementById('grow').style.display = s <= 1 ? '' : 'none';
  fitCamera();
  document.querySelectorAll('[data-s]').forEach((b) => b.classList.toggle('on', Number(b.dataset.s) === s));
}
document.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => setStage(Number(b.dataset.s))));
setStage(1);

// ---------- Clic: un link vuela hacia tu ser ----------
const flyers = [];
const ray = new THREE.Raycaster();
canvas.addEventListener('pointerdown', (e) => {
  const v = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(v, camera);
  if (!ray.intersectObjects(parts, true).length && !(bubble && ray.intersectObject(bubble, true).length)) return;
  const k = Math.floor(rand(0, 4));
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), baseMats[k]);
  const from = new THREE.Vector3(rand(-6, 6), -5, rand(-2, 2));
  m.position.copy(from);
  scene.add(m);
  flyers.push({ m, from, t: 0 });
  parts[0].userData.pulse = 1;
  if (stage <= 1) setTimeout(() => setLinks(nLinks + 1), 500);
  const p = document.createElement('div');
  p.className = 'pop';
  p.textContent = '+1';
  p.style.left = `${e.clientX}px`;
  p.style.top = `${e.clientY - 20}px`;
  document.body.append(p);
  setTimeout(() => p.remove(), 900);
});

// ---------- Bucle ----------
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const clock = new THREE.Clock();
function tick() {
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;

  // Cámara: se acerca o se aleja para que tu ser llene siempre la pantalla.
  const want = camWant;
  camera.position.z += (want - camera.position.z) * Math.min(1, dt * 1.6);
  camera.position.x = Math.sin(t * 0.12) * 0.6;
  camera.position.y = -0.2 + Math.sin(t * 0.17) * 0.25;
  camera.lookAt(0, -0.6, 0);

  // Tu ser: gira despacio y flota.
  being.position.y = -0.35 + Math.sin(t * 0.6) * 0.15;
  for (const p of parts) {
    p.rotation.y += p.userData.spin * dt;
    p.rotation.z = Math.sin(t * 0.4 + p.userData.seed) * 0.12;
    const pulse = (p.userData.pulse || 0);
    p.userData.pulse = Math.max(0, pulse - dt * 2.5);
    p.scale.setScalar(1 + pulse * 0.06);
  }
  for (const c of companions) {
    const o = c.userData.orbit;
    o.a += o.w * dt;
    c.position.set(Math.cos(o.a) * o.r, o.y + Math.sin(t * 0.7 + o.a) * 0.3, Math.sin(o.a) * o.r * 0.6);
    c.rotation.y += c.userData.spin * dt;
  }
  if (bubble) bubble.userData.mat.uniforms.uTime.value = t;

  // Lo que flota sube desde la fuente.
  for (let i = 0; i < LINKS; i++) {
    let y = linkPos[i * 3 + 1] + linkVel[i] * dt;
    let x = linkPos[i * 3] + Math.sin(t * 0.5 + i) * 0.003;
    if (y > 7) { y = -7; x = rand(-9, 9); }
    linkPos[i * 3] = x;
    linkPos[i * 3 + 1] = y;
  }
  linkGeo.attributes.position.needsUpdate = true;
  for (const f of fats) {
    f.position.y += f.userData.v * dt;
    f.rotation.z += f.userData.r * dt;
    if (f.position.y > 7) f.position.set(rand(-8, 8), -7, rand(-4, 2));
  }
  for (const s of smoke) {
    const k = (s.userData.t + t * 0.06) % 1;
    const vk = vent.scale.x;
    s.position.set(Math.sin(t * 0.3 + k * 6) * 0.4 * k * vk, vent.position.y + (2.2 + k * 7) * vk, vent.position.z);
    s.scale.setScalar((0.6 + k * 4) * vk);
    s.material.opacity = (1 - k) * 0.45;
  }
  vent.userData.glow.intensity = 34 + Math.sin(t * 3) * 6;
  // La fuente y la niebla se adaptan a la distancia de la cámara.
  const k = Math.max(1, camera.position.z / 12);
  vent.scale.setScalar(k);
  vent.position.set(0, -6.6 * k, -3 * k);
  scene.fog.density = 0.035 / k;
  vent.userData.glow.distance = 14 * k;

  // Links que has atrapado volando hacia la punta.
  for (const f of flyers) {
    f.t += dt * 1.8;
    const tip = new THREE.Vector3();
    parts[0].userData.tip.getWorldPosition(tip);
    f.m.position.lerpVectors(f.from, tip, Math.min(1, f.t * f.t));
    if (f.t >= 1) { scene.remove(f.m); f.done = true; }
  }
  for (let i = flyers.length - 1; i >= 0; i--) if (flyers[i].done) flyers.splice(i, 1);

  composer.render();
  requestAnimationFrame(tick);
}
tick();

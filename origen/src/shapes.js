// Piezas 3D de Origen: tu ser (cadena, hélice y sus tres formas), la burbuja, la fuente y los parásitos.
import * as THREE from 'three';

export const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
export const BASE = [0xff8fc8, 0xffd76b, 0x6fe0ff, 0x8dffb0]; // A U G C
export const PAIR = [1, 0, 3, 2]; // A–U, G–C

// ---------- Materiales ----------
const std = (color, emissive, ei, o = {}) => new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: ei, roughness: 0.3, metalness: 0.1, ...o });
export const MAT = {
  backbone: std(0xcff4ff, 0x2a8fb3, 0.22),
  gold: std(0xffe6a0, 0xffb43c, 0.4, { roughness: 0.3, metalness: 0.2 }),
  gray: std(0x8a929e, 0x2a2f38, 0.15, { roughness: 0.6 }),
  base: BASE.map((c) => std(c, c, 0.55, { roughness: 0.4 })),
  phos: std(0xffffff, 0x9fdcff, 0.3, { roughness: 0.25 }),
  knot: std(0xcff4ff, 0x2a8fb3, 0.3, { roughness: 0.35 }),
  fat: std(0xffe9a8, 0xffb84a, 0.35),
  parasite: std(0x5a0a1c, 0xff2a55, 0.7, { roughness: 0.5 }),
  amino: std(0xb9ffd9, 0x3fdc95, 0.5, { roughness: 0.35 }),
  ribo: std(0xe4d2ff, 0x9b6bff, 0.45, { roughness: 0.35 }),
  prot: std(0xffffff, 0xffffff, 0.12, { roughness: 0.35 }), // se tiñe por instancia
  capsid: std(0xffd7c2, 0xff8a5c, 0.5, { roughness: 0.4 }),
};
// Copias dorada y defectuosa: el esqueleto cambia de material; los peldaños se quedan con sus colores.
const backboneFor = (o) => (o.gold ? MAT.gold : o.gray ? MAT.gray : MAT.backbone);

// ---------- Piezas repetidas con InstancedMesh (miles de piezas sin que se atasque) ----------
function instancer() {
  const rungs = BASE.map(() => []);
  const balls = [];
  const caps = BASE.map(() => []);
  return {
    rung(a, b, k) { rungs[k].push([a.clone(), b.clone()]); },
    ball(p) { balls.push(p.clone()); },
    cap(p, k) { caps[k].push(p.clone()); },
    build(g, ballMat) {
      const cyl = new THREE.CylinderGeometry(0.05, 0.05, 1, 8);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      rungs.forEach((list, k) => {
        if (!list.length) return;
        const im = new THREE.InstancedMesh(cyl, MAT.base[k], list.length);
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
        const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 12, 8), ballMat, balls.length);
        balls.forEach((p, i) => { m.makeTranslation(p.x, p.y, p.z); im.setMatrixAt(i, m); });
        g.add(im);
      }
      caps.forEach((list, k) => {
        if (!list.length) return;
        const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 12, 8), MAT.base[k], list.length);
        list.forEach((p, i) => { m.makeTranslation(p.x, p.y, p.z); im.setMatrixAt(i, m); });
        g.add(im);
      });
    },
  };
}

// ---------- Una doble hélice a lo largo de una curva, con su lazo al final ----------
function helixAlong(g, ins, curve, pairs, seed, mat) {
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
  g.add(new THREE.Mesh(new THREE.TubeGeometry(strand, Math.min(3200, pairs * 9), 0.075, 8, false), mat));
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

function hairpinCurve(pairs, seed = 0.4) {
  const len = pairs * 0.3;
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push(new THREE.Vector3(Math.sin(t * 2.4 + seed) * 0.5, (t - 0.5) * len, Math.cos(t * 1.7 + seed) * 0.3));
  }
  return new THREE.CatmullRomCurve3(pts);
}

function finish(g, ins, tip, ballMat) {
  ins.build(g, ballMat);
  const t = new THREE.Object3D();
  t.position.copy(tip);
  g.add(t);
  g.userData.tip = t;
  const s = new THREE.Box3().setFromObject(g).getBoundingSphere(new THREE.Sphere());
  g.userData.radius = s.radius;
  g.userData.center = s.center;
  return g;
}

// 1 · Cadena sencilla (antes de plegarse): corta, ondula; larga, se enrolla como un muelle.
function buildStrand(nLinks, o) {
  const g = new THREE.Group();
  const n = Math.max(3, Math.min(nLinks, 260));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    if (n <= 28) pts.push(new THREE.Vector3(Math.sin(i * 0.6) * 0.5, (i - n / 2) * 0.32, Math.cos(i * 0.45) * 0.3));
    else {
      const a = t * (n / 22) * TAU;
      const r = 0.9 + 0.25 * Math.sin(t * 5);
      pts.push(new THREE.Vector3(Math.cos(a) * r, (t - 0.5) * Math.min(6.5, 2.4 + n * 0.012), Math.sin(a) * r));
    }
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, n * 6, 0.08, 10, false), backboneFor(o)));
  const ins = instancer();
  for (let i = 0; i < n; i++) {
    const p = curve.getPointAt(i / (n - 1));
    const k = (i * 7 + 3) % 4;
    const dir = n <= 28 ? new THREE.Vector3(Math.cos(i * 1.1), 0, Math.sin(i * 1.1)) : new THREE.Vector3(p.x, 0, p.z).normalize();
    const end = p.clone().add(dir.clone().multiplyScalar(0.42));
    ins.rung(p, end, k);
    ins.cap(end, k);
  }
  return finish(g, ins, curve.getPointAt(0), MAT.phos);
}

// Horquilla (recién plegada, aún sin forma elegida).
function buildHairpin(pairs, o) {
  const g = new THREE.Group();
  const ins = instancer();
  const tip = helixAlong(g, ins, hairpinCurve(pairs), pairs, 0.4, backboneFor(o));
  return finish(g, ins, tip, o.gold ? MAT.gold : MAT.phos);
}

// 🌀 Muelle: la doble hélice sigue el camino de un muelle; con más links, da más vueltas.
function buildSpring(pairs, o) {
  if (pairs <= 6) return buildHairpin(pairs, o);
  const g = new THREE.Group();
  const ins = instancer();
  const turns = Math.max(1.6, pairs / 28); // con pocos links ya se ve enrollado
  const h = Math.min(7.5, Math.max(3.2, 2 + pairs * 0.012));
  const pts = [];
  const M = Math.max(16, Math.ceil(turns * 12));
  for (let i = 0; i <= M; i++) {
    const t = i / M;
    const a = t * turns * TAU;
    const rr = Math.min(1.3, 0.75 + pairs * 0.012);
    pts.push(new THREE.Vector3(Math.cos(a) * rr, (t - 0.5) * h, Math.sin(a) * rr));
  }
  const tip = helixAlong(g, ins, new THREE.CatmullRomCurve3(pts), pairs, 0.3, backboneFor(o));
  return finish(g, ins, tip, o.gold ? MAT.gold : MAT.phos);
}

// 🪢 Trenzada: varios tramos de hélice retorcidos unos sobre otros, como un cable. Con más links engorda.
function buildTwisted(pairs, o) {
  if (pairs <= 6) return buildHairpin(pairs, o);
  const g = new THREE.Group();
  const ins = instancer();
  const ropes = Math.min(8, Math.max(2, 2 * Math.ceil((pairs * 0.072) / 9)));
  const per = Math.max(5, Math.floor(pairs / ropes));
  const h = Math.min(8, Math.max(3.6, 1.2 + per * 0.3 * 0.42)); // alargada, como un cable
  const rs = ropes === 2 ? 0.42 : 0.55 + 0.16 * ropes;
  const turns = Math.max(0.9, (per * 0.3) / Math.sqrt((TAU * rs) ** 2 + 2.4 ** 2)); // se nota la trenza aunque sea corta
  let tip = null;
  for (let j = 0; j < ropes; j++) {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const a = t * turns * TAU + (j / ropes) * TAU;
      pts.push(new THREE.Vector3(Math.cos(a) * rs, (t - 0.5) * h, Math.sin(a) * rs));
    }
    const t = helixAlong(g, ins, new THREE.CatmullRomCurve3(pts), per, j * 1.3, backboneFor(o));
    if (!tip) tip = t;
  }
  return finish(g, ins, tip, o.gold ? MAT.gold : MAT.phos);
}

// 🌿 Ramificada: brazos desde un nudo central, y con muchos links los brazos se ramifican como un coral.
function armCurve(origin, dir, len, seed) {
  const side = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    pts.push(origin.clone().add(dir.clone().multiplyScalar(t * len)).add(side.clone().multiplyScalar(Math.sin(t * 2.6 + seed) * 0.35 * t)));
  }
  return new THREE.CatmullRomCurve3(pts);
}
function buildBranched(pairs, o) {
  if (pairs <= 6) return buildHairpin(pairs, o);
  const g = new THREE.Group();
  const ins = instancer();
  const mat = backboneFor(o);
  const L = pairs < 40 ? 7 : pairs < 120 ? 14 : pairs < 400 ? 12 : 10;
  const segs = Math.max(3, Math.min(110, Math.ceil(pairs / L))); // al menos tres brazos
  const primaries = Math.min(9, segs);
  const tips = [];
  let tip = null;
  for (let i = 0; i < primaries; i++) {
    const y = 1 - ((i + 0.5) / primaries) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    const dir = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).normalize();
    const len = Math.max(5, Math.round(L * (0.85 + 0.3 * ((i * 37) % 10) / 10)));
    const start = dir.clone().multiplyScalar(0.6);
    const t = helixAlong(g, ins, armCurve(start, dir, len * 0.3, i * 1.7), len, i * 1.7, mat);
    if (!tip) tip = t;
    tips.push({ end: start.clone().add(dir.clone().multiplyScalar(len * 0.3 + 0.55)), dir, kids: 0 });
  }
  g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 2), MAT.knot));
  let made = primaries;
  let qi = 0;
  while (made < segs && qi < tips.length) {
    const parent = tips[qi];
    if (parent.kids >= 2) { qi++; continue; }
    const side = new THREE.Vector3().crossVectors(parent.dir, new THREE.Vector3(0.3, 1, 0.2).normalize()).normalize();
    const dir = parent.dir.clone().applyAxisAngle(side, (parent.kids === 0 ? 1 : -1) * 0.75).normalize();
    const len = Math.max(5, Math.round(L * 0.8 * (0.85 + 0.3 * ((made * 53) % 10) / 10)));
    helixAlong(g, ins, armCurve(parent.end, dir, len * 0.3, made * 1.3), len, made * 1.3, mat);
    if (parent.kids === 0) {
      const k = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), MAT.knot);
      k.position.copy(parent.end);
      g.add(k);
    }
    parent.kids++;
    tips.push({ end: parent.end.clone().add(dir.clone().multiplyScalar(len * 0.3 + 0.5)), dir, kids: 0 });
    made++;
  }
  return finish(g, ins, tip, o.gold ? MAT.gold : MAT.phos);
}

// Tu ser (o una copia) según su forma y cuántos links tiene.
// kind: 'strand' | 'hairpin' | 'muelle' | 'trenzada' | 'ramificada'
export function buildBeing(kind, nLinks, o = {}) {
  const pairs = Math.max(4, Math.floor(nLinks / 2));
  if (kind === 'strand') return buildStrand(nLinks, o);
  if (kind === 'muelle') return buildSpring(pairs, o);
  if (kind === 'trenzada') return buildTwisted(pairs, o);
  if (kind === 'ramificada') return buildBranched(pairs, o);
  return buildHairpin(Math.min(pairs, 22), o);
}

// ---------- La burbuja (radio 1: se escala) ----------
export function makeBubble() {
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uTint: { value: new THREE.Color(1, 0.86, 0.55) }, uAlpha: { value: 1 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; uniform float uTime;
      void main() { vec3 p = position * (1.0 + 0.025 * sin(position.y * 3.0 + uTime * 1.3) + 0.02 * sin(position.x * 4.0 - uTime));
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; uniform vec3 uTint; uniform float uAlpha;
      void main() { float f = pow(1.0 - abs(dot(vN, vV)), 2.6); gl_FragColor = vec4(uTint * (0.08 + 1.4 * f) * uAlpha, (0.05 + 0.9 * f) * uAlpha); }`,
  });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  g.add(shell);
  const n = 360;
  const headMat = MAT.fat.clone();
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 6, 4), headMat, n);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    m.makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r);
    heads.setMatrixAt(i, m);
  }
  g.add(heads);
  g.userData = { mat, shell, headMat };
  return g;
}

// ---------- La fuente hidrotermal ----------
export function softSprite(inner, outer) {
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
export function makeVent() {
  const g = new THREE.Group();
  const geo = new THREE.ConeGeometry(2.6, 4.2, 18, 8, true);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = 0.18 * Math.sin(x * 3.1 + y * 2.3) + 0.14 * Math.sin(z * 4.7 - y * 1.9);
    pos.setXYZ(i, x * (1 + n), y, z * (1 + n));
  }
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x2b211b, roughness: 0.95, flatShading: true, side: THREE.DoubleSide })));
  const mouth = new THREE.Sprite(new THREE.SpriteMaterial({ map: softSprite('rgba(255,220,150,1)', 'rgba(255,120,50,.6)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  mouth.scale.set(2.4, 1.4, 1);
  mouth.position.y = 2.1;
  g.add(mouth);
  const glow = new THREE.PointLight(0xff7a3d, 40, 14, 1.6);
  glow.position.y = 2.6;
  g.add(glow);
  g.userData = { glow, mouth };
  return g;
}

// ---------- Parásito: una cadenita oscura y roja con pinchos ----------
export function makeParasite() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), MAT.parasite);
  g.add(core);
  const spike = new THREE.ConeGeometry(0.05, 0.22, 5);
  for (let i = 0; i < 10; i++) {
    const y = 1 - (i / 9) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const s = new THREE.Mesh(spike, MAT.parasite);
    s.position.copy(d.clone().multiplyScalar(0.24));
    s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    g.add(s);
  }
  g.userData = { spin: rand(1, 2.5) };
  return g;
}

// ---------- Etapa 2 ----------
// Un aminoácido: pieza facetada y pequeña (verde menta), distinta de los links y la grasa.
export function makeAmino() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TetrahedronGeometry(0.17, 0), MAT.amino));
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 5), MAT.amino);
  tail.position.y = -0.18;
  g.add(tail);
  return g;
}
// El ribosoma: dos piezas redondeadas de distinto tamaño (las dos subunidades).
export function makeRibosome() {
  const g = new THREE.Group();
  const big = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 2), MAT.ribo);
  const small = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 2), MAT.ribo);
  small.position.set(0.05, 0.45, 0.08);
  small.scale.set(1.25, 0.8, 1);
  g.add(big, small);
  return g;
}
// La cápsula de un virus: un icosaedro de varillas con pinchos en los vértices.
export function makeCapsid() {
  const g = new THREE.Group();
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const edges = new THREE.EdgesGeometry(ico);
  const p = edges.attributes.position;
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < p.count; i += 2) {
    const a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, a.distanceTo(b), 6), MAT.capsid);
    rod.position.copy(a).add(b).multiplyScalar(0.5);
    rod.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    g.add(rod);
  }
  const v = ico.attributes.position;
  const seen = new Set();
  for (let i = 0; i < v.count; i++) {
    const d = new THREE.Vector3().fromBufferAttribute(v, i);
    const key = d.toArray().map((x) => x.toFixed(2)).join();
    if (seen.has(key)) continue;
    seen.add(key);
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 5), MAT.capsid);
    sp.position.copy(d.clone().multiplyScalar(1.14));
    sp.quaternion.setFromUnitVectors(up, d.clone().normalize());
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), MAT.capsid);
    knob.position.copy(d.clone().multiplyScalar(1.3));
    g.add(sp, knob);
  }
  return g;
}

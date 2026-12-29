import * as THREE from 'three';
import { DIR, HALF_FOV, castRay } from './sim.js';

export const VCOLORS = [0x45d4ff, 0xb98cff, 0x63f2a4, 0xffd45a, 0xff8fd8];
export const PLAYER_COLOR = 0xff8a3d;
export const hex = (c) => '#' + c.toString(16).padStart(6, '0');

const WALL_H = 0.8;
const CONE_N = 48;
// El modelo mira al norte (-z).
const ROT = [0, -Math.PI / 2, Math.PI, Math.PI / 2];

function std(color, o = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
}

function floorColor(zone, x, y) {
  switch (zone) {
    case 'marble': return (x + y) % 2 ? 0xe9e3d8 : 0x2a2a31;
    case 'wood': return [0x7b4a2c, 0x86522f, 0x70442a][(x * 7 + y * 3) % 3];
    case 'carpet': return (x + y) % 2 ? 0x6a1924 : 0x761e2a;
    default: return (x + y) % 2 ? 0x5b5d64 : 0x52545b;
  }
}

function labelSprite(text, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = hex(color);
  g.beginPath();
  g.arc(64, 64, 52, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#0b0d14';
  g.font = `bold ${text.length > 1 ? 50 : 70}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.scale.set(0.34, 0.34, 1);
  s.renderOrder = 10;
  return s;
}

function exitTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.strokeStyle = '#7dffb0';
  g.lineWidth = 14;
  g.strokeRect(20, 20, 216, 216);
  g.fillStyle = '#7dffb0';
  g.beginPath();
  g.moveTo(128, 210);
  g.lineTo(70, 130);
  g.lineTo(104, 130);
  g.lineTo(104, 50);
  g.lineTo(152, 50);
  g.lineTo(152, 130);
  g.lineTo(186, 130);
  g.closePath();
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Renderer {
  constructor(canvas, level) {
    this.level = level;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    this.renderer = r;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0d14);
    this.center = new THREE.Vector3((level.w - 1) / 2, 0, (level.h - 1) / 2);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    const yaw = 0;
    const pitch = 1.12;
    this.camDir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    this.camera.position.copy(this.center).addScaledVector(this.camDir, 60);
    this.camera.lookAt(this.center);
    this.shake = 0;

    this.addLights();
    this.addLevel();
    this.actors = new Map();
    this.cones = new Map();
    this.trails = new Map();
    this.marks = new Map();
    this.doorK = 0;
    this.time = 0;
    this.addParadoxBeam();
    this.resize();
  }

  addLights() {
    this.scene.add(new THREE.HemisphereLight(0xc4d0ff, 0x2a1a10, 0.85));
    const key = new THREE.DirectionalLight(0xffe4c4, 2.2);
    key.position.copy(this.center).add(new THREE.Vector3(-9, 22, 8));
    key.target.position.copy(this.center);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const s = key.shadow.camera;
    s.left = -16; s.right = 16; s.top = 16; s.bottom = -16; s.near = 1; s.far = 60;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.03;
    this.scene.add(key, key.target);
  }

  addLevel() {
    const L = this.level;
    const isFloor = (x, y) => L.cell(x, y) !== '#';
    const floors = [];
    const walls = [];
    this.bounds = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    const grow = (x, y) => {
      const b = this.bounds;
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x);
      b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
    };
    for (let y = 0; y < L.h; y++) {
      for (let x = 0; x < L.w; x++) {
        if (isFloor(x, y)) { floors.push([x, y]); grow(x, y); continue; }
        let near = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (isFloor(x + dx, y + dy)) near = true;
        if (near) { walls.push([x, y]); grow(x, y); }
      }
    }

    // Suelo: baldosas con junta.
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(this.bounds.x1 - this.bounds.x0 + 1, 0.1, this.bounds.y1 - this.bounds.y0 + 1),
      std(0x17181d),
    );
    base.position.set((this.bounds.x0 + this.bounds.x1) / 2, -0.11, (this.bounds.y0 + this.bounds.y1) / 2);
    base.receiveShadow = true;
    this.scene.add(base);
    const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.96, 0.1, 0.96), std(0xffffff, { roughness: 0.45 }), floors.length);
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    floors.forEach(([x, y], i) => {
      m.makeTranslation(x, -0.05, y);
      tiles.setMatrixAt(i, m);
      col.setHex(floorColor(L.zone(x, y), x, y));
      tiles.setColorAt(i, col);
    });
    tiles.receiveShadow = true;
    this.scene.add(tiles);

    // Paredes con remate oscuro.
    const wallGeo = new THREE.BoxGeometry(1, WALL_H, 1);
    wallGeo.translate(0, WALL_H / 2, 0);
    const wallMesh = new THREE.InstancedMesh(wallGeo, std(0xd9cebc, { roughness: 0.85 }), walls.length);
    const capMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.0, 0.07, 1.0), std(0x9c8b78, { roughness: 0.6 }), walls.length);
    walls.forEach(([x, y], i) => {
      m.makeTranslation(x, 0, y);
      wallMesh.setMatrixAt(i, m);
      m.makeTranslation(x, WALL_H + 0.035, y);
      capMesh.setMatrixAt(i, m);
    });
    wallMesh.castShadow = wallMesh.receiveShadow = true;
    capMesh.castShadow = true;
    this.scene.add(wallMesh, capMesh);

    const marble = std(0xf1ece4, { roughness: 0.3 });
    const gold = std(0xffc94a, { metalness: 0.9, roughness: 0.25 });
    for (let y = 0; y < L.h; y++) {
      for (let x = 0; x < L.w; x++) {
        const c = L.cell(x, y);
        if (c === 'P') this.addPillar(x, y, marble);
        if (c === 'C') this.addCase(x, y, gold);
      }
    }
    this.addDoor();
    this.addPlates();
    this.addDiamond(marble, gold);
    this.addExit();
  }

  addPillar(x, y, mat) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 0.8), mat);
    base.position.y = 0.07;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 1.3, 20), mat);
    shaft.position.y = 0.79;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.72), mat);
    cap.position.y = 1.5;
    g.add(base, shaft, cap);
    g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    g.position.set(x, 0, y);
    g.scale.y = 0.75;
    this.scene.add(g);
  }

  addCase(x, y, gold) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.55, 0.82), std(0x3a2418, { roughness: 0.5 }));
    base.position.y = 0.275;
    base.castShadow = base.receiveShadow = true;
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.4, 0.78),
      new THREE.MeshPhysicalMaterial({ color: 0xdff4ff, roughness: 0.05, transparent: true, opacity: 0.2, depthWrite: false }),
    );
    glass.position.y = 0.75;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 10, 24), gold);
    ring.position.y = 0.66;
    ring.rotation.x = 0.4;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), std(0xff4466, { roughness: 0.1, emissive: 0x551122 }));
    gem.position.set(0, 0.75, 0);
    g.add(base, glass, ring, gem);
    g.position.set(x, 0, y);
    this.scene.add(g);
  }

  addDoor() {
    const d = this.level.door;
    if (!d) return;
    const steel = std(0xa7b0ba, { metalness: 0.85, roughness: 0.32 });
    const g = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 36), steel);
    disc.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.04, 10, 36), std(0x6c747e, { metalness: 0.9, roughness: 0.4 }));
    rim.position.z = 0.16;
    const wheel = new THREE.Group();
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 8, 24), steel));
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.035, 0.035), steel);
      spoke.rotation.z = (i * Math.PI) / 3;
      wheel.add(spoke);
    }
    wheel.position.z = 0.2;
    g.add(disc, rim, wheel);
    g.traverse((o) => { o.castShadow = true; });
    g.position.set(d.x, 0.52, d.y);
    this.door = { g, wheel, x: d.x };
    this.scene.add(g);
  }

  addPlates() {
    this.plates = this.level.plates.map((p) => {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.05, 0.84), std(0x8d939b, { metalness: 0.8, roughness: 0.35 }));
      base.position.set(p.x, 0.025, p.y);
      base.receiveShadow = true;
      const mat = std(0x330a0a, { emissive: 0xff3344, emissiveIntensity: 0.8 });
      const light = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.6), mat);
      light.position.set(p.x, 0.035, p.y);
      this.scene.add(base, light);
      return { mat };
    });
  }

  addDiamond(marble, gold) {
    const d = this.level.diamond;
    if (!d) return;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.7, 20), marble);
    ped.position.set(d.x, 0.35, d.y);
    ped.castShadow = ped.receiveShadow = true;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 20), gold);
    top.position.set(d.x, 0.72, d.y);
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.19),
      std(0xd8fbff, { roughness: 0.05, metalness: 0.2, emissive: 0x3fb8ff, emissiveIntensity: 0.6, flatShading: true }),
    );
    gem.scale.y = 1.35;
    gem.position.set(d.x, 1.0, d.y);
    const glow = new THREE.PointLight(0x8fe6ff, 3, 4.5, 1.5);
    glow.position.set(d.x, 1.3, d.y);
    this.scene.add(ped, top, gem, glow);
    this.gem = gem;
    this.gemGlow = glow;
  }

  addExit() {
    const e = this.level.exit;
    const mat = new THREE.MeshBasicMaterial({ map: exitTexture(), transparent: true, opacity: 0.5, depthWrite: false });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(e.x, 0.012, e.y);
    this.scene.add(plane);
    this.exitMat = mat;
  }

  addParadoxBeam() {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2a3a, transparent: true, opacity: 0.85, depthTest: false });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 8), mat);
    this.beam.renderOrder = 20;
    this.beam.visible = false;
    this.scene.add(this.beam);
  }

  // ---------- Personajes ----------

  makeThief(kind, vi) {
    const ghost = kind === 'ghost' || kind === 'arrival';
    const color = kind === 'ghost' ? VCOLORS[vi % VCOLORS.length] : PLAYER_COLOR;
    const gm = ghost
      ? std(color, { emissive: color, emissiveIntensity: 0.5, transparent: true, opacity: kind === 'arrival' ? 0.4 : 0.6, depthWrite: false })
      : null;
    const mats = {
      body: gm || std(0x2a2d36, { roughness: 0.8 }),
      skin: gm || std(0xf0c8a0, { roughness: 0.6 }),
      dark: gm || std(0x15161a, { roughness: 0.7 }),
      accent: gm || std(color, { roughness: 0.6 }),
      bag: gm || std(0x6b5136, { roughness: 0.8 }),
    };
    const g = new THREE.Group();
    const add = (geo, mat, x, y, z) => {
      const o = new THREE.Mesh(geo, mat);
      o.position.set(x, y, z);
      o.castShadow = !ghost;
      g.add(o);
      return o;
    };
    const body = new THREE.Group();
    g.add(body);
    const bodyAdd = (geo, mat, x, y, z) => { const o = add(geo, mat, x, y, z); body.add(o); return o; };
    bodyAdd(new THREE.CapsuleGeometry(0.19, 0.3, 4, 12), mats.body, 0, 0.4, 0);
    bodyAdd(new THREE.SphereGeometry(0.155, 20, 14), mats.skin, 0, 0.8, 0);
    bodyAdd(new THREE.SphereGeometry(0.162, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.dark, 0, 0.83, 0);
    bodyAdd(new THREE.CylinderGeometry(0.163, 0.163, 0.07, 20, 1, true), mats.dark, 0, 0.79, 0);
    const eye = std(0xffffff, { emissive: 0xffffff, emissiveIntensity: ghost ? 1 : 0.2 });
    bodyAdd(new THREE.SphereGeometry(0.026, 8, 8), eye, -0.055, 0.795, -0.152);
    bodyAdd(new THREE.SphereGeometry(0.026, 8, 8), eye, 0.055, 0.795, -0.152);
    const scarf = bodyAdd(new THREE.TorusGeometry(0.135, 0.04, 8, 20), mats.accent, 0, 0.64, 0);
    scarf.rotation.x = Math.PI / 2;
    bodyAdd(new THREE.BoxGeometry(0.24, 0.26, 0.12), mats.bag, 0, 0.47, 0.2);
    const loot = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.08),
      std(0xd8fbff, { emissive: 0x3fb8ff, emissiveIntensity: 1, flatShading: true }),
    );
    loot.position.set(0, 1.12, 0);
    loot.visible = false;
    g.add(loot);
    let label = null;
    if (kind === 'ghost') {
      label = labelSprite(String(vi + 1), color);
      label.position.y = 1.32;
      g.add(label);
    }
    let ring = null;
    if (kind === 'arrival' || kind === 'player') {
      ring = new THREE.Mesh(
        new THREE.RingGeometry(0.3, 0.38, 32),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.015;
      g.add(ring);
    }
    g.scale.setScalar(1.3);
    this.scene.add(g);
    return { g, body, loot, ring, color, ang: null, phase: 0, lx: null, ly: null };
  }

  actor(e) {
    const kind = e.id === 'player' ? 'player' : e.id === 'arrival' ? 'arrival' : 'ghost';
    const key = e.id;
    let a = this.actors.get(key);
    if (!a) {
      a = this.makeThief(kind, e.vi);
      this.actors.set(key, a);
    }
    return a;
  }

  cone(e) {
    let c = this.cones.get(e.id);
    if (!c) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((CONE_N + 2) * 3), 3));
      const idx = [];
      for (let i = 1; i <= CONE_N; i++) idx.push(0, i + 1, i);
      geo.setIndex(idx);
      const mat = new THREE.MeshBasicMaterial({ color: VCOLORS[e.vi % VCOLORS.length], transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide });
      c = new THREE.Mesh(geo, mat);
      c.renderOrder = 2;
      this.scene.add(c);
      this.cones.set(e.id, c);
    }
    return c;
  }

  trail(e) {
    let t = this.trails.get(e.id);
    if (!t) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
      t = new THREE.Points(geo, new THREE.PointsMaterial({ color: VCOLORS[e.vi % VCOLORS.length], size: 5, sizeAttenuation: false, transparent: true, opacity: 0.75, depthWrite: false }));
      this.scene.add(t);
      this.trails.set(e.id, t);
    }
    return t;
  }

  mark(e) {
    let m = this.marks.get(e.id);
    if (!m) {
      m = new THREE.Mesh(
        new THREE.RingGeometry(0.16, 0.24, 24),
        new THREE.MeshBasicMaterial({ color: VCOLORS[e.vi % VCOLORS.length], transparent: true, opacity: 0.8, depthWrite: false }),
      );
      m.rotation.x = -Math.PI / 2;
      this.scene.add(m);
      this.marks.set(e.id, m);
    }
    return m;
  }

  // ---------- Fotograma ----------

  render(frame, dt) {
    this.time += dt;
    const L = this.level;
    const seen = new Set();
    const px = frame.paradox;

    for (const e of frame.entities) {
      seen.add(e.id);
      const a = this.actor(e);
      a.g.visible = true;
      const moved = a.lx === null ? 0 : Math.hypot(e.x - a.lx, e.y - a.ly);
      a.lx = e.x; a.ly = e.y;
      a.phase += moved * 9;
      a.g.position.set(e.x, 0, e.y);
      a.body.position.y = moved > 0.001 ? Math.abs(Math.sin(a.phase)) * 0.05 : 0;
      const target = ROT[e.dir];
      if (a.ang === null || moved > 1.5) a.ang = target;
      let diff = target - a.ang;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      a.ang += diff * Math.min(1, dt * 18);
      a.body.rotation.y = a.ang;
      a.loot.visible = !!e.carry;
      a.loot.rotation.y += dt * 2;
      if (a.ring) {
        const bad = e.id === 'arrival' && frame.arrivalSeenBy;
        a.ring.material.color.setHex(bad ? 0xff2a3a : a.color);
        a.ring.material.opacity = 0.5 + 0.3 * Math.sin(this.time * 6);
      }

      if (e.id === 'player' || e.id === 'arrival') continue;
      // Cono de visión.
      const c = this.cone(e);
      c.visible = true;
      const pos = c.geometry.attributes.position;
      const base = Math.atan2(DIR[e.dir][1], DIR[e.dir][0]);
      pos.setXYZ(0, e.x, 0.03, e.y);
      for (let i = 0; i <= CONE_N; i++) {
        const ang = base - HALF_FOV + (2 * HALF_FOV * i) / CONE_N;
        const r = castRay(L, e.x, e.y, ang, frame.doorOpen);
        pos.setXYZ(i + 1, e.x + Math.cos(ang) * r, 0.03, e.y + Math.sin(ang) * r);
      }
      pos.needsUpdate = true;
      c.geometry.computeBoundingSphere();
      const viewer = px && px.viewer === e.id;
      c.material.color.setHex(viewer ? 0xff2a3a : VCOLORS[e.vi % VCOLORS.length]);
      c.material.opacity = viewer ? 0.38 : 0.17;

      const tr = this.trail(e);
      tr.visible = true;
      const tp = tr.geometry.attributes.position;
      for (let i = 0; i < 16; i++) {
        const p = e.trail[i] || e.trail[e.trail.length - 1] || [e.x, e.y];
        tp.setXYZ(i, p[0], 0.05, p[1]);
      }
      tp.needsUpdate = true;
      tr.geometry.computeBoundingSphere();

      const mk = this.mark(e);
      mk.visible = true;
      mk.position.set(e.jump[0], 0.02, e.jump[1]);
    }
    for (const [k, a] of this.actors) if (!seen.has(k)) { a.g.visible = false; a.lx = null; }
    for (const map of [this.cones, this.trails, this.marks]) for (const [k, o] of map) if (!seen.has(k)) o.visible = false;

    // Rayo de la paradoja.
    this.beam.visible = false;
    if (px && px.target) {
      const v = frame.entities.find((e) => e.id === px.viewer);
      const t = frame.entities.find((e) => e.id === px.target);
      if (v && t) {
        const a = new THREE.Vector3(v.x, 0.8, v.y);
        const b = new THREE.Vector3(t.x, 0.8, t.y);
        const len = a.distanceTo(b);
        if (len > 0.01) {
          this.beam.visible = true;
          this.beam.position.copy(a).add(b).multiplyScalar(0.5);
          this.beam.scale.set(1, len, 1);
          this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        }
      }
    }

    // Puerta, placas, diamante y salida.
    if (this.door) {
      this.doorK += ((frame.doorOpen ? 1 : 0) - this.doorK) * Math.min(1, dt * 3);
      this.door.g.position.x = this.door.x + this.doorK * 0.95;
      this.door.wheel.rotation.z = this.doorK * Math.PI * 2;
    }
    frame.plates.forEach((on, i) => {
      const m = this.plates[i].mat;
      const allOn = frame.doorOpen;
      m.emissive.setHex(allOn ? 0x3dff8a : on ? 0xffc23d : 0xff3344);
      m.emissiveIntensity = on || allOn ? 1.4 : 0.6 + 0.3 * Math.sin(this.time * 3);
    });
    if (this.gem) {
      this.gem.visible = frame.diamond;
      this.gemGlow.visible = frame.diamond;
      this.gem.rotation.y += dt * 1.2;
      this.gem.position.y = 1.0 + Math.sin(this.time * 2) * 0.04;
    }
    const carrying = frame.entities.some((e) => (e.id === 'player' || e.id === 'arrival') && e.carry);
    this.exitMat.opacity = carrying ? 0.6 + 0.4 * Math.sin(this.time * 5) : 0.35;

    // Temblor de cámara.
    this.camera.position.copy(this.center).addScaledVector(this.camDir, 60);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2);
      const s = this.shake * 0.25;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
    }
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    this.renderer.setSize(W, H, false);
    const cam = this.camera;
    cam.position.copy(this.center).addScaledVector(this.camDir, 60);
    cam.lookAt(this.center);
    cam.updateMatrixWorld();
    const inv = cam.matrixWorldInverse;
    const b = this.bounds;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const x of [b.x0 - 0.5, b.x1 + 0.5]) for (const z of [b.y0 - 0.5, b.y1 + 0.5]) for (const y of [0, WALL_H + 0.5]) {
      const v = new THREE.Vector3(x, y, z).applyMatrix4(inv);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    const top = 64, bottom = 30, side = 10;
    const s = Math.min((W - side * 2) / (x1 - x0), (H - top - bottom) / (y1 - y0));
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const centerPx = top + (H - top - bottom) / 2;
    cam.left = cx - W / 2 / s;
    cam.right = cx + W / 2 / s;
    cam.top = cy + centerPx / s;
    cam.bottom = cy - (H - centerPx) / s;
    cam.updateProjectionMatrix();
  }
}

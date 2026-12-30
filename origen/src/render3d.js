// Motor 3D de Origen: dibuja el estado del juego (S) en cada fotograma y dice qué has tocado.
// La lógica no sabe nada de posiciones en pantalla: este archivo decide dónde va cada cosa.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildBeing, makeBubble, makeVent, makeParasite, softSprite, MAT, BASE, TAU } from './shapes.js';

const rand = (a, b) => a + Math.random() * (b - a);
const fib = (i, n) => {
  const y = 1 - ((i + 0.5) / n) * 2;
  const r = Math.sqrt(1 - y * y);
  const a = i * 2.39996;
  return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
};
function dispose(obj) {
  obj.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
}

export class World {
  constructor(canvas) {
    this.canvas = canvas;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.95;
    this.renderer = r;
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x062033, 0.035);
    this.scene = scene;
    this.addSea();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
    this.camera.position.set(0, 0, 10);
    this.camDist = 4.5;
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.45, 0.82));
    this.composer.addPass(new OutputPass());
    scene.add(new THREE.HemisphereLight(0x9fd8ff, 0x1a0c06, 0.9));
    const key = new THREE.DirectionalLight(0xcfe9ff, 1.4);
    key.position.set(3, 8, 6);
    scene.add(key);

    this.vent = makeVent();
    scene.add(this.vent);
    this.addSmoke();
    this.addSoup();
    this.addBursts();

    this.being = new THREE.Group();
    scene.add(this.being);
    this.strandVis = new Map(); // cadena -> { g, n, key, at, orbit, local }
    this.cellVis = new Map(); // protocélula -> { g, bubble, strands: Map, parasites: Map, pos }
    this.flyVis = new Map();
    this.fatVis = new Map();
    this.sparkVis = new Map();
    this.shellR = 3;
    this.addFatShell();
    this.bubble0 = null;
    this.ray = new THREE.Raycaster();
    this.time = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  // ---------- El mar ----------
  addSea() {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uHeat: { value: 1 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform float uHeat; void main(){ float h = vP.y;
        vec3 top = vec3(0.04, 0.15, 0.25), mid = vec3(0.02, 0.07, 0.12), bot = mix(vec3(0.04, 0.05, 0.07), vec3(0.15, 0.06, 0.03), uHeat);
        vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.8, h)) : mix(mid, bot, smoothstep(0.0, -0.6, h));
        gl_FragColor = vec4(c, 1.0); }`,
    }));
    this.sky = sky;
    this.scene.add(sky);
    const c = document.createElement('canvas');
    c.width = 8; c.height = 128;
    const x = c.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,255,255,.9)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 8, 128);
    const rayMat = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2 + i * 0.6, 40), rayMat);
      m.position.set(-14 + i * 7, 10, -30 - i * 2);
      m.rotation.z = 0.25;
      this.scene.add(m);
    }
  }
  addSmoke() {
    const tex = softSprite('rgba(90,80,75,.55)', 'rgba(60,55,55,.25)');
    this.smoke = [];
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.5 }));
      s.userData = { t: i / 14 };
      this.scene.add(s);
      this.smoke.push(s);
    }
  }
  // Links sueltos flotando (decoración: la sopa no se agota).
  addSoup() {
    const N = 180;
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      pos.set([rand(-12, 12), rand(-9, 8), rand(-8, 3)], i * 3);
      c.setHex(BASE[i % 4]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.soup = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.24, vertexColors: true, map: softSprite('rgba(255,255,255,1)', 'rgba(255,255,255,.5)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.soupVel = Array.from({ length: N }, () => rand(0.2, 0.5));
    this.scene.add(this.soup);
  }
  addBursts() {
    const N = 700;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.burstPts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.16, vertexColors: true, map: softSprite('rgba(255,255,255,1)', 'rgba(255,255,255,.4)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.burstPts.frustumCulled = false;
    this.scene.add(this.burstPts);
    this.bursts = [];
  }
  burst(p, color, n = 10) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && this.bursts.length < 700; i++) {
      const d = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(1.2, 3.2));
      this.bursts.push({ p: p.clone(), v: d, life: rand(0.4, 0.8), c });
    }
  }
  // Anillo (cáscara) de grasa alrededor de tus cadenas en la etapa 0.
  addFatShell() {
    this.RING = 80;
    this.fatShell = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 10, 8), MAT.fat, this.RING);
    this.fatShell.count = 0;
    this.scene.add(this.fatShell);
    // Primero se llena el ecuador (un anillo) y luego se cierra hacia los polos: una burbuja.
    this.shellDirs = Array.from({ length: this.RING }, (_, i) => fib(i, this.RING)).sort((a, b) => Math.abs(a.y) - Math.abs(b.y));
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.composer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  // ---------- Forma de cada cadena ----------
  kindOf(S, s) {
    if (s.parasite) return 'parasite';
    if (!S.up.plegar) return 'strand';
    // Durante el cambio de forma, la primera mitad aún es la forma vieja.
    if (S.stage === 0 && this.morphP(S) < 0.5) return 'hairpin';
    return S.shape || 'hairpin';
  }
  morphP(S) {
    return S.morph > 0 ? 1 - S.morph / (S.morphDur || 1) : 1;
  }
  nVisual(S, s) {
    if (S.stage === 0 && s === S.strands[0] && !S.copyAt) return Math.min(2000, s.ks.length + S.bank);
    return s.ks.length;
  }
  strandGroup(S, s, parent, scale) {
    let v = this.strandVis.get(s);
    const kind = this.kindOf(S, s);
    const key = `${kind}|${s.golden ? 1 : 0}|${s.defect > 0 ? 1 : 0}`;
    const n = this.nVisual(S, s);
    const step = Math.max(1, Math.floor((v ? v.n : n) * 0.04));
    const need = !v || v.key !== key || (Math.abs(n - v.n) >= step && this.time - v.at > 0.12);
    if (need) {
      const g = buildBeing(kind, n, { gold: s.golden, gray: s.defect > 0 });
      const holder = v ? v.holder : new THREE.Group();
      if (v) { holder.remove(v.g); dispose(v.g); }
      g.position.copy(g.userData.center).multiplyScalar(-1); // centrada
      holder.add(g);
      if (!v) {
        v = { holder, orbit: { a: rand(0, TAU), w: rand(0.08, 0.16) * (Math.random() < 0.5 ? -1 : 1), y: rand(-1, 1), spin: rand(0.15, 0.3) }, local: new THREE.Vector3(rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-0.4, 0.4)), born: this.time };
        this.strandVis.set(s, v);
      }
      Object.assign(v, { g, n, key, at: this.time, radius: g.userData.radius });
    }
    if (v.holder.parent !== parent) parent.add(v.holder);
    v.holder.scale.setScalar(scale * (1 + (s.pulse || 0) * 0.08));
    v.seen = true;
    return v;
  }

  // ---------- Fotograma ----------
  frame(S, dt) {
    this.time += dt;
    const t = this.time;
    for (const v of this.strandVis.values()) v.seen = false;
    for (const v of this.cellVis.values()) v.seen = false;
    let radius;
    if (S.stage === 0) radius = this.frameStage0(S, dt);
    else radius = this.frameStage1(S, dt);

    // Cosas de la lógica que hay que celebrar con chispitas.
    for (const fx of S.fx.splice(0)) {
      if (fx.type === 'split' && this.strandVis.get(fx.s)) {
        const p = new THREE.Vector3();
        this.strandVis.get(fx.s).holder.getWorldPosition(p);
        this.burst(p, fx.surprise === 'oro' ? 0xffd36b : fx.surprise === 'rota' ? 0x8a929e : 0xffffff, 16);
      }
      if (fx.type === 'kill' && fx.mesh) this.burst(fx.mesh, 0xff3d6a, 18);
      if (fx.type === 'divide' && this.cellVis.get(fx.c)) this.burst(this.cellVis.get(fx.c).pos, 0xffe9a8, 30);
      if (fx.type === 'spark') this.burst(new THREE.Vector3(fx.x, fx.y, fx.z), 0xfff3b0, 40);
    }
    // Lo que ya no existe, fuera.
    for (const [s, v] of this.strandVis) if (!v.seen) { v.holder.parent?.remove(v.holder); dispose(v.g); this.strandVis.delete(s); }
    for (const [c, v] of this.cellVis) if (!v.seen) { this.being.remove(v.g); this.cellVis.delete(c); }

    this.frameFloaters(S, dt);
    this.frameFlyers(S, dt);

    // Cámara: tu ser siempre llena la pantalla (al crecer, la cámara se aleja).
    const fov = (this.camera.fov * Math.PI) / 180;
    const want = Math.max(4.2, (radius / Math.tan(fov / 2)) * 1.12);
    this.camDist += (want - this.camDist) * Math.min(1, dt * 1.4);
    const k = Math.max(1, this.camDist / 12);
    this.camera.position.set(Math.sin(t * 0.12) * 0.5 * k, -0.25 * k + Math.sin(t * 0.17) * 0.25, this.camDist);
    this.camera.lookAt(0, -0.45 * k, 0);
    this.being.position.y = -0.3 * k + Math.sin(t * 0.6) * 0.12 * k;

    // La fuente, la niebla y el humo se adaptan a la distancia (y a si la fuente se apaga).
    const near = S.near || 0;
    const vs = k * (1 + 0.4 * near);
    this.vent.scale.setScalar(vs);
    // La boca de la fuente queda siempre por debajo de tu ser, nunca encima.
    this.radS = (this.radS ?? radius) + (radius - (this.radS ?? radius)) * Math.min(1, dt * 1.4);
    const below = this.being.position.y - this.radS * 1.2 - 2.1 * vs;
    this.vent.position.set(0, Math.min(-7.8 * k, below), -3.5 * k);
    const heat = S.vent * (S.fork === 'fuente' ? 1.4 : 1);
    this.vent.userData.glow.intensity = (34 + Math.sin(t * 3) * 6) * heat;
    this.vent.userData.glow.distance = 14 * k;
    this.vent.userData.mouth.material.opacity = Math.min(1, heat);
    this.sky.material.uniforms.uHeat.value = Math.min(1, heat);
    this.scene.fog.density = 0.035 / k;
    for (const s of this.smoke) {
      const q = (s.userData.t + t * 0.06) % 1;
      const vk = this.vent.scale.x;
      s.position.set(Math.sin(t * 0.3 + q * 6) * 0.4 * q * vk, this.vent.position.y + (2.2 + q * 7) * vk, this.vent.position.z);
      s.scale.setScalar((0.6 + q * 4) * vk);
      s.material.opacity = (1 - q) * 0.45 * Math.max(0.1, heat);
    }
    // Sopa de links.
    const sp = this.soup.geometry.attributes.position.array;
    for (let i = 0; i < this.soupVel.length; i++) {
      sp[i * 3 + 1] += this.soupVel[i] * dt * k * Math.max(0.05, heat);
      if (sp[i * 3 + 1] > 9 * k) { sp[i * 3 + 1] = -9 * k; sp[i * 3] = rand(-12, 12) * k; sp[i * 3 + 2] = rand(-8, 3) * k; }
    }
    this.soup.geometry.attributes.position.needsUpdate = true;
    this.soup.material.size = 0.24 * k;
    // Chispitas.
    const bp = this.burstPts.geometry.attributes.position.array;
    const bc = this.burstPts.geometry.attributes.color.array;
    this.bursts = this.bursts.filter((b) => (b.life -= dt) > 0);
    for (let i = 0; i < 700; i++) {
      const b = this.bursts[i];
      if (!b) { bp[i * 3 + 1] = -9999; continue; }
      b.p.addScaledVector(b.v, dt);
      b.v.multiplyScalar(0.93);
      bp.set([b.p.x, b.p.y, b.p.z], i * 3);
      bc.set([b.c.r * b.life * 1.5, b.c.g * b.life * 1.5, b.c.b * b.life * 1.5], i * 3);
    }
    this.burstPts.geometry.attributes.position.needsUpdate = true;
    this.burstPts.geometry.attributes.color.needsUpdate = true;
    this.burstPts.material.size = 0.16 * k;

    this.composer.render();
  }

  // Etapa 0: tu cadena en el centro, las copias alrededor y la grasa formando una cáscara.
  frameStage0(S, dt) {
    const t = this.time;
    const hero = S.strands[0];
    let heroR = 2;
    if (hero) {
      const v = this.strandGroup(S, hero, this.being, 1);
      heroR = v.radius;
      v.holder.position.set(0, 0, 0);
      // Cambio de forma: se encoge girando deprisa, destello, y crece ya con la forma nueva.
      const p = this.morphP(S);
      let spin = v.orbit.spin;
      if (p < 1) {
        if (p < 0.5) { const q = p * 2; v.holder.scale.multiplyScalar(1 - 0.85 * q * q); spin += 14 * q; this.morphFlash = false; }
        else {
          if (!this.morphFlash) { this.morphFlash = true; this.burst(this.being.position.clone(), 0xfff3c4, 60); this.burst(this.being.position.clone(), 0x9fe8ff, 40); }
          const q = (p - 0.5) * 2;
          const back = 1 + 2.2 * Math.pow(q - 1, 3) + 1.2 * Math.pow(q - 1, 2); // crece pasándose un poco y vuelve
          v.holder.scale.multiplyScalar(Math.max(0.15, back));
          spin += 6 * (1 - q);
        }
      }
      v.holder.rotation.y += spin * dt;
      v.holder.rotation.z = Math.sin(t * 0.4) * 0.1;
    }
    let outer = heroR;
    const copies = S.strands.slice(1);
    copies.forEach((s, i) => {
      const v = this.strandGroup(S, s, this.being, 0.45);
      const o = v.orbit;
      o.a += o.w * dt;
      const ring = heroR + 1.6 + (i % 3) * 0.9;
      const grow = Math.min(1, (t - v.born) / 1.2); // al nacer, sale del centro hacia su órbita
      v.holder.position.set(Math.cos(o.a) * ring * grow, (o.y * heroR * 0.6 + Math.sin(t * 0.7 + o.a) * 0.3) * grow, Math.sin(o.a) * ring * 0.7 * grow);
      v.holder.rotation.y += o.spin * dt;
      outer = Math.max(outer, ring + v.radius * 0.45);
    });
    // Cáscara de grasa (anillo que se cierra en burbuja).
    const want = outer + 0.9;
    this.shellR += (want - this.shellR) * Math.min(1, dt * (S.done ? 0.8 : 1.5));
    if (S.done) this.shellR += ((heroR + 1.2) - this.shellR) * Math.min(1, dt * 0.4);
    const m = new THREE.Matrix4();
    const bp = this.being.position;
    this.fatShell.count = Math.min(this.RING, S.fat);
    for (let i = 0; i < this.fatShell.count; i++) {
      const d = this.shellDirs[i];
      const wob = 1 + 0.03 * Math.sin(t * 1.5 + i);
      m.makeTranslation(d.x * this.shellR * wob + bp.x, d.y * this.shellR * wob + bp.y, d.z * this.shellR * wob + bp.z);
      this.fatShell.setMatrixAt(i, m);
    }
    this.fatShell.instanceMatrix.needsUpdate = true;
    this.fatShell.visible = S.stage === 0;
    // La burbuja final.
    if (S.bubble > 0) {
      if (!this.bubble0) { this.bubble0 = makeBubble(); this.being.add(this.bubble0); }
      this.bubble0.scale.setScalar(this.shellR + 0.2);
      this.bubble0.userData.mat.uniforms.uTime.value = t;
      this.bubble0.userData.mat.uniforms.uAlpha.value = Math.min(1, S.bubble * 1.5);
    }
    return Math.max(this.fatShell.count ? this.shellR : 0, outer, heroR) + 0.3;
  }

  // Etapa 1: protocélulas en racimo, con sus cadenas y parásitos dentro.
  frameStage1(S, dt) {
    const t = this.time;
    if (this.bubble0) { this.being.remove(this.bubble0); this.bubble0 = null; }
    this.fatShell.count = 0;
    const n = S.cells.length;
    const baseR = n === 1 ? 2.8 : 2.3;
    const spacing = baseR * 2.35;
    const targets = S.cells.map((_, i) => {
      const a = i * 2.39996;
      const r = Math.sqrt(i) * spacing * 0.95;
      return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * 0.82, 0);
    });
    const mid = targets.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, n));
    let far = baseR;
    const next = S.nextCellRef;
    S.cells.forEach((c, i) => {
      let v = this.cellVis.get(c);
      if (!v) {
        const g = new THREE.Group();
        const bubble = makeBubble();
        g.add(bubble);
        v = { g, bubble, pos: targets[i].clone().sub(mid), strands: new Map(), parasites: new Map(), r: baseR * 0.6 };
        if (c.from && this.cellVis.get(c.from)) v.pos.copy(this.cellVis.get(c.from).pos);
        this.being.add(g);
        this.cellVis.set(c, v);
      }
      v.seen = true;
      v.pos.lerp(targets[i].clone().sub(mid), Math.min(1, dt * 1.4));
      const grow = c === next ? Math.min(1, S.fatPool / S.divCost) : 0;
      const wantR = baseR * (1 + 0.35 * grow) * (c.dying ? Math.max(0.05, 1 - c.dying) : 1);
      v.r += (wantR - v.r) * Math.min(1, dt * 3);
      v.g.position.copy(v.pos);
      const div = c.div || 0;
      v.bubble.scale.set(v.r * (1 + 0.55 * div), v.r * (1 - 0.22 * div), v.r * (1 - 0.1 * div));
      v.bubble.rotation.z = c.axis || 0;
      const u = v.bubble.userData.mat.uniforms;
      u.uTime.value = t + i;
      u.uAlpha.value = c.dying ? Math.max(0, 1 - c.dying) : 1;
      const starving = S.vent < 0.3 && S.fork === 'fuente';
      if (c.danger && Math.sin(t * 8) > -0.2) u.uTint.value.setRGB(1, 0.3, 0.42);
      else if (starving) u.uTint.value.setRGB(0.62, 0.64, 0.72);
      else u.uTint.value.setRGB(1, 0.86, 0.55);
      // Cadenas dentro.
      const own = c.strands.filter((s) => !s.parasite);
      own.forEach((s, j) => {
        const sv = this.strandGroup(S, s, v.g, 0.28 * (v.r / baseR));
        const a = j * 2.39996 + t * 0.15;
        const rr = v.r * 0.38 * Math.min(1, j);
        sv.holder.position.set(Math.cos(a) * rr, Math.sin(a) * rr * 0.8, Math.sin(a * 1.3) * rr * 0.4);
        sv.holder.rotation.y += sv.orbit.spin * dt;
      });
      // Parásitos.
      for (const p of c.strands.filter((s) => s.parasite)) {
        let pm = v.parasites.get(p);
        if (!pm) {
          pm = makeParasite();
          pm.userData.home = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-0.5, 0.5)).normalize().multiplyScalar(rand(0.3, 0.7));
          pm.userData.ref = { cell: c, p };
          v.g.add(pm);
          v.parasites.set(p, pm);
        }
        const h = pm.userData.home;
        pm.position.set(h.x * v.r + Math.sin(t * 2 + h.x * 9) * 0.2, h.y * v.r + Math.cos(t * 1.7 + h.y * 7) * 0.2, h.z * v.r);
        pm.rotation.y += pm.userData.spin * dt;
        pm.rotation.x += pm.userData.spin * 0.6 * dt;
        pm.scale.setScalar(Math.max(0.6, v.r / baseR) * 1.2);
      }
      for (const [p, pm] of v.parasites) {
        if (!c.strands.includes(p)) { v.g.remove(pm); v.parasites.delete(p); }
      }
      far = Math.max(far, v.pos.length() + v.r);
    });
    return far + 0.5;
  }

  // Grasa flotando y chispas (sus posiciones las lleva la lógica, en unidades del mundo).
  frameFloaters(S, dt) {
    const k = Math.max(1, this.camDist / 12);
    for (const L of S.lipids) {
      let m = this.fatVis.get(L);
      if (!m) {
        m = new THREE.Group();
        m.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), MAT.fat));
        for (const o of [-0.06, 0.06]) {
          const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.5, 6), MAT.fat);
          tail.position.set(o, -0.3, 0);
          m.add(tail);
        }
        m.userData.ref = L;
        this.scene.add(m);
        this.fatVis.set(L, m);
      }
      m.position.set(L.x * k, L.y * k, L.z * k);
      m.rotation.z = L.a;
      m.scale.setScalar(k);
    }
    for (const [L, m] of this.fatVis) if (!S.lipids.includes(L) || L.taken) { this.scene.remove(m); this.fatVis.delete(L); }
    for (const sp of S.sparks) {
      let s = this.sparkVis.get(sp);
      if (!s) {
        s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softSprite('rgba(255,252,230,1)', 'rgba(255,215,110,.75)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        s.userData.ref = sp;
        this.scene.add(s);
        this.sparkVis.set(sp, s);
      }
      s.position.set(sp.x * k, sp.y * k, sp.z * k);
      s.scale.setScalar((1.6 + 0.4 * Math.sin(sp.ph * 8)) * k);
    }
    for (const [sp, s] of this.sparkVis) if (!S.sparks.includes(sp)) { this.scene.remove(s); this.sparkVis.delete(sp); }
  }

  // Links y grasa volando hacia tu ser.
  frameFlyers(S, dt) {
    const k = Math.max(1, this.camDist / 12);
    const linkGeo = this.linkGeo || (this.linkGeo = new THREE.SphereGeometry(0.15, 10, 8));
    for (const f of S.flyers) {
      let m = this.flyVis.get(f);
      if (!m) {
        m = new THREE.Mesh(linkGeo, f.fat ? MAT.fat : MAT.base[f.k ?? 0]);
        const from = f.from ? new THREE.Vector3(f.from.x * k, f.from.y * k, f.from.z * k) : new THREE.Vector3(rand(-9, 9) * k, rand(-8, -4) * k, rand(-4, 0) * k);
        m.userData.from = from;
        this.scene.add(m);
        this.flyVis.set(f, m);
      }
      const target = this.flyTarget(S, f);
      const q = Math.min(1, f.t / f.dur);
      m.position.lerpVectors(m.userData.from, target, q * q * (3 - 2 * q));
      m.scale.setScalar(k * (f.fat ? 1.1 : 0.42));
      m.userData.last = target;
    }
    for (const [f, m] of this.flyVis) {
      if (!S.flyers.includes(f)) {
        this.burst(m.position, f.fat ? 0xffe9a8 : BASE[f.k ?? 0], 5);
        this.scene.remove(m);
        this.flyVis.delete(f);
      }
    }
  }
  flyTarget(S, f) {
    const p = new THREE.Vector3();
    if (f.fat && S.stage === 0) {
      const d = this.shellDirs[Math.min(this.RING - 1, f.slot ?? 0)];
      return d.clone().multiplyScalar(this.shellR).add(this.being.position);
    }
    if (f.cell) {
      const v = this.cellVis.get(f.cell);
      if (v) return v.g.getWorldPosition(p).add(new THREE.Vector3(0, f.fat ? v.r : 0, 0));
    }
    const v = f.s && this.strandVis.get(f.s);
    if (v && v.g.userData.tip) return v.g.userData.tip.getWorldPosition(p);
    return this.being.getWorldPosition(p);
  }

  // ---------- Qué hay bajo el ratón ----------
  pick(x, y, S) {
    const v = new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const hit = (objs) => this.ray.intersectObjects(objs, true)[0];
    const sp = hit([...this.sparkVis.values()]);
    if (sp) return { type: 'spark', ref: sp.object.userData.ref };
    // La grasa es pequeña: se acepta un clic cercano.
    let best = null, bd = Infinity;
    for (const m of this.fatVis.values()) {
      const s = m.position.clone().project(this.camera);
      const d = Math.hypot(((s.x + 1) / 2) * innerWidth - x, ((1 - s.y) / 2) * innerHeight - y);
      if (d < bd) { bd = d; best = m; }
    }
    if (best && bd < 38) return { type: 'fat', ref: best.userData.ref };
    for (const cv of this.cellVis.values()) {
      const p = hit([...cv.parasites.values()]);
      if (p) {
        let o = p.object;
        while (o && !o.userData.ref) o = o.parent;
        if (o) return { type: 'parasite', ref: o.userData.ref, pos: o.getWorldPosition(new THREE.Vector3()) };
      }
    }
    if (S.stage === 1) {
      for (const [c, cv] of this.cellVis) {
        const center = cv.g.getWorldPosition(new THREE.Vector3());
        if (this.ray.ray.intersectsSphere(new THREE.Sphere(center, cv.r * 1.05))) return { type: 'cell', ref: c };
      }
      return null;
    }
    // Tu ser (o una copia): una esfera algo generosa alrededor de cada una.
    let hitS = null, hd = Infinity;
    for (const [s, sv] of this.strandVis) {
      const center = sv.holder.getWorldPosition(new THREE.Vector3());
      const r = sv.radius * sv.holder.scale.x * 0.95;
      const pt = this.ray.ray.intersectSphere(new THREE.Sphere(center, r), new THREE.Vector3());
      if (pt) {
        const d = pt.distanceTo(this.camera.position);
        if (d < hd) { hd = d; hitS = s; }
      }
    }
    if (hitS) return { type: 'being', ref: hitS };
    // Un clic cerca de tu ser también cuenta (no hace falta acertar en la hélice).
    const hero = S.strands[0];
    if (hero && this.strandVis.get(hero)) {
      const sv = this.strandVis.get(hero);
      const c = sv.holder.getWorldPosition(new THREE.Vector3());
      const edge = c.clone().add(new THREE.Vector3(sv.radius, 0, 0));
      const pc = c.clone().project(this.camera), pe = edge.clone().project(this.camera);
      const sx = ((pc.x + 1) / 2) * innerWidth, sy = ((1 - pc.y) / 2) * innerHeight;
      const rpx = Math.abs(((pe.x - pc.x) / 2) * innerWidth);
      if (Math.hypot(x - sx, y - sy) < Math.max(110, rpx * 1.3)) return { type: 'being', ref: hero };
    }
    return null;
  }

  // Dónde se ve algo en la pantalla (para los números que saltan).
  screenOf(obj) {
    const p = new THREE.Vector3();
    const v = this.strandVis.get(obj) || this.cellVis.get(obj);
    if (v) (v.holder || v.g).getWorldPosition(p);
    else this.being.getWorldPosition(p);
    p.project(this.camera);
    return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight };
  }
}

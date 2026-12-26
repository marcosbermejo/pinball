// Render 3D (Three.js) de la mesa 2D. Mapeo: mesa (x, y) -> mundo (x, altura, -y).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TABLE, smoothPath } from './table.js';

const to3 = (x, y, h = 0) => new THREE.Vector3(x, h, -y);
const GUTTER = 230; // ancho de la columna central, en píxeles (igual que --gutter en style.css)

export const THEMES = {
  blue: {
    gradient: ['#2b1055', '#16224f', '#0b1630'],
    halo: '255,90,200',
    bumper: 0xff3fb4,
    bumperGlow: 0xff1f9e,
  },
  red: {
    gradient: ['#4a1030', '#3a1a1a', '#1a0b0b'],
    halo: '255,160,40',
    bumper: 0xffa030,
    bumperGlow: 0xff7a00,
  },
};

// Un único WebGLRenderer que pinta varias mesas, cada una en su franja vertical.
export class SplitRenderer {
  constructor(container) {
    const r = new THREE.WebGLRenderer({ antialias: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMappingExposure = 0.85;
    r.setScissorTest(true);
    container.appendChild(r.domElement);
    this.renderer = r;
    this.envTexture = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
    this.views = [];
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  createView(table, theme) {
    const view = new TableView(this, table, theme);
    this.views.push(view);
    this.resize();
    return view;
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.renderer.setSize(this.width, this.height);
    for (const v of this.views) v.setAspect(this.viewWidth() / this.height);
  }

  // Con dos mesas dejamos una columna libre en el centro (reloj y marcadores, ver --gutter).
  viewWidth() {
    const n = Math.max(1, this.views.length);
    return n === 2 ? (this.width - GUTTER) / 2 : this.width / n;
  }

  render() {
    const w = this.viewWidth();
    this.views.forEach((v, i) => {
      const x = i === 0 ? 0 : this.width - w;
      this.renderer.setViewport(x, 0, w, this.height);
      this.renderer.setScissor(x, 0, w, this.height);
      this.renderer.render(v.scene, v.camera);
    });
  }
}

export class TableView {
  constructor(split, table, theme = THEMES.blue) {
    this.table = table;
    this.theme = theme;
    this.renderer = split.renderer;
    const { world } = table;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07070f);
    scene.environment = split.envTexture;
    scene.environmentIntensity = 0.6;
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(42, 1, 1, 500);

    this.addLights();
    this.addPlayfield();
    this.addWalls(world.segments);
    this.addSlingshots(table.slingshots);
    this.addBumpers(world.bumpers);
    this.addFlippers(world.flippers);
    this.addPlunger();
    this.addGate(world.segments.find((seg) => seg.id === 'gate'));
    this.addLanes(table.lanes);
    this.addDrops(table.drops);
    this.addRamp(table.ramp);
    this.addSaucer(table.saucer);
    this.addMultLights();
    this.addBall();
  }

  addLights() {
    this.scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x20102a, 0.7));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-25, 90, 10);
    sun.target.position.set(0, 0, -50);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -45;
    sc.right = 45;
    sc.top = 70;
    sc.bottom = -70;
    sc.near = 10;
    sc.far = 220;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun, sun.target);
  }

  addPlayfield() {
    const W = 512;
    const H = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');
    const px = (x) => ((x - TABLE.minX) / (TABLE.maxX - TABLE.minX)) * W;
    const py = (y) => (1 - y / TABLE.maxY) * H;

    const grad = g.createLinearGradient(0, 0, 0, H);
    const [c0, c1, c2] = this.theme.gradient;
    grad.addColorStop(0, c0);
    grad.addColorStop(0.55, c1);
    grad.addColorStop(1, c2);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // Rejilla sutil
    g.strokeStyle = 'rgba(120,160,255,0.08)';
    g.lineWidth = 2;
    for (let x = -25; x <= 25; x += 5) {
      g.beginPath();
      g.moveTo(px(x), 0);
      g.lineTo(px(x), H);
      g.stroke();
    }
    for (let y = 0; y <= 100; y += 5) {
      g.beginPath();
      g.moveTo(0, py(y));
      g.lineTo(W, py(y));
      g.stroke();
    }

    // Halos bajo los bumpers
    for (const b of this.table.world.bumpers) {
      const rg = g.createRadialGradient(px(b.x), py(b.y), 0, px(b.x), py(b.y), px(b.radius * 2.6) - px(0));
      rg.addColorStop(0, `rgba(${this.theme.halo},0.55)`);
      rg.addColorStop(1, `rgba(${this.theme.halo},0)`);
      g.fillStyle = rg;
      g.fillRect(0, 0, W, H);
    }

    // Flecha hacia la boca de la pasarela
    g.fillStyle = 'rgba(255,210,80,0.35)';
    for (let i = 0; i < 2; i++) {
      const y = 38 + i * 3.2;
      g.beginPath();
      g.moveTo(px(13), py(y + 2.2));
      g.lineTo(px(11.2), py(y));
      g.lineTo(px(14.8), py(y));
      g.closePath();
      g.fill();
    }

    // Pasillo del lanzador
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(px(21), py(70), px(25) - px(21), py(0) - py(70));

    g.font = `bold ${Math.round(W / 9)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.fillStyle = 'rgba(120,220,255,0.18)';
    g.fillText('PINPALS', px(-2), py(42));

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

    const geo = new THREE.PlaneGeometry(50, 100);
    geo.translate(0, 50, 0);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.05 });
    const floor = new THREE.Mesh(geo, mat);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Mueble: base y laterales
    const wood = new THREE.MeshStandardMaterial({ color: 0x1a0d22, roughness: 0.6, metalness: 0.2 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(58, 4, 110), wood);
    base.position.set(0, -2.05, -50);
    base.receiveShadow = true;
    this.scene.add(base);

    const railMat = new THREE.MeshStandardMaterial({ color: 0xb8c4d6, roughness: 0.2, metalness: 1 });
    for (const x of [-27.5, 27.5]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 110), railMat);
      rail.position.set(x, 1, -50);
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.scene.add(rail);
    }
    const front = new THREE.Mesh(new THREE.BoxGeometry(58, 4, 3), railMat);
    front.position.set(0, 1, 3.5);
    this.scene.add(front);
  }

  addWalls(segments) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xd9e2f2, roughness: 0.25, metalness: 0.85 });
    for (const s of segments) {
      if (!s.visible) continue;
      const dx = s.bx - s.ax;
      const dy = s.by - s.ay;
      const len = Math.hypot(dx, dy);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len + s.radius * 2, TABLE.wallHeight, s.radius * 2), mat);
      mesh.position.copy(to3((s.ax + s.bx) / 2, (s.ay + s.by) / 2, TABLE.wallHeight / 2));
      mesh.rotation.y = Math.atan2(dy, dx);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }

  // Extruye un polígono en coordenadas de mesa hacia arriba.
  extrude(points, height, material) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2); // (x, y, z) -> (x, z, -y)
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  addSlingshots(slings) {
    this.slingMeshes = slings.map(({ segment, points }) => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x2fd6ff,
        emissive: 0x00a8ff,
        emissiveIntensity: 0.25,
        roughness: 0.3,
      });
      const mesh = this.extrude(points, TABLE.wallHeight, mat);
      this.scene.add(mesh);
      return { segment, mat };
    });
  }

  addBumpers(bumpers) {
    this.bumperMeshes = bumpers.map((b) => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(b.radius, b.radius * 1.05, 2, 32),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.3 }),
      );
      body.position.y = 1;
      const capMat = new THREE.MeshStandardMaterial({
        color: this.theme.bumper,
        emissive: this.theme.bumperGlow,
        emissiveIntensity: 0.4,
        roughness: 0.25,
      });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(b.radius * 1.15, b.radius * 1.15, 0.8, 32), capMat);
      cap.position.y = 2.4;
      const skirt = new THREE.Mesh(
        new THREE.TorusGeometry(b.radius * 1.05, 0.25, 12, 32),
        new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffa800, emissiveIntensity: 0.3 }),
      );
      skirt.rotation.x = Math.PI / 2;
      skirt.position.y = 0.4;
      for (const m of [body, cap, skirt]) {
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
      }
      group.position.copy(to3(b.x, b.y));
      this.scene.add(group);
      return { bumper: b, capMat, cap };
    });
  }

  addFlippers(flippers) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.1 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0xff3048, roughness: 0.6 });
    this.flipperMeshes = flippers.map((f) => {
      const pts = [];
      const n = 12;
      for (let i = 0; i <= n; i++) {
        const a = Math.PI / 2 + (Math.PI * i) / n;
        pts.push([Math.cos(a) * f.baseRadius, Math.sin(a) * f.baseRadius]);
      }
      for (let i = 0; i <= n; i++) {
        const a = -Math.PI / 2 + (Math.PI * i) / n;
        pts.push([f.length + Math.cos(a) * f.tipRadius, Math.sin(a) * f.tipRadius]);
      }
      const group = new THREE.Group();
      const body = this.extrude(pts, 1.8, mat);
      body.position.y = 0.05;
      const band = this.extrude(
        pts.map(([x, y]) => [x * 1.0, y * 1.08]),
        0.5,
        rubber,
      );
      band.position.y = 0.7;
      const pin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 2.1, 16),
        new THREE.MeshStandardMaterial({ color: 0xffd23f, metalness: 1, roughness: 0.2 }),
      );
      pin.position.y = 1.05;
      group.add(body, band, pin);
      group.position.copy(to3(f.px, f.py));
      this.scene.add(group);
      return { flipper: f, group };
    });
  }

  // Compuerta del lanzador: una chapa colgada de una bisagra que se levanta al pasar la bola.
  addGate(seg) {
    if (!seg) return;
    const len = Math.hypot(seg.bx - seg.ax, seg.by - seg.ay);
    const hinge = new THREE.Group();
    hinge.position.copy(to3((seg.ax + seg.bx) / 2, (seg.ay + seg.by) / 2, TABLE.wallHeight));
    hinge.rotation.order = 'YXZ';
    hinge.rotation.y = Math.atan2(seg.by - seg.ay, seg.bx - seg.ax);
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(len, TABLE.wallHeight - 0.3, 0.15),
      new THREE.MeshStandardMaterial({ color: 0xd9e2f2, metalness: 0.9, roughness: 0.2 }),
    );
    plate.position.y = -(TABLE.wallHeight - 0.3) / 2;
    plate.castShadow = true;
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, len + 0.6, 10),
      new THREE.MeshStandardMaterial({ color: 0xffd23f, metalness: 1, roughness: 0.25 }),
    );
    rod.rotation.z = Math.PI / 2;
    hinge.add(plate, rod);
    this.scene.add(hinge);
    this.gate = { seg, hinge, swing: 0 };
  }

  // Carriles superiores: una luz en el suelo de cada carril.
  addLanes(lanes) {
    this.laneLights = lanes.map((l) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0x223344, emissive: 0x39d0ff, emissiveIntensity: 0 });
      const mesh = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.copy(to3(l.x, l.y - 0.5, 0.03));
      this.scene.add(mesh);
      return { mat, glow: 0 };
    });
  }

  // Dianas abatibles: placas que se hunden en la mesa al darles.
  addDrops(drops) {
    this.dropMeshes = drops.map((d) => {
      const len = Math.hypot(d.bx - d.ax, d.by - d.ay);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffd23f,
        emissive: 0xff9a00,
        emissiveIntensity: 0.35,
        roughness: 0.35,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(d.radius * 2, 2.2, len + 0.2), mat);
      mesh.castShadow = true;
      mesh.position.copy(to3((d.ax + d.bx) / 2, (d.ay + d.by) / 2, 1.1));
      this.scene.add(mesh);
      return { drop: d, mesh, mat, h: 1.1 };
    });
  }

  // Pasarela: una cinta de plástico translúcido con dos raíles metálicos que sube por encima
  // de la mesa. Usa los mismos puntos que la física.
  addRamp(ramp) {
    const pts = smoothPath(ramp.path);
    const half = 1.75;
    const left = [];
    const right = [];
    const positions = [];
    for (let i = 0; i < pts.length; i++) {
      const [x, y, z] = pts[i];
      const [nx0, ny0] = pts[Math.min(pts.length - 1, i + 1)];
      const [px0, py0] = pts[Math.max(0, i - 1)];
      let tx = nx0 - px0;
      let ty = ny0 - py0;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      const h = z + 0.05;
      left.push(to3(x - ty * half, y + tx * half, h));
      right.push(to3(x + ty * half, y - tx * half, h));
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b, c, d] = [left[i], right[i], left[i + 1], right[i + 1]];
      positions.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...b.toArray(), ...d.toArray(), ...c.toArray());
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x8fe9ff,
      emissive: 0x1a8fd0,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.45,
      roughness: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const floor = new THREE.Mesh(geo, floorMat);
    floor.renderOrder = 2;
    this.scene.add(floor);
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe6edf7, metalness: 1, roughness: 0.2 });
    for (const side of [left, right]) {
      const curve = new THREE.CatmullRomCurve3(side.map((v) => v.clone().setY(v.y + 1)));
      const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 2, 0.2, 8), railMat);
      rail.castShadow = true;
      this.scene.add(rail);
    }
    // Patas que sujetan la pasarela.
    const legMat = new THREE.MeshStandardMaterial({ color: 0x9aa6b8, metalness: 0.8, roughness: 0.3 });
    for (let i = 12; i < pts.length - 8; i += 14) {
      const [x, y, z] = pts[i];
      if (z < 1.5) continue;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, z, 8), legMat);
      leg.position.copy(to3(x, y, z / 2));
      leg.castShadow = true;
      this.scene.add(leg);
    }
    // Flecha de jackpot delante de la boca (se enciende al tumbar las tres dianas).
    const shape = new THREE.Shape([new THREE.Vector2(-1.8, 0), new THREE.Vector2(1.8, 0), new THREE.Vector2(0, 2.6)]);
    const arrowMat = new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xffc23a, emissiveIntensity: 0 });
    const arrow = new THREE.Mesh(new THREE.ShapeGeometry(shape), arrowMat);
    arrow.rotation.x = -Math.PI / 2;
    arrow.position.copy(to3(ramp.mouth.x, ramp.mouth.y - 6, 0.04));
    this.scene.add(arrow);
    this.jackpotArrow = arrowMat;
  }

  // El monstruo: un agujero en la mesa y un bicho detrás que se come la bola.
  addSaucer(s) {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(s.r, 28), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    hole.rotation.x = -Math.PI / 2;
    hole.position.copy(to3(s.x, s.y, 0.03));
    this.scene.add(hole);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(s.r + 0.15, 0.18, 10, 28),
      new THREE.MeshStandardMaterial({ color: 0xb8c4d6, metalness: 1, roughness: 0.25 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.copy(to3(s.x, s.y, 0.1));
    this.scene.add(ring);

    const monster = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: 0x7c3cff, emissive: 0x3a0fa0, emissiveIntensity: 0.3, roughness: 0.5 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(2.1, 24, 18), skin);
    body.scale.set(1, 1.15, 0.9);
    body.position.y = 2.2;
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
    const black = new THREE.MeshStandardMaterial({ color: 0x050505 });
    const eyes = [];
    for (const ex of [-0.75, 0.75]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), white);
      eye.position.set(ex, 3.1, 1.55);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), black);
      pupil.position.set(0, 0, 0.42);
      eye.add(pupil);
      eyes.push(eye);
      monster.add(eye);
    }
    for (const hx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.3, 10), new THREE.MeshStandardMaterial({ color: 0xffd23f }));
      horn.position.set(hx * 1.1, 4.5, 0);
      horn.rotation.z = -hx * 0.35;
      monster.add(horn);
    }
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.8, 16, 10), black);
    mouth.scale.set(1.2, 0.35, 0.6);
    mouth.position.set(0, 1.9, 1.75);
    monster.add(body, mouth);
    monster.traverse((m) => m.isMesh && (m.castShadow = true));
    monster.position.copy(to3(s.x - 1.2, s.y + 3.6));
    monster.rotation.y = 0.35; // mira un poco hacia el centro de la mesa
    this.scene.add(monster);

    // Tres luces delante del agujero: cuántas bolas lleva comidas.
    const eatLights = [-1, 0, 1].map((i) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0x220a33, emissive: 0xc77dff, emissiveIntensity: 0 });
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(to3(s.x + 1.4 + i * 1.2, s.y - 2.6 - i * 0.2, 0.04));
      this.scene.add(m);
      return mat;
    });
    this.monster = { group: monster, mouth, skin, eatLights, chew: 0, lastEats: 0, t: 0 };
  }

  // Luces del multiplicador (×2 … ×5) en el centro de la mesa.
  addMultLights() {
    this.multLights = [2, 3, 4, 5].map((k, i) => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.font = 'bold 34px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(`${k}×`, 32, 34);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0x4a3a20, transparent: true });
      const m = new THREE.Mesh(new THREE.CircleGeometry(1.6, 28), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(to3(-8 + i * 4, 26, 0.04));
      this.scene.add(m);
      return mat;
    });
  }

  addPlunger() {
    const geo = new THREE.CylinderGeometry(0.9, 0.9, 6, 16);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, 3); // la cara superior en z=0 (y de mesa = 0)
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: 0xffd23f, metalness: 1, roughness: 0.25 }),
    );
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.plunger = mesh;
  }

  // Una malla por bola, creada al aparecer y retirada al desaparecer (multibola).
  addBall() {
    this.ballGeo = new THREE.SphereGeometry(TABLE.ballRadius, 32, 24);
    this.ballMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08 });
    this.giftMat = new THREE.MeshStandardMaterial({
      color: 0xffc23a,
      metalness: 1,
      roughness: 0.15,
      emissive: 0xff9a00,
      emissiveIntensity: 0.35,
    });
    this.ballMeshes = new Map(); // id -> malla
  }

  syncBalls(balls) {
    const seen = new Set();
    for (const b of balls) {
      seen.add(b.id);
      let mesh = this.ballMeshes.get(b.id);
      const isNew = !mesh;
      if (isNew) {
        mesh = new THREE.Mesh(this.ballGeo, b.gift ? this.giftMat : this.ballMat);
        mesh.castShadow = true;
        this.scene.add(mesh);
        this.ballMeshes.set(b.id, mesh);
      }
      if (isNew) mesh.userData.born = performance.now();
      // Al caer por el desagüe, la bola se hunde bajo la mesa.
      let h = b.r + (b.z || 0);
      if (b.y < 0 && b.x < TABLE.laneX) h += b.y * 0.9;
      // La bola regalada "cae" sobre la mesa al aparecer.
      if (b.gift) {
        const k = Math.max(0, 1 - (performance.now() - mesh.userData.born) / 450);
        h += 14 * k * k;
      }
      const prev = mesh.position.clone();
      mesh.position.copy(to3(b.x, b.y, h));
      const move = mesh.position.clone().sub(prev);
      move.y = 0;
      const dist = move.length();
      if (!isNew && dist > 0 && dist < 10) {
        const axis = new THREE.Vector3(move.z, 0, -move.x).normalize();
        mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, dist / b.r));
      }
    }
    for (const [id, mesh] of this.ballMeshes) {
      if (seen.has(id)) continue;
      this.scene.remove(mesh);
      this.ballMeshes.delete(id);
    }
  }

  // Encuadre automático: buscamos la cámara más cercana que deja ver todo el mueble de la mesa,
  // con la mesa centrada en su mitad de pantalla. Así la mesa crece todo lo que permite la ventana.
  setAspect(aspect) {
    const cam = this.camera;
    cam.aspect = aspect;
    cam.fov = 34;
    cam.updateProjectionMatrix();
    const elev = (56 * Math.PI) / 180; // inclinación de la cámara sobre la mesa
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    // Esquinas del mueble (base, raíles y frontal).
    const corners = [];
    for (const x of [-29, 29]) for (const z of [5, -105]) for (const y of [-4, 3]) corners.push(new THREE.Vector3(x, y, z));
    const margin = { x: 0.97, top: 0.985, bottom: 0.96 };
    const v = new THREE.Vector3();
    const place = (tz, d) => {
      cam.position.set(0, 0, tz).addScaledVector(dir, d);
      cam.lookAt(0, 0, tz);
      cam.updateMatrixWorld();
      let minY = Infinity;
      let maxY = -Infinity;
      let maxX = 0;
      for (const c of corners) {
        v.copy(c).project(cam);
        minY = Math.min(minY, v.y);
        maxY = Math.max(maxY, v.y);
        maxX = Math.max(maxX, Math.abs(v.x));
      }
      return { minY, maxY, maxX };
    };
    let tz = -50;
    let d = 150;
    for (let iter = 0; iter < 6; iter++) {
      // Distancia mínima que cabe (búsqueda binaria)…
      let lo = 40;
      let hi = 600;
      for (let i = 0; i < 30; i++) {
        d = (lo + hi) / 2;
        const p = place(tz, d);
        const fits = p.maxX <= margin.x && p.maxY <= margin.top && p.minY >= -margin.bottom;
        if (fits) hi = d;
        else lo = d;
      }
      d = hi;
      // …y centramos verticalmente moviendo el punto al que mira.
      const p = place(tz, d);
      const off = (p.maxY - margin.top + (p.minY + margin.bottom)) / 2;
      if (Math.abs(off) < 0.002) break;
      tz -= off * 40;
    }
    place(tz, d);
    cam.updateProjectionMatrix();
  }

  sync(state, dt) {
    const decay = Math.exp(-dt * 7);

    this.syncBalls(state.balls);

    for (const { flipper, group } of this.flipperMeshes) group.rotation.y = flipper.angle;

    for (const m of this.bumperMeshes) {
      m.capMat.emissiveIntensity = 0.4 + m.bumper.flash * 4;
      m.cap.position.y = 2.4 - m.bumper.flash * 0.5;
      m.bumper.flash *= decay;
    }
    if (this.gate) {
      // Se abre de golpe al pasar la bola y vuelve a caer suavemente.
      const g = this.gate;
      g.swing = Math.max(g.seg.flash, g.swing * Math.exp(-dt * 5));
      g.hinge.rotation.x = g.swing * 1.2; // se abre hacia el área de juego
      g.seg.flash = 0;
    }

    for (const m of this.slingMeshes) {
      m.mat.emissiveIntensity = 0.25 + m.segment.flash * 4;
      m.segment.flash *= decay;
    }

    this.plunger.position.copy(to3(23, TABLE.plungerY - state.plungerCharge * 4, 1));
    this.syncRules(state.rules, dt);
  }

  syncRules(rules, dt) {
    if (!rules) return;
    const t = performance.now() / 1000;
    this.laneLights.forEach((l, i) => {
      l.mat.emissiveIntensity += ((rules.lanes[i] ? 2.2 : 0.05) - l.mat.emissiveIntensity) * Math.min(1, dt * 12);
    });
    for (const d of this.dropMeshes) {
      const target = d.drop.down ? -1.2 : 1.1;
      d.h += (target - d.h) * Math.min(1, dt * (d.drop.down ? 25 : 8));
      d.mesh.position.y = d.h;
      d.mat.emissiveIntensity = 0.35 + d.drop.flash * 3;
      d.drop.flash *= Math.exp(-dt * 6);
    }
    this.jackpotArrow.emissiveIntensity = rules.jackpot ? 1.2 + Math.sin(t * 10) * 1 : 0.05;
    this.multLights.forEach((mat, i) => mat.color.setHex(rules.mult >= i + 2 ? 0xffd257 : 0x4a3a20));
    // El monstruo respira; cuando se come una bola, mastica y se ilumina.
    const m = this.monster;
    if (rules.eats !== m.lastEats) {
      if (rules.eats > m.lastEats || rules.eats === 0) m.chew = 1;
      m.lastEats = rules.eats;
    }
    m.chew = Math.max(0, m.chew - dt * 0.9);
    const breathe = 1.3 * (1 + Math.sin(t * 2.2) * 0.03);
    m.group.scale.set(breathe, breathe * (1 + m.chew * 0.15 * Math.abs(Math.sin(t * 18))), breathe);
    m.mouth.scale.y = 0.35 + m.chew * 0.6 * Math.abs(Math.sin(t * 14));
    m.skin.emissiveIntensity = 0.3 + m.chew * 1.5;
    m.eatLights.forEach((mat, i) => (mat.emissiveIntensity = rules.eats > i ? 2 : 0.05));
  }
}

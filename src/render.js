// Render 3D (Three.js) de la mesa 2D. Mapeo: mesa (x, y) -> mundo (x, altura, -y).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TABLE } from './table.js';

const to3 = (x, y, h = 0) => new THREE.Vector3(x, h, -y);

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
    const n = Math.max(1, this.views.length);
    for (const v of this.views) v.setAspect(this.width / n / this.height);
  }

  render() {
    const n = this.views.length;
    const w = this.width / n;
    this.views.forEach((v, i) => {
      this.renderer.setViewport(i * w, 0, w, this.height);
      this.renderer.setScissor(i * w, 0, w, this.height);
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

    // Flechas centrales
    g.fillStyle = 'rgba(255,210,80,0.85)';
    for (let i = 0; i < 3; i++) {
      const y = 30 + i * 6;
      g.beginPath();
      g.moveTo(px(-2), py(y + 3));
      g.lineTo(px(-4.5), py(y));
      g.lineTo(px(0.5), py(y));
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
      let h = b.r;
      if (b.y < 4 && b.x < TABLE.laneX) h -= (4 - b.y) * 0.9;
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

  setAspect(aspect) {
    this.camera.aspect = aspect;
    // En pantallas estrechas alejamos la cámara para que quepa la mesa.
    const k = aspect < 0.7 ? 0.7 / aspect : 1;
    const target = new THREE.Vector3(0, 0, -44);
    const offset = new THREE.Vector3(0, 118, 86).multiplyScalar(k);
    this.camera.position.copy(target).add(offset);
    this.camera.lookAt(target);
    this.camera.updateProjectionMatrix();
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
  }
}

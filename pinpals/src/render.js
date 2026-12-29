// Render 3D (Three.js) de la mesa 2D. Mapeo: mesa (x, y) -> mundo (x, altura, -y).
//
// La mesa es la misma para todos y "de fábrica": madera lacada, metal, cromo, plástico y goma,
// sin tema. Más adelante cada jugador le pondrá sus vinilos y pegatinas encima. Lo único que
// cambia entre mesas es el color de acento (plásticos y luces) para distinguir la tuya.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { TABLE, smoothPath } from './table.js';
import { makeMaterials, insertMaterial, loadEnvironment } from './materials.js';

const to3 = (x, y, h = 0) => new THREE.Vector3(x, h, -y);
const GUTTER = 230; // ancho de la columna central, en píxeles (igual que --gutter en style.css)
const WALL_H = TABLE.wallHeight;

// Medidas del mueble (unidades de mesa).
const CAB = {
  front: -5, // borde delantero del tablero (bajo el apron)
  back: 101,
  side: 3.6, // grosor de los laterales
  top: 4.2, // altura de los laterales sobre el tablero
};

export const THEMES = {
  blue: { accent: 0x2f8cff, light: 0x5ab4ff },
  red: { accent: 0xff7a1a, light: 0xffa04a },
};

// Pinta las vistas de las dos mesas, cada una en su franja, dentro del composer (para el bloom).
class SplitPass extends Pass {
  constructor(split) {
    super();
    this.split = split;
    this.needsSwap = false;
  }

  render(renderer, writeBuffer, readBuffer) {
    const { split } = this;
    const pr = renderer.getPixelRatio();
    const w = split.viewWidth();
    renderer.setRenderTarget(readBuffer);
    renderer.setClearColor(0x07070f, 1);
    renderer.clear();
    split.views.forEach((v, i) => {
      const x = i === 0 ? 0 : split.width - w;
      readBuffer.viewport.set(x * pr, 0, w * pr, split.height * pr);
      readBuffer.scissor.set(x * pr, 0, w * pr, split.height * pr);
      readBuffer.scissorTest = true;
      renderer.setRenderTarget(readBuffer);
      renderer.render(v.scene, v.camera);
    });
    readBuffer.viewport.set(0, 0, readBuffer.width, readBuffer.height);
    readBuffer.scissor.set(0, 0, readBuffer.width, readBuffer.height);
    readBuffer.scissorTest = false;
  }
}

// Un único WebGLRenderer que pinta varias mesas, cada una en su franja vertical.
export class SplitRenderer {
  constructor(container) {
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(r.domElement);
    this.renderer = r;
    this.envTexture = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
    loadEnvironment(r, (env) => {
      this.envTexture = env;
      for (const v of this.views) v.scene.environment = env;
    });
    this.views = [];

    this.composer = new EffectComposer(r);
    this.composer.addPass(new SplitPass(this));
    // Solo brillan de verdad las luces (emisivos fuertes): umbral alto.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.3, 2.2);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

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
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(this.width, this.height);
    for (const v of this.views) v.setAspect(this.viewWidth() / this.height);
  }

  // Con dos mesas dejamos una columna libre en el centro (reloj y marcadores, ver --gutter).
  viewWidth() {
    const n = Math.max(1, this.views.length);
    return n === 2 ? (this.width - GUTTER) / 2 : this.width / n;
  }

  render() {
    this.composer.render();
  }
}

const shadowed = (mesh, cast = true, receive = true) => {
  mesh.traverse((m) => {
    if (m.isMesh) {
      m.castShadow = cast;
      m.receiveShadow = receive;
    }
  });
  return mesh;
};

// Sólido de revolución a partir de un perfil [radio, altura] (bumpers, postes, tazas).
const lathe = (profile, mat, seg = 40) =>
  shadowed(new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg), mat));

export class TableView {
  constructor(split, table, theme = THEMES.blue) {
    this.table = table;
    this.theme = theme;
    this.renderer = split.renderer;
    this.mat = makeMaterials(theme.accent);
    const { world } = table;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a10);
    scene.environment = split.envTexture;
    scene.environmentIntensity = 0.6;
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(34, 1, 1, 600);

    this.addLights();
    this.addCabinet();
    this.addApron();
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

  // ---------- Luz ----------
  addLights() {
    // Luz principal: los fluorescentes de la cabina, cálidos, casi cenitales.
    const key = new THREE.DirectionalLight(0xfff1dc, 2.1);
    key.position.set(-8, 130, 12); // desde delante y arriba: su reflejo en el barniz no va hacia la cámara
    key.target.position.set(0, 0, -45);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -40;
    sc.right = 40;
    sc.top = 70;
    sc.bottom = -70;
    sc.near = 20;
    sc.far = 260;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    this.scene.add(key, key.target);
    // Relleno frío desde un lado, sin sombras.
    const fill = new THREE.DirectionalLight(0xcfe0ff, 0.3);
    fill.position.set(70, 50, -45);
    this.scene.add(fill);
  }

  // ---------- Mueble y tablero ----------
  addCabinet() {
    const m = this.mat;
    const len = CAB.back - CAB.front;
    const midY = (CAB.back + CAB.front) / 2;

    // Tablero: contrachapado lacado.
    const floorGeo = new THREE.PlaneGeometry(50, len);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = m.playfield.clone();
    floorMat.aoMap = this.contactShadows(CAB.front, CAB.back);
    floorMat.aoMapIntensity = 1;
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.copy(to3(0, midY));
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Laterales de madera con su raíl de acero encima.
    for (const sx of [-1, 1]) {
      const x = sx * (25 + CAB.side / 2);
      const side = shadowed(new THREE.Mesh(new THREE.BoxGeometry(CAB.side, CAB.top + 8, len + 6), m.cabinetSide));
      side.position.set(x, (CAB.top - 8) / 2, -midY);
      this.scene.add(side);
      const rail = shadowed(new THREE.Mesh(new THREE.BoxGeometry(CAB.side + 0.6, 0.5, len + 6.4), m.railSteel));
      rail.position.set(x, CAB.top + 0.25, -midY);
      this.scene.add(rail);
      // Canto redondeado del raíl, hacia dentro.
      const lip = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, len + 6.4, 12), m.railSteel));
      lip.rotation.x = Math.PI / 2;
      lip.position.set(sx * 25.15, CAB.top + 0.2, -midY);
      this.scene.add(lip);
    }
    // Fondo y frente.
    const back = shadowed(new THREE.Mesh(new THREE.BoxGeometry(50 + CAB.side * 2, CAB.top + 8, 3), m.cabinet));
    back.position.copy(to3(0, CAB.back + 1.5, (CAB.top - 8) / 2));
    this.scene.add(back);
    const front = shadowed(new THREE.Mesh(new THREE.BoxGeometry(50 + CAB.side * 2, CAB.top + 8, 3), m.cabinet));
    front.position.copy(to3(0, CAB.front - 1.5, (CAB.top - 8) / 2));
    this.scene.add(front);
    // Lockdown bar: la barra metálica negra de delante, donde apoyas las manos.
    const bar = shadowed(new THREE.Mesh(new THREE.BoxGeometry(50 + CAB.side * 2 + 0.8, 1.2, 4.2), m.darkMetal));
    bar.position.copy(to3(0, CAB.front - 1.6, CAB.top + 0.6));
    this.scene.add(bar);
  }

  // Sombras de contacto: oscurecemos el tablero junto a guías, postes, bumpers y piezas. Las
  // sombras de la luz no bastan: en la realidad la luz rebota y el pie de cada pieza queda en penumbra.
  contactShadows(y0, y1) {
    const W = 512;
    const H = Math.round((W * (y1 - y0)) / 50);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    const px = (x) => ((x + 25) / 50) * W;
    const py = (y) => ((y1 - y) / (y1 - y0)) * H;
    const k = W / 50;
    g.filter = `blur(${Math.round(k * 0.9)}px)`;
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.lineCap = 'round';
    const { world, ramp, saucer, slingshots } = this.table;
    for (const s of world.segments) {
      if (!s.visible) continue;
      g.lineWidth = (s.radius * 2 + 0.6) * k;
      g.beginPath();
      g.moveTo(px(s.ax), py(s.ay));
      g.lineTo(px(s.bx), py(s.by));
      g.stroke();
    }
    for (const b of world.bumpers) {
      g.beginPath();
      g.arc(px(b.x), py(b.y), (b.radius * 1.45) * k, 0, Math.PI * 2);
      g.fill();
    }
    for (const { points } of slingshots) {
      g.beginPath();
      points.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
      g.closePath();
      g.fill();
    }
    // Bajo la pasarela, una penumbra suave.
    g.filter = `blur(${Math.round(k * 2.5)}px)`;
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = 4 * k;
    g.beginPath();
    smoothPath(ramp.path).forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
    g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.beginPath();
    g.arc(px(saucer.x), py(saucer.y), (saucer.r + 1) * k, 0, Math.PI * 2);
    g.fill();
    // Borde del mueble.
    g.filter = `blur(${Math.round(k * 1.5)}px)`;
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.lineWidth = 2 * k;
    g.strokeRect(0, 0, W, H);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.NoColorSpace;
    return tex;
  }

  // Apron: la pieza de metal pintado de abajo, que tapa el desagüe y los huecos bajo las guías.
  addApron() {
    const m = this.mat;
    const shape = new THREE.Shape();
    const pts = [
      [-25, CAB.front],
      [TABLE.laneX - 0.3, CAB.front],
      [TABLE.laneX - 0.3, 15.8],
      [8.2, 6.1],
      [8.2, 0.9],
      [-12.2, 0.9],
      [-12.2, 6.1],
      [-25, 16.2],
    ];
    shape.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) shape.lineTo(x, y);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.3, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.25, bevelSegments: 3 });
    geo.rotateX(-Math.PI / 2);
    const apronMat = new THREE.MeshPhysicalMaterial({ color: 0x3b4150, metalness: 0.5, roughness: 0.45, clearcoat: 0.4 });
    const apron = shadowed(new THREE.Mesh(geo, apronMat));
    this.scene.add(apron);
    // Las dos tarjetas de instrucciones (de momento en blanco: aquí irán las del jugador).
    for (const x of [-18.5, 14.5]) {
      const card = new THREE.Mesh(
        new THREE.PlaneGeometry(9, 3.4),
        new THREE.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 0.8 }),
      );
      card.rotation.x = -Math.PI / 2;
      card.position.copy(to3(x, -2.1, 1.6));
      this.scene.add(card);
    }
  }

  // ---------- Paredes, guías y postes ----------
  addWalls(segments) {
    const m = this.mat;
    for (const s of segments) {
      if (!s.visible || s.id === 'drop' || s.id === 'post') continue;
      const dx = s.bx - s.ax;
      const dy = s.by - s.ay;
      const len = Math.hypot(dx, dy);
      // Guía de acero: chapa fina con el canto superior redondeado.
      const g = new THREE.Group();
      const plate = new THREE.Mesh(new THREE.BoxGeometry(len + 0.2, WALL_H, 0.45), m.steel);
      plate.position.y = WALL_H / 2;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, len + 0.2, 8), m.steel);
      top.rotation.z = Math.PI / 2;
      top.position.y = WALL_H;
      g.add(plate, top);
      g.position.copy(to3((s.ax + s.bx) / 2, (s.ay + s.by) / 2));
      g.rotation.y = Math.atan2(dy, dx);
      this.scene.add(shadowed(g));
    }
    // Postes de los carriles superiores: cromados, con anillo de goma abajo.
    for (const s of segments.filter((x) => x.id === 'post')) {
      const g = new THREE.Group();
      const len = Math.hypot(s.bx - s.ax, s.by - s.ay);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.5, WALL_H * 0.85, len), m.railSteel);
      blade.position.y = (WALL_H * 0.85) / 2;
      g.add(blade);
      g.position.copy(to3((s.ax + s.bx) / 2, (s.ay + s.by) / 2));
      this.scene.add(shadowed(g));
      // Poste con goma en la punta de abajo (donde rebota la bola).
      this.addPost(s.ax, Math.min(s.ay, s.by), 0.5);
    }
  }

  // Poste metálico con su anillo de goma.
  addPost(x, y, r = 0.55, rubber = this.mat.rubber) {
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.6, WALL_H + 0.4, 16), this.mat.chrome);
    post.position.y = (WALL_H + 0.4) / 2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.8, r * 0.35, 10, 24), rubber);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.1;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.mat.chrome);
    cap.position.y = WALL_H + 0.4;
    g.add(post, ring, cap);
    g.position.copy(to3(x, y));
    this.scene.add(shadowed(g));
    return g;
  }

  // Slingshots: tres postes, una goma blanca tensada alrededor y la tapa de plástico encima.
  addSlingshots(slings) {
    const m = this.mat;
    this.slingMeshes = slings.map(({ segment, points }) => {
      for (const [x, y] of points) this.addPost(x, y, 0.7, m.rubber);
      // Goma: tubo que rodea el triángulo por fuera de los postes.
      const cx = points.reduce((a, p) => a + p[0], 0) / 3;
      const cy = points.reduce((a, p) => a + p[1], 0) / 3;
      const outline = points.map(([x, y]) => {
        const k = 0.6 / Math.hypot(x - cx, y - cy);
        return to3(x + (x - cx) * k, y + (y - cy) * k, 1.1);
      });
      const band = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outline, true, 'catmullrom', 0.05), 60, 0.32, 8, true),
        m.whiteRubber.clone(),
      );
      this.scene.add(shadowed(band));
      // Tapa de plástico translúcido del color del jugador, con una luz dentro.
      const shrink = points.map(([x, y]) => [cx + (x - cx) * 0.92, cy + (y - cy) * 0.92]);
      const shape = new THREE.Shape(shrink.map(([x, y]) => new THREE.Vector2(x, y)));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.1 });
      geo.rotateX(-Math.PI / 2);
      const capMat = m.accentPlastic.clone();
      const cover = new THREE.Mesh(geo, capMat);
      cover.position.y = WALL_H + 0.45;
      cover.castShadow = true;
      this.scene.add(cover);
      return { segment, mat: capMat, band };
    });
  }

  // Pop bumper: base negra, faldón blanco, cuerpo de plástico iluminado, anillo cromado que
  // baja al golpear, y tapa blanca con el centro del color del jugador (ahí irán pegatinas).
  addBumpers(bumpers) {
    const m = this.mat;
    this.bumperMeshes = bumpers.map((b) => {
      const R = b.radius;
      const group = new THREE.Group();
      // Base negra y faldón (la pieza blanca en forma de estrella que patea la bola).
      const base = lathe([[0, 0], [R * 1.05, 0], [R * 1.05, 0.3], [R * 0.9, 0.36], [0, 0.36]], m.blackPlastic);
      const skirt = lathe([[R * 1.32, 0.42], [R * 1.34, 0.5], [R * 1.0, 0.68], [R * 0.92, 0.62], [R * 0.92, 0.42]], m.whitePlastic);
      // Cuerpo: plástico de color translúcido, con la luz dentro.
      const bodyMat = m.accentPlastic.clone();
      bodyMat.opacity = 0.92;
      const body = lathe([[R * 0.7, 0.62], [R * 0.74, 1.2], [R * 0.78, 2.0], [R * 0.8, 2.2], [0, 2.2]], bodyMat);
      // Anillo cromado: es el que baja de golpe cuando la bola toca el bumper.
      const ring = lathe([[R * 0.82, 0], [R * 1.0, 0], [R * 1.02, 0.12], [R * 1.0, 0.24], [R * 0.82, 0.24]], m.chrome);
      ring.position.y = 1.3;
      // Tapa: plástico blanco translúcido, con el centro del color del jugador (sitio para pegatinas).
      const capMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.18,
        transmission: 0.35,
        thickness: 0.5,
        clearcoat: 1,
        emissive: 0xfff4dd,
        emissiveIntensity: 0,
      });
      const cap = lathe([[R * 0.86, 2.2], [R * 0.92, 2.32], [R * 0.9, 2.62], [R * 0.72, 2.78], [0, 2.8]], capMat);
      const topMat = new THREE.MeshPhysicalMaterial({ color: this.theme.accent, roughness: 0.2, clearcoat: 1, emissive: this.theme.light, emissiveIntensity: 0.1 });
      const top = new THREE.Mesh(new THREE.CircleGeometry(R * 0.55, 32), topMat);
      top.rotation.x = -Math.PI / 2;
      top.position.y = 2.81;
      const screw = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), m.chrome);
      screw.scale.y = 0.5;
      screw.position.y = 2.82;
      group.add(base, skirt, body, ring, cap, top, screw);
      group.position.copy(to3(b.x, b.y));
      this.scene.add(group);
      return { bumper: b, ring, bodyMat, topMat, capMat };
    });
  }

  // Flippers: plástico blanco biselado, goma roja alrededor y eje cromado.
  addFlippers(flippers) {
    const m = this.mat;
    this.flipperMeshes = flippers.map((f) => {
      const outline = (grow) => {
        const pts = [];
        const n = 14;
        for (let i = 0; i <= n; i++) {
          const a = Math.PI / 2 + (Math.PI * i) / n;
          pts.push(new THREE.Vector2(Math.cos(a) * (f.baseRadius + grow), Math.sin(a) * (f.baseRadius + grow)));
        }
        for (let i = 0; i <= n; i++) {
          const a = -Math.PI / 2 + (Math.PI * i) / n;
          pts.push(new THREE.Vector2(f.length + Math.cos(a) * (f.tipRadius + grow), Math.sin(a) * (f.tipRadius + grow)));
        }
        return new THREE.Shape(pts);
      };
      const extrude = (shape, depth, bevel) => {
        const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 16 });
        geo.rotateX(-Math.PI / 2);
        return geo;
      };
      const group = new THREE.Group();
      const body = new THREE.Mesh(extrude(outline(-0.25), 1.3, 0.22), m.whitePlastic);
      body.position.y = 0.32;
      const rubber = new THREE.Mesh(extrude(outline(0.02), 0.55, 0.12), m.redRubber);
      rubber.position.y = 0.6;
      const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 20), m.chrome);
      pivot.position.y = 1.95;
      group.add(body, rubber, pivot);
      group.position.copy(to3(f.px, f.py));
      this.scene.add(shadowed(group));
      return { flipper: f, group };
    });
  }

  // Compuerta del lanzador: una chapa colgada de una bisagra que se levanta al pasar la bola.
  addGate(seg) {
    if (!seg) return;
    const len = Math.hypot(seg.bx - seg.ax, seg.by - seg.ay);
    const hinge = new THREE.Group();
    hinge.position.copy(to3((seg.ax + seg.bx) / 2, (seg.ay + seg.by) / 2, WALL_H));
    hinge.rotation.order = 'YXZ';
    hinge.rotation.y = Math.atan2(seg.by - seg.ay, seg.bx - seg.ax);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(len, WALL_H - 0.3, 0.12), this.mat.steel);
    plate.position.y = -(WALL_H - 0.3) / 2;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, len + 0.6, 10), this.mat.chrome);
    rod.rotation.z = Math.PI / 2;
    hinge.add(plate, rod);
    this.scene.add(shadowed(hinge));
    this.gate = { seg, hinge, swing: 0 };
  }

  // Lanzador: varilla cromada con muelle en el pasillo, y el pomo fuera, delante del mueble.
  addPlunger() {
    const m = this.mat;
    const g = new THREE.Group();
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.8, 20), m.rubber);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.4;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 14, 12), m.chrome);
    rod.rotation.x = Math.PI / 2;
    rod.position.z = 7.5;
    const helix = [];
    for (let i = 0; i <= 120; i++) {
      const a = i * 0.55;
      helix.push(new THREE.Vector3(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 1 + i * 0.035));
    }
    const spring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix), 300, 0.07, 6), m.chrome);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(1.3, 20, 14), new THREE.MeshPhysicalMaterial({ color: 0xb01020, roughness: 0.25, clearcoat: 1 }));
    knob.scale.z = 1.3;
    knob.position.z = 15;
    g.add(tip, rod, spring, knob);
    g.position.y = 1.1;
    this.scene.add(shadowed(g));
    this.plunger = g;
    this.plungerSpring = spring;
  }

  // ---------- Elementos de juego ----------
  // Insert redondo (lucecita empotrada) con su aro negro alrededor.
  addInsert(x, y, r, mat) {
    const bezel = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.28, 32), new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.5 }));
    bezel.rotation.x = -Math.PI / 2;
    bezel.position.copy(to3(x, y, 0.025));
    const lens = new THREE.Mesh(new THREE.CircleGeometry(r, 32), mat);
    lens.rotation.x = -Math.PI / 2;
    lens.position.copy(to3(x, y, 0.03));
    lens.receiveShadow = true;
    this.scene.add(bezel, lens);
    return lens;
  }

  // Carriles superiores: un insert ámbar delante de cada carril y el interruptor de alambre.
  addLanes(lanes) {
    this.laneLights = lanes.map((l) => {
      const mat = insertMaterial(0xffb020);
      this.addInsert(l.x, l.y - 3.2, 0.9, mat);
      // Interruptor de rodadura: un alambre en forma de U que asoma del tablero.
      const wire = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.08, 6, 20, Math.PI), this.mat.chrome);
      wire.rotation.y = Math.PI / 2;
      wire.position.copy(to3(l.x, l.y + 0.8, 0));
      this.scene.add(wire);
      return { mat };
    });
  }

  // Dianas abatibles: placas de plástico que salen de una ranura de metal y se hunden al darles.
  addDrops(drops) {
    const m = this.mat;
    const ys = drops.flatMap((d) => [d.ay, d.by]);
    const x = drops[0].ax;
    const slot = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, Math.max(...ys) - Math.min(...ys) + 1.6), m.darkMetal);
    slot.position.copy(to3(x, (Math.max(...ys) + Math.min(...ys)) / 2, 0.06));
    this.scene.add(shadowed(slot, false));
    this.dropMeshes = drops.map((d) => {
      const len = Math.hypot(d.bx - d.ax, d.by - d.ay);
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = '#f5f2ea';
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = `#${new THREE.Color(this.theme.accent).getHexString()}`;
      g.fillRect(0, 22, 64, 20);
      const face = new THREE.CanvasTexture(c);
      face.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshPhysicalMaterial({ map: face, roughness: 0.3, clearcoat: 0.8, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(d.radius * 1.6, 2.2, len), mat);
      mesh.castShadow = true;
      mesh.position.copy(to3((d.ax + d.bx) / 2, (d.ay + d.by) / 2, 1.1));
      this.scene.add(mesh);
      return { drop: d, mesh, mat, h: 1.1 };
    });
  }

  // Pasarela de plástico transparente: suelo, paredes y labio superior, sobre patas cromadas.
  // Usa los mismos puntos que la física.
  addRamp(ramp) {
    const m = this.mat;
    const pts = smoothPath(ramp.path);
    const half = 1.75;
    const wallH = 1.5;
    const L = [];
    const R = [];
    for (let i = 0; i < pts.length; i++) {
      const [x, y, z] = pts[i];
      const [nx, ny] = pts[Math.min(pts.length - 1, i + 1)];
      const [px, py] = pts[Math.max(0, i - 1)];
      let tx = nx - px;
      let ty = ny - py;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      L.push([x - ty * half, y + tx * half, z]);
      R.push([x + ty * half, y - tx * half, z]);
    }
    // Una tira de triángulos entre dos listas de puntos.
    const strip = (a, b) => {
      const pos = [];
      for (let i = 0; i < a.length - 1; i++) {
        const q = [a[i], b[i], a[i + 1], b[i + 1]].map((p) => p.toArray());
        pos.push(...q[0], ...q[1], ...q[2], ...q[1], ...q[3], ...q[2]);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      return geo;
    };
    const at = (list, dh) => list.map(([x, y, z]) => to3(x, y, z + dh));
    const floor = new THREE.Mesh(strip(at(L, 0.05), at(R, 0.05)), m.clearPlastic);
    const wallL = new THREE.Mesh(strip(at(L, 0.05), at(L, wallH)), m.clearPlastic);
    const wallR = new THREE.Mesh(strip(at(R, 0.05), at(R, wallH)), m.clearPlastic);
    for (const mesh of [floor, wallL, wallR]) {
      mesh.renderOrder = 2;
      this.scene.add(mesh);
    }
    // Canto superior de las paredes: tubo fino de plástico (se lee mejor el borde).
    const edgeMat = new THREE.MeshPhysicalMaterial({ color: 0xdff2ff, roughness: 0.1, transparent: true, opacity: 0.55 });
    for (const side of [L, R]) {
      const curve = new THREE.CatmullRomCurve3(at(side, wallH));
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 2, 0.12, 6), edgeMat));
    }
    // Patas cromadas.
    for (let i = 14; i < pts.length - 8; i += 16) {
      const [x, y, z] = pts[i];
      if (z < 2) continue;
      for (const side of [L, R]) {
        const [sx, sy] = side[i];
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, z, 8), m.chrome);
        leg.position.copy(to3(sx, sy, z / 2));
        this.scene.add(shadowed(leg));
      }
      const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, half * 2, 6), m.chrome);
      brace.position.copy(to3(x, y, z - 0.15));
      brace.rotation.y = Math.atan2(R[i][1] - L[i][1], R[i][0] - L[i][0]);
      brace.rotation.z = Math.PI / 2;
      this.scene.add(brace);
    }
    // Chapa metálica de la entrada (por donde la bola sube del tablero a la pasarela).
    const flap = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 0.08, 2.2), m.steel);
    flap.position.copy(to3(ramp.path[0][0], ramp.path[0][1] - 0.8, 0.08));
    flap.rotation.x = -0.05;
    this.scene.add(shadowed(flap));

    // Insert de jackpot (flecha roja) delante de la boca.
    const shape = new THREE.Shape([new THREE.Vector2(-1.5, -1.1), new THREE.Vector2(1.5, -1.1), new THREE.Vector2(0, 1.6)]);
    const arrowMat = insertMaterial(0xff2a2a);
    const arrow = new THREE.Mesh(new THREE.ShapeGeometry(shape), arrowMat);
    arrow.rotation.x = -Math.PI / 2;
    arrow.position.copy(to3(ramp.mouth.x, ramp.mouth.y - 7, 0.03));
    const bezelShape = new THREE.Shape([new THREE.Vector2(-1.9, -1.35), new THREE.Vector2(1.9, -1.35), new THREE.Vector2(0, 2.0)]);
    const bezel = new THREE.Mesh(new THREE.ShapeGeometry(bezelShape), new THREE.MeshStandardMaterial({ color: 0x0c0c0e }));
    bezel.rotation.x = -Math.PI / 2;
    bezel.position.copy(to3(ramp.mouth.x, ramp.mouth.y - 7, 0.025));
    this.scene.add(bezel, arrow);
    this.jackpotArrow = arrowMat;
  }

  // Agujero (saucer): una taza cromada empotrada con tres inserts verdes delante (bolas comidas).
  addSaucer(s) {
    const m = this.mat;
    const hole = new THREE.Mesh(new THREE.CircleGeometry(s.r, 32), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    hole.rotation.x = -Math.PI / 2;
    hole.position.copy(to3(s.x, s.y, 0.02));
    const cup = lathe([[s.r * 0.5, -0.9], [s.r * 0.95, -0.3], [s.r + 0.05, 0.02], [s.r + 0.45, 0.08], [s.r + 0.55, 0]], m.chrome);
    cup.position.copy(to3(s.x, s.y));
    this.scene.add(hole, cup);
    // Pequeño parapeto metálico detrás, como en las máquinas reales.
    const backstop = new THREE.Mesh(new THREE.CylinderGeometry(s.r + 0.7, s.r + 0.7, 1.4, 24, 1, true, Math.PI * 0.6, Math.PI * 0.8), m.steel);
    backstop.material = m.steel.clone();
    backstop.material.side = THREE.DoubleSide;
    backstop.position.copy(to3(s.x, s.y, 0.7));
    this.scene.add(shadowed(backstop));
    this.eatLights = [-1, 0, 1].map((i) => {
      const mat = insertMaterial(0x2bff7a);
      this.addInsert(s.x + 2.4 + i * 1.5, s.y - 3.2 - i * 0.6, 0.55, mat);
      return mat;
    });
    this.saucerFlash = 0;
    this.saucerRing = cup;
  }

  // Inserts del multiplicador (2× … 5×), con el número impreso en el plástico.
  addMultLights() {
    this.multLights = [2, 3, 4, 5].map((k, i) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#1a0a00';
      g.font = 'bold 58px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(`${k}×`, 64, 68);
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      const mat = insertMaterial(0xff6a1a, map);
      this.addInsert(-8 + i * 4, 26, 1.45, mat);
      return mat;
    });
  }

  // Una malla por bola, creada al aparecer y retirada al desaparecer (multibola).
  addBall() {
    this.ballGeo = new THREE.SphereGeometry(TABLE.ballRadius, 40, 28);
    this.ballMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.03 });
    this.giftMat = new THREE.MeshPhysicalMaterial({
      color: 0xffc23a,
      metalness: 1,
      roughness: 0.08,
      emissive: 0xff9a00,
      emissiveIntensity: 0.25,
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
        mesh.userData.born = performance.now();
        this.scene.add(mesh);
        this.ballMeshes.set(b.id, mesh);
      }
      // Al caer por el desagüe, la bola se hunde bajo el apron.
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
    // Esquinas del mueble (laterales y barra delantera).
    const X = 25 + CAB.side;
    const corners = [];
    for (const x of [-X, X]) for (const y of [CAB.front - 3.2, CAB.back + 3]) for (const h of [-3, CAB.top + 1]) corners.push(to3(x, y, h));
    const margin = { x: 0.98, top: 0.985, bottom: 0.97 };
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

    // Bumper golpeado: se enciende y el anillo cromado baja de golpe.
    for (const m of this.bumperMeshes) {
      const f = m.bumper.flash;
      m.bodyMat.emissiveIntensity = 0.15 + f * 6;
      m.topMat.emissiveIntensity = 0.1 + f * 5;
      m.capMat.emissiveIntensity = f * 0.6;
      m.ring.position.y = 1.3 - f * 0.7;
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
      m.mat.emissiveIntensity = 0.15 + m.segment.flash * 5;
      m.band.scale.setScalar(1);
      m.segment.flash *= decay;
    }

    // El émbolo baja al cargar y el muelle se comprime.
    const pull = state.plungerCharge * 4;
    this.plunger.position.copy(to3(23, TABLE.plungerY - pull, 1.1));
    this.plungerSpring.scale.z = 1 - state.plungerCharge * 0.45;
    this.syncRules(state.rules, dt);
  }

  syncRules(rules, dt) {
    if (!rules) return;
    const t = performance.now() / 1000;
    const ease = Math.min(1, dt * 12);
    this.laneLights.forEach((l, i) => {
      l.mat.emissiveIntensity += ((rules.lanes[i] ? 5 : 0.05) - l.mat.emissiveIntensity) * ease;
    });
    for (const d of this.dropMeshes) {
      const target = d.drop.down ? -1.2 : 1.1;
      d.h += (target - d.h) * Math.min(1, dt * (d.drop.down ? 25 : 8));
      d.mesh.position.y = d.h;
      d.mat.emissiveIntensity = d.drop.flash * 1.5;
      d.drop.flash *= Math.exp(-dt * 6);
    }
    this.jackpotArrow.emissiveIntensity = rules.jackpot ? 4.5 + Math.sin(t * 10) * 3 : 0.05;
    this.multLights.forEach((mat, i) => {
      mat.emissiveIntensity += ((rules.mult >= i + 2 ? 4 : 0.04) - mat.emissiveIntensity) * ease;
    });
    this.eatLights.forEach((mat, i) => {
      mat.emissiveIntensity += ((rules.eats > i ? 5 : 0.05) - mat.emissiveIntensity) * ease;
    });
  }
}

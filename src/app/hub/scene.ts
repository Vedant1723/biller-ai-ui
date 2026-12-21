import {
  AdditiveBlending, NormalBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, DirectionalLight, EdgesGeometry, Fog, Group, HemisphereLight, InstancedMesh, LineBasicMaterial, LineSegments, Line, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Points, QuadraticBezierCurve3, Raycaster, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { Graph, Node3D } from './graph';
import { LAND, LAND_CODES } from './land';

export const PLACES: Record<string, [number, number]> = {
  CD: [-3, 23.5], CG: [-0.5, 14.8], GA: [-1.8, 10.2], KE: [0.5, 38.5], MG: [-19, 46.8], MW: [-14.6, 35], NE: [17.5, 9.5], NG: [9.5, 7.6], RW: [-2.4, 28.6], SC: [-5, 55.5], TD: [15.5, 18.7], TZ: [-6.8, 35.2], UG: [2.2, 32.2], ZM: [-14.2, 26.5],
};
/** The scene's colours for each theme. They match the agent colours in styles.css. */
const PALETTES = {
  dark: {
    kinds: { biller: 0xffb454, route: 0x5cc8ff, passthrough: 0xff8fab, template: 0x6fe0b4, partner: 0xd5e4e8 },
    fog: 0x0a1a22, sky: 0xdff3ff, ground: 0x10303c, light: 2.2, core: 0x0d232d, land: 0x2c5163, ours: 0x8fd3de,
    bad: 0xff6b5e, link: 0x6fa9b8, off: 0x35525e, pulse: 0xfff0d2, glowing: true,
  },
  light: {
    kinds: { biller: 0x975300, route: 0x0b6aa2, passthrough: 0xb2325c, template: 0x0a6e4a, partner: 0x3b5059 },
    fog: 0xeef4f6, sky: 0xffffff, ground: 0x9fb7c1, light: 2.6, core: 0xdce7eb, land: 0xa7bcc5, ours: 0x0b7f8c,
    bad: 0xc4362c, link: 0x5d8c99, off: 0xb5c6cd, pulse: 0x975300, glowing: false,
  },
};
type Palette = (typeof PALETTES)['dark'];
const RADIUS = 5;
const at = (lat: number, lon: number, radius: number) => {
  const [a, b] = [(lat * Math.PI) / 180, (lon * Math.PI) / 180];
  return new Vector3(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)).multiplyScalar(radius);
};

export interface Placed {
  id: string;
  x: number;
  y: number;
  scale: number;
  hidden: boolean;
}

/** The 3D stage: a map of the countries, and the path a payment takes through one biller. Text is drawn by the page, not here. */
export class StageScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(38, 1, 0.1, 120);
  private readonly globe = new Group();
  private readonly flow = new Group();
  private readonly dots: Points<BufferGeometry, ShaderMaterial>;
  private readonly ray = new Raycaster();
  private nodes = new Map<string, { node: Node3D; mesh: Mesh }>();
  private curves: { curve: QuadraticBezierCurve3; offset: number }[] = [];
  private pulses: InstancedMesh | null = null;
  private code = '';
  private colors: Palette = PALETTES.dark;
  private graph: Graph | null = null;
  private readonly sky = new HemisphereLight(PALETTES.dark.sky, PALETTES.dark.ground, PALETTES.dark.light);
  private core!: Mesh<SphereGeometry, MeshLambertMaterial>;
  private lift = 0;
  private morph = 0;
  private turn = new Vector2();
  private target = new Vector2();
  private frame = 0;
  private last = 0;
  private time = 0;
  private size = new Vector2(1, 1);
  private shift = 0;
  private down: { x: number; y: number; turn: Vector2; moved: boolean } | null = null;
  private readonly cleanup: (() => void)[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: { country(code: string): void; node(node: Node3D): void; labels(globe: Placed[], flow: Placed[]): void },
    private readonly still: boolean,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene.fog = new Fog(PALETTES.dark.fog, 14, 34);
    this.scene.add(this.sky, this.globe, this.flow);
    const sun = new DirectionalLight(0xffffff, 1.6);
    sun.position.set(-4, 6, 9);
    this.scene.add(sun);
    this.dots = this.buildGlobe();
    this.flow.visible = false;
    this.listen();
    this.frame = requestAnimationFrame(this.tick);
  }

  private buildGlobe() {
    const count = LAND.length / 3;
    const position = new Float32Array(count * 3);
    const country = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const point = at(LAND[i * 3] / 10, LAND[i * 3 + 1] / 10, RADIUS);
      position.set([point.x, point.y, point.z], i * 3);
      country[i] = LAND[i * 3 + 2];
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('country', new BufferAttribute(country, 1));
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { chosen: { value: 0 }, lift: { value: 0 }, fade: { value: 1 }, size: { value: 1 }, warm: { value: new Color(PALETTES.dark.kinds.biller) }, ours: { value: new Color(PALETTES.dark.ours) }, land: { value: new Color(PALETTES.dark.land) } },
      vertexShader: `
        attribute float country; uniform float chosen, lift, size; varying vec3 tint; varying float seen; uniform vec3 warm, ours, land;
        void main() {
          bool mine = country > .5 && abs(country - chosen) < .5;
          vec3 p = position * (mine ? 1. + lift * .085 : 1.);
          vec4 view = modelViewMatrix * vec4(p, 1.);
          vec3 normal = normalize(normalMatrix * position);
          seen = smoothstep(-.02, .22, dot(normal, normalize(-view.xyz)));
          tint = mine ? warm : country > .5 ? ours : land;
          gl_PointSize = size * (mine ? 1.45 : country > .5 ? 1.1 : .9) / -view.z;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        varying vec3 tint; varying float seen; uniform float fade;
        void main() { float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(tint, seen * fade * smoothstep(.5, .36, d));
          #include <colorspace_fragment>
        }`,
    });
    const dots = new Points(geometry, material);
    // A dark core hides the far side, and catches clicks.
    const core = new Mesh(new SphereGeometry(RADIUS * 0.985, 48, 32), new MeshLambertMaterial({ color: PALETTES.dark.core, transparent: true, opacity: 0.94 }));
    core.name = 'core';
    this.core = core;
    this.globe.add(core, dots);
    return dots;
  }

  setCountry(code: string) {
    if (code === this.code) return;
    this.code = code;
    this.lift = this.still ? 1 : 0;
    this.dots.material.uniforms['chosen'].value = LAND_CODES.indexOf(code) + 1;
    const [lat, lon] = PLACES[code] ?? [0, 20];
    // Lean towards the country but keep the whole continent in view.
    this.target.set(((lat - 1) * Math.PI) / 180 * 0.35, ((-20 - (lon - 20) * 0.35) * Math.PI) / 180);
    if (this.still) this.turn.copy(this.target);
  }

  /** Repaints the map and the payment path in the colours of the theme. */
  setTheme(name: 'light' | 'dark') {
    const colors = PALETTES[name];
    if (colors === this.colors) return;
    this.colors = colors;
    (this.scene.fog as Fog).color.set(colors.fog);
    this.sky.color.set(colors.sky);
    this.sky.groundColor.set(colors.ground);
    this.sky.intensity = colors.light;
    this.core.material.color.set(colors.core);
    const uniforms = this.dots.material.uniforms;
    uniforms['warm'].value.set(colors.kinds.biller);
    uniforms['ours'].value.set(colors.ours);
    uniforms['land'].value.set(colors.land);
    if (this.graph) this.setGraph(this.graph);
  }

  setGraph(graph: Graph | null) {
    this.graph = graph;
    this.clearFlow();
    if (!graph) {
      this.target.set(0, 0);
      const code = this.code;
      this.code = '';
      this.setCountry(code);
      return;
    }
    const places = new Map(graph.nodes.map((n) => [n.id, new Vector3(n.x, n.y, n.z)]));
    for (const node of graph.nodes) {
      const colors = this.colors;
      const color = node.state === 'bad' ? colors.bad : colors.kinds[node.kind];
      const main = node.kind !== 'passthrough' && node.kind !== 'template';
      const box = new BoxGeometry(main ? 2.7 : 2.35, main ? 1.25 : 0.78, 0.16);
      // Dark boxes with bright edges at night; pale boxes with deep edges in daylight.
      const fill = colors.glowing ? new Color(color).multiplyScalar(node.state === 'off' ? 0.12 : 0.24) : new Color(color).lerp(new Color(0xffffff), node.state === 'off' ? 0.94 : 0.86);
      const mesh = new Mesh(box, new MeshLambertMaterial({ color: fill, transparent: true, opacity: 0.96 }));
      mesh.add(new LineSegments(new EdgesGeometry(box), new LineBasicMaterial({ color, transparent: true, opacity: node.state === 'off' ? 0.35 : 1 })));
      mesh.position.copy(places.get(node.id)!);
      this.flow.add(mesh);
      this.nodes.set(node.id, { node, mesh });
    }
    for (const link of graph.links) {
      const [from, to] = [places.get(link.from)!.clone(), places.get(link.to)!.clone()];
      from.x += 1.2;
      to.x -= 1.2;
      const middle = from.clone().lerp(to, 0.5);
      middle.z -= 0.9;
      const curve = new QuadraticBezierCurve3(from, middle, to);
      const color = link.state === 'bad' ? this.colors.bad : link.state === 'off' ? this.colors.off : this.colors.link;
      this.flow.add(new Line(new BufferGeometry().setFromPoints(curve.getPoints(24)), new LineBasicMaterial({ color, transparent: true, opacity: link.state === 'ok' ? 0.6 : 0.8 })));
      if (link.state === 'ok') this.curves.push({ curve, offset: (this.curves.length * 0.37) % 1 });
    }
    this.pulses = new InstancedMesh(new SphereGeometry(0.055, 8, 8), new MeshBasicMaterial({ color: this.colors.pulse, blending: this.colors.glowing ? AdditiveBlending : NormalBlending, transparent: true }), Math.max(this.curves.length, 1));
    this.pulses.count = this.still ? 0 : this.curves.length;
    this.flow.add(this.pulses);
    this.flow.visible = true;
    this.turn.set(0, this.still ? -0.18 : -0.7);
    this.target.set(0.06, -0.18);
    if (this.still) this.turn.copy(this.target);
  }

  private clearFlow() {
    this.flow.traverse((child) => {
      const item = child as Mesh;
      item.geometry?.dispose();
      for (const material of [item.material].flat()) material?.dispose();
    });
    this.flow.clear();
    this.nodes.clear();
    this.curves = [];
    this.pulses = null;
  }

  /** `covered` is how much of the right side is hidden by the record panel, in pixels. */
  resize(width: number, height: number, covered: number) {
    if (!width || !height) return;
    this.size.set(width, height);
    this.shift = covered;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.setViewOffset(width, height, covered / 2, 0, width, height);
    this.camera.updateProjectionMatrix();
  }

  /** Nothing is drawn while a record covers the picture. */
  paused = false;

  private readonly tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    if (document.hidden || this.paused) return;
    const step = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.time += step;
    const showing = this.nodes.size > 0;
    const ease = this.still ? 1 : 1 - Math.exp(-step * 5);
    this.morph += ((showing ? 1 : 0) - this.morph) * ease;
    this.lift += (1 - this.lift) * ease * 0.8;
    if (!this.down?.moved) this.turn.lerp(this.target, ease * 0.7);
    const sway = this.still || this.down ? 0 : Math.sin(this.time * 0.35) * 0.035;

    const aspect = (this.size.x - this.shift) / this.size.y;
    const wide = showing ? Math.max(14.5, 25.5 / Math.max(aspect, 0.35)) : 12.6 / Math.min(aspect, 1);
    this.camera.position.set(0, 0, Math.min(wide, 46));
    (this.scene.fog as Fog).near = this.camera.position.z - 1;
    (this.scene.fog as Fog).far = this.camera.position.z + 16;

    const material = this.dots.material;
    material.uniforms['lift'].value = this.lift;
    material.uniforms['fade'].value = 1 - this.morph * 0.86;
    material.uniforms['size'].value = (this.size.y / 11) * Math.min(devicePixelRatio, 2);
    this.globe.position.set(0, -this.morph * 3, -this.morph * 9);
    if (!showing) this.globe.rotation.set(this.turn.x, this.turn.y + sway, 0);
    if (showing) this.flow.rotation.set(this.turn.x, this.turn.y + sway, 0);
    this.flow.position.x = -0.55;
    this.flow.visible = showing;

    if (this.pulses) {
      const matrix = new Matrix4();
      this.curves.forEach(({ curve, offset }, i) => this.pulses!.setMatrixAt(i, matrix.setPosition(curve.getPoint((this.time * 0.28 + offset) % 1))));
      this.pulses.instanceMatrix.needsUpdate = true;
    }
    this.renderer.render(this.scene, this.camera);
    this.place(showing);
  };

  private place(showing: boolean) {
    const point = new Vector3();
    const base = 14.6;
    const put = (id: string, hidden: boolean): Placed => {
      const depth = this.camera.position.distanceTo(point);
      point.project(this.camera);
      return { id, x: ((point.x + 1) / 2) * this.size.x, y: ((1 - point.y) / 2) * this.size.y, scale: (base / depth) * (this.size.y / 760), hidden };
    };
    const globe = showing ? [] : Object.entries(PLACES).map(([code, [lat, lon]]) => {
      const normal = at(lat, lon, 1).applyEuler(this.globe.rotation);
      point.copy(at(lat, lon, RADIUS * (code === this.code ? 1.12 : 1.02))).applyMatrix4(this.globe.matrixWorld);
      return put(code, normal.z < 0.25);
    });
    const flow = [...this.nodes].map(([id, { mesh }]) => {
      mesh.getWorldPosition(point);
      return put(id, false);
    });
    this.events.labels(globe, flow);
  }

  private listen() {
    const on = <K extends keyof HTMLElementEventMap>(name: K, run: (event: HTMLElementEventMap[K]) => void) => {
      this.canvas.addEventListener(name, run);
      this.cleanup.push(() => this.canvas.removeEventListener(name, run));
    };
    on('pointerdown', (e) => {
      this.down = { x: e.clientX, y: e.clientY, turn: this.turn.clone(), moved: false };
      this.canvas.setPointerCapture(e.pointerId);
    });
    on('pointermove', (e) => {
      if (!this.down) return;
      const [dx, dy] = [e.clientX - this.down.x, e.clientY - this.down.y];
      if (Math.hypot(dx, dy) > 5) this.down.moved = true;
      if (!this.down.moved) return;
      const limit = this.nodes.size ? 0.9 : 3.2;
      this.turn.set(Math.max(-0.7, Math.min(0.7, this.down.turn.x + dy * 0.005)), Math.max(-limit, Math.min(limit, this.down.turn.y + dx * 0.006)));
      this.target.copy(this.turn);
    });
    on('pointerup', (e) => {
      const moved = this.down?.moved;
      this.down = null;
      if (!moved) this.pick(e);
    });
    on('pointercancel', () => (this.down = null));
  }

  private pick(event: PointerEvent) {
    const box = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), this.camera);
    if (this.nodes.size) {
      const hit = this.ray.intersectObjects([...this.nodes.values()].map((n) => n.mesh), false)[0];
      const found = hit && [...this.nodes.values()].find((n) => n.mesh === hit.object);
      if (found) this.events.node(found.node);
      return;
    }
    const hit = this.ray.intersectObject(this.globe.getObjectByName('core')!, false)[0];
    if (!hit) return;
    const local = this.globe.worldToLocal(hit.point.clone()).normalize();
    // The nearest land point decides, so small countries are still easy to hit.
    let best = 0.03;
    let code = '';
    for (let i = 0; i < LAND.length; i += 3) {
      if (!LAND[i + 2]) continue;
      const gap = at(LAND[i] / 10, LAND[i + 1] / 10, 1).distanceTo(local);
      if (gap < best) [best, code] = [gap, LAND_CODES[LAND[i + 2] - 1]];
    }
    if (code) this.events.country(code);
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.cleanup.forEach((run) => run());
    this.clearFlow();
    this.globe.traverse((child) => {
      const item = child as Mesh;
      item.geometry?.dispose();
      for (const material of [item.material].flat()) material?.dispose();
    });
    this.renderer.dispose();
  }
}

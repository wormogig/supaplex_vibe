// The 3D view: the same field as a relief on a wall. Down on the field is still down on the screen.
import {
  Color, DirectionalLight, Group, HemisphereLight, Matrix4, Mesh, MeshStandardMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, PointLight, Quaternion, Scene as World, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Dir, INFOTRON_BIT, toSigned } from '../engine/cells.ts';
import type { Engine } from '../engine/engine.ts';
import { T } from '../engine/tiles.ts';
import { type Level, WIDTH } from '../formats/level.ts';
import * as art from '../modern/art.ts';
import { drawHud, HUD_HEIGHT } from '../modern/hud.ts';
import { enemyHeading, FIELD, LOOK, Scene, type Thing, UNITS } from '../modern/scene.ts';
import { FRAMES_PER_SECOND, type PanelInfo } from '../render/screen.ts';
import type { View } from '../ui/view.ts';
import * as models from './models.ts';
import { Murphy3d } from './murphy.ts';
import { Stage } from './stage.ts';

const MIN_COLUMNS = 20;
const MIN_ROWS = 11;
const HINT_HEIGHT = 40;
const FIELD_OF_VIEW = 32;
/** The camera looks straight at the field; dragging turns it within these limits. */
const START = { yaw: 0, pitch: 0 };
const MAX_YAW = 0.8;
const PITCH = [-0.8, 0.8] as const;
const ZOOM = [0.55, 1.7] as const;
/** The front of the blocks: it stays in place while the field is flat. */
const FRONT = 0.5;
const BLAST_LIGHTS = 3;
const DEBRIS = 5;
/** In front of the blocks, otherwise they cut the flames off. */
const BLAST_Z = 0.55;
/** Murphy's size in the middle of a port: he must fit inside the pipe. */
const SQUEEZED = 0.66;
const TAU = Math.PI * 2;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const isBase = (t: number) => t === T.Base || t === T.Bug;

export function is3dAvailable(): boolean {
  const context = document.createElement('canvas').getContext('webgl2');
  context?.getExtension('WEBGL_lose_context')?.loseContext();
  return context !== null;
}

export class View3d implements View {
  readonly element: HTMLElement;
  readonly smooth = true;
  murphyAt = { x: 0, y: 0 };
  private readonly canvas: HTMLCanvasElement;
  private readonly hud: CanvasRenderingContext2D;
  /** Created when the view is first shown: the others do not need the graphics card. */
  private graphics: Graphics | undefined;
  private engine!: Engine;
  private level!: Level;
  private scene!: Scene;
  private alpha = 1;
  /** Game time in seconds: it stops while paused. */
  private time = 0;
  private drawnAt = 0;
  private yaw = START.yaw;
  private pitch = START.pitch;
  private zoom = 1;
  private depth = 1;

  constructor(element: HTMLElement) {
    this.element = element;
    const [canvas, hud] = element.querySelectorAll('canvas');
    this.canvas = canvas!;
    this.hud = hud!.getContext('2d')!;
    this.listen();
  }

  start(engine: Engine, level: Level): void {
    this.engine = engine;
    this.level = level;
    this.scene = new Scene(engine);
  }

  step(): void { this.scene.step(); }
  setDepth(depth: number): void { this.depth = depth; }

  fit(): void {
    const ratio = Math.min(2, devicePixelRatio || 1);
    const [w, h] = [innerWidth, Math.max(150, innerHeight - HINT_HEIGHT - HUD_HEIGHT)];
    this.graphics ??= new Graphics(this.canvas);
    this.graphics.resize(w, h, ratio);
    const { canvas } = this.hud;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${HUD_HEIGHT}px`;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(HUD_HEIGHT * ratio);
  }

  /** alpha is the progress from the previous game frame to the last one. */
  draw(info: PanelInfo, alpha: number): void {
    const { graphics, scene, engine } = this;
    if (!graphics) return;
    const now = performance.now(), seconds = Math.min(0.1, (now - this.drawnAt) / 1000);
    this.drawnAt = now;
    this.alpha = alpha;
    this.time = Math.max(0, engine.frame - 1 + alpha) / FRAMES_PER_SECOND;
    const m = scene.murphy;
    const [mx, my] = [(m.x - m.dx * (1 - alpha)) / UNITS, (m.y - m.dy * (1 - alpha)) / UNITS];
    const { columns, rows, x: cx, y: cy } = graphics.aim(mx, my, this.yaw, this.pitch, this.zoom);
    graphics.flatten(this.depth);
    this.murphyAt = graphics.project(mx, my);

    const { stage } = graphics;
    stage.begin();
    const blasts: Thing[] = [];
    const [x0, x1] = [Math.max(0, Math.floor(cx - columns)), Math.min(FIELD.width - 1, Math.ceil(cx + columns))];
    const [y0, y1] = [Math.max(0, Math.floor(cy - rows)), Math.min(FIELD.height - 1, Math.ceil(cy + rows))];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const thing = scene.thingAt(x, y);
        if (!thing) continue;
        if (thing.tile === T.Explosion) blasts.push(thing);
        else if (!this.putStill(thing, x, y)) this.putThing(thing);
      }
    }
    this.putEaten();
    if (scene.redDisk) {
      const { cell, frames } = scene.redDisk;
      this.put(`still${T.RedDisk}`, models.still(T.RedDisk)!, cell % WIDTH, Math.floor(cell / WIDTH), { scale: 1 + 0.12 * Math.sin((frames + alpha) ** 1.5 / 4) });
    }
    this.showMurphy(mx, my, seconds);
    blasts.forEach(t => this.putBlast(t));
    graphics.lightBlasts(blasts.map(t => ({ x: t.x / UNITS, y: t.y / UNITS, isBlue: isBlue(t), phase: this.blastPhase(t) })), mx, my);
    stage.end();
    graphics.render();
    const ratio = this.hud.canvas.height / HUD_HEIGHT;
    drawHud(this.hud, info, this.hud.canvas.width, 0, ratio);
  }

  // ------------------------------------------------------------- the field

  private readonly place = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly size = new Vector3();

  /** x, y is a cell position, possibly fractional; angle turns counterclockwise around the line of sight. */
  private put(name: string, make: () => ReturnType<typeof models.zonk>, x: number, y: number, { z = 0, angle = 0, scale = 1, spin = 0 } = {}): void {
    if (scale <= 0) return;
    this.rotation.setFromAxisAngle(Z, angle);
    if (spin) this.rotation.multiply(SPIN.setFromAxisAngle(Y, spin));
    this.stage.put(name, make, this.place.compose(this.position.set(x, -y, z), this.rotation, this.size.setScalar(scale)));
  }
  private get stage(): Stage { return this.graphics!.stage; }

  /** Tiles that stay in place. false: the object can move. */
  private putStill({ tile, state }: Thing, x: number, y: number): boolean {
    const cell = y * WIDTH + x;
    if (isBase(tile)) {
      // putEaten shows the cell being eaten.
      if (this.scene.murphy.action?.name === 'snapBase' && this.scene.targetCell === cell) return true;
      this.putBase(x, y);
      const phase = toSigned(state);
      if (tile === T.Bug && phase >= 0) {
        const n = Math.min(phase, art.BUG_FRAMES - 1);
        this.put(`sparks${n}`, () => models.sparks(n), x, y, { z: 0.5 });
      }
      return true;
    }
    if (tile === T.Terminal) {
      const used = this.scene.usedTerminals.has(cell);
      const frame = Math.floor(((this.time / (used ? 1 : 4) + (cell % 7) / 7) % 1) * art.TERMINAL_FRAMES);
      this.put(`terminal${used}${frame}`, () => models.terminal(frame, used), x, y);
      return true;
    }
    if (tile === T.Exit && this.engine.infotronsLeft === 0) {
      this.put('openExit', models.openExit, x, y);
      return true;
    }
    if (tile === T.RedDisk || tile === T.YellowDisk || tile === T.OrangeDisk) return false;
    // The engine reduces walls and chips to one code, so the look is taken from the level.
    const look = tile === T.Wall || tile === T.Chip ? this.level.tiles[cell]! : tile;
    const known = models.still(look) ? look : tile;
    const make = models.still(known);
    if (!make) return false;
    this.put(`still${known}`, make, x, y);
    return true;
  }

  private putBase(x: number, y: number): void {
    const variant = (x * 7 + y * 13 + ((x * y) >> 2)) % art.BASE_VARIANTS;
    this.put(`base${variant}`, () => models.base(variant), x, y);
  }

  private putThing(t: Thing): void {
    const x = (t.x - t.dx * (1 - this.alpha)) / UNITS, y = (t.y - t.dy * (1 - this.alpha)) / UNITS;
    const action = this.scene.murphy.action;
    const isTarget = t.x / UNITS + (t.y / UNITS) * WIDTH === this.scene.targetCell;
    const left = 1 - this.scene.progress(this.alpha);
    switch (t.tile) {
      case T.Zonk:
        // The angle depends only on the position: the stone rolls without slipping.
        this.put('zonk', models.zonk, x, y, { angle: -x / models.ZONK_RADIUS });
        return;
      case T.Infotron:
        this.putInfotron(x, y, isTarget && action?.name === 'snapInfotron' ? left : 1);
        return;
      case T.Electron:
        this.put('electron', models.electronCore, x, y, { angle: this.time * 2, spin: this.time * 3, scale: 1 + 0.12 * Math.sin(this.time * 9) });
        for (let i = 0; i < 5; i++) {
          const a = this.time * 1.8 + (i * TAU) / 5, r = 0.33 + 0.06 * Math.sin(this.time * 9 + i * 2);
          this.put('spark', models.electronSpark, x + Math.cos(a) * r, y + Math.sin(a) * r, { z: 0.16 * Math.sin(a * 2 + i), angle: a * 2 });
        }
        return;
      case T.SnikSnak: {
        const shift = ((t.x * 3 + t.y * 5) % 31) / 31;
        const open = 0.1 + 0.42 * Math.abs(((this.time * 2.6 + shift) % 1) * 2 - 1);
        const heading = (enemyHeading(t.state, (((this.engine.frame - 1) & 3) + this.alpha) / 4) * Math.PI) / 2;
        for (const side of [-1, 1]) this.put(`blade${side}`, () => models.blade(side), x, y, { angle: heading - side * open });
        return;
      }
      default: {
        const isEaten = t.tile === T.RedDisk && isTarget && (action?.name === 'snapRedDisk' || action?.name === 'takeRedDisk');
        const make = models.still(t.tile);
        if (make) this.put(`still${t.tile}`, make, x, y, { scale: isEaten ? left : 1 });
      }
    }
  }

  private putInfotron(x: number, y: number, scale: number): void {
    if (scale <= 0) return;
    const shift = ((Math.round(x) * 3 + Math.round(y) * 5) % 31) / 31;
    const spin = this.time * 0.8 + shift * TAU;
    this.put('infotron', models.infotron, x, y, { scale, spin });
    const around = this.place.clone();
    for (let i = 0; i < 3; i++) {
      const a = (this.time / 1.6 + shift + i / 3) * TAU;
      this.stage.put('dot', models.dot, DOT.copy(around).multiply(ORBITS[i]!).multiply(STEP.makeTranslation(Math.cos(a) * models.ORBIT, Math.sin(a) * models.ORBIT, 0)));
    }
  }

  /** What Murphy is eating: it is already gone from the field or about to go. */
  private putEaten(): void {
    const a = this.scene.murphy.action;
    if (!a) return;
    const t = this.scene.progress(this.alpha);
    const isSnap = a.name === 'snapBase';
    const cell = isSnap ? this.scene.targetCell : a.cell;
    const x = cell % WIDTH, y = Math.floor(cell / WIDTH);
    if (a.name === 'dig' || isSnap) {
      const left = 1 - clamp(isSnap ? t : t - 0.15, 0, 1);
      if (left <= 0) return;
      const [dx, dy] = LOOK[a.dir];
      // The block is cut from Murphy's side.
      const variant = (x * 7 + y * 13 + ((x * y) >> 2)) % art.BASE_VARIANTS;
      this.place.makeScale(dx ? left : 1, dy ? left : 1, 1).setPosition(x + (dx * (1 - left)) / 2, -(y + (dy * (1 - left)) / 2), 0);
      this.stage.put(`base${variant}`, () => models.base(variant), this.place);
    } else if (a.name === 'collect') {
      this.putInfotron(x, y, 1 - t);
    } else if (a.name === 'takeRedDisk' && (a.dir === Dir.Left || a.dir === Dir.Right)) {
      this.put(`still${T.RedDisk}`, models.still(T.RedDisk)!, x, y, { scale: 1 - t });
    }
  }

  private showMurphy(x: number, y: number, seconds: number): void {
    const { engine, scene, graphics } = this;
    const { murphy } = graphics!;
    murphy.root.visible = (engine.cell(engine.murphyX, engine.murphyY) & 0xff) === T.Murphy;
    if (!murphy.root.visible) return;
    const { pose, action } = scene.murphy;
    const t = scene.progress(this.alpha);
    const look = { lookX: 0, lookY: 0, mouth: 0, eyes: this.time % 3.7 < 0.13 ? 0 : 1, scale: 1, angle: 0 };
    if (pose.kind === 'look' || pose.kind === 'push') [look.lookX, look.lookY] = LOOK[pose.dir];
    if (pose.kind === 'push') look.eyes = 0.55;
    if (pose.kind === 'yawn') {
      look.mouth = Math.sin((clamp(pose.phase, 0, 11) / 11) * Math.PI);
      look.eyes = 1 - 0.8 * look.mouth;
    }
    if (pose.kind === 'sleep') {
      look.eyes = clamp(0.5 - pose.phase * 0.25, 0, 1);
      look.angle = (pose.toLeft ? -1 : 1) * 0.12 * (pose.phase + 1);
    }
    if (action && /^(dig|collect|snap|take)/.test(action.name)) look.mouth = Math.abs(Math.sin(t * TAU));
    if (action?.name === 'exit') { look.scale = Math.max(0.01, 1 - t); look.angle = t * 9; }
    if (action?.name === 'port') look.scale = 1 - (1 - SQUEEZED) * clamp(2 * Math.sin(t * Math.PI) - 0.6, 0, 1);
    murphy.root.position.set(x, -y, 0);
    murphy.show(look, seconds);
    if (pose.kind === 'holdDisk') this.put(`still${T.RedDisk}`, models.still(T.RedDisk)!, x, y + 0.26, { z: 0.5, scale: 0.45 });
  }

  // ------------------------------------------------------------ explosions

  /** From 0 to 9. */
  private blastPhase(t: Thing): number { return (t.state & 0x7f) + (((this.engine.frame - 1) & 3) + this.alpha) / 4; }

  private putBlast(t: Thing): void {
    const blue = isBlue(t), phase = this.blastPhase(t);
    const frame = clamp(Math.floor((phase / 9) * art.BLAST_FRAMES), 0, art.BLAST_FRAMES - 1);
    const x = t.x / UNITS, y = t.y / UNITS;
    if (blue) this.putInfotron(x, y, clamp((phase - 4) / 4, 0, 1));
    // Each cell has its own rotation, otherwise identical sparks form a grid.
    this.put(`blast${blue}${frame}`, () => models.blast(frame, blue), x, y, { z: BLAST_Z, angle: x * 2.3 + y * 4.1 });
    const age = phase / 9;
    for (let i = 0; i < DEBRIS; i++) {
      const a = x * 5.1 + y * 3.7 + i * 2.4, speed = 1 + ((i * 7 + x * 3 + y) % 5) * 0.35;
      this.put(`debris${blue}`, () => models.debris(blue), x + Math.cos(a) * speed * age, y + Math.sin(a) * speed * age + 1.6 * age * age,
        { z: 0.4 + speed * 1.8 * age, angle: a + age * 12, spin: age * 9, scale: 1.2 * (1 - age) });
    }
  }

  // ---------------------------------------------------------------- camera

  /** Dragging turns the camera, the wheel moves it, a double click puts it back. */
  private listen(): void {
    const { canvas } = this;
    canvas.addEventListener('pointerdown', e => canvas.setPointerCapture(e.pointerId));
    canvas.addEventListener('pointermove', e => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      this.yaw = clamp(this.yaw - e.movementX * 0.004, -MAX_YAW, MAX_YAW);
      this.pitch = clamp(this.pitch + e.movementY * 0.004, ...PITCH);
    });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.001), ...ZOOM);
    }, { passive: false });
    canvas.addEventListener('dblclick', () => { this.yaw = START.yaw; this.pitch = START.pitch; this.zoom = 1; });
  }
}

const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const SPIN = new Quaternion();
const DOT = new Matrix4();
const STEP = new Matrix4();
const ORBITS = [0, 1, 2].map(models.orbit);
const isBlue = (t: Thing) => (t.state & INFOTRON_BIT) !== 0;

interface Blast { x: number; y: number; isBlue: boolean; phase: number }

/** Everything that lives on the graphics card. */
class Graphics {
  readonly stage: Stage;
  readonly murphy = new Murphy3d();
  private readonly renderer: WebGLRenderer;
  private readonly world = new World();
  /** Everything except the lights. */
  private readonly relief = new Group();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 200);
  private readonly sun = new DirectionalLight('#fff4e4', 2.6);
  private readonly lamp = new PointLight('#ffd9b0', 5, 7, 1.6);
  /** A fixed number: changing it would rebuild every material. */
  private readonly blastLights = Array.from({ length: BLAST_LIGHTS }, () => new PointLight('#ff9a3a', 0, 12, 1.4));
  private distance = 20;
  /** Half of the visible part of the field, in cells. */
  private halfWidth = 10;
  private halfHeight = 6;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    const { world, sun } = this;
    world.background = new Color('#05070b');
    // Something for the metal to reflect.
    const room = new RoomEnvironment(), generator = new PMREMGenerator(this.renderer);
    world.environment = generator.fromScene(room, 0.04).texture;
    world.environmentIntensity = 0.45;
    generator.dispose();
    room.dispose();
    this.stage = new Stage(this.relief);

    const back = new Mesh(new PlaneGeometry(FIELD.width, FIELD.height), new MeshStandardMaterial({ color: '#141b27', roughness: 0.9 }));
    back.position.set((FIELD.width - 1) / 2, -(FIELD.height - 1) / 2, -0.5);
    back.receiveShadow = true;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    this.relief.add(back, this.murphy.root);
    world.add(this.relief, new HemisphereLight('#cfe2ff', '#20242c', 0.7), sun, sun.target, this.lamp, ...this.blastLights);
  }

  resize(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.halfHeight = Math.max(MIN_ROWS / 2, MIN_COLUMNS / 2 / this.camera.aspect);
    this.halfWidth = this.halfHeight * this.camera.aspect;
    this.distance = this.halfHeight / Math.tan((FIELD_OF_VIEW * Math.PI) / 360) + 0.5;
  }

  /** Follows Murphy and returns the middle of the picture and how many cells to draw on each side of it. */
  aim(mx: number, my: number, yaw: number, pitch: number, zoom: number): { x: number; y: number; columns: number; rows: number } {
    const middle = (at: number, half: number, count: number) => (half * 2 >= count ? (count - 1) / 2 : clamp(at, half - 0.5, count - half - 0.5));
    // The field edges are a limit only for the usual view: from the side Murphy would leave the picture.
    const turned = Math.min(1, Math.hypot(yaw - START.yaw, pitch - START.pitch) / 0.4);
    const follow = (at: number, half: number, count: number) => at * turned + middle(at, half, count) * (1 - turned);
    const x = follow(mx, this.halfWidth * zoom, FIELD.width), y = follow(my, this.halfHeight * zoom, FIELD.height);
    const d = this.distance * zoom;
    this.camera.position.set(x + d * Math.sin(yaw) * Math.cos(pitch), -y + d * Math.sin(pitch), d * Math.cos(yaw) * Math.cos(pitch));
    this.camera.lookAt(x, -y, 0);
    this.sun.position.set(x - 7, -y + 10, 14);
    this.sun.target.position.set(x, -y, 0);
    // Turned sideways, the camera sees further.
    const columns = this.halfWidth * zoom * (1.15 + Math.abs(yaw) * 1.6) + 2, rows = this.halfHeight * zoom * (1.2 + Math.abs(pitch) * 0.9 + Math.abs(yaw) * 1.6) + 2;
    const { camera } = this.sun.shadow;
    const reach = Math.max(columns, rows) + 2;
    if (camera.right !== reach) {
      camera.left = camera.bottom = -reach;
      camera.right = camera.top = reach;
      camera.updateProjectionMatrix();
    }
    this.lamp.position.set(mx, -my + 0.4, 1.6);
    return { x, y, columns, rows };
  }

  flatten(depth: number): void {
    // Not zero: a flat matrix has no normals.
    const scale = Math.max(0.02, depth);
    this.relief.scale.z = scale;
    this.relief.position.z = FRONT * (1 - scale);
  }

  /** A place on the field in page pixels. */
  project(x: number, y: number): { x: number; y: number } {
    this.camera.updateMatrixWorld();
    const p = new Vector3(x, -y, this.relief.position.z).project(this.camera);
    const { clientWidth, clientHeight } = this.renderer.domElement;
    return { x: ((p.x + 1) / 2) * clientWidth, y: ((1 - p.y) / 2) * clientHeight };
  }

  /** The lights go to the explosions nearest to Murphy, one for each 3x3 blast. */
  lightBlasts(blasts: Blast[], mx: number, my: number): void {
    const rest = [...blasts].sort((a, b) => Math.hypot(a.x - mx, a.y - my) - Math.hypot(b.x - mx, b.y - my));
    for (const light of this.blastLights) {
      const b = rest[0];
      light.intensity = b ? 30 * (1 - b.phase / 9) : 0;
      if (!b) continue;
      const near = rest.filter(o => Math.abs(o.x - b.x) <= 2 && Math.abs(o.y - b.y) <= 2);
      near.forEach(o => rest.splice(rest.indexOf(o), 1));
      light.color.set(b.isBlue ? '#5fa8ff' : '#ff8a2a');
      light.position.set(near.reduce((s, o) => s + o.x, 0) / near.length, -near.reduce((s, o) => s + o.y, 0) / near.length, 1.4);
    }
  }

  render(): void { this.renderer.render(this.world, this.camera); }
}

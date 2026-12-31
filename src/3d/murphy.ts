// Murphy's head in 3D: a ball with a face that turns where he looks.
import { type BufferGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three';

const RADIUS = 0.46;
/** How fast the head turns: the part of the way per second. */
const TURN_SPEED = 14;

export interface Pose3d {
  /** Where he looks, from -1 to 1; y points down as on the field. */
  lookX: number;
  lookY: number;
  /** How open the mouth and the eyes are, from 0 to 1. */
  mouth: number;
  eyes: number;
  scale: number;
  angle: number;
}

const shiny = (color: string, roughness: number) => new MeshStandardMaterial({ color, roughness });

/** Lays a flat drawing in the plane z = 0 onto the ball. */
function wrap(g: BufferGeometry, lift: number): BufferGeometry {
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setZ(i, p.getZ(i) + Math.sqrt(Math.max(0, RADIUS ** 2 - x * x - y * y)) + lift);
  }
  g.computeVertexNormals();
  return g;
}

export class Murphy3d {
  readonly root = new Group();
  private readonly head = new Group();
  private readonly eyes: Group[];
  private readonly smile: Mesh;
  private readonly mouth: Mesh;
  private yaw = 0;
  private pitch = 0;

  constructor() {
    const part = (g: BufferGeometry, material: MeshStandardMaterial) => {
      const mesh = new Mesh(g, material);
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    };
    const dark = shiny('#3a0502', 0.6);
    this.head.add(part(new SphereGeometry(RADIUS, 40, 28), shiny('#ee2414', 0.28)));
    this.eyes = [-1, 1].map(side => {
      const eye = new Group();
      eye.position.set(side * 0.145, 0.13, 0.37);
      const pupil = part(new SphereGeometry(0.058, 16, 12), shiny('#120302', 0.15));
      pupil.position.set(-side * 0.012, -0.01, 0.075);
      eye.add(part(new SphereGeometry(0.115, 24, 16).scale(0.9, 1.2, 0.75), shiny('#ffffff', 0.2)), pupil);
      this.head.add(eye);
      return eye;
    });
    this.smile = part(wrap(new TorusGeometry(0.2, 0.024, 8, 24, Math.PI - 0.7).rotateZ(Math.PI + 0.35).translate(0, -0.07, 0), 0.002), dark);
    this.mouth = part(new SphereGeometry(0.15, 24, 16).scale(1, 1, 0.35), dark);
    this.mouth.position.set(0, -0.19, 0.4);
    this.mouth.rotation.x = 0.4;
    this.head.add(this.smile, this.mouth);
    this.root.add(this.head);
  }

  /** seconds have passed since the previous picture. */
  show(pose: Pose3d, seconds: number): void {
    const k = 1 - Math.exp(-TURN_SPEED * seconds);
    this.yaw += (pose.lookX * 0.85 - this.yaw) * k;
    this.pitch += (pose.lookY * 0.6 - this.pitch) * k;
    this.head.rotation.set(this.pitch, this.yaw, 0);
    this.root.rotation.z = -pose.angle;
    this.root.scale.setScalar(pose.scale);
    for (const eye of this.eyes) eye.scale.y = Math.max(0.12, pose.eyes);
    const isOpen = pose.mouth > 0.08;
    this.smile.visible = !isOpen;
    this.mouth.visible = isOpen;
    this.mouth.scale.y = 0.25 + 0.75 * pose.mouth;
  }
}

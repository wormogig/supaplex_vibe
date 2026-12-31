// Draws many copies of the same model at once: all copies of one part are a single call to the graphics card.
import { type BufferGeometry, DynamicDrawUsage, InstancedMesh, type Material, Matrix4, type Object3D } from 'three';

/** The field is 1440 cells; dots and debris need a few per cell, but only near the camera. */
const CAPACITY = 2048;

export interface Part {
  geometry: BufferGeometry;
  material: Material | Material[];
  /** Place inside the model. */
  at?: Matrix4;
  /** Light sources and flat effects cast no shadow. */
  noShadow?: boolean;
}
export type Model = readonly Part[];

interface Batch { mesh: InstancedMesh; at: Matrix4 | undefined }

export class Stage {
  private readonly root: Object3D;
  private readonly batches = new Map<string, Batch[]>();
  private readonly matrix = new Matrix4();

  constructor(root: Object3D) { this.root = root; }

  /** Forgets the copies of the previous frame. */
  begin(): void { for (const parts of this.batches.values()) for (const { mesh } of parts) mesh.count = 0; }

  /** make is called once per name, when the model is first needed. */
  put(name: string, make: () => Model, place: Matrix4): void {
    let parts = this.batches.get(name);
    if (!parts) this.batches.set(name, parts = make().map(part => this.batch(part)));
    for (const { mesh, at } of parts) {
      if (mesh.count < CAPACITY) mesh.setMatrixAt(mesh.count++, at ? this.matrix.multiplyMatrices(place, at) : place);
    }
  }

  end(): void {
    for (const parts of this.batches.values()) {
      for (const { mesh } of parts) {
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
        mesh.instanceMatrix.needsUpdate = mesh.visible;
      }
    }
  }

  private batch({ geometry, material, at, noShadow }: Part): Batch {
    const mesh = new InstancedMesh(geometry, material, CAPACITY);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    // The bounds are known only for the first frame, and the view skips distant cells itself.
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = !noShadow;
    this.root.add(mesh);
    return { mesh, at };
  }
}

import {
  AbstractMesh,
  HavokPlugin,
  PhysicsAggregate,
  PhysicsShapeType,
  Scene,
  Vector3
} from "@babylonjs/core";
import HavokPhysics from "@babylonjs/havok";

export class PhysicsManager {
  private static havokInstancePromise: Promise<Awaited<ReturnType<typeof HavokPhysics>>> | null = null;

  static async initialize(scene: Scene): Promise<void> {
    const wasmUrl = `${import.meta.env.BASE_URL}wasm/HavokPhysics.wasm`;
    const havok = await PhysicsManager.loadHavokInstance(wasmUrl);
    const plugin = new HavokPlugin(true, havok);
    scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
    scene.getPhysicsEngine()?.setTimeStep(1 / 120);
    scene.getPhysicsEngine()?.setSubTimeStep(1 / 240);
  }

  private static async loadHavokInstance(
    wasmUrl: string
  ): Promise<Awaited<ReturnType<typeof HavokPhysics>>> {
    if (!PhysicsManager.havokInstancePromise) {
      PhysicsManager.havokInstancePromise = (async () => {
        const response = await fetch(wasmUrl);
        if (!response.ok) {
          throw new Error(
            `Havok wasm fetch failed: ${response.status} ${response.statusText} (${wasmUrl})`
          );
        }
        const buffer = await response.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const isWasmMagic =
          bytes.length >= 4 &&
          bytes[0] === 0x00 &&
          bytes[1] === 0x61 &&
          bytes[2] === 0x73 &&
          bytes[3] === 0x6d;
        if (!isWasmMagic) {
          const head = new TextDecoder().decode(bytes.slice(0, 48));
          throw new Error(
            `Invalid Havok wasm payload from ${wasmUrl}. First bytes: ${JSON.stringify(head)} (likely HTML/404).`
          );
        }

        // wasmBinary를 직접 전달해 MIME/streaming 경로 차이를 제거한다.
        return HavokPhysics({
          wasmBinary: buffer,
          locateFile: (file) => (file.endsWith(".wasm") ? wasmUrl : file)
        });
      })().catch((error) => {
        PhysicsManager.havokInstancePromise = null;
        throw error;
      });
    }
    return PhysicsManager.havokInstancePromise;
  }

  static addGround(mesh: AbstractMesh): PhysicsAggregate {
    return new PhysicsAggregate(
      mesh,
      PhysicsShapeType.BOX,
      { mass: 0, restitution: 0.05, friction: 0.9 },
      mesh.getScene()
    );
  }

  static addStaticBox(mesh: AbstractMesh): PhysicsAggregate {
    return new PhysicsAggregate(
      mesh,
      PhysicsShapeType.BOX,
      { mass: 0, restitution: 0.02, friction: 0.95 },
      mesh.getScene()
    );
  }

  static addDynamicBox(mesh: AbstractMesh, mass = 1): PhysicsAggregate {
    const aggregate = new PhysicsAggregate(
      mesh,
      PhysicsShapeType.BOX,
      { mass, restitution: 0.15, friction: 0.7 },
      mesh.getScene()
    );
    aggregate.body.setLinearDamping(0.08);
    aggregate.body.setAngularDamping(0.12);
    return aggregate;
  }

  static addDynamicSphere(mesh: AbstractMesh, mass = 1): PhysicsAggregate {
    const aggregate = new PhysicsAggregate(
      mesh,
      PhysicsShapeType.SPHERE,
      { mass, restitution: 0.2, friction: 0.6 },
      mesh.getScene()
    );
    aggregate.body.setLinearDamping(0.06);
    aggregate.body.setAngularDamping(0.08);
    return aggregate;
  }
}

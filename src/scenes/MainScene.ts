import {
  AbstractMesh,
  ArcRotateCamera,
  Color3,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Quaternion,
  Scene,
  ShadowGenerator,
  Vector3
} from "@babylonjs/core";
import { AssetLoader } from "../assets/AssetLoader";
import { PhysicsManager } from "../core/PhysicsManager";
import { EnvironmentManager } from "../rendering/EnvironmentManager";
import { IntroDirector } from "./IntroDirector";
import { RigController } from "./RigController";

export class MainScene {
  private readonly scene: Scene;
  private readonly canvas: HTMLCanvasElement;
  private rigController: RigController | null = null;
  private camera: ArcRotateCamera | null = null;
  private introCleanup: (() => void) | null = null;

  constructor(scene: Scene, canvas: HTMLCanvasElement) {
    this.scene = scene;
    this.canvas = canvas;
  }

  async build(): Promise<void> {
    const camera = new ArcRotateCamera(
      "camera",
      -Math.PI / 2,
      1.15,
      14,
      new Vector3(0, 1, 0),
      this.scene
    );
    camera.attachControl(this.canvas, true);
    this.camera = camera;
    camera.wheelDeltaPercentage = 0.02;
    camera.lowerRadiusLimit = 3;
    camera.upperRadiusLimit = 40;

    const shadowGenerator = EnvironmentManager.setup(this.scene, camera);
    await PhysicsManager.initialize(this.scene);

    const ground = MeshBuilder.CreateGround("ground", { width: 40, height: 40 }, this.scene);
    ground.receiveShadows = true;
    ground.material = this.createPlasticMaterial("groundMat", "#7f8b9e", 0.9, 0.05);

    // 시각용 Ground는 얇은 평면이므로, 실제 물리는 두께가 있는 충돌체를 사용한다.
    const groundCollider = MeshBuilder.CreateBox(
      "groundCollider",
      { width: 40, depth: 40, height: 1.2 },
      this.scene
    );
    groundCollider.position.y = -0.6;
    groundCollider.isVisible = false;
    PhysicsManager.addGround(groundCollider);

    const metalSphere = MeshBuilder.CreateSphere(
      "metalSphere",
      { diameter: 1.6, segments: 64 },
      this.scene
    );
    metalSphere.position = new Vector3(-2.2, 4, 0);
    metalSphere.material = this.createMetalMaterial("metalMat", "#d6dbe5");
    shadowGenerator.addShadowCaster(metalSphere, true);
    PhysicsManager.addDynamicSphere(metalSphere, 2);

    const plasticBox = MeshBuilder.CreateBox(
      "plasticBox",
      { width: 1.6, height: 1.6, depth: 1.6 },
      this.scene
    );
    plasticBox.position = new Vector3(2.2, 6, 0);
    plasticBox.material = this.createPlasticMaterial("plasticMat", "#3d93d6", 0.45, 0.5);
    shadowGenerator.addShadowCaster(plasticBox, true);
    PhysicsManager.addDynamicBox(plasticBox, 1.2);

    await this.loadRobotModel(camera, shadowGenerator);
  }

  private createMetalMaterial(name: string, colorHex: string): PBRMaterial {
    const material = new PBRMaterial(name, this.scene);
    material.albedoColor = Color3.FromHexString(colorHex);
    material.metallic = 1.0;
    material.roughness = 0.2;
    material.environmentIntensity = 1.5;
    return material;
  }

  private createPlasticMaterial(
    name: string,
    colorHex: string,
    roughness: number,
    metallic: number
  ): PBRMaterial {
    const material = new PBRMaterial(name, this.scene);
    material.albedoColor = Color3.FromHexString(colorHex);
    material.roughness = roughness;
    material.metallic = metallic;
    material.environmentIntensity = 1.1;
    return material;
  }

  private async loadRobotModel(
    camera: ArcRotateCamera,
    shadowGenerator: ShadowGenerator
  ): Promise<void> {
    try {
      const robotUrl = new URL("../../mdl/ChronoDrift_Sentinel_Rigged.glb", import.meta.url).href;
      const result = await AssetLoader.loadFromUrl(this.scene, robotUrl, {
        position: new Vector3(0, 0, 3),
        scaling: new Vector3(1, 1, 1)
      });

      for (const mesh of result.meshes) {
        if (mesh instanceof Mesh) {
          mesh.receiveShadows = true;
        }
        shadowGenerator.addShadowCaster(mesh, true);
      }

      const focusMesh = result.meshes.find((mesh) => !mesh.parent) ?? result.meshes[0];
      if (focusMesh) {
        this.normalizeRobotTransform(focusMesh, result.meshes, new Vector3(0, 0, 3));
        this.createRobotCollider(result.meshes);
        this.introCleanup = IntroDirector.play(this.scene, camera, focusMesh, result.animationGroups);
        const rigBones = result.skeletons[0]?.bones ?? [];
        this.rigController = new RigController(
          this.scene,
          focusMesh,
          camera,
          rigBones,
          result.animationGroups
        );
      }
    } catch (error) {
      console.warn("로봇 GLB 로드 실패: mdl/ChronoDrift_Sentinel_Rigged.glb 경로를 확인하세요.", error);
    }
  }

  dispose(): void {
    this.rigController?.dispose();
    this.rigController = null;
    this.introCleanup?.();
    this.introCleanup = null;
    this.camera?.detachControl();
    this.camera = null;
  }

  private normalizeRobotTransform(
    root: AbstractMesh,
    allMeshes: AbstractMesh[],
    target: Vector3
  ): void {
    this.autoOrientUpright(root, allMeshes);
    root.computeWorldMatrix(true);
    let bounds = this.computeWorldBounds(allMeshes);
    if (!bounds) return;

    const size = bounds.maximum.subtract(bounds.minimum);
    const desiredHeight = 3.2;
    if (size.y > 0.001) {
      const s = desiredHeight / size.y;
      root.scaling.scaleInPlace(s);
      root.computeWorldMatrix(true);
      bounds = this.computeWorldBounds(allMeshes);
      if (!bounds) return;
    }

    const centerX = (bounds.minimum.x + bounds.maximum.x) * 0.5;
    const centerZ = (bounds.minimum.z + bounds.maximum.z) * 0.5;
    root.position.addInPlace(
      new Vector3(target.x - centerX, target.y - bounds.minimum.y, target.z - centerZ)
    );
    root.computeWorldMatrix(true);
  }

  private autoOrientUpright(root: AbstractMesh, meshes: AbstractMesh[]): void {
    const original =
      root.rotationQuaternion?.clone() ??
      Quaternion.FromEulerAngles(root.rotation.x, root.rotation.y, root.rotation.z);
    const candidates = [
      Quaternion.Identity(),
      Quaternion.FromEulerAngles(Math.PI / 2, 0, 0),
      Quaternion.FromEulerAngles(-Math.PI / 2, 0, 0),
      Quaternion.FromEulerAngles(0, 0, Math.PI / 2),
      Quaternion.FromEulerAngles(0, 0, -Math.PI / 2),
      Quaternion.FromEulerAngles(Math.PI, 0, 0),
      Quaternion.FromEulerAngles(0, 0, Math.PI)
    ];

    let best = original.clone();
    let bestScore = Number.NEGATIVE_INFINITY;

    for (const c of candidates) {
      root.rotationQuaternion = c.multiply(original);
      root.computeWorldMatrix(true);
      const bounds = this.computeWorldBounds(meshes);
      if (!bounds) continue;
      const size = bounds.maximum.subtract(bounds.minimum);
      const score = size.y - Math.max(size.x, size.z) * 0.2;
      if (score > bestScore) {
        bestScore = score;
        best = root.rotationQuaternion.clone();
      }
    }

    root.rotationQuaternion = best;
    root.computeWorldMatrix(true);
  }

  private computeWorldBounds(
    meshes: AbstractMesh[]
  ): { minimum: Vector3; maximum: Vector3 } | null {
    let minimum = new Vector3(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
    let maximum = new Vector3(Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY);
    let found = false;

    for (const mesh of meshes) {
      if (!mesh.getTotalVertices || mesh.getTotalVertices() <= 0) continue;
      const info = mesh.getBoundingInfo().boundingBox;
      minimum = Vector3.Minimize(minimum, info.minimumWorld);
      maximum = Vector3.Maximize(maximum, info.maximumWorld);
      found = true;
    }

    return found ? { minimum, maximum } : null;
  }

  private createRobotCollider(meshes: AbstractMesh[]): void {
    const bounds = this.computeWorldBounds(meshes);
    if (!bounds) return;

    const size = bounds.maximum.subtract(bounds.minimum);
    const center = bounds.minimum.add(size.scale(0.5));
    const collider = MeshBuilder.CreateBox(
      "robotCollider",
      {
        width: Math.max(0.8, size.x * 0.9),
        height: Math.max(1.8, size.y * 0.98),
        depth: Math.max(0.8, size.z * 0.9)
      },
      this.scene
    );
    collider.position.copyFrom(center);
    collider.isVisible = false;
    PhysicsManager.addStaticBox(collider);
  }
}

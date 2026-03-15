import {
  AbstractMesh,
  Scene,
  SceneLoader,
  Vector3
} from "@babylonjs/core";
import "@babylonjs/loaders/glTF";

type LoadGlbOptions = {
  position?: Vector3;
  scaling?: Vector3;
};

export type LoadedAsset = Awaited<ReturnType<typeof SceneLoader.ImportMeshAsync>>;

export class AssetLoader {
  static async loadGlb(
    scene: Scene,
    fileName: string,
    options: LoadGlbOptions = {},
    rootUrl = `${import.meta.env.BASE_URL}models/`
  ): Promise<LoadedAsset> {
    const result = await SceneLoader.ImportMeshAsync("", rootUrl, fileName, scene);
    AssetLoader.applyTransform(result.meshes, options);
    return result;
  }

  static async loadFromUrl(
    scene: Scene,
    assetUrl: string,
    options: LoadGlbOptions = {}
  ): Promise<LoadedAsset> {
    const result = await SceneLoader.ImportMeshAsync("", "", assetUrl, scene);
    AssetLoader.applyTransform(result.meshes, options);
    return result;
  }

  private static applyTransform(meshes: AbstractMesh[], options: LoadGlbOptions): void {
    const root = meshes.find((mesh) => !mesh.parent) ?? meshes[0];
    if (!root) return;

    if (options.position) {
      root.position.copyFrom(options.position);
    }
    if (options.scaling) {
      root.scaling.copyFrom(options.scaling);
    }
  }
}

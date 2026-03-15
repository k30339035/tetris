import {
  ArcRotateCamera,
  Color3,
  CubeTexture,
  DefaultRenderingPipeline,
  DirectionalLight,
  Scene,
  ShadowGenerator,
  Vector3
} from "@babylonjs/core";

export class EnvironmentManager {
  static setup(scene: Scene, camera: ArcRotateCamera): ShadowGenerator {
    scene.clearColor = Color3.FromHexString("#0f131b").toColor4(1);

    // HDRI 기반 환경광 + IBL 반사
    scene.environmentTexture = CubeTexture.CreateFromPrefilteredData(
      "https://assets.babylonjs.com/environments/environmentSpecular.env",
      scene
    );
    scene.environmentIntensity = 1.25;

    const sun = new DirectionalLight("sun", new Vector3(-0.35, -1, -0.25), scene);
    sun.intensity = 5.5;
    sun.position = new Vector3(25, 40, 20);

    const shadowGenerator = new ShadowGenerator(2048, sun);
    shadowGenerator.usePercentageCloserFiltering = true;
    shadowGenerator.filteringQuality = ShadowGenerator.QUALITY_HIGH;
    shadowGenerator.bias = 0.0005;
    shadowGenerator.normalBias = 0.01;

    const pipeline = new DefaultRenderingPipeline("defaultPipeline", true, scene, [camera]);
    pipeline.samples = 4;
    pipeline.fxaaEnabled = true;
    pipeline.bloomEnabled = true;
    pipeline.bloomThreshold = 0.78;
    pipeline.bloomWeight = 0.2;
    pipeline.bloomKernel = 64;
    pipeline.imageProcessingEnabled = true;

    scene.imageProcessingConfiguration.exposure = 1.0;
    scene.imageProcessingConfiguration.contrast = 1.08;

    return shadowGenerator;
  }
}

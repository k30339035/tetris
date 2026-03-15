import {
  AbstractMesh,
  Animation,
  AnimationGroup,
  ArcRotateCamera,
  CubicEase,
  EasingFunction,
  PointLight,
  Scene,
  Space,
  Vector3
} from "@babylonjs/core";

export class IntroDirector {
  static play(
    scene: Scene,
    camera: ArcRotateCamera,
    focus: AbstractMesh,
    groups: AnimationGroup[]
  ): () => void {
    // Rim light로 실루엣을 강조해 첫 화면 임팩트를 만든다.
    const rim = new PointLight("rimLight", focus.position.add(new Vector3(-2, 3, -4)), scene);
    rim.intensity = 80;
    rim.diffuse.set(0.4, 0.7, 1.0);
    rim.specular.set(0.7, 0.85, 1.0);

    const ease = new CubicEase();
    ease.setEasingMode(EasingFunction.EASINGMODE_EASEOUT);

    const startAlpha = camera.alpha + 0.7;
    const endAlpha = camera.alpha - 0.15;
    const startRadius = 6;
    const endRadius = 10;

    camera.alpha = startAlpha;
    camera.radius = startRadius;
    camera.setTarget(focus.position.clone());

    Animation.CreateAndStartAnimation(
      "introCamAlpha",
      camera,
      "alpha",
      60,
      150,
      startAlpha,
      endAlpha,
      Animation.ANIMATIONLOOPMODE_CONSTANT,
      ease
    );
    Animation.CreateAndStartAnimation(
      "introCamRadius",
      camera,
      "radius",
      60,
      150,
      startRadius,
      endRadius,
      Animation.ANIMATIONLOOPMODE_CONSTANT,
      ease
    );

    if (groups.length > 0) {
      groups[0].start(true, 1.0);
    }

    const observer = scene.onBeforeRenderObservable.add(() => {
      focus.rotate(Vector3.Up(), scene.getEngine().getDeltaTime() * 0.00025, Space.WORLD);
      rim.position = focus.position.add(new Vector3(-2, 3, -4));
    });

    return () => {
      scene.onBeforeRenderObservable.remove(observer);
      rim.dispose();
    };
  }
}

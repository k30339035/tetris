import {
  AbstractMesh,
  AnimationGroup,
  ArcRotateCamera,
  Bone,
  Color3,
  Mesh,
  MeshBuilder,
  Observer,
  PBRMaterial,
  Quaternion,
  Scalar,
  Scene,
  Space,
  Vector3
} from "@babylonjs/core";

type RigToggleState = {
  headLook: boolean;
  upperAim: boolean;
  proceduralReach: boolean;
};

export class RigController {
  private readonly scene: Scene;
  private readonly rootMesh: AbstractMesh;
  private readonly camera: ArcRotateCamera;
  private readonly animationGroups: AnimationGroup[];
  private readonly skeleton: Bone[] | null;
  private readonly toggles: RigToggleState = {
    headLook: true,
    upperAim: true,
    proceduralReach: true
  };

  private readonly rig = {
    head: null as Bone | null,
    neck: null as Bone | null,
    chest: null as Bone | null,
    spine: null as Bone | null,
    leftUpperArm: null as Bone | null,
    leftForeArm: null as Bone | null,
    leftHand: null as Bone | null,
    rightUpperArm: null as Bone | null,
    rightForeArm: null as Bone | null,
    rightHand: null as Bone | null
  };

  private activeAnimationIndex = 0;
  private hitImpulse = 0;
  private readonly controlHint: HTMLDivElement;
  private readonly focusTarget: Mesh;
  private readonly hasMappedBones: boolean;
  private readonly baseY: number;
  private readonly baseRotationQ: Quaternion;
  private showcaseYaw = 0;
  private tickObserver: Observer<Scene> | null = null;
  private readonly keyDownHandler = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    if (key === "1") this.crossFadeTo(0);
    if (key === "2") this.crossFadeTo(1);
    if (key === "3") this.crossFadeTo(2);
    if (key === "l") this.toggles.headLook = !this.toggles.headLook;
    if (key === "a") this.toggles.upperAim = !this.toggles.upperAim;
    if (key === "r") this.toggles.proceduralReach = !this.toggles.proceduralReach;
    if (key === "h") this.hitImpulse = 1.0;
    this.refreshOverlay();
  };

  constructor(
    scene: Scene,
    rootMesh: AbstractMesh,
    camera: ArcRotateCamera,
    bones: Bone[],
    animationGroups: AnimationGroup[]
  ) {
    this.scene = scene;
    this.rootMesh = rootMesh;
    this.camera = camera;
    this.skeleton = bones.length > 0 ? bones : null;
    this.animationGroups = animationGroups;
    this.focusTarget = MeshBuilder.CreateSphere(
      "rigFocusTarget",
      { diameter: 0.24, segments: 16 },
      this.scene
    );

    this.setupFocusTarget();
    this.baseY = this.rootMesh.position.y;
    this.baseRotationQ =
      this.rootMesh.rotationQuaternion?.clone() ??
      Quaternion.FromEulerAngles(this.rootMesh.rotation.x, this.rootMesh.rotation.y, this.rootMesh.rotation.z);
    this.resolveBoneMap();
    this.hasMappedBones = Object.values(this.rig).some((bone) => bone !== null);
    this.setupAnimationMixer();
    this.controlHint = this.createControlsOverlay();
    this.logRigSummary();
    this.bindInput();
    this.refreshOverlay();
    this.startTick();
  }

  private setupFocusTarget(): void {
    const mat = new PBRMaterial("focusMat", this.scene);
    mat.albedoColor = new Color3(0.22, 0.5, 1.0);
    mat.emissiveColor = new Color3(0.55, 0.75, 1.0);
    mat.roughness = 0.28;
    mat.metallic = 0.05;
    this.focusTarget.material = mat;
    this.focusTarget.position = this.rootMesh.position.add(new Vector3(1.6, 1.8, 2.2));
  }

  private resolveBoneMap(): void {
    if (!this.skeleton) {
      return;
    }

    const find = (...patterns: string[]): Bone | null =>
      this.skeleton?.find((b) => patterns.some((p) => b.name.toLowerCase().includes(p))) ?? null;

    this.rig.head = find("head");
    this.rig.neck = find("neck");
    this.rig.chest = find("chest", "spine2", "spine_02", "upperchest");
    this.rig.spine = find("spine", "spine1", "spine_01");
    this.rig.leftUpperArm = find("leftarm", "upperarm_l", "l_upperarm", "arm.l");
    this.rig.leftForeArm = find("leftforearm", "lowerarm_l", "l_forearm", "forearm.l");
    this.rig.leftHand = find("lefthand", "hand_l", "l_hand", "hand.l");
    this.rig.rightUpperArm = find("rightarm", "upperarm_r", "r_upperarm", "arm.r");
    this.rig.rightForeArm = find("rightforearm", "lowerarm_r", "r_forearm", "forearm.r");
    this.rig.rightHand = find("righthand", "hand_r", "r_hand", "hand.r");
  }

  private setupAnimationMixer(): void {
    if (this.animationGroups.length === 0) {
      return;
    }

    for (const group of this.animationGroups) {
      group.start(true);
      group.setWeightForAllAnimatables(0);
    }

    this.activeAnimationIndex = this.pickPreferredAnimation("idle", "default", "stand");
    this.animationGroups[this.activeAnimationIndex].setWeightForAllAnimatables(1);
  }

  private pickPreferredAnimation(...keywords: string[]): number {
    if (this.animationGroups.length === 0) return 0;
    const index = this.animationGroups.findIndex((g) =>
      keywords.some((k) => g.name.toLowerCase().includes(k))
    );
    return index >= 0 ? index : 0;
  }

  private createControlsOverlay(): HTMLDivElement {
    const el = document.createElement("div");
    el.style.position = "fixed";
    el.style.left = "14px";
    el.style.top = "14px";
    el.style.padding = "12px 14px";
    el.style.background = "rgba(7, 10, 16, 0.7)";
    el.style.backdropFilter = "blur(6px)";
    el.style.color = "#dbe7ff";
    el.style.font = "13px/1.5 monospace";
    el.style.border = "1px solid rgba(115, 147, 209, 0.55)";
    el.style.borderRadius = "8px";
    el.style.zIndex = "10";
    el.textContent = "Rig Demo initializing...";
    document.body.appendChild(el);
    return el;
  }

  private bindInput(): void {
    window.addEventListener("keydown", this.keyDownHandler);
  }

  private logRigSummary(): void {
    const mapped = Object.entries(this.rig)
      .filter(([, bone]) => bone !== null)
      .map(([name, bone]) => `${name}:${bone?.name}`);
    console.info("[RigController] mapped bones:", mapped.length > 0 ? mapped.join(", ") : "none");
    console.info("[RigController] animation groups:", this.animationGroups.map((g) => g.name));
  }

  private refreshOverlay(): void {
    const animText = `Anim:${this.animationGroups.length}`;
    const rigText = `Rig:${this.hasMappedBones ? "mapped" : "fallback-motion"}`;
    this.controlHint.textContent =
      `Rig Demo (${animText}, ${rigText}) | 1/2/3:Anim  L:${this.toggles.headLook ? "ON" : "OFF"} ` +
      `A:${this.toggles.upperAim ? "ON" : "OFF"} ` +
      `R:${this.toggles.proceduralReach ? "ON" : "OFF"} H:Hit`;
  }

  private crossFadeTo(index: number, durationSec = 0.35): void {
    if (index < 0 || index >= this.animationGroups.length || index === this.activeAnimationIndex) return;
    const from = this.animationGroups[this.activeAnimationIndex];
    const to = this.animationGroups[index];
    const startedAt = performance.now();

    to.play(true);
    const observer = this.scene.onBeforeRenderObservable.add(() => {
      const elapsed = (performance.now() - startedAt) / 1000;
      const t = Scalar.Clamp(elapsed / durationSec, 0, 1);
      from.setWeightForAllAnimatables(1 - t);
      to.setWeightForAllAnimatables(t);
      if (t >= 1) {
        this.scene.onBeforeRenderObservable.remove(observer);
      }
    });

    this.activeAnimationIndex = index;
  }

  private startTick(): void {
    this.tickObserver = this.scene.onBeforeRenderObservable.add(() => {
      const t = performance.now() * 0.001;
      const dt = this.scene.getEngine().getDeltaTime() * 0.001;
      const rootPos = this.rootMesh.getAbsolutePosition();
      this.applyShowcaseMotion(dt, t);

      this.focusTarget.position = rootPos.add(
        new Vector3(Math.sin(t * 0.6) * 2.4, 1.8 + Math.sin(t * 1.2) * 0.25, 2.0 + Math.cos(t * 0.6) * 1.2)
      );

      if (this.toggles.headLook) {
        if (this.hasMappedBones) {
          this.applyHeadLook(this.camera.globalPosition);
        } else {
          this.applyFallbackLook(this.camera.globalPosition, dt);
        }
      }
      if (this.toggles.upperAim) {
        if (this.hasMappedBones) {
          this.applyUpperBodyAim(this.focusTarget.position);
        }
      }
      if (this.toggles.proceduralReach) {
        if (this.hasMappedBones) {
          this.applyReachPose(this.focusTarget.position, t);
        } else {
          this.applyFallbackBreath(t);
        }
      }

      if (this.hitImpulse > 0.001) {
        if (this.hasMappedBones) {
          this.applyHitReaction(this.hitImpulse);
        } else {
          this.applyFallbackHit(this.hitImpulse);
        }
        this.hitImpulse = Scalar.Lerp(this.hitImpulse, 0, Scalar.Clamp(dt * 4.5, 0, 1));
      }
    });
  }

  dispose(): void {
    window.removeEventListener("keydown", this.keyDownHandler);
    if (this.tickObserver) {
      this.scene.onBeforeRenderObservable.remove(this.tickObserver);
      this.tickObserver = null;
    }
    this.focusTarget.dispose();
    this.controlHint.remove();
  }

  private applyShowcaseMotion(dt: number, t: number): void {
    // 리깅/애니메이션이 없더라도 "움직임이 보이게" 기본 쇼케이스 모션을 항상 준다.
    this.showcaseYaw += dt * 0.5;
    const yaw = Quaternion.FromEulerAngles(0, this.showcaseYaw, 0);
    this.rootMesh.rotationQuaternion = yaw.multiply(this.baseRotationQ);
    this.rootMesh.position.y = this.baseY + Math.sin(t * 2.1) * 0.05;
  }

  private applyFallbackLook(target: Vector3, dt: number): void {
    const dir = target.subtract(this.rootMesh.getAbsolutePosition());
    const yaw = Math.atan2(dir.x, dir.z);
    const current = this.showcaseYaw;
    const next = Scalar.Lerp(current, yaw, Scalar.Clamp(dt * 2.5, 0, 1));
    this.showcaseYaw = next;
    const yawQ = Quaternion.FromEulerAngles(0, this.showcaseYaw, 0);
    this.rootMesh.rotationQuaternion = yawQ.multiply(this.baseRotationQ);
  }

  private applyFallbackBreath(t: number): void {
    this.rootMesh.position.y = this.baseY + Math.sin(t * 2.1) * 0.08;
  }

  private applyFallbackHit(impulse: number): void {
    const hitQ = Quaternion.FromEulerAngles(-0.08 * impulse, 0, 0);
    const yawQ = Quaternion.FromEulerAngles(0, this.showcaseYaw, 0);
    this.rootMesh.rotationQuaternion = yawQ.multiply(hitQ).multiply(this.baseRotationQ);
  }

  private applyHeadLook(target: Vector3): void {
    const head = this.rig.head;
    if (!head) return;

    const dir = target.subtract(this.rootMesh.getAbsolutePosition());
    const yaw = Math.atan2(dir.x, dir.z) * 0.28;
    const pitch = -Math.atan2(dir.y, Math.sqrt(dir.x * dir.x + dir.z * dir.z)) * 0.22;
    const current = head.getRotation(Space.LOCAL, this.rootMesh);
    const next = Vector3.Lerp(current, new Vector3(pitch, yaw, 0), 0.12);
    head.setRotation(next, Space.LOCAL, this.rootMesh);
  }

  private applyUpperBodyAim(target: Vector3): void {
    const chest = this.rig.chest ?? this.rig.spine;
    if (!chest) return;

    const dir = target.subtract(this.rootMesh.getAbsolutePosition());
    const yaw = Math.atan2(dir.x, dir.z) * 0.18;
    const pitch = -Math.atan2(dir.y, Math.sqrt(dir.x * dir.x + dir.z * dir.z)) * 0.1;
    const current = chest.getRotation(Space.LOCAL, this.rootMesh);
    chest.setRotation(
      Vector3.Lerp(current, new Vector3(pitch, yaw, current.z), 0.08),
      Space.LOCAL,
      this.rootMesh
    );
  }

  private applyReachPose(target: Vector3, t: number): void {
    const rightUpper = this.rig.rightUpperArm;
    const rightFore = this.rig.rightForeArm;
    const rightHand = this.rig.rightHand;
    if (!rightUpper || !rightFore || !rightHand) return;

    const dir = target.subtract(this.rootMesh.getAbsolutePosition());
    const yaw = Math.atan2(dir.x, dir.z);
    const lift = Scalar.Clamp(0.45 + dir.y * 0.06, 0.15, 1.1);

    rightUpper.setRotation(new Vector3(-lift, yaw * 0.25, 0.2), Space.LOCAL, this.rootMesh);
    rightFore.setRotation(
      new Vector3(-0.85 + Math.sin(t * 2.2) * 0.08, yaw * 0.08, 0),
      Space.LOCAL,
      this.rootMesh
    );
    rightHand.setRotation(
      new Vector3(0.2 + Math.sin(t * 3.4) * 0.1, 0, 0),
      Space.LOCAL,
      this.rootMesh
    );
  }

  private applyHitReaction(impulse: number): void {
    const spine = this.rig.spine ?? this.rig.chest;
    const head = this.rig.head;
    if (spine) {
      const rot = spine.getRotation(Space.LOCAL, this.rootMesh);
      spine.setRotation(
        Vector3.Lerp(rot, new Vector3(0.25 * impulse, 0, 0), 0.25),
        Space.LOCAL,
        this.rootMesh
      );
    }
    if (head) {
      const rot = head.getRotation(Space.LOCAL, this.rootMesh);
      head.setRotation(
        Vector3.Lerp(rot, new Vector3(-0.35 * impulse, 0, 0), 0.28),
        Space.LOCAL,
        this.rootMesh
      );
    }
  }
}

import {
  AbstractMesh,
  ArcRotateCamera,
  Color3,
  Color4,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  PointerEventTypes,
  Scene,
  ShadowGenerator,
  SpotLight,
  TransformNode,
  Vector3
} from "@babylonjs/core";
import {
  CELL_SIZE,
  GAME_DURATION_SEC,
  getRandomTetrominoType,
  getShapeWithRotation,
  GRID_HEIGHT,
  GRID_WIDTH,
  LINE_CLEAR_BONUS,
  TetrominoType,
  type RotationStep
} from "../game/tetrisTypes";
import { SoundManager } from "../audio/SoundManager";

const WALL_Z = 0;
const CAMERA_DISTANCE = 14;
const SHOOT_SPEED = 52;
const SPAWN_DISTANCE_FROM_CAMERA = 4.6;
const PLACED_BLOCK_Z = WALL_Z + CELL_SIZE * 0.5;
const PREVIEW_SCALE = 0.35;
const PREVIEW_POS = new Vector3(GRID_WIDTH * CELL_SIZE + 2.5, 4, 2);
const LINE_PARTICLE_DURATION = 0.68;
const LAUNCH_OFFSET_FACTOR = 0.36;
const IDLE_BLOCK_SCALE = 0.26;
const LAUNCH_IDLE_DOWN_OFFSET = 1.4;
const FLIGHT_SPIN_SPEED = new Vector3(Math.PI * 3.4, Math.PI * 5.2, Math.PI * 6.4);
const DROP_ANIMATION_SPEED = 10;
const DROP_BOUNCE_HEIGHT = 0.16;
const STAGE_DECISION_WINDOWS = [10, 9, 8, 7, 6, 5, 4, 3, 3, 3] as const;

const TETROMINO_COLORS: Record<TetrominoType, string> = {
  I: "#5ae6ff",
  J: "#3a7bff",
  L: "#ff9e2c",
  O: "#ffd84a",
  S: "#50db7f",
  T: "#b067ff",
  Z: "#ff5b6e"
};

interface ActiveBlock {
  root: TransformNode;
  cells: AbstractMesh[];
  type: TetrominoType;
  rotation: RotationStep;
}

interface PlacedCell {
  gx: number;
  gy: number;
  mesh: Mesh;
}

interface DropAnimation {
  cell: PlacedCell;
  fromY: number;
  toY: number;
  progress: number;
}

export class TetrisScene {
  private readonly scene: Scene;
  private readonly canvas: HTMLCanvasElement;
  private camera!: ArcRotateCamera;
  private shadowGenerator!: ShadowGenerator;
  private wallMesh: Mesh | null = null;

  private occupied: boolean[][] = [];
  private placedCells: PlacedCell[] = [];
  private dropAnimations: DropAnimation[] = [];
  private aimGridX = Math.floor(GRID_WIDTH / 2);
  private aimGridY = Math.floor(GRID_HEIGHT / 2);

  private activeBlock: ActiveBlock | null = null;
  private activeVelocity = new Vector3(0, 0, 0);
  private activeSpinVelocity = Vector3.Zero();
  private activeBlockSpawnTime = 0;

  private nextBlockType: TetrominoType = getRandomTetrominoType();
  private previewRoot: TransformNode | null = null;
  private layoutRoot: TransformNode | null = null;
  private cubeTemplate: Mesh | null = null;
  private blockMaterials: Map<TetrominoType, PBRMaterial> = new Map();
  private lineParticleMaterial: PBRMaterial | null = null;
  private lineFlashMaterial: PBRMaterial | null = null;

  private gameStartTime = 0;
  private gameOver = false;
  private score = 0;
  private currentStageIndex = 0;

  private onTimerUpdate: ((remainingSec: number) => void) | null = null;
  private onScoreUpdate: ((score: number) => void) | null = null;
  private onGameOver: ((finalScore: number) => void) | null = null;
  private onStageUpdate: ((stage: number, autoShootSec: number) => void) | null = null;
  private onPointAward: ((points: number) => void) | null = null;

  constructor(scene: Scene, canvas: HTMLCanvasElement) {
    this.scene = scene;
    this.canvas = canvas;
  }

  setUICallbacks(
    onTimer: (remainingSec: number) => void,
    onScore: (score: number) => void,
    onGameOver: (finalScore: number) => void,
    onStage: (stage: number, autoShootSec: number) => void,
    onPoint: (points: number) => void
  ): void {
    this.onTimerUpdate = onTimer;
    this.onScoreUpdate = onScore;
    this.onGameOver = onGameOver;
    this.onStageUpdate = onStage;
    this.onPointAward = onPoint;
  }

  async build(): Promise<void> {
    this.initGrid();
    this.currentStageIndex = 0;
    this.setupLights();
    this.createWall();
    this.createWallGridLines();
    this.createCubeTemplate();
    this.setupCamera();
    this.updatePreviewMesh();
    this.spawnBlock();
    this.gameStartTime = Date.now();
    this.onTimerUpdate?.(GAME_DURATION_SEC);
    this.onScoreUpdate?.(0);
    this.onStageUpdate?.(1, STAGE_DECISION_WINDOWS[0]);
    this.setupInput();
    this.scene.onBeforeRenderObservable.add(() => this.update());
  }

  private getCurrentStageIndex(): number {
    return this.currentStageIndex;
  }

  private getCurrentDecisionLimitSec(): number {
    return STAGE_DECISION_WINDOWS[this.getCurrentStageIndex()];
  }

  private initGrid(): void {
    this.occupied = Array.from({ length: GRID_HEIGHT }, () =>
      Array.from({ length: GRID_WIDTH }, () => false)
    );
    this.placedCells = [];
    this.dropAnimations = [];
  }

  private setupLights(): void {
    this.scene.clearColor = new Color4(0.08, 0.1, 0.14, 1);

    const hemis = new HemisphericLight("hemi", new Vector3(0, 1, 0.2), this.scene);
    hemis.intensity = 0.6;
    hemis.groundColor = new Color3(0.15, 0.18, 0.25);

    const spot = new SpotLight(
      "spot",
      new Vector3(GRID_WIDTH / 2, GRID_HEIGHT / 2, CAMERA_DISTANCE),
      new Vector3(0, 0, -1),
      Math.PI / 4,
      2,
      this.scene
    );
    spot.intensity = 1.8;
    this.shadowGenerator = new ShadowGenerator(1024, spot);
    this.shadowGenerator.useBlurExponentialShadowMap = true;
    this.shadowGenerator.blurKernel = 32;
  }

  private createWall(): void {
    const wall = MeshBuilder.CreatePlane(
      "wall",
      {
        width: GRID_WIDTH * CELL_SIZE,
        height: GRID_HEIGHT * CELL_SIZE
      },
      this.scene
    );
    wall.position = new Vector3(
      GRID_WIDTH * CELL_SIZE * 0.5,
      GRID_HEIGHT * CELL_SIZE * 0.5,
      WALL_Z - 0.05
    );
    wall.receiveShadows = true;
    const mat = new PBRMaterial("wallMat", this.scene);
    mat.albedoColor = new Color3(0.12, 0.14, 0.2);
    mat.roughness = 0.9;
    mat.metallic = 0.05;
    wall.material = mat;
    this.wallMesh = wall;
  }

  private createWallGridLines(): void {
    const lines: Vector3[][] = [];
    const gridZ = WALL_Z - 0.03;

    for (let x = 0; x <= GRID_WIDTH; x++) {
      lines.push([
        new Vector3(x * CELL_SIZE, 0, gridZ),
        new Vector3(x * CELL_SIZE, GRID_HEIGHT * CELL_SIZE, gridZ)
      ]);
    }
    for (let y = 0; y <= GRID_HEIGHT; y++) {
      lines.push([
        new Vector3(0, y * CELL_SIZE, gridZ),
        new Vector3(GRID_WIDTH * CELL_SIZE, y * CELL_SIZE, gridZ)
      ]);
    }

    const lineSystem = MeshBuilder.CreateLineSystem("gridLines", { lines }, this.scene);
    lineSystem.color = new Color3(0.25, 0.3, 0.4);
  }

  private createCubeTemplate(): void {
    const cube = MeshBuilder.CreateBox(
      "tetrominoCubeTemplate",
      {
        width: CELL_SIZE * 0.92,
        height: CELL_SIZE * 0.92,
        depth: CELL_SIZE * 0.92
      },
      this.scene
    );
    cube.setEnabled(false);
    this.cubeTemplate = cube;

    for (const [type, color] of Object.entries(TETROMINO_COLORS) as [TetrominoType, string][]) {
      const mat = new PBRMaterial(`tetromino_${type}`, this.scene);
      mat.albedoColor = Color3.FromHexString(color);
      mat.roughness = 0.35;
      mat.metallic = 0.15;
      this.blockMaterials.set(type, mat);
    }

    const particleMat = new PBRMaterial("lineParticleMat", this.scene);
    particleMat.albedoColor = new Color3(1, 0.85, 0.45);
    particleMat.emissiveColor = new Color3(1, 0.65, 0.2);
    particleMat.roughness = 0.2;
    particleMat.metallic = 0;
    particleMat.alpha = 0.95;
    this.lineParticleMaterial = particleMat;

    const flashMat = new PBRMaterial("lineFlashMat", this.scene);
    flashMat.albedoColor = new Color3(1, 0.9, 0.55);
    flashMat.emissiveColor = new Color3(1, 0.75, 0.35);
    flashMat.roughness = 0.15;
    flashMat.metallic = 0;
    flashMat.alpha = 0.85;
    this.lineFlashMaterial = flashMat;
  }

  private setupCamera(): void {
    const center = new Vector3(
      (GRID_WIDTH * CELL_SIZE) / 2,
      (GRID_HEIGHT * CELL_SIZE) / 2,
      WALL_Z
    );
    this.camera = new ArcRotateCamera(
      "camera",
      Math.PI / 2,
      Math.PI / 2.5,
      CAMERA_DISTANCE,
      center,
      this.scene
    );
    this.camera.attachControl(this.canvas, true);
    this.camera.wheelDeltaPercentage = 0.02;
    this.camera.lowerRadiusLimit = 8;
    this.camera.upperRadiusLimit = 25;
    this.camera.panningSensibility = 0;
  }

  private getShootDirection(): Vector3 {
    return this.camera.getForwardRay().direction.normalize();
  }

  private getCurrentShape(
    type: TetrominoType,
    rotation: RotationStep
  ): [number, number][] {
    return getShapeWithRotation(type, rotation);
  }

  private getShapeBounds(shape: [number, number][]): {
    minDx: number;
    maxDx: number;
    minDy: number;
    maxDy: number;
  } {
    return {
      minDx: Math.min(...shape.map(([dx]) => dx)),
      maxDx: Math.max(...shape.map(([dx]) => dx)),
      minDy: Math.min(...shape.map(([, dy]) => dy)),
      maxDy: Math.max(...shape.map(([, dy]) => dy))
    };
  }

  private getShapeCenterOffset(shape: [number, number][]): Vector3 {
    const { minDx, maxDx, minDy, maxDy } = this.getShapeBounds(shape);
    return new Vector3(
      ((minDx + maxDx) * CELL_SIZE) / 2,
      ((minDy + maxDy) * CELL_SIZE) / 2,
      0
    );
  }

  private createBlockRoot(
    type: TetrominoType,
    rotation: RotationStep,
    name: string,
    alpha = 1
  ): TransformNode {
    const root = new TransformNode(name, this.scene);
    const material = this.blockMaterials.get(type);
    const shape = this.getCurrentShape(type, rotation);
    const centerOffset = this.getShapeCenterOffset(shape);

    for (let i = 0; i < shape.length; i++) {
      const cube = this.cubeTemplate!.clone(`${name}_cell_${i}`)!;
      cube.parent = root;
      cube.setEnabled(true);
      cube.position.copyFrom(this.localCellPosition(shape[i], centerOffset));
      cube.material = material ?? null;
      cube.visibility = alpha;
      cube.receiveShadows = true;
      this.shadowGenerator.addShadowCaster(cube, true);
    }

    return root;
  }

  private localCellPosition([dx, dy]: [number, number], centerOffset: Vector3): Vector3 {
    return new Vector3(dx * CELL_SIZE - centerOffset.x, dy * CELL_SIZE - centerOffset.y, 0);
  }

  private updatePreviewMesh(): void {
    this.previewRoot?.dispose();
    this.previewRoot = this.createBlockRoot(
      this.nextBlockType,
      0,
      `preview_${this.nextBlockType}`,
      0.9
    );
    this.previewRoot.position.copyFrom(PREVIEW_POS);
    this.previewRoot.scaling.set(PREVIEW_SCALE, PREVIEW_SCALE, PREVIEW_SCALE);
  }

  private getLaunchOriginPosition(): Vector3 {
    const ray = this.camera.getForwardRay();
    const base = ray.origin.add(ray.direction.scale(SPAWN_DISTANCE_FROM_CAMERA));
    if (!this.activeBlock) {
      return new Vector3(
        this.camera.target.x,
        this.camera.target.y - LAUNCH_IDLE_DOWN_OFFSET,
        base.z
      );
    }

    const layoutPos = this.getLayoutWorldPosition();
    const offsetX = (layoutPos.x - this.camera.target.x) * LAUNCH_OFFSET_FACTOR;
    const offsetY =
      (layoutPos.y - this.camera.target.y) * LAUNCH_OFFSET_FACTOR - LAUNCH_IDLE_DOWN_OFFSET;
    const right = this.camera.getDirection(Vector3.Right());
    const up = this.camera.getDirection(Vector3.Up());

    return base.add(right.scale(offsetX)).add(up.scale(offsetY));
  }

  private getLayoutWorldPosition(): Vector3 {
    if (!this.activeBlock) {
      return this.gridToWorld(Math.floor(GRID_WIDTH / 2), Math.floor(GRID_HEIGHT / 2));
    }
    const shape = this.getCurrentShape(this.activeBlock.type, this.activeBlock.rotation);
    const anchorWorld = this.gridToWorld(this.aimGridX, this.aimGridY);
    const centerOffset = this.getShapeCenterOffset(shape);
    return new Vector3(anchorWorld.x + centerOffset.x, anchorWorld.y + centerOffset.y, PLACED_BLOCK_Z);
  }

  private syncActiveBlockVisualState(): void {
    if (!this.activeBlock) return;
    const scale =
      this.activeVelocity.lengthSquared() < 0.01 ? IDLE_BLOCK_SCALE : 1;
    this.activeBlock.root.scaling.set(scale, scale, scale);
    if (this.activeVelocity.lengthSquared() < 0.01) {
      this.activeBlock.root.rotation.set(0, 0, 0);
    }
  }

  private updateLayoutGhost(): void {
    this.layoutRoot?.dispose();
    this.layoutRoot = null;
    if (!this.activeBlock) return;

    this.layoutRoot = this.createBlockRoot(
      this.activeBlock.type,
      this.activeBlock.rotation,
      `layout_${this.activeBlock.type}_${Date.now()}`,
      0.62
    );
    this.layoutRoot.position.copyFrom(this.getLayoutWorldPosition());
    this.layoutRoot.scaling.set(1.04, 1.04, 1.04);
  }

  private spawnBlock(): void {
    if (this.activeBlock) return;

    const type = this.nextBlockType;
    this.nextBlockType = getRandomTetrominoType();
    this.updatePreviewMesh();

    const rotation: RotationStep = 0;
    const root = this.createBlockRoot(type, rotation, `active_${type}_${Date.now()}`);
    const cells = root.getChildMeshes(false);
    this.activeBlock = { root, cells, type, rotation };
    this.activeVelocity.set(0, 0, 0);
    this.activeSpinVelocity.set(0, 0, 0);
    this.activeBlockSpawnTime = performance.now();

    const shape = this.getCurrentShape(type, rotation);
    const { minDx, maxDx, minDy, maxDy } = this.getShapeBounds(shape);
    const width = maxDx - minDx + 1;
    const height = maxDy - minDy + 1;
    this.aimGridX = Math.floor((GRID_WIDTH - width) / 2) - minDx;
    this.aimGridY = Math.floor((GRID_HEIGHT - height) / 2) - minDy;
    this.clampAimToGrid();
    root.position.copyFrom(this.getLaunchOriginPosition());
    this.syncActiveBlockVisualState();
    this.updateLayoutGhost();
    SoundManager.playSpawn();
  }

  private rebuildActiveBlock(rotation: RotationStep): void {
    if (!this.activeBlock) return;

    const { type, root } = this.activeBlock;
    const name = root.name;
    const position = root.position.clone();
    root.dispose();

    const nextRoot = this.createBlockRoot(type, rotation, name);
    nextRoot.position.copyFrom(position);
    this.activeBlock = {
      root: nextRoot,
      cells: nextRoot.getChildMeshes(false),
      type,
      rotation
    };
    this.syncActiveBlockVisualState();
    this.updateLayoutGhost();
  }

  private setupInput(): void {
    this.canvas.addEventListener("click", () => SoundManager.resumeAudioContext(), { once: true });
    this.scene.onPointerObservable.add((pointerInfo) => {
      if (pointerInfo.type !== PointerEventTypes.POINTERDOWN || this.gameOver || !this.activeBlock) {
        return;
      }

      const pick = this.scene.pick(
        this.scene.pointerX,
        this.scene.pointerY,
        (mesh) => mesh === this.wallMesh
      );

      if (!pick?.hit || !pick.pickedPoint) return;

      const shape = this.getCurrentShape(this.activeBlock.type, this.activeBlock.rotation);
      const { minDx, minDy } = this.getShapeBounds(shape);
      const gx = Math.round((pick.pickedPoint.x - CELL_SIZE * 0.5) / CELL_SIZE);
      const gy = Math.round((pick.pickedPoint.y - CELL_SIZE * 0.5) / CELL_SIZE);
      const requestedAimX = gx - minDx;
      const requestedAimY = gy - minDy;
      const resolvedAim = this.resolveMisfireAnchor(requestedAimX, requestedAimY, shape);
      if (!resolvedAim) {
        SoundManager.playBlocked();
        return;
      }

      if (this.activeVelocity.lengthSquared() < 0.01) {
        this.trySetActivePose(resolvedAim.x, resolvedAim.y, this.activeBlock.rotation);
        if (resolvedAim.x !== requestedAimX || resolvedAim.y !== requestedAimY) {
          SoundManager.playBlocked();
        } else {
          SoundManager.playMove();
        }
      }
    });

    this.scene.onKeyboardObservable.add((ev) => {
      if (ev.type !== 1 || this.gameOver) return;

      void SoundManager.resumeAudioContext();

      if (ev.event.code === "Space") {
        ev.event.preventDefault();
        this.shootActiveBlock();
        return;
      }

      if (!this.activeBlock || this.activeVelocity.lengthSquared() > 0.01) return;

      switch (ev.event.code) {
        case "ArrowLeft":
        case "KeyA":
          ev.event.preventDefault();
          this.moveAim(-1, 0);
          break;
        case "ArrowRight":
        case "KeyD":
          ev.event.preventDefault();
          this.moveAim(1, 0);
          break;
        case "ArrowUp":
        case "KeyW":
          ev.event.preventDefault();
          this.moveAim(0, 1);
          break;
        case "ArrowDown":
        case "KeyS":
          ev.event.preventDefault();
          this.moveAim(0, -1);
          break;
        case "KeyQ":
        case "KeyZ":
          ev.event.preventDefault();
          this.rotateAim(-1);
          break;
        case "KeyE":
        case "KeyX":
          ev.event.preventDefault();
          this.rotateAim(1);
          break;
      }
    });
  }

  private rotateActiveBlock(direction: -1 | 1): void {
    if (!this.activeBlock) return;
    const nextRotation = ((this.activeBlock.rotation + direction + 4) % 4) as RotationStep;
    if (this.trySetActivePose(this.aimGridX, this.aimGridY, nextRotation)) {
      SoundManager.playRotate();
    } else {
      SoundManager.playBlocked();
    }
  }

  moveAim(dx: number, dy: number): void {
    if (!this.activeBlock || this.gameOver || this.activeVelocity.lengthSquared() > 0.01) return;
    if (this.trySetActivePose(this.aimGridX + dx, this.aimGridY + dy)) {
      SoundManager.playMove();
    } else {
      SoundManager.playBlocked();
    }
  }

  rotateAim(direction: -1 | 1): void {
    if (!this.activeBlock || this.gameOver || this.activeVelocity.lengthSquared() > 0.01) return;
    this.rotateActiveBlock(direction);
  }

  shootActiveBlock(): void {
    if (!this.activeBlock || this.gameOver || this.activeVelocity.lengthSquared() >= 0.01) return;
    const direction = this.getLayoutWorldPosition()
      .subtract(this.activeBlock.root.position)
      .normalize();
    this.activeVelocity.copyFrom(direction.scale(SHOOT_SPEED));
    this.activeSpinVelocity.copyFrom(FLIGHT_SPIN_SPEED);
    this.syncActiveBlockVisualState();
    SoundManager.playShoot();
  }

  private clampAimToGrid(): void {
    if (!this.activeBlock) return;
    const shape = this.getCurrentShape(this.activeBlock.type, this.activeBlock.rotation);
    const { minDx, maxDx, minDy, maxDy } = this.getShapeBounds(shape);

    this.aimGridX = Math.max(-minDx, Math.min(this.aimGridX, GRID_WIDTH - 1 - maxDx));
    this.aimGridY = Math.max(-minDy, Math.min(this.aimGridY, GRID_HEIGHT - 1 - maxDy));
  }

  private canPlaceAnchor(anchorX: number, anchorY: number, rotation: RotationStep): boolean {
    if (!this.activeBlock) return false;
    const shape = this.getCurrentShape(this.activeBlock.type, rotation);
    return this.isAnchorAvailable(anchorX, anchorY, shape);
  }

  private trySetActivePose(
    anchorX: number,
    anchorY: number,
    rotation: RotationStep = this.activeBlock?.rotation ?? 0
  ): boolean {
    if (!this.activeBlock) return false;
    if (!this.canPlaceAnchor(anchorX, anchorY, rotation)) {
      return false;
    }

    if (rotation !== this.activeBlock.rotation) {
      this.rebuildActiveBlock(rotation);
    }

    this.aimGridX = anchorX;
    this.aimGridY = anchorY;
    if (this.activeVelocity.lengthSquared() < 0.01) {
      this.activeBlock.root.position.copyFrom(this.getLaunchOriginPosition());
    }
    this.updateLayoutGhost();
    return true;
  }

  private isAnchorInBounds(
    anchorX: number,
    anchorY: number,
    shape: [number, number][]
  ): boolean {
    return shape.every(
      ([dx, dy]) =>
        anchorX + dx >= 0 &&
        anchorX + dx < GRID_WIDTH &&
        anchorY + dy >= 0 &&
        anchorY + dy < GRID_HEIGHT
    );
  }

  private isAnchorAvailable(
    anchorX: number,
    anchorY: number,
    shape: [number, number][]
  ): boolean {
    if (!this.isAnchorInBounds(anchorX, anchorY, shape)) {
      return false;
    }

    return shape.every(([dx, dy]) => !this.occupied[anchorY + dy][anchorX + dx]);
  }

  private resolveMisfireAnchor(
    requestedX: number,
    requestedY: number,
    shape: [number, number][]
  ): { x: number; y: number } | null {
    if (this.isAnchorAvailable(requestedX, requestedY, shape)) {
      return { x: requestedX, y: requestedY };
    }

    let best: { x: number; y: number } | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (let anchorY = -4; anchorY < GRID_HEIGHT; anchorY++) {
      for (let anchorX = -4; anchorX < GRID_WIDTH; anchorX++) {
        if (!this.isAnchorAvailable(anchorX, anchorY, shape)) continue;
        const distance = Math.abs(anchorX - requestedX) + Math.abs(anchorY - requestedY);
        if (distance < bestDistance) {
          best = { x: anchorX, y: anchorY };
          bestDistance = distance;
        }
      }
    }

    return best;
  }

  private update(): void {
    if (this.gameOver) return;

    const now = Date.now();
    const elapsed = (now - this.gameStartTime) / 1000;
    const remaining = Math.max(0, Math.ceil(GAME_DURATION_SEC - elapsed));
    this.onTimerUpdate?.(remaining);
    this.onStageUpdate?.(this.getCurrentStageIndex() + 1, this.getCurrentDecisionLimitSec());

    if (remaining <= 0) {
      this.gameOver = true;
      SoundManager.playGameOver();
      this.onGameOver?.(this.score);
      return;
    }

    const dt = this.scene.getEngine().getDeltaTime() / 1000;
    this.updateDropAnimations(dt);
    if (!this.activeBlock) return;

    if (this.activeVelocity.lengthSquared() > 0.01) {
      this.activeBlock.root.position.addInPlace(this.activeVelocity.scale(dt));
      this.activeBlock.root.rotation.x += this.activeSpinVelocity.x * dt;
      this.activeBlock.root.rotation.y += this.activeSpinVelocity.y * dt;
      this.activeBlock.root.rotation.z += this.activeSpinVelocity.z * dt;
      this.checkCollisionAndSnap();
      return;
    }

    const decisionElapsedSec = (performance.now() - this.activeBlockSpawnTime) / 1000;
    if (decisionElapsedSec >= this.getCurrentDecisionLimitSec()) {
      this.shootActiveBlock();
      return;
    }

    this.activeBlock.root.position.copyFrom(this.getLaunchOriginPosition());
  }

  private updateDropAnimations(dt: number): void {
    if (this.dropAnimations.length === 0) return;

    const remaining: DropAnimation[] = [];
    for (const animation of this.dropAnimations) {
      animation.progress = Math.min(1, animation.progress + dt * DROP_ANIMATION_SPEED);
      const eased = 1 - Math.pow(1 - animation.progress, 3);
      const worldX = animation.cell.gx * CELL_SIZE + CELL_SIZE * 0.5;
      const interpolatedY =
        animation.fromY + (animation.toY - animation.fromY) * eased;
      const bounce =
        animation.progress < 1
          ? Math.sin(animation.progress * Math.PI) * DROP_BOUNCE_HEIGHT
          : 0;

      animation.cell.mesh.position.set(
        worldX,
        interpolatedY + bounce,
        PLACED_BLOCK_Z
      );

      if (animation.progress < 1) {
        remaining.push(animation);
        continue;
      }

      animation.cell.mesh.position.copyFrom(
        this.gridToWorld(animation.cell.gx, animation.cell.gy)
      );
    }

    this.dropAnimations = remaining;
  }

  private checkCollisionAndSnap(): void {
    if (!this.activeBlock) return;

    const minZ = this.activeBlock.cells.reduce(
      (value, cell) => Math.min(value, cell.getAbsolutePosition().z - CELL_SIZE * 0.46),
      Number.POSITIVE_INFINITY
    );

    if (minZ <= WALL_Z + 0.08) {
      this.snapToGrid();
      return;
    }

    for (const placed of this.placedCells) {
      if (this.activeBlock.cells.some((activeCell) => activeCell.intersectsMesh(placed.mesh, false))) {
        this.snapToGrid();
        return;
      }
    }
  }

  private snapToGrid(): void {
    if (!this.activeBlock) return;

    const { type, rotation } = this.activeBlock;
    const shape = this.getCurrentShape(type, rotation);
    const anchor = this.resolveMisfireAnchor(this.aimGridX, this.aimGridY, shape);
    if (!anchor) {
      SoundManager.playBlocked();
      this.endActiveBlock();
      this.gameOver = true;
      this.onGameOver?.(this.score);
      return;
    }
    const cells = shape.map(([dx, dy]) => [anchor.x + dx, anchor.y + dy] as [number, number]);

    for (const [gx, gy] of cells) {
      const cube = this.cubeTemplate!.clone(`placed_${type}_${gx}_${gy}_${Date.now()}`)!;
      cube.setEnabled(true);
      cube.position.copyFrom(this.gridToWorld(gx, gy));
      cube.material = this.blockMaterials.get(type) ?? null;
      cube.receiveShadows = true;
      this.shadowGenerator.addShadowCaster(cube, true);
      this.placedCells.push({ gx, gy, mesh: cube });
      this.occupied[gy][gx] = true;
    }

    this.score += cells.length;
    this.onScoreUpdate?.(this.score);
    SoundManager.playPlace();

    const clearedLines = this.clearFullLines();
    if (clearedLines > 0) {
      this.score += clearedLines * LINE_CLEAR_BONUS;
      this.onScoreUpdate?.(this.score);
      this.onPointAward?.(clearedLines);
      SoundManager.playLineClear();
    }

    this.endActiveBlock();

    this.spawnBlock();
  }

  private gridToWorld(gx: number, gy: number): Vector3 {
    return new Vector3(
      gx * CELL_SIZE + CELL_SIZE * 0.5,
      gy * CELL_SIZE + CELL_SIZE * 0.5,
      PLACED_BLOCK_Z
    );
  }

  private clearFullLines(): number {
    const fullRows: number[] = [];
    for (let gy = 0; gy < GRID_HEIGHT; gy++) {
      let filled = true;
      for (let gx = 0; gx < GRID_WIDTH; gx++) {
        if (!this.occupied[gy][gx]) {
          filled = false;
          break;
        }
      }
      if (filled) {
        fullRows.push(gy);
      }
    }

    if (fullRows.length === 0) {
      return 0;
    }

    this.emitLineClearParticles(fullRows);

    const cleared = new Set(fullRows);
    const survivors: PlacedCell[] = [];

    for (const placed of this.placedCells) {
      if (cleared.has(placed.gy)) {
        placed.mesh.dispose();
        continue;
      }
      survivors.push(placed);
    }

    for (let gy = 0; gy < GRID_HEIGHT; gy++) {
      for (let gx = 0; gx < GRID_WIDTH; gx++) {
        this.occupied[gy][gx] = false;
      }
    }

    for (const placed of survivors) {
      const drop = fullRows.filter((row) => row < placed.gy).length;
      if (drop > 0) {
        const fromY = placed.mesh.position.y;
        placed.gy -= drop;
        const toY = this.gridToWorld(placed.gx, placed.gy).y;
        this.dropAnimations.push({
          cell: placed,
          fromY,
          toY,
          progress: 0
        });
      }
      this.occupied[placed.gy][placed.gx] = true;
    }

    if (this.dropAnimations.length > 0) {
      SoundManager.playDrop();
    }

    this.placedCells = survivors;
    return fullRows.length;
  }

  private emitLineClearParticles(rows: number[]): void {
    const durationMs = LINE_PARTICLE_DURATION * 1000;
    const start = performance.now();
    const particles: {
      mesh: Mesh;
      velocity: Vector3;
      spin: Vector3;
      baseScale: number;
    }[] = [];
    const flashes: Mesh[] = [];

    for (const row of rows) {
      const flash = MeshBuilder.CreateBox(
        `lineFlash_${row}_${Date.now()}`,
        {
          width: GRID_WIDTH * CELL_SIZE * 1.04,
          height: CELL_SIZE * 0.92,
          depth: CELL_SIZE * 0.2
        },
        this.scene
      );
      flash.position.set(
        GRID_WIDTH * CELL_SIZE * 0.5,
        row * CELL_SIZE + CELL_SIZE * 0.5,
        PLACED_BLOCK_Z + 0.12
      );
      flash.material = this.lineFlashMaterial;
      flash.receiveShadows = false;
      flashes.push(flash);

      for (let i = 0; i < GRID_WIDTH * 7; i++) {
        const mesh = MeshBuilder.CreateBox(
          `lineParticle_${row}_${i}_${Date.now()}`,
          { size: CELL_SIZE * (0.1 + Math.random() * 0.26) },
          this.scene
        );
        mesh.position.set(
          Math.random() * GRID_WIDTH * CELL_SIZE,
          row * CELL_SIZE + CELL_SIZE * 0.5 + (Math.random() - 0.5) * 0.2,
          PLACED_BLOCK_Z + (Math.random() - 0.5) * 0.25
        );
        mesh.material = this.lineParticleMaterial;
        mesh.receiveShadows = false;
        this.shadowGenerator.addShadowCaster(mesh, true);

        particles.push({
          mesh,
          velocity: new Vector3(
            (Math.random() - 0.5) * 12,
            (Math.random() - 0.5) * 5,
            4.5 + Math.random() * 6
          ),
          spin: new Vector3(
            (Math.random() - 0.5) * 0.55,
            (Math.random() - 0.5) * 0.55,
            (Math.random() - 0.5) * 0.55
          ),
          baseScale: mesh.scaling.x
        });
      }
    }

    const observer = this.scene.onBeforeRenderObservable.add(() => {
      const now = performance.now();
      const elapsedMs = now - start;
      const t = Math.min(elapsedMs / durationMs, 1);
      const dt = this.scene.getEngine().getDeltaTime() / 1000;

      for (const flash of flashes) {
        const stretch = 1 + t * 0.35;
        flash.scaling.set(stretch, 1 - t * 0.45, 1 - t * 0.5);
        flash.visibility = 1 - t;
      }

      for (const particle of particles) {
        particle.mesh.position.addInPlace(particle.velocity.scale(dt));
        particle.velocity.z -= 10 * dt;
        particle.mesh.rotation.x += particle.spin.x;
        particle.mesh.rotation.y += particle.spin.y;
        particle.mesh.rotation.z += particle.spin.z;
        const scale = particle.baseScale * (1 - t * 0.82);
        particle.mesh.scaling.set(scale, scale, scale);
        particle.mesh.visibility = 1 - t;
      }

      if (t < 1) return;

      this.scene.onBeforeRenderObservable.remove(observer);
      for (const flash of flashes) {
        flash.dispose();
      }
      for (const particle of particles) {
        particle.mesh.dispose();
      }
    });
  }

  private endActiveBlock(): void {
    if (!this.activeBlock) return;
    this.activeBlock.root.dispose();
    this.activeBlock = null;
    this.activeVelocity.set(0, 0, 0);
    this.activeSpinVelocity.set(0, 0, 0);
    this.activeBlockSpawnTime = 0;
    this.layoutRoot?.dispose();
    this.layoutRoot = null;
  }

  restart(): void {
    this.endActiveBlock();
    for (const placed of this.placedCells) {
      placed.mesh.dispose();
    }
    this.initGrid();

    this.score = 0;
    this.gameOver = false;
    this.gameStartTime = Date.now();
    this.currentStageIndex = Math.min(
      this.currentStageIndex + 1,
      STAGE_DECISION_WINDOWS.length - 1
    );
    this.nextBlockType = getRandomTetrominoType();
    this.updatePreviewMesh();
    this.spawnBlock();
    SoundManager.playRestart();

    this.onTimerUpdate?.(GAME_DURATION_SEC);
    this.onScoreUpdate?.(0);
    this.onStageUpdate?.(
      this.getCurrentStageIndex() + 1,
      STAGE_DECISION_WINDOWS[this.getCurrentStageIndex()]
    );
  }

  dispose(): void {
    this.camera?.detachControl();
    this.endActiveBlock();
    this.previewRoot?.dispose();
    this.previewRoot = null;
    this.layoutRoot?.dispose();
    this.layoutRoot = null;
    for (const placed of this.placedCells) {
      placed.mesh.dispose();
    }
    this.placedCells = [];
    this.occupied = [];
    this.dropAnimations = [];
    for (const material of this.blockMaterials.values()) {
      material.dispose();
    }
    this.blockMaterials.clear();
    this.lineParticleMaterial?.dispose();
    this.lineParticleMaterial = null;
    this.lineFlashMaterial?.dispose();
    this.lineFlashMaterial = null;
    this.cubeTemplate?.dispose();
    this.cubeTemplate = null;
  }
}

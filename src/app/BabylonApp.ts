import { Scene } from "@babylonjs/core";
import { CanvasRef, EngineManager } from "../core/EngineManager";
import { SceneManager } from "../core/SceneManager";

export interface BabylonAppOptions {
  canvas?: CanvasRef;
  autoStart?: boolean;
}

export class BabylonApp {
  private readonly engineManager: EngineManager;
  private readonly sceneManager: SceneManager;
  private scene: Scene | null = null;

  constructor(options: BabylonAppOptions = {}) {
    const canvas = options.canvas ?? "renderCanvas";
    this.engineManager = new EngineManager(canvas);
    this.sceneManager = new SceneManager(this.engineManager);
  }

  async mount(autoStart = true): Promise<void> {
    if (this.scene) return;
    this.scene = await this.sceneManager.initialize();
    if (autoStart) {
      this.start();
    }
  }

  start(): void {
    if (!this.scene) {
      throw new Error("Cannot start before mount().");
    }
    this.engineManager.start(this.scene);
  }

  stop(): void {
    this.engineManager.stop();
  }

  unmount(): void {
    this.stop();
    this.sceneManager.dispose();
    this.engineManager.dispose();
    this.scene = null;
  }
}

export async function mountBabylonApp(options: BabylonAppOptions = {}): Promise<BabylonApp> {
  const app = new BabylonApp(options);
  await app.mount(options.autoStart ?? true);
  return app;
}

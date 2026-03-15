import { Engine, Scene } from "@babylonjs/core";

export type CanvasRef = string | HTMLCanvasElement;

export interface EngineManagerOptions {
  antialias?: boolean;
  adaptToDeviceRatio?: boolean;
}

export class EngineManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly engine: Engine;
  private readonly resizeHandler: () => void;
  private running = false;
  private activeScene: Scene | null = null;
  private readonly renderLoop = () => {
    this.activeScene?.render();
  };

  constructor(canvasRef: CanvasRef, options: EngineManagerOptions = {}) {
    const canvas = this.resolveCanvas(canvasRef);

    this.canvas = canvas;
    this.engine = new Engine(this.canvas, true, {
      adaptToDeviceRatio: options.adaptToDeviceRatio ?? true,
      antialias: options.antialias ?? true
    });

    this.resizeHandler = () => this.engine.resize();
    window.addEventListener("resize", this.resizeHandler);
  }

  createScene(): Scene {
    return new Scene(this.engine);
  }

  start(scene: Scene): void {
    this.activeScene = scene;
    if (this.running) return;
    this.running = true;
    this.engine.runRenderLoop(this.renderLoop);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.engine.stopRenderLoop(this.renderLoop);
    this.activeScene = null;
  }

  dispose(): void {
    this.stop();
    window.removeEventListener("resize", this.resizeHandler);
    this.engine.dispose();
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  getEngine(): Engine {
    return this.engine;
  }

  private resolveCanvas(canvasRef: CanvasRef): HTMLCanvasElement {
    const candidate =
      typeof canvasRef === "string" ? document.getElementById(canvasRef) : canvasRef;
    if (!(candidate instanceof HTMLCanvasElement)) {
      throw new Error(
        typeof canvasRef === "string"
          ? `Canvas '${canvasRef}' not found.`
          : "Invalid canvas element."
      );
    }
    return candidate;
  }
}

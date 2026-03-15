import { Scene } from "@babylonjs/core";
import { EngineManager } from "./EngineManager";
import { TetrisScene } from "../scenes/TetrisScene";
import { SoundManager } from "../audio/SoundManager";
import { PointSyncService } from "../services/PointSyncService";

export class SceneManager {
  private readonly engineManager: EngineManager;
  private scene: Scene | null = null;
  private tetrisScene: TetrisScene | null = null;
  private readonly cleanupFns: Array<() => void> = [];

  constructor(engineManager: EngineManager) {
    this.engineManager = engineManager;
  }

  async initialize(): Promise<Scene> {
    const scene = this.engineManager.createScene();
    const canvas = this.engineManager.getCanvas();
    this.tetrisScene = new TetrisScene(scene, canvas);

    const timerEl = document.getElementById("tetrisTimer");
    const scoreEl = document.getElementById("tetrisScore");
    const pointEl = document.getElementById("tetrisPoint");
    const stageEl = document.getElementById("tetrisStage");
    const shotTimerEl = document.getElementById("tetrisShotTimer");
    const gameOverEl = document.getElementById("tetrisGameOver");
    const finalScoreEl = document.getElementById("tetrisFinalScore");
    const restartBtn = document.getElementById("tetrisRestartBtn");
    const touchControlsEl = document.getElementById("tetrisTouchControls");
    const recordBtn = document.getElementById("tetrisRecordBtn") as HTMLButtonElement | null;
    let stopRecordingOnGameOver = () => {};

    if (gameOverEl) gameOverEl.hidden = true;
    if (pointEl) pointEl.textContent = `Point ${PointSyncService.getLocalPoints()}`;

    this.tetrisScene.setUICallbacks(
      (remainingSec) => {
        if (timerEl) {
          const m = Math.floor(remainingSec / 60);
          const s = remainingSec % 60;
          timerEl.textContent = `${m}:${s.toString().padStart(2, "0")}`;
        }
      },
      (score) => {
        if (scoreEl) scoreEl.textContent = `${score} 칸`;
      },
      (finalScore) => {
        if (finalScoreEl) finalScoreEl.textContent = `${finalScore} 칸`;
        if (gameOverEl) gameOverEl.hidden = false;
        stopRecordingOnGameOver();
      },
      (stage, autoShootSec) => {
        if (stageEl) stageEl.textContent = `Stage ${stage}`;
        if (shotTimerEl) shotTimerEl.textContent = `Auto ${autoShootSec}s`;
      },
      (points) => {
        void PointSyncService.awardLinePoints(points).then((total) => {
          if (pointEl) pointEl.textContent = `Point ${total}`;
        });
      }
    );

    if (restartBtn && gameOverEl) {
      const onRestart = () => {
        this.tetrisScene?.restart();
        gameOverEl.hidden = true;
        if (pointEl) pointEl.textContent = `Point ${PointSyncService.getLocalPoints()}`;
      };
      restartBtn.addEventListener("click", onRestart);
      this.cleanupFns.push(() => restartBtn.removeEventListener("click", onRestart));
    }

    if (touchControlsEl) {
      const isTouchDevice = window.matchMedia("(pointer: coarse)").matches || window.innerWidth <= 900;
      touchControlsEl.hidden = !isTouchDevice;

      const touchButtons = Array.from(
        touchControlsEl.querySelectorAll<HTMLButtonElement>("[data-action]")
      );

      for (const button of touchButtons) {
        const onPress = (event: Event) => {
          event.preventDefault();
          switch (button.dataset.action) {
            case "move-left":
              this.tetrisScene?.moveAim(-1, 0);
              break;
            case "move-right":
              this.tetrisScene?.moveAim(1, 0);
              break;
            case "move-up":
              this.tetrisScene?.moveAim(0, 1);
              break;
            case "move-down":
              this.tetrisScene?.moveAim(0, -1);
              break;
            case "rotate-left":
              this.tetrisScene?.rotateAim(-1);
              break;
            case "rotate-right":
              this.tetrisScene?.rotateAim(1);
              break;
            case "shoot":
              this.tetrisScene?.shootActiveBlock();
              break;
          }
        };

        button.addEventListener("pointerdown", onPress);
        this.cleanupFns.push(() => button.removeEventListener("pointerdown", onPress));
      }
    }

    if (recordBtn && typeof MediaRecorder !== "undefined") {
      let recorder: MediaRecorder | null = null;
      let chunks: Blob[] = [];
      let stream: MediaStream | null = null;
      let compositeCanvas: HTMLCanvasElement | null = null;
      let compositeCtx: CanvasRenderingContext2D | null = null;
      let compositeFrame = 0;

      const stopRecording = () => {
        if (!recorder && !stream && !compositeFrame) {
          recordBtn.dataset.recording = "false";
          recordBtn.textContent = "REC";
          return;
        }
        recorder?.stop();
        recorder = null;
        if (stream) {
          stream.getTracks().forEach((track) => track.stop());
          stream = null;
        }
        if (compositeFrame) {
          window.cancelAnimationFrame(compositeFrame);
          compositeFrame = 0;
        }
        compositeCanvas = null;
        compositeCtx = null;
        recordBtn.dataset.recording = "false";
        recordBtn.textContent = "REC";
      };
      stopRecordingOnGameOver = stopRecording;

      const drawRecordingFrame = () => {
        if (!compositeCanvas || !compositeCtx) return;
        const width = canvas.width;
        const height = canvas.height;
        if (compositeCanvas.width !== width || compositeCanvas.height !== height) {
          compositeCanvas.width = width;
          compositeCanvas.height = height;
        }

        compositeCtx.clearRect(0, 0, width, height);
        compositeCtx.drawImage(canvas, 0, 0, width, height);

        const pad = Math.max(18, width * 0.022);
        const boxHeight = Math.max(52, height * 0.08);
        compositeCtx.fillStyle = "rgba(8, 12, 18, 0.58)";
        compositeCtx.fillRect(pad, pad, Math.min(width * 0.58, 520), boxHeight);

        compositeCtx.font = `700 ${Math.max(20, width * 0.022)}px "Segoe UI", sans-serif`;
        compositeCtx.textBaseline = "top";

        const timerText = timerEl?.textContent ?? "3:00";
        const scoreText = scoreEl?.textContent ?? "0 칸";
        const stageText = stageEl?.textContent ?? "Stage 1";
        const shotText = shotTimerEl?.textContent ?? "Auto 10s";

        compositeCtx.fillStyle = "#93c5fd";
        compositeCtx.fillText(timerText, pad + 18, pad + 12);
        compositeCtx.fillStyle = "#86efac";
        compositeCtx.fillText(scoreText, pad + 130, pad + 12);
        compositeCtx.fillStyle = "#f9a8d4";
        compositeCtx.fillText(stageText, pad + 260, pad + 12);
        compositeCtx.fillStyle = "#fca5a5";
        compositeCtx.fillText(shotText, pad + 390, pad + 12);

        if (gameOverEl && !gameOverEl.hidden) {
          compositeCtx.fillStyle = "rgba(0, 0, 0, 0.7)";
          compositeCtx.fillRect(0, 0, width, height);
          compositeCtx.fillStyle = "#ffffff";
          compositeCtx.font = `700 ${Math.max(28, width * 0.036)}px "Segoe UI", sans-serif`;
          compositeCtx.textAlign = "center";
          compositeCtx.fillText("시간 종료!", width / 2, height * 0.44);
          compositeCtx.fillStyle = "#86efac";
          compositeCtx.fillText(finalScoreEl?.textContent ?? "0 칸", width / 2, height * 0.52);
          compositeCtx.textAlign = "left";
        }

        compositeFrame = window.requestAnimationFrame(drawRecordingFrame);
      };

      const onRecord = () => {
        if (recorder && recorder.state !== "inactive") {
          stopRecording();
          return;
        }

        chunks = [];
        compositeCanvas = document.createElement("canvas");
        compositeCtx = compositeCanvas.getContext("2d");
        drawRecordingFrame();
        const canvasStream = compositeCanvas.captureStream(60);
        const audioStream = SoundManager.getRecordingStream();
        stream = new MediaStream();
        canvasStream.getVideoTracks().forEach((track) => stream!.addTrack(track));
        audioStream?.getAudioTracks().forEach((track) => stream!.addTrack(track));
        recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunks.push(event.data);
        };
        recorder.onstop = () => {
          if (chunks.length === 0) return;
          const blob = new Blob(chunks, { type: "video/webm" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `tetris-play-${new Date().toISOString().replace(/[:.]/g, "-")}.webm`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        };
        recorder.start();
        recordBtn.dataset.recording = "true";
        recordBtn.textContent = "STOP";
      };

      recordBtn.addEventListener("click", onRecord);
      this.cleanupFns.push(() => {
        recordBtn.removeEventListener("click", onRecord);
        if (recorder && recorder.state !== "inactive") {
          stopRecording();
        }
      });
    } else if (recordBtn) {
      recordBtn.disabled = true;
      recordBtn.textContent = "REC N/A";
    }

    await this.tetrisScene.build();
    this.scene = scene;
    return scene;
  }

  getScene(): Scene {
    if (!this.scene) {
      throw new Error("Scene is not initialized.");
    }
    return this.scene;
  }

  dispose(): void {
    for (const cleanup of this.cleanupFns.splice(0)) {
      cleanup();
    }
    this.tetrisScene?.dispose();
    this.tetrisScene = null;
    this.scene?.dispose();
    this.scene = null;
  }
}

import "./style.css";
import { BabylonApp, mountBabylonApp } from "./app/BabylonApp";

declare global {
  interface Window {
    __BABYLON_APP__?: BabylonApp;
    BabylonTemplate?: {
      mount: (canvas?: string | HTMLCanvasElement) => Promise<BabylonApp>;
    };
  }
}

window.BabylonTemplate = {
  mount: (canvas = "renderCanvas") => mountBabylonApp({ canvas, autoStart: true })
};

async function bootstrapStandalone(): Promise<void> {
  const app = await mountBabylonApp({ canvas: "renderCanvas", autoStart: true });
  window.__BABYLON_APP__ = app;
}

if (document.getElementById("renderCanvas")) {
  bootstrapStandalone().catch((error) => {
    console.error("Bootstrap failed:", error);
  });
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.__BABYLON_APP__?.unmount();
    window.__BABYLON_APP__ = undefined;
  });
}

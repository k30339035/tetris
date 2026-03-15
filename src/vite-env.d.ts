/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_LOVEHATE_POINTS_ENDPOINT?: string;
  readonly VITE_LOVEHATE_POINTS_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

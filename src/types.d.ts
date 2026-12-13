import type { ForgeWebOsApi } from "../electron/preload";

declare global {
  interface Window {
    forgewebos: ForgeWebOsApi;
  }
}

export {};

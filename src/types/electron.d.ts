export interface DesktopPrintPayload {
  mode?: "escpos_network" | "escpos_windows_share";
  host?: string | null;
  port?: number;
  base64: string;
}

export interface DesktopDrawerOptions {
  mode?: "escpos_network" | "escpos_windows_share";
  host?: string | null;
  port?: number;
}

export interface DesktopPrintResult {
  ok: boolean;
  error?: string;
}

export interface MedCoreDesktopBridge {
  isDesktopApp: boolean;
  printEscPos: (payload: DesktopPrintPayload) => Promise<DesktopPrintResult>;
  openCashDrawer: (options?: DesktopDrawerOptions) => Promise<DesktopPrintResult>;
}

declare global {
  interface Window {
    medcoreDesktop?: MedCoreDesktopBridge;
  }
}

export {};

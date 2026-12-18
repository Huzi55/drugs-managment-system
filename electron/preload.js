const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("medcoreDesktop", {
  isDesktopApp: true,
  printEscPos: (payload) => ipcRenderer.invoke("medcore:printEscPos", payload),
  openCashDrawer: (options) => ipcRenderer.invoke("medcore:openCashDrawer", options),
});

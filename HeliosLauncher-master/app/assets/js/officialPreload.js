// Official mode has no Helios distribution or account initialization.
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('aurorion', {
    status: () => ipcRenderer.invoke('aurorion:official-status'),
    action: action => ipcRenderer.invoke('aurorion:official-action', action),
    serverStatus: () => ipcRenderer.invoke('aurorion:server-status'),
    windowAction: action => ipcRenderer.invoke('aurorion:window-action', action),
    openLink: url => ipcRenderer.invoke('aurorion:external-link', url)
})

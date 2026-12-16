// Official mode has no Helios distribution or account initialization.
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('aurorion', {
    getAppearance: () => ipcRenderer.invoke('aurorion:appearance-get'),
    saveAppearance: settings => ipcRenderer.invoke('aurorion:appearance-save',settings),
    setBackground: bytes => ipcRenderer.invoke('aurorion:appearance-background',bytes),
    selectBackground: slot => ipcRenderer.invoke('aurorion:appearance-select',slot),
    removeBackground: slot => ipcRenderer.invoke('aurorion:appearance-remove',slot),
    getNews: refresh => ipcRenderer.invoke('aurorion:news',refresh===true),
    storage: () => ipcRenderer.invoke('aurorion:storage'),
    clearBackground: () => ipcRenderer.invoke('aurorion:appearance-clear'),
    resetAppearance: () => ipcRenderer.invoke('aurorion:appearance-reset'),
    getPerformance: () => ipcRenderer.invoke('aurorion:performance-get'),
    savePerformance: settings => ipcRenderer.invoke('aurorion:performance-save', settings),
    status: () => ipcRenderer.invoke('aurorion:official-status'),
    action: action => ipcRenderer.invoke('aurorion:official-action', action),
    onProgress: listener => {
        const handler = (_, progress) => listener(progress)
        ipcRenderer.on('aurorion:prepare-progress', handler)
        return () => ipcRenderer.removeListener('aurorion:prepare-progress', handler)
    },
    serverStatus: () => ipcRenderer.invoke('aurorion:server-status'),
    windowAction: action => ipcRenderer.invoke('aurorion:window-action', action),
    openLink: url => ipcRenderer.invoke('aurorion:external-link', url)
})

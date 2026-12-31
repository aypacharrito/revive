'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('play', Object.freeze({
  boot: () => ipcRenderer.invoke('player:boot'),
  ready: () => ipcRenderer.invoke('player:ready'),
  failed: () => ipcRenderer.invoke('player:failed'),
  save: value => ipcRenderer.invoke('player:save', value),
  flushed: () => ipcRenderer.invoke('player:flushed'),
  exit: () => ipcRenderer.invoke('player:exit'),
  sound: on => ipcRenderer.invoke('player:sound', on),
  fullscreen: () => ipcRenderer.invoke('player:fullscreen'),
  onFlush: fn => ipcRenderer.on('player:flush', () => { ipcRenderer.invoke('player:flushing').catch(() => {}); fn(); }),
  onScreen: fn => ipcRenderer.on('player:screen', (_event, on) => fn(on))
}));

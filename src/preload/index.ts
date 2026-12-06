import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('studio', {
  chamar: (nome: string, ...args: unknown[]) => ipcRenderer.invoke('chamar', nome, args),
  ouvir: (canal: 'progresso' | 'atualizacao' | 'ia', fn: (d: unknown) => void) => {
    const h = (_e: unknown, d: unknown): void => fn(d);
    ipcRenderer.on(canal, h);
    return () => ipcRenderer.removeListener(canal, h);
  },
});

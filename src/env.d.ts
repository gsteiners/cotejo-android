/// <reference types="vite/client" />
/** The file of the board, which `vite.config.ts` builds apart. */
declare module 'virtual:board' {
  export const board: { file: string; size: number; hash: string };
}

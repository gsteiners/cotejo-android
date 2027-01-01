/// <reference types="vite/client" />
/** The file of the board, which `vite.config.ts` builds apart. */
declare module 'virtual:board' {
  export const board: { file: string; size: number; hash: string };
}

// Background Fetch, which TypeScript does not know: what `bring.ts` uses of it.
interface BackgroundFetchRecord { readonly request: Request; readonly responseReady: Promise<Response> }
interface BackgroundFetchRegistration extends EventTarget {
  readonly id: string;
  readonly downloaded: number;
  readonly downloadTotal: number;
  readonly result: '' | 'success' | 'failure';
  readonly failureReason: '' | 'aborted' | 'bad-status' | 'fetch-error' | 'quota-exceeded' | 'download-total-exceeded';
  abort(): Promise<boolean>;
  matchAll(): Promise<BackgroundFetchRecord[]>;
}
interface BackgroundFetchManager {
  fetch(id: string, requests: Request[], options: { title: string; downloadTotal: number; icons: { src: string; sizes: string; type: string }[] }): Promise<BackgroundFetchRegistration>;
  get(id: string): Promise<BackgroundFetchRegistration | undefined>;
  getIds(): Promise<string[]>;
}
interface ServiceWorkerRegistration { /** Missing where the browser does not have it. */ readonly backgroundFetch?: BackgroundFetchManager }

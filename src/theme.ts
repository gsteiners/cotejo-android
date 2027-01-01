import { useSyncExternalStore } from 'react';
import { tr } from './lang';

/**
 * The colours of the program, as in Cotejo (`frontend/src/theme.ts`). Those of each theme are in `index.css`, and nowhere else: what is drawn asks
 * for them by name. The paper that a book is read on is another choice (`View.tsx`), and no theme changes it.
 *
 * It is kept in `localStorage`, and not by `store.ts`, as the language is: a script in `index.html` puts it before anything is drawn.
 */
export const PROGRAM_THEMES = { azul: tr`Azul`, branco: tr`Branco`, monokai: 'Monokai', darcula: 'Darcula', gruvbox: 'Gruvbox' };
export type ProgramTheme = keyof typeof PROGRAM_THEMES;

const KEPT = 'stacks-leitor.tema'; // the same in index.html
const root = document.documentElement;
const listeners = new Set<() => void>();
const now = (): ProgramTheme => (Object.hasOwn(PROGRAM_THEMES, root.dataset.theme ?? '') ? (root.dataset.theme as ProgramTheme) : 'azul');

/** Android paints its own bar with the colour of ours, which the page has to tell it. */
export const tellAndroid = () => { document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = getComputedStyle(root).getPropertyValue('--color-card').trim(); };
function show(theme: string) {
  root.dataset.theme = theme;
  tellAndroid();
  listeners.forEach((f) => f());
}
export function keepTheme(theme: ProgramTheme) {
  localStorage.setItem(KEPT, theme);
  show(theme);
}
addEventListener('storage', (e) => { if (e.key === KEPT && e.newValue) show(e.newValue); }); // the other windows

export const useTheme = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, now);

// What the file of the board gives to the reader, which knows nothing else of it (`load.ts`).
import css from '@excalidraw/excalidraw/index.css?inline';
import { createRoot } from 'react-dom/client';
import { Canvas, Props } from './Canvas';

/** Draws the board in a box, and gives what takes it away. */
export function open(where: HTMLElement, props: Props): () => void {
  if (!document.querySelector('style[data-board]')) {
    // The library of drawings is of a site that the reader does not reach.
    const style = Object.assign(document.createElement('style'), { textContent: `${css}\n.excalidraw .default-sidebar-trigger, [data-writing] :is(.App-top-bar, .App-bottom-bar, .mobile-misc-tools-container, .FixedSideContainer, .HintViewer) { display: none; }` });
    style.dataset.board = '';
    document.head.append(style);
  }
  const root = createRoot(where);
  root.render(<Canvas {...props} />);
  return () => root.unmount();
}

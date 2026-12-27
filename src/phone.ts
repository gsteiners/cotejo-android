import { useSyncExternalStore } from 'react';

// The same as `small:` in index.css. It is the size that says it, and not what the browser says it is: half the screen of a tablet is as small.
const small = matchMedia('(max-width: 599px), (max-height: 479px)');
const heard = (then: () => void) => {
  small.addEventListener('change', then);
  addEventListener('resize', then);
  return () => { small.removeEventListener('change', then); removeEventListener('resize', then); };
};
/** How wide the screen is if it is as small as that of a phone, and 0 if it is not. */
export const usePhone = () => useSyncExternalStore(heard, () => (small.matches ? innerWidth : 0));

const glass = window.visualViewport;
const moved = (then: () => void) => {
  glass?.addEventListener('resize', then);
  glass?.addEventListener('scroll', then);
  return () => { glass?.removeEventListener('resize', then); glass?.removeEventListener('scroll', then); };
};
const deaf = () => () => {};
/** From where to where the page is seen while a keyboard covers some of it, in pixels of the page, which does not shrink; null without a keyboard, or where nobody asks (`on`). */
export function useKeyboard(on: boolean): [from: number, to: number] | null {
  const seen = useSyncExternalStore(on ? moved : deaf, () => (on && glass && innerHeight - glass.height * glass.scale > 80 ? `${Math.round(glass.offsetTop)} ${Math.round(glass.offsetTop + glass.height)}` : ''));
  return seen ? seen.split(' ').map(Number) as [number, number] : null;
}

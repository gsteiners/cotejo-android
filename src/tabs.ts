// A link from outside, as that of a card, always opens a tab: Android gives it to the browser, and the browser to no tab that is there. This one
// cannot give it to the reader that was open and close, as the browser then shows the tab beside it, whatever that is. So the new one stays, and
// the old ones close, or there would be one for each link that was followed.
import { handOver } from './bring';
import { flushed } from './store';

const CHANNEL = 'stacks-leitor-abas'; // other programs at the same address may have theirs
const FRESH = 3000; // ms

/** Says to the other tabs that the reader is in this one now. */
export function takeOver() {
  if (document.hidden) return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(Date.now());
  channel.close();
}

/**
 * Closes this tab when another takes over. Not one that is seen, as with the screen divided, or where something would be lost: a form, or what the
 * library is doing. The rest was kept when it left the screen. The browser closes only a tab that has no history, as those that a link opened: any
 * other stays, and reads again what changed when it is seen (`back`, in `main.tsx`).
 */
export function giveWay() {
  new BroadcastChannel(CHANNEL).addEventListener('message', async ({ data: said }) => {
    // Never by a timer: the browser holds back those of a tab that is hidden, and lets them go just before the user sees it again, when it still says
    // that it is hidden. For the same reason, what was said some time ago is not obeyed.
    const may = () => document.hidden && Date.now() - said < FRESH && !document.querySelector('form, [data-working]');
    if (document.hidden && Date.now() - said < FRESH) handOver(); // the other brings from Koofr what this one was bringing
    if (!may()) return;
    await flushed().catch(() => {});
    if (may()) window.close();
  });
}

import { useEffect, useRef, useState } from 'react';
import { IconButton } from '../icons';
import { LANG, mb, tr } from '../lang';
import { said } from '../Library';
import type { MarkLink } from '../links';
import { boardKept, keepBoard } from '../store';
import type { Drawing } from './Canvas';
import { bring, size } from './load';

const PAUSE = 800; // ms: what is lost, at most, if Android closes the page

/** How long the last one took to open, and how much it had, for the measures. */
export const measured = { ms: 0, elements: 0, /** Of each frame of the last pinches. */ paces: [] as readonly number[] };

/**
 * The board of the prototype, in the place of the second view: only one, kept in this device and nowhere else. What is drawn is kept by itself, as
 * Android may close the page at any moment. `src/board/index.tsx` has the drawing proper, with a React of its own.
 */
export function Board({ covered, drawing, onMark, isHere, onUnmark, onAddress, onFill, onTrouble, onClose }: {
  /** Something is over it. */
  covered: boolean;
  /** What is asked of the drawing, once it is open. */
  drawing: { current: Drawing | null };
  onMark: (mark: MarkLink) => void;
  isHere: (mark: MarkLink) => boolean;
  onUnmark: () => void;
  onAddress: (address: string) => void;
  /** Puts many invented cards in it, to see how the device copes. */
  onFill: () => Promise<void>;
  onTrouble: (said: string) => void;
  onClose: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'coming' | 'open' | 'filling'>('coming');
  const [problem, setProblem] = useState('');
  const [turn, setTurn] = useState(0);
  const now = useRef({ onMark, isHere, onUnmark, onAddress, onTrouble });
  now.current = { onMark, isHere, onUnmark, onAddress, onTrouble };
  useEffect(() => {
    let [gone, timer, had] = [false, 0, ''];
    let close = () => {};
    const keep = () => {
      clearTimeout(timer);
      timer = 0;
      if (!drawing.current) return;
      const { scene, pictures } = drawing.current.take();
      const ids = Object.keys(pictures).sort().join();
      Object.assign(measured, { elements: scene.elements.length, paces: drawing.current.paces() });
      keepBoard(scene, ids === had ? null : pictures).then(() => { had = ids; now.current.onTrouble(''); }, (e) => now.current.onTrouble(tr`Não consegui guardar o quadro: ${said(e)}. O que você fez nele vai se perder se você o fechar.`));
    };
    const leave = () => { if (document.hidden && timer) keep(); };
    (async () => {
      const began = performance.now();
      const [program, { scene, pictures }] = await Promise.all([bring(), boardKept()]);
      if (gone) return;
      had = Object.keys(pictures).sort().join();
      close = program.open(host.current!, {
        scene, pictures, lang: LANG,
        onReady: (it) => { drawing.current = it; Object.assign(measured, { ms: performance.now() - began, elements: scene?.elements.length ?? 0 }); setState('open'); },
        onChange: () => { timer ||= window.setTimeout(keep, PAUSE); },
        onMark: (mark) => now.current.onMark(mark), isHere: (mark) => now.current.isHere(mark), onUnmark: () => now.current.onUnmark(), onAddress: (address) => now.current.onAddress(address),
      });
    })().catch((e) => { if (!gone) setProblem(said(e)); });
    document.addEventListener('visibilitychange', leave);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', leave);
      if (timer) keep();
      drawing.current = null;
      close();
    };
  }, [turn]);
  return (
    <section aria-label={tr`Quadro`} inert={covered} className={`absolute inset-x-0 top-(--above,0px) bottom-(--under,0px) flex flex-col ${covered ? 'opacity-0' : '' /* the second view has no colour of its own, and parts of Excalidraw say that they are visible */}`}>
      <div className="flex items-center gap-1 p-1 border-b border-line shrink-0 [&_.btn]:min-h-10 [&_.btn]:!px-2.5 [&_.btn]:!text-sm">
        <p className="flex-1 min-w-0 truncate px-1.5 text-sm text-muted">{tr`Quadro (teste)`}</p>
        <button className="btn" disabled={state !== 'open'} onClick={() => { setState('filling'); onFill().catch((e) => onTrouble(said(e))).finally(() => setState('open')); }}>{state === 'filling' ? tr`Enchendo…` : tr`Encher para testar`}</button>
        <IconButton picture="close" name={tr`Fechar o quadro`} onClick={onClose} />
      </div>
      <div className="relative flex-1 min-h-0">
        {/* Not of this React: nothing goes inside it here. */}
        <div ref={host} data-board className="absolute inset-0" />
        {state === 'coming' && (
          <div className="absolute inset-0 p-4 flex flex-col items-center justify-center gap-3 text-sm text-center">
            {problem ? <><p className="error" role="alert">{problem}</p><button className="btn" onClick={() => { setProblem(''); setTurn(turn + 1); }}>{tr`Tentar de novo`}</button></>
              : <p className="text-muted late">{tr`Abrindo o quadro… Na primeira vez, ele é baixado (${mb(size)}).`}</p>}
          </div>
        )}
      </div>
    </section>
  );
}

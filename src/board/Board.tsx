import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IconButton, Picture } from '../icons';
import { watchBoards } from '../koofr';
import { LANG, mb, tr } from '../lang';
import { said } from '../Library';
import type { MarkLink } from '../links';
import { useKeyboard } from '../phone';
import { setSetting } from '../store';
import type { Drawing } from './Canvas';
import { Keeper, bringBack } from './keep';
import { bring, size } from './load';

/** How long the last one took to open, and how much it had, for the measures. */
export const measured = { ms: 0, elements: 0, /** Of each frame of the last pinches. */ paces: [] as readonly number[] };

/** Something that a touch on the board could not do, and what may be done about it. */
export interface Trouble { said: string; act?: { name: string; onClick: () => void } }

/**
 * A board, in a box that the program puts beside a book or the library, or over all (`Place`). It keeps by itself what is drawn (`keep.ts`): there is
 * no button for that. `src/board/index.tsx` has the drawing proper, with a React of its own.
 */
export function Board({ board, drawing, full, whole, trouble, onTrouble, onFull, onMark, isHere, onUnmark, onAddress, onBoards, onClose }: {
  /** Its key. Another one is another `Board`. */
  board: string;
  /** What is asked of the drawing, once it is open. */
  drawing: { current: Drawing | null };
  full: boolean;
  /** Goes from all of the screen to beside what `whole` says, and back. Missing where there is no room for both. */
  onFull?: () => void;
  whole: string;
  trouble: Trouble | null;
  onTrouble: (trouble: Trouble | null) => void;
  onMark: (mark: MarkLink, said: string) => void;
  isHere: (mark: MarkLink) => boolean;
  onUnmark: () => void;
  onAddress: (address: string) => void;
  /** Shows the others there are. */
  onBoards: () => void;
  onClose: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState('');
  const [unkept, setUnkept] = useState('');
  const [name, setName] = useState('');
  const [strange, setStrange] = useState<string[]>([]);
  const [gone, setGone] = useState(false);
  const [turn, setTurn] = useState(0);
  const now = useRef({ onMark, isHere, onUnmark, onAddress });
  now.current = { onMark, isHere, onUnmark, onAddress };
  useEffect(() => {
    let left = false;
    let close = () => {};
    let keeper: Keeper | null = null;
    const again = () => { if (!left) { setOpen(false); setProblem(''); setTurn((t) => t + 1); } };
    (async () => {
      const began = performance.now();
      const [program, found] = await Promise.all([bring(), Keeper.open(board, {
        onTrouble: (e) => setUnkept(e ? tr`Não consegui guardar o quadro: ${said(e)}. O que você fez nele vai se perder se você o fechar.` : ''), onName: setName, onGone: setGone, onOther: again,
      })]);
      if (left) return;
      if (!found) throw new Error(tr`Este quadro não está mais neste aparelho.`);
      keeper = found.keeper;
      setName(found.name);
      setStrange(keeper.strange);
      const { elements, paper, pictures, seen } = found;
      close = program.open(host.current!, {
        elements, paper, pictures, seen, lang: LANG, locked: keeper.strange.length > 0,
        onReady: (it) => {
          drawing.current = it;
          keeper!.ready(it);
          Object.assign(measured, { ms: performance.now() - began, elements: elements.length });
          setSetting('boardTries', 0).catch(() => {});
          setOpen(true);
        },
        onChange: () => { Object.assign(measured, { paces: drawing.current?.paces() ?? [] }); keeper!.changed(); },
        onMark: (mark, said) => now.current.onMark(mark, said), isHere: (mark) => now.current.isHere(mark), onUnmark: () => now.current.onUnmark(), onAddress: (address) => now.current.onAddress(address),
      });
    })().catch((e) => { if (!left) setProblem(said(e)); });
    // Android may close the page when it leaves the screen; and when it is back, another window of the reader may have changed the board.
    const seen = () => { keeper?.now(); };
    document.addEventListener('visibilitychange', seen);
    const deaf = watchBoards((keys) => { if (keys.includes(board)) keeper?.settle(); });
    return () => {
      left = true;
      document.removeEventListener('visibilitychange', seen);
      deaf();
      keeper?.close();
      drawing.current = null;
      close();
    };
  }, [turn]);
  const notice = 'flex flex-wrap items-center gap-2 px-3 py-1.5 border-b border-line text-sm shrink-0';
  return (
    <section aria-label={tr`Quadro`} className="absolute inset-x-0 top-(--above,0px) bottom-(--under,0px) flex flex-col bg-card text-base">
      <div className="flex items-center gap-1 p-1 border-b border-line shrink-0 [&_.btn]:min-h-10 [&_.btn]:!px-2.5 [&_.btn]:!text-sm">
        <button className="btn !bg-transparent !border-0 flex-1 min-w-0 flex items-center gap-2 text-left" aria-label={tr`Quadros: ${name}`} aria-haspopup="dialog" onClick={onBoards}><Picture name="board" /><span className="truncate" data-board-name>{name}</span></button>
        {onFull && <IconButton picture={full ? 'beside' : 'whole'} name={full ? whole : tr`Quadro em tela cheia`} onClick={onFull} />}
        <IconButton picture="close" name={tr`Fechar o quadro`} onClick={onClose} />
      </div>
      {unkept && <p className="error !my-0 !rounded-none" role="alert">{unkept}</p>}
      {trouble && (
        <div className={notice} role="alert">
          <p className="flex-1 min-w-40 break-words">{trouble.said}</p>
          {trouble.act && <button className="btn !text-sm min-h-10" onClick={trouble.act.onClick}>{trouble.act.name}</button>}
          <button className="btn !text-sm min-h-10" onClick={() => onTrouble(null)}>{tr`Entendi`}</button>
        </div>
      )}
      {gone && (
        <div className={notice} role="alert">
          <p className="flex-1 min-w-40">{tr`Este quadro foi excluído em outro aparelho ou no computador.`}</p>
          <button className="btn !text-sm min-h-10" onClick={() => { bringBack(board).catch((e) => setUnkept(said(e))); }}>{tr`Manter o quadro`}</button>
        </div>
      )}
      {strange.length > 0 && <p className={`${notice} text-muted`}>{tr`Este quadro tem elementos que o leitor ainda não conhece (${strange.join(', ')}). Para não os perder, aqui ele só pode ser visto.`}</p>}
      <div className="relative flex-1 min-h-0">
        {/* Not of this React: nothing goes inside it here. */}
        <div key={turn} ref={host} data-board className="absolute inset-0" />
        {!open && (
          <div className="absolute inset-0 p-4 flex flex-col items-center justify-center gap-3 text-sm text-center bg-card">
            {problem ? <><p className="error" role="alert">{problem}</p><button className="btn" onClick={() => { setProblem(''); setTurn(turn + 1); }}>{tr`Tentar de novo`}</button></>
              : <p className="text-muted late">{tr`Abrindo o quadro… Na primeira vez, ele é baixado (${mb(size)}).`}</p>}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Where the board is now. It is moved whole from one place of the page to another, as when another book is opened, and so nothing of it is loaded again.
 * One that is `covered` cannot be seen: what is over it may have no colour of its own, and parts of Excalidraw say that they are visible.
 */
export function Place({ host, covered = false, alone = false, onPlaced }: { host: HTMLElement; covered?: boolean; /** Nobody else keeps it from being under the keyboard. */ alone?: boolean; onPlaced: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const keyboard = useKeyboard(alone && !covered);
  useLayoutEffect(() => {
    const own = box.current!;
    own.append(host);
    onPlaced();
    return () => { if (host.parentNode === own) host.remove(); };
  }, [host]);
  useLayoutEffect(() => {
    if (!alone) return;
    const { top, bottom } = box.current!.getBoundingClientRect();
    const [above, under] = keyboard ? [Math.max(0, keyboard[0] - top), Math.max(0, bottom - keyboard[1])] : [0, 0];
    box.current!.style.setProperty('--above', `${above}px`);
    box.current!.style.setProperty('--under', `${under}px`);
  }, [alone, keyboard?.[0], keyboard?.[1]]);
  return <div ref={box} data-place inert={covered} className={`absolute inset-0 ${covered ? 'opacity-0' : ''}`} />;
}

/** Two things side by side, or one over the other on a screen that stands. Without the second, the first is as if this was not here. */
export const Halves = ({ share, edge, children, second }: { share: number; edge: ReactNode; children: ReactNode; second: ReactNode }) => (
  <div data-divided={second ? '' : undefined} className={second ? 'h-dvh flex landscape:flex-row portrait:flex-col' : 'contents'}>
    <div className={second ? 'relative flex-1 min-w-0 min-h-0 overflow-y-auto' : 'contents'}>{children}</div>
    {second && edge}
    {second && <div className="relative shrink-0 landscape:w-(--share) portrait:h-(--share) landscape:border-l portrait:border-t border-line bg-card" style={{ '--share': `${share * 100}%` } as React.CSSProperties}>{second}</div>}
  </div>
);

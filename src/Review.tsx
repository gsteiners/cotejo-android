// The bar at the foot of the pages while the old highlights are gone over, one after the other: what may be done to the one on the screen.
import { ReactNode, useRef } from 'react';
import { number, tr } from './lang';
import { isPalm } from './Selection';

/** A picture with its name under it, within reach of the thumb. The pictures are those that Cotejo has for the same use (`icons.tsx`). All of them fit in the width of a phone. */
const Act = ({ name, danger, on, onClick, children }: { name: string; danger?: boolean; on?: boolean; onClick: () => void; children: ReactNode }) => (
  <button className={`grow basis-0 min-w-12 small:portrait:min-w-0 h-14 small:landscape:h-12 px-1 small:portrait:px-0 rounded flex flex-col items-center justify-center gap-0.5 text-[11px] leading-tight hover:bg-raised ${danger ? 'text-[#ffb4b4]' : ''} ${on ? 'text-accent' : ''}`} onClick={onClick}>
    <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
    {name}
  </button>
);

export interface Reviewing {
  /** How many are left, with the one on the screen. */
  left: number;
  /** Something else was opened meanwhile, and what is done here could be taken for being of that. */
  away: boolean;
  /** The one on the screen was gone over, as when its comment is being written. */
  done: boolean;
  onCodes: () => void; onEssential: () => void; onComment: () => void; onKeep: () => void; onDelete: () => void;
  /** To the next one; what is left as it was comes back at the end. */
  onNext: () => void;
  /** To the one that was on the screen. */
  onResume: () => void;
  onEnd: () => void;
}
export function ReviewBar({ left, away, done, onCodes, onEssential, onComment, onKeep, onDelete, onNext, onResume, onEnd }: Reviewing) {
  const [palm, last] = [useRef(false), useRef(0)];
  return (
    <div data-review={left} role="group" aria-label={tr`Rever os destaques antigos`} className="card pointer-events-auto w-full max-w-xl p-1.5 flex flex-wrap items-center gap-x-1 shadow-xl select-none"
      onPointerDown={(e) => { palm.current = isPalm(e); }} onClickCapture={(e) => {
        // The hand that holds the pen rests about here. And two taps in place of one would be also of the next highlight, which nobody saw.
        if (palm.current || e.timeStamp - last.current < 300) e.stopPropagation(); else last.current = e.timeStamp;
      }}>
      <p className="grow small:landscape:grow-0 pl-2 text-sm tabular-nums" aria-live="polite">{tr`${number(left)} a rever`}</p>
      <button className="small:landscape:order-last w-11 h-11 rounded hover:bg-raised text-lg" aria-label={tr`Terminar a revisão`} title={tr`Terminar a revisão`} onClick={onEnd}>✕</button>
      {away ? <button className="btn btn-primary w-full small:landscape:w-auto small:landscape:grow h-12 !text-sm" onClick={onResume}>{tr`Voltar ao destaque a rever`}</button> : (
        <div className="w-full small:landscape:w-auto small:landscape:grow flex">
          <Act name={tr`Códigos`} onClick={onCodes}><path d="M3 4v7l9.4 9.4a1.6 1.6 0 0 0 2.2 0l5.8-5.8a1.6 1.6 0 0 0 0-2.2L11 3H4a1 1 0 0 0-1 1z" /><path d="M7.5 7.5h.01" strokeWidth="3" /></Act>
          <Act name={tr`Essencial`} onClick={onEssential}><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z" /></Act>
          <Act name={tr`Comentar`} onClick={onComment}><path d="M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8.5L7 20.5V16H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" /></Act>
          <Act name={tr`Manter`} onClick={onKeep}><path d="M4.5 12.5l5 5 10-11" /></Act>
          <Act name={tr`Excluir`} danger onClick={onDelete}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5" /></Act>
          <Act name={done ? tr`Próximo` : tr`Pular`} on={done} onClick={onNext}><path d="M5 5l9 7-9 7zM18.5 5v14" /></Act>
        </div>
      )}
    </div>
  );
}

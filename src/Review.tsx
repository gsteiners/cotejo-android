// The bar at the foot of the pages while the old highlights are gone over, one after the other: what may be done to the one on the screen.
import { useRef } from 'react';
import { Act, IconButton } from './icons';
import { number, tr } from './lang';
import { isPalm } from './Selection';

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
      <IconButton picture="close" name={tr`Terminar a revisão`} className="small:landscape:order-last w-11 h-11 !bg-transparent !border-0" onClick={onEnd} />
      {away ? <button className="btn btn-primary w-full small:landscape:w-auto small:landscape:grow h-12 !text-sm" onClick={onResume}>{tr`Voltar ao destaque a rever`}</button> : (
        <div className="w-full small:landscape:w-auto small:landscape:grow flex">
          <Act picture="code" name={tr`Códigos`} onClick={onCodes} />
          <Act picture="star" name={tr`Essencial`} onClick={onEssential} />
          <Act picture="comment" name={tr`Comentar`} onClick={onComment} />
          <Act picture="keep" name={tr`Manter`} onClick={onKeep} />
          <Act picture="trash" name={tr`Excluir`} danger onClick={onDelete} />
          <Act picture="skip" name={done ? tr`Próximo` : tr`Pular`} on={done} onClick={onNext} />
        </div>
      )}
    </div>
  );
}

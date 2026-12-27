import { useEffect, useRef } from 'react';
import { Act } from './icons';
import { tr } from './lang';
import { isPalm } from './Selection';

const STAYS = 5000; // ms

/**
 * What was just done, at the foot of the pages, with what most often comes next, for some seconds. Whoever shows it takes it away when something
 * else is done, so its undoing is always of what it says.
 */
export function Toast({ said, onCodes, onComment, onNote, onUndo, onGone }: { said: string; /** Only for a highlight that was just made. */ onCodes?: () => void; onComment?: () => void; /** Only for what went to the reading note. */ onNote?: () => void; onUndo: () => void; onGone: () => void }) {
  const timer = useRef(0);
  const palm = useRef(false);
  const stay = () => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(onGone, STAYS);
  };
  useEffect(() => { stay(); return () => clearTimeout(timer.current); }, []);
  return (
    // A finger on it begins its time again, so that it does not leave from under it. The hand that holds the pen rests about here, and says nothing.
    <div data-toast className="card pointer-events-auto max-w-full p-1 pl-4 flex items-center gap-1 shadow-xl select-none"
      onPointerDown={(e) => { palm.current = isPalm(e); stay(); }} onClickCapture={(e) => { if (palm.current) e.stopPropagation(); }}>
      <p className="min-w-0 truncate mr-1.5 text-sm" role="status">{said}</p>
      {/* As wide as their names, so that what was done has all of the room that is left. */}
      <div className="shrink-0 flex [&_button]:!h-12 [&_button]:!basis-auto [&_button]:!min-w-14 [&_button]:!px-1.5">
        {onCodes && <Act picture="code" name={tr`Códigos`} onClick={onCodes} />}
        {onComment && <Act picture="comment" name={tr`Comentar`} onClick={onComment} />}
        {onNote && <Act picture="note" name={tr`Ver a nota`} onClick={onNote} />}
        <Act picture="undo" name={tr`Desfazer`} onClick={onUndo} />
      </div>
    </div>
  );
}

import { ReactNode, RefObject, useEffect, useRef } from 'react';
import { Act } from './icons';
import { tr } from './lang';

/** The paper that a book is read on. Its colours are in `index.css`, by `data-theme`, and nothing else knows of them: with another one, nothing is painted, drawn or measured again. */
export type Theme = 'white' | 'sepia' | 'night';
const THEMES: [Theme, string][] = [['white', tr`Branco`], ['sepia', tr`Sépia`], ['night', tr`Noturno`]];
export const [SMALLEST, LARGEST] = [0.5, 4];

/** A box over the page. A touch outside only closes it: the page under it does not get the touch. */
export function Box({ name, className, first, onClose, children }: { name: string; className: string; /** What takes the focus, when the box is only for writing in it. */ first?: RefObject<HTMLElement | null>; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current!.showModal();
    (first?.current ?? dialog.current!).focus(); // and not any field, which would open the keyboard over the page
  }, []);
  return (
    <dialog ref={dialog} tabIndex={-1} aria-label={name} onClose={(e) => { if (e.target === e.currentTarget) onClose(); /* and not that of a question asked from it, which React brings here too */ }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className={`card m-0 fixed top-16 small:top-2 p-0 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-72px)] small:max-h-[calc(100dvh-16px)] overflow-y-auto text-[#e8ecf3] text-base shadow-xl outline-none ${className}`}>
      <div className="p-4 space-y-4 [&_.btn]:min-h-11 [&_.btn]:!text-sm [&_.btn]:!px-3">{children}</div>
    </dialog>
  );
}

/** What of the reading is seldom changed: the paper, the size, hiding the bar, and what the program measured. */
export function View({ epub, theme, zoom, onTheme, onZoom, onFocus, onDivide, divided, onBoard, onCrop, remarks, onRemarks, onIcons, onMeasures, onClose }: { epub: boolean; /** Missing where there is nothing to divide. */ onDivide?: () => void; divided: boolean; /** Shows the boards there are. Missing without a package. */ onBoard?: () => void; /** Missing where nothing can be cropped. */ onCrop?: () => void; /** Whether the signs of the comments are shown. */ remarks: boolean; /** Missing where there are no highlights. */ onRemarks?: (on: boolean) => void; theme: Theme; zoom: number; onTheme: (theme: Theme) => void; onZoom: (zoom: number) => void; onFocus: () => void; /** What the pictures of the buttons are. */ onIcons: () => void; onMeasures: () => void; onClose: () => void }) {
  return (
    <Box name={tr`Aparência`} className="left-auto right-2 w-[340px] backdrop:bg-transparent" onClose={onClose}>
      <div role="group" aria-label={tr`Fundo da página`}>
        <p className="label">{tr`Fundo da página`}</p>
        <div className="flex gap-2">
          {THEMES.map(([t, name]) => (
            <button key={t} data-theme={t} aria-pressed={theme === t} className={`sheet flex-1 h-14 rounded border border-line text-sm ${theme === t ? 'outline-2 outline-offset-2 outline-accent font-semibold' : ''}`} onClick={() => onTheme(t)}>{name}</button>
          ))}
        </div>
      </div>
      <div role="group" aria-label={epub ? tr`Letra` : 'Zoom'}>
        <p className="label">{epub ? tr`Letra` : 'Zoom'}</p>
        <div className="flex items-center gap-2">
          <button className="btn w-12 !text-lg" aria-label={tr`Diminuir`} disabled={zoom <= SMALLEST} onClick={() => onZoom(zoom / 1.2)}>−</button>
          <span className="w-14 text-center text-sm tabular-nums" data-zoom>{Math.round(zoom * 100)}%</span>
          <button className="btn w-12 !text-lg" aria-label={tr`Aumentar`} disabled={zoom >= LARGEST} onClick={() => onZoom(zoom * 1.2)}>+</button>
          <Reset epub={epub} zoom={zoom} onZoom={onZoom} />
        </div>
      </div>
      {onRemarks && <label className="flex items-center gap-3 min-h-10 text-sm"><input type="checkbox" className="w-5 h-5 shrink-0" checked={remarks} onChange={(e) => onRemarks(e.target.checked)} />{tr`Mostrar na margem onde há comentário`}</label>}
      <div>
        <div className="flex gap-2 [&_button]:border [&_button]:border-line [&_button]:bg-raised">
          {/* Its button is in the bar, but on a phone that stands there is no room for it. */}
          {onCrop && <Act picture="crop" name={tr`Recortar`} className="!hidden small:portrait:!flex" onClick={onCrop} />}
          {onDivide && <Act picture="beside" name={divided ? tr`Fechar a divisão` : tr`Dividir a tela`} onClick={onDivide} />}
          {onBoard && <Act picture="board" name={tr`Quadros`} className="!hidden small:!flex" onClick={onBoard} />}
          <Act picture="bar" name={tr`Ocultar a barra`} onClick={onFocus} />
        </div>
        <p className="text-xs text-muted mt-2 text-right">{tr`Um toque fora do texto também a oculta e mostra.`}</p>
      </div>
      <p className="!mt-1 -mb-2 flex gap-4 [&_button]:min-h-10 [&_button]:text-sm"><button className="link" aria-haspopup="dialog" onClick={onIcons}>{tr`O que é cada ícone`}</button><button className="link ml-auto" onClick={onMeasures}>{tr`Medidas`}</button></p>
    </Box>
  );
}

export const Reset = ({ epub, zoom, onZoom }: { epub: boolean; zoom: number; onZoom: (zoom: number) => void }) =>
  <button className="btn" disabled={zoom === 1} onClick={() => onZoom(1)}>{epub ? tr`Letra normal` : tr`Ajustar à largura`}</button>;

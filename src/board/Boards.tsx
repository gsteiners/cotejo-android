import { FormEvent, useEffect, useState } from 'react';
import { useConfirm } from '../Confirm';
import { IconButton } from '../icons';
import { account, watchBoards } from '../koofr';
import { many, tr, when } from '../lang';
import { said } from '../Library';
import { Board, isOnlyHere } from '../store';
import { Box } from '../View';
import { highlightsIn } from './elements';
import { boardsHere, deleteBoard, newBoard, renameBoard } from './keep';

/** The boards of this device: to open one, to make another, and to change the name of one or delete it. Nothing of Excalidraw is loaded for this. */
export function Boards({ open, onOpen, onDeleted, onClose }: { /** The key of the one that is open. */ open: string; onOpen: (key: string) => void; /** Before it is deleted: it leaves the screen. */ onDeleted: (key: string) => void; onClose: () => void }) {
  const [all, setAll] = useState<Board[] | null>(null);
  const [koofr, setKoofr] = useState(false);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<{ key: string; name: string } | null>(null);
  const [problem, setProblem] = useState('');
  const [question, confirm] = useConfirm();
  const wrong = (e: unknown) => setProblem(said(e));
  const look = () => { Promise.all([boardsHere(), account()]).then(([boards, who]) => { setAll(boards); setKoofr(!!who); }, wrong); };
  useEffect(() => { look(); return watchBoards(look); }, []);
  /** With none given, one that no other has. */
  const make = (e: FormEvent) => {
    e.preventDefault();
    const taken = new Set(all!.map((b) => b.versions[0].name));
    let own = name.trim() || tr`Quadro`;
    if (!name.trim()) for (let n = 2; taken.has(own); n++) own = tr`Quadro ${n}`;
    newBoard(own).then(onOpen, wrong);
  };
  const rename = (e: FormEvent) => {
    e.preventDefault();
    const { key, name } = renaming!;
    if (name.trim()) renameBoard(key, name.trim()).catch(wrong);
    setRenaming(null);
  };
  const remove = async ({ key, versions: [{ name }] }: Board) => {
    if (!await confirm({ title: tr`Excluir o quadro “${name}”?`, said: [tr`Ele sai também dos outros aparelhos, quando sincronizarem. Os destaques dos livros ficam.`, tr`Se ele está no Obsidian, o arquivo continua lá.`], yes: tr`Excluir o quadro`, danger: true })) return;
    onDeleted(key);
    deleteBoard(key).catch(wrong);
  };
  const field = 'field !text-base h-11 flex-1 min-w-40';
  return (
    <Box name={tr`Quadros`} className="inset-x-0 mx-auto w-[520px]" onClose={onClose}>
      <div className="flex items-center gap-2"><h2 className="title flex-1">{tr`Quadros`}</h2><IconButton picture="close" name={tr`Fechar`} onClick={onClose} /></div>
      {problem && <p className="error" role="alert">{problem}</p>}
      {all && (
        <form className="flex flex-wrap gap-2" onSubmit={make}>
          <input className={field} aria-label={tr`Nome do quadro novo`} placeholder={tr`Nome do quadro novo`} value={name} onChange={(e) => setName(e.target.value)} />
          <button className={`btn ${all.length ? '' : 'btn-primary'}`}>{tr`Criar quadro`}</button>
        </form>
      )}
      {all && !all.length && <p className="text-sm text-muted">{tr`Num quadro você põe os destaques dos livros como cartões, liga uns aos outros e escreve entre eles. Um toque em um cartão volta ao trecho.`}</p>}
      {all && all.length > 0 && (
        <ul className="space-y-1">
          {all.map((b) => {
            const { name, at, scene } = b.versions[0];
            const cards = highlightsIn(scene.elements).size;
            return (
              <li key={b.key} data-listed-board={b.key} className="flex items-center gap-1">
                {renaming?.key === b.key ? (
                  <form className="flex flex-1 min-w-0 gap-2" onSubmit={rename}>
                    <input className={field} autoFocus aria-label={tr`Nome do quadro`} value={renaming.name} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} />
                    <button className="btn">{tr`Guardar`}</button>
                  </form>
                ) : (
                  <>
                    <button className="row flex-1 min-w-0 min-h-11 text-left px-2 py-1.5" aria-current={open === b.key || undefined} onClick={() => onOpen(b.key)}>
                      <span className={`block break-words ${open === b.key ? 'text-accent' : ''}`}>{name}</span>
                      <span className="block text-xs text-muted">{[open === b.key && tr`aberto`, many(cards, tr`cartão`, tr`cartões`), when(at), koofr && isOnlyHere(b) && tr`a enviar ao Koofr`].filter(Boolean).join(' · ')}</span>
                    </button>
                    <IconButton picture="pencil" name={tr`Mudar o nome de ${name}`} onClick={() => setRenaming({ key: b.key, name })} />
                    <IconButton picture="trash" name={tr`Excluir ${name}`} onClick={() => remove(b)} />
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {question}
    </Box>
  );
}

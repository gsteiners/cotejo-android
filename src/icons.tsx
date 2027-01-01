import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { tr } from './lang';

/**
 * The pictures of the buttons, all in one place. The same use has the same picture in Cotejo (`icons.tsx` there), and the test compares both. A new
 * one is drawn as these, in lines over 24 points, and goes in `LEGEND`, below.
 *
 * A finger has no hover, so nothing says here what a picture is: one that is not understood by itself has its name under it (`Act`). The main task
 * of a screen, a state, what is seldom done and the buttons of a question stay in words, as nobody would guess them.
 */
export const PICTURES = {
  code: <><path d="M3 4v7l9.4 9.4a1.6 1.6 0 0 0 2.2 0l5.8-5.8a1.6 1.6 0 0 0 0-2.2L11 3H4a1 1 0 0 0-1 1z" /><path d="M7.5 7.5h.01" strokeWidth="3" /></>,
  comment: <path d="M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8.5L7 20.5V16H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />,
  cite: <><path d="M9.5 5C6.5 6 4 8.5 4 12.5V17h5.5v-5.5H6.7M18.5 5c-3 1-5.5 3.5-5.5 7.5" /><path d="M18 12.5v8M14 16.5h8" /></>,
  note: <><path d="M5 3h14a1 1 0 0 1 1 1v10.5L13.5 21H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M20 14.5h-6.5V21M8 8h8M8 12h4" /></>,
  star: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z" />,
  keep: <path d="M4.5 12.5l5 5 10-11" />,
  translate: <><path d="M2.5 5.5h11M8 3v2.5M11 5.5c-.8 3.5-4 7-8 8.5M5 8.5c1.2 2.5 3.5 4.5 6 5.5" /><path d="M12 21l4.5-10L21 21M13.6 17.5h5.8" /></>,
  panel: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M14.5 4v16" /></>,
  card: <><rect x="8" y="8" width="13" height="13" rx="1.5" /><path d="M16 4.5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h.5" /></>,
  board: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 8.5h5v3.5H7zM13 14h4v2.5h-4zM12 10h3v4" /></>,
  whole: <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  pages: <path d="M4 3h6.5v8H4zM13.5 3H20v8h-6.5zM4 14h6.5v7H4zM13.5 14H20v7h-6.5z" />,
  beside: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M12 4v16" /></>,
  crop: <path d="M6.5 2v15.5H22M2 6.5h15.5V22" />,
  figure: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.6" /><path d="M3.5 18l5-4.5 3 2.5 4.5-5 5 5" /></>,
  undo: <path d="M8.5 4.5L4 9l4.5 4.5M4 9h10.5a5.5 5.5 0 0 1 0 11H10" />,
  redo: <path d="M15.5 4.5L20 9l-4.5 4.5M20 9H9.5a5.5 5.5 0 0 0 0 11H14" />,
  back: <path d="M20 12H4.5M11 5.5L4.5 12l6.5 6.5" />,
  up: <path d="M12 20V4.5M5.5 11L12 4.5l6.5 6.5" />,
  down: <path d="M12 4v15.5M5.5 13l6.5 6.5 6.5-6.5" />,
  underline: <path d="M6.5 3.5V10a5.5 5.5 0 0 0 11 0V3.5M5 20.5h14" />,
  marker: <path d="M14.5 3.5l6 6-9 9H8l-2.5-2.5v-3.5zM5.5 16L3 20.5h6" />,
  link: <path d="M10 14a4 4 0 0 0 5.9.4l3.2-3.2a4 4 0 0 0-5.7-5.7L12 6.9M14 10a4 4 0 0 0-5.9-.4l-3.2 3.2a4 4 0 0 0 5.7 5.7l1.4-1.4" />,
  show: <><circle cx="12" cy="12" r="6" /><path d="M12 2v5M12 17v5M2 12h5M17 12h5" /></>,
  zotero: <path d="M5.5 4.5h13L5.5 19.5h13" strokeWidth="2.5" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5" />,
  pencil: <path d="M4 20l1-4.5L16 4.5 19.5 8 8.5 19zM13.5 7l3.5 3.5" />,
  list: <><path d="M9 6h11M9 12h11M9 18h11" /><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" strokeWidth="3" /></>,
  quotes: <path d="M10 5.5C6.5 6.5 4.5 9 4.5 13v5H10v-5.5H7M19.5 5.5C16 6.5 14 9 14 13v5h5.5v-5.5h-3" />,
  settings: <><path d="M3.5 7h8M17.5 7h3M3.5 17h3M12.5 17h8" /><circle cx="14.5" cy="7" r="2.7" /><circle cx="9.5" cy="17" r="2.7" /></>,
  again: <path d="M4 11a8 8 0 0 1 14.3-4L20 9M20 4v5h-5M20 13a8 8 0 0 1-14.3 4L4 15M4 20v-5h5" />,
  // From here on, those that Cotejo has no use for. The one of copying is as that of its references, as two sheets are a card in both.
  copy: <path d="M9 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3M9 2.5h6V6H9zM9 11.5h6M9 15.5h4" />,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></>,
  filter: <path d="M4 6.5h16M7 12h10M10 17.5h4" />,
  select: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 12.5l2.8 2.8L16 9.5" /></>,
  skip: <path d="M5 5l9 7-9 7zM18.5 5v14" />,
  expand: <path d="M7 9l5-5 5 5M7 15l5 5 5-5" />,
  collapse: <path d="M7 4l5 5 5-5M7 20l5-5 5 5" />,
  bar: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 8.5h18M12 17.5v-5M9.5 14.5l2.5-2.5 2.5 2.5" /></>,
  cloud: <path d="M7.2 17.5a4.4 4.4 0 0 1-.7-8.8 5.6 5.6 0 0 1 10.9 1.4 3.8 3.8 0 0 1-.4 7.4M12 11.5v9M8.8 17.5l3.2 3.2 3.2-3.2" />,
  safety: <><path d="M12 3l7.5 2.7v5.6c0 4.6-3 8-7.5 9.7-4.5-1.7-7.5-5.1-7.5-9.7V5.7z" /><path d="M8.8 12l2.3 2.3 4.2-4.6" /></>,
  device: <><rect x="5" y="2.5" width="14" height="19" rx="2" /><path d="M10.5 18h3" /></>,
  offline: <path d="M9.5 6.3a5.5 5.5 0 0 1 8 4 4 4 0 0 1 2.4 6.5M15.6 18H7.2a4.4 4.4 0 0 1-.7-8.8M4 3.5l16.5 17" />,
} satisfies Record<string, ReactNode>;
export type PictureName = keyof typeof PICTURES;

export const Picture = ({ name, className = 'w-5 h-5', full, children }: { name: PictureName; className?: string; /** Painted inside, for what is on. */ full?: boolean; /** Drawn over it. */ children?: ReactNode }) => (
  <svg className={`shrink-0 ${className}`} viewBox="0 0 24 24" fill={full ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{PICTURES[name]}{children}</svg>
);

interface Pressed extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'name'> { /** Painted inside, for what is on. */ full?: boolean; pressed?: boolean }

/** A button that is only a picture, for one that is understood by itself. What goes inside, as a word or a number, is shown beside it. */
export const IconButton = ({ picture, name, full, pressed, className = '', children, ...button }: Pressed & { picture: PictureName; name: string }) => (
  <button type="button" className={`btn inline-flex items-center justify-center gap-1.5 min-w-10 min-h-10 !px-2 ${className}`} aria-label={name} title={name} aria-pressed={pressed} {...button}><Picture name={picture} full={full} />{children}</button>
);

/** A picture with its name under it; what goes inside is drawn over the picture. Those of a line share its width, so all of them fit in that of a phone. */
export const Act = ({ picture, name, label = name, danger, on, full, pressed, className = '', children, ...button }: Pressed & { picture: PictureName; /** The word under it. */ name: string; /** All that it does, for who does not see the picture. */ label?: string; danger?: boolean; on?: boolean }) => (
  <button type="button" className={`grow basis-0 min-w-12 small:portrait:min-w-0 h-14 small:landscape:h-12 px-1 small:portrait:px-0 rounded flex flex-col items-center justify-center gap-0.5 text-[11px] leading-tight whitespace-nowrap hover:bg-raised disabled:opacity-50 ${danger ? 'text-bad' : ''} ${on ? 'text-accent' : ''} ${className}`}
    aria-label={label} title={label} aria-pressed={pressed} {...button}><Picture name={picture} full={full} className="w-6 h-6">{children}</Picture>{name}</button>
);

/** Inside a field, at its end: empties it. Its box is `relative`, and the field leaves the room for it. */
export const Clear = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="absolute right-0 inset-y-0 w-11 flex items-center justify-center text-muted" aria-label={tr`Limpar`} title={tr`Limpar`} onClick={onClick}><Picture name="close" /></button>
);

/** What each picture is, for who begins: a finger has no hover to ask them. */
const LEGEND: [string, [PictureName, string][]][] = [
  [tr`Na biblioteca`, [['cloud', tr`Koofr: os livros que o computador enviou`], ['safety', tr`Cópia de segurança do que só está neste aparelho`], ['device', tr`Este aparelho: espaço, internet e versão`]]],
  [tr`Na barra de cima`, [
    ['back', tr`Voltar ao lugar de antes`], ['undo', tr`Desfazer a última mudança`], ['redo', tr`Refazer o que você desfez`], ['search', tr`Buscar no livro`], ['crop', tr`Recortar um pedaço da página`], ['panel', tr`Painel: citações, destaques, notas e sumário`],
    ['zotero', tr`O que falta enviar ao Zotero, e sincronizar`], ['settings', tr`Configurações, na biblioteca`], ['offline', tr`Sem internet`],
  ]],
  [tr`Num trecho ou destaque`, [
    ['underline', tr`Sublinhar`], ['marker', tr`Destacar, em vez de sublinhar`], ['star', tr`Essencial: os destaques que mais importam`], ['code', tr`Códigos: os temas de um destaque`], ['comment', tr`Comentar`], ['cite', tr`Criar uma citação que o Cotejo não achou`],
    ['note', tr`Levar para a nota de leitura`], ['copy', tr`Copiar o texto`], ['card', tr`Copiar como cartão, para colar no Excalidraw`], ['board', tr`Quadros, e pôr no que está aberto`], ['translate', tr`Traduzir`], ['figure', tr`Dizer onde está a figura da legenda`],
    ['keep', tr`Manter como está, ao rever`], ['skip', tr`Pular, e rever depois`], ['trash', tr`Excluir`],
  ]],
  [tr`Nas listas e nas vistas`, [
    ['filter', tr`Filtrar os destaques`], ['select', tr`Selecionar vários`], ['expand', tr`Expandir todos os códigos`], ['collapse', tr`Recolher todos os códigos`], ['beside', tr`Dividir a tela em duas vistas`], ['show', tr`Ver no texto`], ['pages', tr`Miniaturas das páginas`],
    ['quotes', tr`Citações da nota`], ['pencil', tr`Editar`], ['whole', tr`Quadro em tela cheia`], ['bar', tr`Ocultar a barra`], ['again', tr`Procurar de novo`],
  ]],
];
export const Legend = () => LEGEND.map(([where, pictures]) => (
  <section key={where} aria-label={where} data-legend>
    <h3 className="label">{where}</h3>
    <ul className="grid gap-x-4 grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] text-sm">
      {pictures.map(([name, said]) => <li key={name} data-picture={name} className="flex items-center gap-3 py-1.5"><Picture name={name} className="w-6 h-6" />{said}</li>)}
    </ul>
  </section>
));

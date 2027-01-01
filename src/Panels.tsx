// What the library has besides the books: Koofr, Zotero, the safety copy and the device. A line of four says how each is, over the books, and each opens in its box.
import type { ReactNode } from 'react';
import { useBringing } from './bring';
import { useOnline } from './Connection';
import { Asked } from './Correct';
import { Downloads, InKoofr, Wanted } from './Downloads';
import { IconButton, Picture } from './icons';
import { useAsking } from './koofr';
import { many, mb, number, tr, when } from './lang';
import { useSync } from './sync';
import { Box } from './View';
import { Synced } from './Zotero';

export type Which = 'koofr' | 'zotero' | 'copy' | 'device';
/** `todo` is something that the user may want to do, and `bad` what did not go well. */
type Tone = '' | 'todo' | 'bad';

export interface State {
  /** The account of Zotero, or null without one, with what waits to be sent and what waits for the user to choose. */
  zotero: { waiting: number; stuck: number; /** Its box says something that only the user can put right. */ warned: boolean; /** The user lets it send. */ sending: boolean } | null;
  /** The corrections that Cotejo has not answered. */
  asked: number;
  /** When the last safety copy was made, how much was done since then, and how much there is in all. */
  copied: string; since: number; total: number;
  /** What is kept takes this much. How much is left is not known: browsers give a number of their own, to tell nobody what the device is (Brave, always 2 GB in all), and let more than that be kept. */
  used: number; safe: boolean; books: number;
}

/** In a few words, as they stand under a name in a quarter of a phone. */
function useSaid(state: State | null, { who, there, found, asking, problem }: InKoofr, offered: boolean): Record<Which, [said: string, tone?: Tone]> {
  const online = useOnline();
  const { trouble } = useSync();
  const asked = useAsking();
  const { doing } = useBringing();
  if (!state) return { koofr: [''], zotero: [''], copy: [''], device: [''] };
  const { zotero, since, total, used } = state;
  const unsent = state.asked > 0 && asked.state !== 'sent' && tr`${number(state.asked)} a enviar`;
  return {
    koofr: doing ? [tr`Baixando…`] : who === undefined ? [''] : unsent && !who ? [unsent, 'todo'] : !who ? [tr`Conectar`]
      : online && problem ? [tr`Com problema`, 'bad'] : found.length ? [tr`${number(found.length)} a baixar`, 'todo'] : unsent ? [unsent, 'todo']
      : there ? [tr`Em dia`] : asking ? [tr`Procurando…`] : [tr`Sem internet`],
    zotero: !zotero ? [tr`Conectar`] : zotero.stuck ? [many(zotero.stuck, tr`conflito`, tr`conflitos`), 'bad'] : online && trouble ? [tr`Com problema`, 'bad']
      : zotero.warned ? [tr`Ver aviso`, 'todo'] : zotero.waiting ? [tr`${number(zotero.waiting)} a enviar`, 'todo'] : [tr`Em dia`],
    copy: !total ? [tr`Nada a copiar`] : since ? [tr`${number(since)} sem cópia`, 'todo'] : [tr`Em dia`],
    device: offered ? [tr`Instalar##aplicativo`, 'todo'] : [tr`${mb(used)} usados`],
  };
}

const TILES: [Which, string][] = [['koofr', 'Koofr'], ['zotero', 'Zotero'], ['copy', tr`Cópia`], ['device', tr`Aparelho`]];

/** The line of four. Each keeps its place from the start, so that nothing under it moves when what it says comes. */
export function Tiles({ state, koofr, offered, onOpen }: { state: State | null; koofr: InKoofr; offered: boolean; onOpen: (which: Which) => void }) {
  const said = useSaid(state, koofr, offered);
  return (
    <nav className="card grid grid-cols-4 p-1 gap-1" aria-label={tr`Sincronização e aparelho`} data-tiles={state ? 'ready' : ''}>
      {TILES.map(([which, name]) => {
        const [how, tone = ''] = said[which];
        return (
          <button key={which} type="button" aria-haspopup="dialog" disabled={!state} data-tile={which} data-tone={tone} data-looking={(which === 'koofr' && koofr.asking) || undefined} onClick={() => onOpen(which)}
            className="row min-w-0 min-h-12 px-2 py-1 flex items-center gap-3 text-left small:portrait:flex-col small:portrait:justify-center small:portrait:gap-1 small:portrait:px-0 small:portrait:py-2 small:portrait:text-center">
            <span className="relative text-muted"><Picture name={({ koofr: 'cloud', zotero: 'zotero', copy: 'safety', device: 'device' } as const)[which]} className="w-6 h-6" />
              {tone && <span aria-hidden className={`absolute -top-1 -right-1 w-3 h-3 rounded-full border-2 border-card ${tone === 'bad' ? 'bg-[#ff8f8f]' : 'bg-accent'}`} />}</span>
            <span className="min-w-0 max-w-full leading-tight">
              <span className="block text-sm small:portrait:text-xs">{name}</span>{' '}
              <span className={`block min-h-[1.25em] text-xs small:portrait:text-[11px] truncate ${tone === 'bad' ? 'text-[#ffb4b4]' : tone ? 'text-accent' : 'text-muted'}`}>{how}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}

/** What each is for comes first, for who never used it. */
export function Panel({ which, state, koofr, busy, notices, install, onDownload, onCopy, onSettings, onClose }: {
  which: Which; state: State; koofr: InKoofr; busy: boolean;
  /** What is being done, and how it went, when it was asked for here. */ notices: ReactNode;
  /** Missing where the browser does not offer it. */ install?: () => void;
  onDownload: (wanted: Wanted[]) => void; onCopy: () => void; onSettings: (at: 'koofr' | 'zotero') => void; onClose: () => void;
}) {
  const name = { koofr: tr`Livros no Koofr`, zotero: 'Zotero', copy: tr`Cópia de segurança`, device: tr`Este aparelho` }[which];
  const { zotero, copied, since, total, used, safe, books, asked } = state;
  return (
    <Box name={name} className="inset-x-0 mx-auto w-[560px]" onClose={onClose}>
      <div className="flex items-center gap-2">
        <h2 className="title flex-1">{name}</h2>
        <IconButton picture="close" name={tr`Fechar`} onClick={onClose} />
      </div>
      {notices && <div className="sticky top-0 z-10 max-h-48 overflow-y-auto space-y-2">{notices}</div>}
      <div className="space-y-4 text-sm">
        {which === 'koofr' && (
          <>
            {koofr.who ? <Downloads koofr={koofr} busy={busy} onDownload={onDownload} />
              : <p>{tr`O Koofr guarda arquivos na internet. Com ele, os livros que o computador enviou chegam aqui sem cabo, e as suas correções voltam ao Cotejo.`}</p>}
            {asked > 0 && <section className="border-t border-line pt-4" aria-label={tr`Correções`}><Asked count={asked} copy={tr`a cópia de segurança, que se faz na biblioteca,`} /></section>}
            <Account connected={!!koofr.who} name={tr`Conectar o Koofr`} onClick={() => onSettings('koofr')} />
          </>
        )}
        {which === 'zotero' && (
          <>
            {zotero ? <Synced /> : <p>{tr`Com a sua conta do Zotero, os destaques que estão lá aparecem nos livros daqui, e os que você fizer aqui podem ir para lá.`}</p>}
            {zotero && zotero.stuck > 0 && <p>{tr`Há conflitos esperando a sua escolha. Eles estão na biblioteca, acima dos livros.`}</p>}
            {zotero && !zotero.sending && zotero.waiting > 0 && <p>{tr`O envio está desligado: o que você fez fica só aqui até você ligá-lo, na conta.`}</p>}
            <Account connected={!!zotero} name={tr`Conectar o Zotero`} onClick={() => onSettings('zotero')} />
          </>
        )}
        {which === 'copy' && (
          <>
            <p>{tr`O que ainda não foi para o Zotero ou para o Cotejo só existe neste aparelho.`} {total > 0 ? tr`A cópia é um arquivo com tudo isso.` : tr`Agora não há nada assim.`}</p>
            {total > 0 && <p>{copied ? tr`Última cópia em ${when(copied)}; ${since ? many(since, tr`mudança desde então`, tr`mudanças desde então`) : tr`nada mudou desde então`}.` : tr`Você ainda não fez nenhuma.`}</p>}
            {total > 0 && <button className="btn btn-primary" disabled={busy} onClick={onCopy}>{tr`Fazer uma cópia`}</button>}
            <p className="text-muted">{tr`Para recuperar, adicione o arquivo da cópia como um livro.`}</p>
          </>
        )}
        {which === 'device' && (
          <>
            <p>{tr`Os livros, os destaques e o próprio leitor ocupam ${mb(used)} neste aparelho.`}</p>
            <p>{navigator.serviceWorker?.controller ? tr`Pronto para abrir sem internet` : tr`Ainda não abre sem internet: espere um pouco, com internet`}</p>
            {books > 0 && !safe && <p>{tr`O Android pode apagar os livros e os destaques se faltar espaço. Instale o leitor no aparelho para que isso não aconteça.`}</p>}
            {install && <button className="btn btn-primary" onClick={install}>{tr`Instalar o leitor`}</button>}
            <p className="text-muted">{tr`versão ${document.documentElement.dataset.version}`}</p>
          </>
        )}
      </div>
    </Box>
  );
}

/** Leads to the account, which is in the settings with the others. */
const Account = ({ connected, name, onClick }: { connected: boolean; name: string; onClick: () => void }) => (connected
  ? <p className="border-t border-line pt-2"><button className="link min-h-11 inline-flex items-center gap-2" onClick={onClick}><Picture name="settings" />{tr`Conta, nas configurações`}</button></p>
  : <button className="btn btn-primary" onClick={onClick}>{name}</button>);

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { canStayAwake } from './awake';
import { useConfirm } from './Confirm';
import type { InKoofr } from './Downloads';
import { IconButton, Legend } from './icons';
import { Interface, LANG, keepLanguage, mb, tr, trn } from './lang';
import { said } from './packs';
import { setSetting, setting } from './store';
import { PROGRAM_THEMES, ProgramTheme, keepTheme, useTheme } from './theme';
import { forget, taken } from './translator';
import { Box } from './View';
import { Zotero } from './Zotero';

/** What is set once and seldom changed: the language, the accounts, and what the translator takes. What waits for the user is in the library itself. */
export function Settings({ at, koofr, busy, onChanged, onClose }: { /** The part to begin at. */ at: 'top' | 'koofr' | 'zotero'; koofr: InKoofr; /** The library is doing something with the books. */ busy: boolean; /** The room that is used changed. */ onChanged: () => void; onClose: () => void }) {
  const [own, other] = LANG === 'pt' ? ['Idioma', 'Language'] : ['Language', 'Idioma'];
  const part = useRef<HTMLElement | null>(null);
  const seen = useCallback((section: HTMLElement | null) => { part.current = section; section?.scrollIntoView(); }, []); // one that comes after the box is open
  useEffect(() => { part.current?.scrollIntoView(); }, []); // and one that was in it from the start
  return (
    <Box name={tr`Configurações`} className="inset-x-0 mx-auto w-[640px]" onClose={onClose}>
      <div className="flex items-center gap-2">
        <h2 className="title flex-1">{tr`Configurações`}</h2>
        <IconButton picture="close" name={tr`Fechar`} onClick={onClose} />
      </div>
      {/* In both languages, for who cannot read the one it is in. */}
      <label className="block">
        <span className="title block mb-2">{own} <span className="text-muted font-normal" lang={LANG === 'pt' ? 'en' : 'pt-BR'}>· {other}</span></span>
        <select className="field !text-base h-11" disabled={busy || koofr.asking} value={LANG} onChange={(e) => keepLanguage(e.target.value as Interface)}>
          <option value="pt" lang="pt-BR">Português (Brasil)</option>
          <option value="en" lang="en">English</option>
        </select>
      </label>
      <Themes />
      <Awake />
      <Account koofr={koofr} busy={busy} seen={at === 'koofr' ? seen : undefined} />
      <div className="border-t border-line pt-4"><Zotero seen={at === 'zotero' ? seen : undefined} /></div>
      <Languages busy={busy} onChanged={onChanged} />
      <details className="border-t border-line pt-2" data-icons>
        <summary className="title min-h-11 content-center">{tr`O que é cada ícone`}</summary>
        <div className="space-y-3 pt-2"><Legend /></div>
      </details>
    </Box>
  );
}

/** The colours of the program, which change at once. Each button is in its own. */
function Themes() {
  const theme = useTheme();
  return (
    <section className="border-t border-line pt-4" aria-label={tr`Tema`}>
      <h2 className="title mb-2">{tr`Tema`}</h2>
      <div className="grid grid-cols-5 small:portrait:grid-cols-3 gap-2">
        {(Object.keys(PROGRAM_THEMES) as ProgramTheme[]).map((t) => (
          <button key={t} type="button" data-theme={t} aria-pressed={theme === t} className={`h-14 rounded border border-line bg-card text-ink text-sm ${theme === t ? 'outline-2 outline-offset-2 outline-accent font-semibold' : ''}`} onClick={() => keepTheme(t)}>
            {PROGRAM_THEMES[t]}
            <span className="flex justify-center gap-1 mt-1" aria-hidden>{['bg-accent', 'bg-main', 'bg-warn', 'bg-bad'].map((c) => <span key={c} className={`w-2.5 h-2.5 rounded-full ${c}`} />)}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted mt-2">{tr`O fundo das páginas se escolhe com um livro aberto, em Aparência.`}</p>
    </section>
  );
}

/** Whether the screen turns off by itself while a book is open. */
function Awake() {
  const [on, setOn] = useState<boolean | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => { setting('awake').then((on) => setOn(!!on), (e) => setProblem(said(e))); }, []);
  const change = (to: boolean) => { setOn(to); setProblem(''); setSetting('awake', to).catch((e) => { setOn(!to); setProblem(said(e)); }); };
  const can = canStayAwake();
  return (
    <section className="border-t border-line pt-4 text-sm" aria-label={tr`Tela`}>
      <h2 className="title mb-1">{tr`Tela`}</h2>
      <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="w-5 h-5 shrink-0" disabled={!can || on === null} checked={can && !!on} onChange={(e) => change(e.target.checked)} />
        <span>{tr`Manter a tela ligada enquanto um livro está aberto`}</span></label>
      <p className="text-xs text-muted">{can ? tr`Gasta mais bateria. Na economia de bateria, o Android pode desligá-la mesmo assim.` : tr`Este navegador não permite manter a tela ligada.`}</p>
      {problem && <p className="error" role="alert">{problem}</p>}
    </section>
  );
}

/** Coming into Koofr, and leaving it. */
function Account({ koofr: { who, asking, problem, online, enter, leave }, busy, seen }: { koofr: InKoofr; busy: boolean; seen?: (section: HTMLElement | null) => void }) {
  const [typed, setTyped] = useState({ user: '', password: '' });
  const [box, confirm] = useConfirm();
  if (who === undefined) return null;
  const submit = (e: FormEvent) => { e.preventDefault(); enter(typed.user, typed.password); };
  const out = async () => {
    if (await confirm({ title: tr`Sair do Koofr?`, said: [tr`A senha é apagada deste aparelho. Os livros ficam.`], yes: tr`Sair do Koofr`, danger: true })) { setTyped({ user: '', password: '' }); leave(); }
  };
  return (
    <section ref={seen} className="border-t border-line pt-4 space-y-3 text-sm" aria-label={tr`Conta do Koofr`}>
      <h2 className="title">Koofr</h2>
      {!who ? (
        <form className="space-y-2" onSubmit={submit}>
          <p>{trn`Traz sem cabo os livros que o computador enviou. Crie uma senha de aplicativo só para este aparelho em ${<b className="select-text break-all">app.koofr.net/app/admin/preferences/password</b>}, e não use a da sua conta. Ela fica só aqui. O computador fica sabendo quais livros estão neste aparelho e, como os seus outros aparelhos, recebe as suas correções de citações e os seus quadros.`}</p>
          <div className="flex flex-wrap gap-2">
            <input className="field !text-base flex-1 min-w-56" type="email" autoComplete="off" aria-label={tr`E-mail do Koofr`} placeholder={tr`E-mail do Koofr`} value={typed.user} onChange={(e) => setTyped({ ...typed, user: e.target.value })} />
            <input className="field !text-base flex-1 min-w-56" type="password" autoComplete="off" aria-label={tr`Senha de aplicativo do Koofr`} placeholder={tr`Senha de aplicativo`} value={typed.password} onChange={(e) => setTyped({ ...typed, password: e.target.value })} />
            <button className="btn btn-primary" disabled={asking || !typed.user.trim() || !typed.password.trim()} data-looking={asking || undefined}>{asking ? tr`Entrando…` : tr`Entrar no Koofr`}</button>
          </div>
          {!online ? <p className="text-muted" data-offline>{tr`Sem internet. Para entrar no Koofr, espere ela voltar.`}</p> : problem && <p className="error" role="alert">{problem}</p>}
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1 min-w-56 break-words">{trn`Conta ${<b>{who.user}</b>}.`}</p>
          <button className="btn" disabled={busy || asking} onClick={out}>{tr`Sair do Koofr`}</button>
        </div>
      )}
      {box}
    </section>
  );
}

/** The languages that were downloaded to translate, when there are any. */
function Languages({ busy, onChanged }: { busy: boolean; onChanged: () => void }) {
  const [size, setSize] = useState(0);
  const [problem, setProblem] = useState('');
  const [box, confirm] = useConfirm();
  const count = () => taken().then(setSize, () => {});
  useEffect(() => { count(); }, []);
  const erase = async () => {
    if (!(await confirm({ title: tr`Apagar os idiomas baixados?`, said: [tr`Isto libera ${mb(size)}. Para traduzir de novo, será preciso baixá-los outra vez.`], yes: tr`Apagar os idiomas`, danger: true }))) return;
    setProblem('');
    try { await forget(); } catch (e) { setProblem(said(e)); }
    await count();
    onChanged();
  };
  if (!size && !problem) return null;
  return (
    <section className="border-t border-line pt-4 space-y-3 text-sm" aria-label={tr`Tradução`}>
      <h2 className="title">{tr`Tradução`}</h2>
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 min-w-56">{tr`Os idiomas para traduzir ocupam ${mb(size)}.`}</p>
        <button className="btn" disabled={busy} onClick={erase}>{tr`Apagar os idiomas`}</button>
      </div>
      {problem && <p className="error" role="alert">{problem}</p>}
      {box}
    </section>
  );
}

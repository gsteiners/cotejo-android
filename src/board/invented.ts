// A board as full as a large one gets, to see how the device copes with it: invented cards, about the theatre, and invented pictures. Only of the prototype.
import { Drawn, Picture, draw, jpegOf } from '../cards';
import { COLORS } from '../marks';

const [CARDS, PICTURES, COLUMNS] = [100, 20, 7];
const WHO = ['O empresário', 'A primeira atriz', 'O ponto', 'O cenógrafo', 'A companhia', 'O crítico do jornal', 'O maestro', 'A bilheteria'];
const DID = ['anunciou a estreia', 'recusou o papel', 'mandou refazer o cenário', 'cobrou o aluguel da sala', 'pediu mais ensaios', 'elogiou o segundo ato', 'trocou a peça da semana', 'fechou as contas da temporada'];
const WHEN = ['na véspera da estreia', 'antes de a sala encher', 'quando faltou luz no palco', 'depois de três noites vazias', 'na última récita', 'sem avisar o elenco'];
const pick = <T,>(all: T[], n: number) => all[n % all.length];

/** As a scan of a poster: many small things, so that it takes as much as a real one. */
async function poster(n: number): Promise<Picture> {
  const canvas = Object.assign(document.createElement('canvas'), { width: 820, height: 560 + (n % 4) * 160 });
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#efe6d0';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 5000; i++) {
    pen.fillStyle = `hsl(${(n * 47 + i) % 360} 30% ${30 + (i % 50)}% / 0.35)`;
    pen.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 2 + Math.random() * 9, 2 + Math.random() * 9);
  }
  pen.fillStyle = '#1e1e1e';
  pen.font = 'bold 64px Georgia, serif';
  pen.fillText(`N.º ${n + 1}`, 60, 120);
  const made = await jpegOf(canvas, canvas.width);
  canvas.width = canvas.height = 0;
  if (!made) throw new Error('canvas');
  return made;
}

/** `file` and `pages` are of the book that is open, so that a touch on a card goes to one of its pages: there is no highlight to go to. */
export async function invented(file: string, pages: number, reader: string): Promise<Drawn> {
  const card = (n: number) => ({
    highlight: '', file, page: 1 + (n * 7) % Math.max(1, pages), area: null, color: pick(COLORS, n)[0], codes: [`teatro/${pick(['público', 'elenco', 'cenário', 'dinheiro'], n)}`],
    text: Array.from({ length: 1 + (n % 4) }, (_, i) => `${pick(WHO, n + i)} ${pick(DID, n * 3 + i)} ${pick(WHEN, n + 2 * i)}.`).join(' '),
    comment: n % 3 ? '' : 'Comparar com a temporada anterior.', said: `(Inventado, ${1880 + (n % 40)}, p. ${1 + n})`,
  });
  const title = 'Livro inventado para o teste';
  const all: Drawn = { elements: [], files: {} };
  const feet = Array.from({ length: COLUMNS }, () => 0);
  const add = (one: Drawn) => {
    const column = feet.indexOf(Math.min(...feet));
    for (const e of one.elements) all.elements.push({ ...e, x: (e.x as number) + column * 480, y: (e.y as number) + feet[column] });
    feet[column] += Math.max(...one.elements.map((e) => (e.y as number) + e.height)) + 40;
    Object.assign(all.files, one.files);
  };
  for (let n = 0; n < CARDS; n++) {
    add(draw([card(n)], title, reader));
    if (n % 5 || n / 5 >= PICTURES) continue;
    const picture = await poster(n / 5);
    add(draw([{ ...card(n), text: '', area: [0, 0, picture.width / 2, picture.height / 2] }], title, reader, picture));
  }
  return all;
}

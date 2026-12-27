// The pictures of the crops of a PDF, taken from its pages: Zotero sends only where each one is. Also those of its figures, of which the package says the same.
import type { Line } from './line';
import type { Box, Crop } from './marks';
import { PDFDocumentProxy, drawPart, letGo } from './pdf';

const LEAST = 700; // pixels across: enough for the panel, so that what was drawn for the list serves there too
const SHARPEST = 6; // pixels for each point of the page, as in Cotejo: a scan has no more to show
const ROOM = 16_000_000; // bytes of the pictures that are kept
const REST = 3000; // ms that the images of a page that is not near the screen wait for another crop of it

/** A picture that was made. `most` is that there is none better. */
interface Kept { blob: Blob; width: number; most: boolean }

export class Crops {
  private kept = new Map<string, Kept>();
  /** The page whose images pdf.js has only because of a crop. */
  private held = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** `line` is that of the pages, as they are drawn by the same worker. */
  constructor(private doc: PDFDocumentProxy, private line: Line, private sizes: { width: number; height: number }[]) {}

  /** What a crop takes of its page, or null if it is not on it. */
  areaOf({ page, box: [x0, y0, x1, y1] }: Crop): Box | null {
    const size = this.sizes[page - 1];
    if (!size) return null;
    const area: Box = [Math.max(0, x0), Math.max(0, y0), Math.min(size.width, x1), Math.min(size.height, y1)];
    return area[2] > area[0] && area[3] > area[1] ? area : null;
  }

  /** The size of what is seen, in points: a figure that lies on its side is turned. */
  sidesOf(crop: Crop): { width: number; height: number } | null {
    const area = this.areaOf(crop);
    if (!area) return null;
    const [across, down] = [area[2] - area[0], area[3] - area[1]];
    return crop.turn ? { width: down, height: across } : { width: across, height: down };
  }

  /**
   * Gives the picture of a crop, this many pixels wide. If there is one that is not so sharp it comes first, and `last` says that no other will.
   * The function returned gives up.
   */
  ask(crop: Crop, width: number, done: (picture: Blob, last: boolean) => void, failed: () => void): () => void {
    const area = this.areaOf(crop);
    if (!area) { failed(); return () => {}; }
    const { turn = 0 } = crop;
    const [x0, y0, x1, y1] = area;
    const key = [crop.page, ...area, turn].join('|');
    const { width: wide, height: high } = this.sidesOf(crop)!;
    const wanted = Math.min(width, wide * SHARPEST);
    let [gone, given, leave] = [false, 0, () => {}];
    const give = ({ blob, width, most }: Kept) => {
      if (gone || width <= given) return;
      given = width;
      done(blob, most || width >= wanted);
    };
    const known = this.kept.get(key);
    if (known) give(known);
    if (known && (known.most || known.width >= wanted)) return () => {};
    const make = async (canvas: HTMLCanvasElement, most: boolean) => {
      const { width } = canvas;
      const blob = await new Promise<Blob | null>((made) => canvas.toBlob(made, 'image/webp', 0.9));
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error('The picture was not made');
      const picture = { blob, width, most };
      this.keep(key, picture);
      give(picture);
    };
    const wrong = () => { if (!gone && !given) failed(); };
    /** From the page itself, if it is drawn: it takes no time, and a scan may take seconds. Gives whether nothing better is needed. */
    const copied = () => {
      const page = pageOf(crop.page);
      if (!page) return false;
      const by = page.width / this.sizes[crop.page - 1].width;
      const there = wide * by;
      const enough = there >= wanted;
      if (there <= given) return enough;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(Math.min(there, Math.max(wanted, LEAST))));
      canvas.height = Math.max(1, Math.round((canvas.width * high) / wide));
      const pen = canvas.getContext('2d')!;
      pen.imageSmoothingQuality = 'high';
      // From the points of the page to the picture.
      const [across, down] = [canvas.width / wide, canvas.height / high];
      if (turn > 0) pen.setTransform(0, down, -across, 0, y1 * across, -x0 * down);
      else if (turn < 0) pen.setTransform(0, -down, across, 0, -y0 * across, x1 * down);
      else pen.setTransform(across, 0, 0, down, -x0 * across, -y0 * down);
      pen.drawImage(page, x0 * by, y0 * by, (x1 - x0) * by, (y1 - y0) * by, x0, y0, x1 - x0, y1 - y0);
      make(canvas, false).catch(wrong);
      return enough;
    };
    if (!copied()) leave = this.line.ask({ onScreen: true, after: 0, aside: true }, (ended) => {
      if (copied()) { ended(); return () => {}; } // the page was drawn meanwhile
      const asked = Math.min(wide * SHARPEST, Math.max(wanted, LEAST));
      const stop = drawPart(this.doc, crop.page, area, this.sizes[crop.page - 1], turn, asked, (canvas) => {
        ended();
        this.rest(crop.page);
        make(canvas, asked === wide * SHARPEST || canvas.width < Math.floor(asked)).catch(wrong);
      }, () => { ended(); this.rest(crop.page); wrong(); });
      return () => { stop(); this.rest(crop.page); };
    }).leave;
    return () => { gone = true; leave(); };
  }

  private keep(key: string, picture: Kept) {
    if ((this.kept.get(key)?.width ?? 0) >= picture.width) return;
    this.kept.delete(key);
    this.kept.set(key, picture);
    let all = 0;
    for (const { blob } of this.kept.values()) all += blob.size;
    for (const [old, { blob }] of this.kept) {
      if (all <= ROOM || old === key) break;
      this.kept.delete(old);
      all -= blob.size;
    }
  }

  /** The images of a page near the screen are freed when it leaves; those of another one, here. */
  private rest(page: number) {
    if (this.held && this.held !== page) this.free();
    this.held = page;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.free(), REST);
  }
  private free() {
    if (this.held && !document.querySelector(`.sheet[data-page="${this.held}"]`)) letGo(this.doc, this.held);
    this.held = 0;
  }
}

/** The sharpest drawing of a page that is on the screen or near it: with the screen divided there may be two. */
const pageOf = (page: number) => [...document.querySelectorAll<HTMLCanvasElement>(`.sheet[data-page="${page}"] .drawn canvas`)].filter((c) => c.width > 0).sort((a, b) => b.width - a.width)[0];

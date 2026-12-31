// The pages of a PDF in small, for the grid of them (`Thumbnails.tsx`). Each is drawn once while the book is open: that of a scan may take seconds.
import type { Line, Turn } from './line';
import { PDFDocumentProxy, draw, letGo } from './pdf';

/** Pixels across, always the same, so that turning the screen draws none again: enough for the widest place that the grid gives them. */
const PIXELS = 340;
const ROOM = 12_000_000; // bytes of those that are kept: about a thousand pages

export class Thumbs {
  private kept = new Map<number, Blob>();
  private bytes = 0;

  /** `line` is that of the pages, as they are drawn by the same worker, and those go first. */
  constructor(private doc: PDFDocumentProxy, private line: Line) {}

  /** Gives the picture of a page, now if there is one, or when its turn comes. */
  ask(page: number, turn: Turn, done: (picture: Blob) => void, failed: () => void): Pick<ReturnType<Line['ask']>, 'move' | 'leave'> {
    const known = this.kept.get(page);
    if (known) { done(known); return { move: () => {}, leave: () => {} }; }
    let gone = false;
    const wrong = () => { if (!gone) failed(); };
    const make = async (canvas: HTMLCanvasElement) => {
      const blob = await new Promise<Blob | null>((made) => canvas.toBlob(made, 'image/webp', 0.8));
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error('The picture was not made');
      this.keep(page, blob); // also if nobody waits for it any more: the grid may come back to it
      if (!gone) done(blob);
    };
    const asked = this.line.ask({ ...turn, aside: true }, (ended) => {
      const stop = draw(this.doc, page, PIXELS / devicePixelRatio, (canvas) => { ended(); this.free(page); make(canvas).catch(wrong); }, () => { ended(); this.free(page); wrong(); });
      return () => { stop(); this.free(page); };
    });
    return { move: (to) => asked.move({ ...to, aside: true }), leave: () => { gone = true; asked.leave(); } };
  }

  private keep(page: number, picture: Blob) {
    this.bytes += picture.size - (this.kept.get(page)?.size ?? 0);
    this.kept.delete(page);
    this.kept.set(page, picture);
    for (const [old, { size }] of this.kept) {
      if (this.bytes <= ROOM || old === page) break;
      this.kept.delete(old);
      this.bytes -= size;
    }
  }

  /** The images of a page near the reading are freed when it leaves; those of the others, at once, or the whole book would be in memory. */
  private free(page: number) { if (!document.querySelector(`.sheet[data-page="${page}"]`)) letGo(this.doc, page); }
}

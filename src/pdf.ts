import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs?worker&inline';
import { tr } from './lang';

export type { PDFDocumentProxy };

/** What pdf.js fetches when a book needs it: the decoders of scanned pages, and the fonts a PDF may leave out. */
const FILES = import.meta.glob<string>(
  ['../node_modules/pdfjs-dist/wasm/{jbig2,openjpeg,qcms_bg}.wasm', '../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}'],
  { query: '?url&inline', import: 'default', eager: true },
);

class Inside {
  async fetch({ filename }: { filename: string }) {
    const found = Object.entries(FILES).find(([path]) => path.endsWith(`/${filename}`));
    if (!found) throw new Error(tr`Falta ${filename}`);
    return Uint8Array.from(atob(found[1].slice(found[1].indexOf(',') + 1)), (c) => c.charCodeAt(0));
  }
}

/** Gives pdf.js the parts of the file it asks for, so a book of hundreds of megabytes is never whole in memory. */
class Parts extends pdfjs.PDFDataRangeTransport {
  read = 0;
  constructor(private file: Blob, private failed: (e: unknown) => void) { super(file.size, null); }
  async requestDataRange(begin: number, end: number) {
    try {
      const chunk = new Uint8Array(await this.file.slice(begin, end).arrayBuffer());
      this.read += chunk.length;
      this.onDataRange(begin, chunk);
    } catch (e) {
      this.failed(e); // the file was moved, or the app that lends it closed it
    }
  }
}

const MAX_PIXELS = 8_000_000; // of one page: a tablet has little memory for pictures
/** An image with more than this is read at half its size, or less: a scan may have four times what is drawn. What is left has never much less than `MAX_PIXELS`. */
const LARGE = 3.5 * MAX_PIXELS;

export async function openPdf(file: Blob, failed: (e: unknown) => void) {
  pdfjs.GlobalWorkerOptions.workerPort ??= new PdfWorker();
  const parts = new Parts(file, failed);
  const doc = await pdfjs.getDocument({
    range: parts, rangeChunkSize: 1 << 18, disableAutoFetch: true, disableStream: true, useWorkerFetch: false, BinaryDataFactory: Inside,
    canvasMaxAreaInBytes: LARGE * 4, cMapUrl: 'inside/', standardFontDataUrl: 'inside/', wasmUrl: 'inside/',
  }).promise;
  return { doc, bytesRead: () => parts.read };
}

/** Frees the images of a page, which are kept while it is near the screen so that a zoom does not decode them again. */
export const letGo = async (doc: PDFDocumentProxy, num: number) => { try { (await doc.getPage(num)).cleanup(); } catch { /* the book was closed */ } };

type Size = { width: number; height: number };
/** Draws a page, or the part of it that `frame` says, in a canvas of its own. `turn` is by how many quarters it is turned, as the hands of a clock go. The function returned gives up. */
function render(doc: PDFDocumentProxy, num: number, frame: (size: Size) => { scale: number; left: number; top: number; width: number; height: number; turn?: number }, done: (canvas: HTMLCanvasElement, size: Size, ms: number) => void, failed: (e: unknown) => void) {
  let stop = () => {};
  let given = false;
  const start = performance.now();
  (async () => {
    const page = await doc.getPage(num);
    if (given) return;
    const size = page.getViewport({ scale: 1 });
    const { scale, left, top, width, height, turn = 0 } = frame(size);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(width));
    canvas.height = Math.max(1, Math.floor(height));
    const task = page.render({ canvas, viewport: page.getViewport({ scale, rotation: (page.rotate + 90 * turn + 360) % 360, offsetX: -left, offsetY: -top }) });
    stop = () => task.cancel();
    await task.promise;
    if (!given) done(canvas, { width: size.width, height: size.height }, performance.now() - start);
  })().catch((e) => { if (!given) failed(e); });
  return () => { given = true; stop(); };
}

/** Draws a page to be shown with this width, in pixels of the page of the browser. */
export const draw = (doc: PDFDocumentProxy, num: number, width: number, ...then: [Parameters<typeof render>[3], Parameters<typeof render>[4]]) => render(doc, num, (size) => {
  const scale = Math.min((width * devicePixelRatio) / size.width, Math.sqrt(MAX_PIXELS / (size.width * size.height)));
  return { scale, left: 0, top: 0, width: size.width * scale, height: size.height * scale };
}, ...then);

/**
 * Draws only a rectangle of a page as it is seen, this many pixels wide. `whole` is the size of the page in the units of the rectangle. What is read
 * upwards (`turn` 1) or downwards (-1) is turned, and `width` is then of what comes out.
 */
export const drawPart = (doc: PDFDocumentProxy, num: number, [x0, y0, x1, y1]: number[], whole: Size, turn: 0 | 1 | -1, width: number, ...then: [Parameters<typeof render>[3], Parameters<typeof render>[4]]) => render(doc, num, (size) => {
  const [left, top, right, bottom] = turn > 0 ? [whole.height - y1, x0, whole.height - y0, x1] : turn < 0 ? [y0, whole.width - x1, y1, whole.width - x0] : [x0, y0, x1, y1];
  const by = Math.min(width / (right - left), Math.sqrt(MAX_PIXELS / ((right - left) * (bottom - top))));
  return { scale: (by * whole.width) / size.width, left: left * by, top: top * by, width: (right - left) * by, height: (bottom - top) * by, turn };
}, ...then);

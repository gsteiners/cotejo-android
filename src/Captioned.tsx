import { CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import type { Book } from './book';
import { CropPicture } from './CropPicture';
import type { Crops } from './crops';
import { Enlarged } from './Enlarged';
import { Shown, figuresOf } from './figures';
import { tr } from './lang';
import { Picture, fill } from './pictures';
import type { Range } from './text';

/** A picture of an EPUB, which is taken from the file only when it is seen. Its size is known before: `tall` is the most that it may have, and `style` is for who says it. */
export function BookPicture({ file, picture, tall, style }: { file: Blob; picture: Picture; tall?: string; style?: CSSProperties }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let off = () => {};
    const watch = new IntersectionObserver((seen) => {
      if (!seen.at(-1)!.isIntersecting) return;
      watch.disconnect();
      off = fill(box.current!, file, picture);
    });
    watch.observe(box.current!);
    return () => { watch.disconnect(); off(); };
  }, [file, picture]);
  const { width, height } = picture;
  return <span ref={box} className="picture block" style={style ?? { width: `min(100%, ${width}px, ${tall} * ${width / height})`, aspectRatio: `${width} / ${height}` }} />;
}

/**
 * The figures whose caption is in a highlight or in a citation (`cited`), beside its text. A touch shows one alone, to be made larger, unless they are
 * `small`, in a row of a list that has a touch of its own.
 */
export function CaptionedFigures({ book, file, crops, passage, cited = false, small = false }: { book: Book; /** The EPUB, which has the pictures. */ file: Blob; /** None in an EPUB. */ crops: Crops | null; passage: Range | null; cited?: boolean; small?: boolean }) {
  const [enlarged, setEnlarged] = useState<Shown | null>(null);
  const shown = useMemo(() => (passage ? figuresOf(book, passage, cited).filter(({ crop }) => !crop || crops?.areaOf(crop)) : []), [book.contents, book.figures, passage?.flat().join(), cited, crops]);
  if (!shown.length) return null;
  const many = shown.length > 1;
  const tall = small ? (many ? '4rem' : '6rem') : many ? '20vh' : '30vh';
  const drawn = ({ crop, picture }: Shown, style?: CSSProperties) => (crop ? <CropPicture crops={crops!} crop={crop} figure tall={tall} style={style} /> : <BookPicture file={file} picture={picture} tall={tall} style={style} />);
  const sides = enlarged && (enlarged.crop ? crops!.sidesOf(enlarged.crop)! : enlarged.picture);
  return (
    <span data-figures={shown.length} className={many ? 'grid grid-cols-2 gap-2' : 'block'}>
      {shown.map((s, i) => (small ? <span key={i} className="block min-w-0">{drawn(s)}</span>
        : <button key={i} className="block w-full min-w-0" aria-label={tr`Ampliar a figura`} onClick={(e) => { if (!e.currentTarget.querySelector('[data-missing]')) setEnlarged(s); }}>{drawn(s)}</button>))}
      {enlarged && <Enlarged name={saidIn(book, enlarged.caption)} picture={sides!} onClose={() => setEnlarged(null)}>{(style) => drawn(enlarged, style)}</Enlarged>}
    </span>
  );
}

/** The caption, which goes over the figure that is shown alone. */
const saidIn = ({ contents }: Book, [[page, start], [last, end]]: Range) => contents[page - 1].text.slice(start, page === last ? end : undefined).replace(/\s+/g, ' ').trim();

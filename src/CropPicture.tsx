import { CSSProperties, useEffect, useRef, useState } from 'react';
import type { Crops } from './crops';
import { tr } from './lang';
import type { Crop } from './marks';

/** The picture of a crop, which is made only when it is seen. Its place is kept until it comes: `tall` is the most that it may have, and `style` is for who says its size. */
export function CropPicture({ crops, crop, tall, style, className = '' }: { crops: Crops; crop: Crop; tall?: string; style?: CSSProperties; className?: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState('');
  const area = crops.areaOf(crop);
  const [failed, setFailed] = useState(!area);
  const where = [crop.page, ...crop.box].join('|');
  useEffect(() => {
    if (failed) return;
    let stop = () => {};
    const watch = new IntersectionObserver((seen) => {
      stop();
      stop = !seen.at(-1)!.isIntersecting ? () => {} : crops.ask(crop, el.current!.clientWidth * devicePixelRatio, (picture, last) => {
        if (last) watch.disconnect();
        setSrc(URL.createObjectURL(picture));
      }, () => { watch.disconnect(); setFailed(true); });
    });
    watch.observe(el.current!);
    return () => { watch.disconnect(); stop(); };
  }, [crops, where, style?.width, failed]);
  useEffect(() => () => URL.revokeObjectURL(src), [src]);
  if (failed) return <span className="block text-xs text-muted">{tr`Não consegui desenhar este recorte.`}</span>;
  const [wide, high] = [area![2] - area![0], area![3] - area![1]];
  return (
    <span ref={el} data-picture-of={where} className={`picture block ${className}`} style={style ?? { width: `min(100%, ${wide * 3}px, ${tall} * ${wide / high})`, aspectRatio: `${wide} / ${high}` }}>
      {src && <img src={src} alt={tr`Recorte da página`} draggable={false} />}
    </span>
  );
}

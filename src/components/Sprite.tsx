import { useEffect, useRef } from 'react';
import { useAsset } from '../utils/assetLoader';
import type { DrawFn } from '../utils/fallbackArt';

interface Props {
  src?: string;
  width: number;
  height: number;
  /** 이미지가 없을 때의 Canvas 폴백. 생략하면 빈 자리로 둡니다(대체 그림을 쓰지 않음). */
  draw?: DrawFn;
  /** draw 함수의 입력이 바뀔 때 다시 그리기 위한 키 */
  drawKey?: string | number;
  alt?: string;
  className?: string;
  fit?: 'contain' | 'cover';
}

/** 이미지가 있으면 <img>, 없으면 Canvas 폴백 드로잉을 렌더합니다. */
export function Sprite({ src, width, height, draw, drawKey, alt = '', className = '', fit = 'contain' }: Props) {
  const status = useAsset(src);
  if (src && status === 'loaded') {
    return <img src={src} alt={alt} width={width} height={height} draggable={false} className={className} style={{ width, height, objectFit: fit }} />;
  }
  if (!draw) return <div aria-hidden className={className} style={{ width, height }} />;
  return <FallbackCanvas width={width} height={height} draw={draw} drawKey={drawKey} className={className} label={alt} />;
}

export function FallbackCanvas({ width, height, draw, drawKey, className = '', label }: { width: number; height: number; draw: DrawFn; drawKey?: string | number; className?: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(width * dpr);
    c.height = Math.round(height * dpr);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    draw(ctx, width, height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, drawKey]);
  return <canvas ref={ref} role="img" aria-label={label} className={className} style={{ width, height }} />;
}

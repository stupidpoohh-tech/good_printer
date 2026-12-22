import { useEffect, useRef, useState } from 'react';
import type { Handoff } from '../state/gameMachine';

/** 상단 합계: 바뀐 값까지 빠르게 숫자가 올라감 */
export function useCountUp(value: number, ms = 420): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const shownRef = useRef(value);
  shownRef.current = shown;
  useEffect(() => {
    from.current = shownRef.current;
    if (from.current === value) return;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - (1 - t) * (1 - t);
      setShown(Math.round((from.current + (value - from.current) * eased) / 10) * 10);
      if (t < 1) raf = requestAnimationFrame(step);
      else setShown(value);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

/**
 * 건넨 손님 곁에 뜨는 보상 숫자. 입력을 막지 않음(pointer-events:none).
 * 등장 150ms · 유지 550ms · 떠오르며 사라짐 400ms
 */
export function RewardPop({ handoff }: { handoff: Handoff }) {
  const r = handoff.result;
  if (r.walkout) return null;
  const grade = r.tags.length ? 'miss' : r.perfect ? 'perfect' : 'good';
  const bay = handoff.order.bay ?? 1;
  return (
    <div className={'reward-pop ' + grade} style={{ left: 66.5 + 13 * bay + '%' }} aria-hidden="true">
      {grade !== 'miss' && (
        <span className="coin-spin">
          <svg viewBox="0 0 20 20" shapeRendering="crispEdges">
            <path d="M6 1h8v1h2v1h1v2h1v2h1v6h-1v2h-1v2h-1v1h-2v1H6v-1H4v-1H3v-2H2v-2H1V7h1V5h1V3h1V2h2z" fill="#111" />
            <path d="M6 3h8v1h1v1h1v2h1v6h-1v2h-1v1h-1v1H6v-1H5v-1H4v-2H3V7h1V5h1V4h1z" fill="#FFD21F" />
          </svg>
        </span>
      )}
      <b>{(r.net >= 0 ? '+' : '-') + Math.abs(r.net).toLocaleString('ko-KR')}원</b>
      {grade === 'perfect' && <em>PERFECT</em>}
      {grade === 'miss' && <em>{r.tags[0]}</em>}
      {grade === 'perfect' && [0, 1, 2, 3].map((i) => <i key={i} className={'spark p' + i} />)}
    </div>
  );
}

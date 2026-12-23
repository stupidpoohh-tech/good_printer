import { useEffect } from 'react';
import { useGame, useGameStore } from '../state/store';
import { useLayoutMode } from '../state/layout';
import { formatWon } from '../utils/scoring';
import { loadCareer } from '../utils/career';
import { visitCounts } from '../utils/notebook';
import { TodayMet } from './Notebook';
import { saveDayResult } from '../utils/api';
import { Workshop } from './Office';

const savedResults = new WeakSet<object>();

/** 하루 마감 결과 */
export function DayEndModal({ onNext, onRetry, onTitle }: { onNext: () => void; onRetry: () => void; onTitle: () => void }) {
  const r = useGame((g) => g.dayResult);
  useEffect(()=>{
    if(r && !savedResults.has(r)){savedResults.add(r);void saveDayResult(r)}
  },[r]);

  const mobile = useLayoutMode() === 'mobile';
  if (!r) return null;
  const rows: [string, number][] = [
    ['매출', r.revenue],
    ['팁', r.tips],
    ['비용(오류·토너)', -r.costs],
  ];

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-night/55">
      <div className={`anim-pop panel shift-report flex gap-5 p-6 ${mobile ? 'w-[660px] flex-col' : 'w-[920px]'}`}>
        <div className="flex-1">
          <div className="text-[13px] font-bold text-ink-soft">{r.dateKey} 제본실 업무 마감</div>
          <div className="mt-1 flex items-center gap-3">
            <h2 className="text-[30px] font-black">Day {r.day} 퇴근</h2>
          </div>
          <div className="mt-4 flex flex-col gap-1">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between text-[16px]">
                <span className="text-ink-soft">{k}</span>
                <span className="font-bold tabular-nums">{formatWon(v)}</span>
              </div>
            ))}
            <div className="mt-1 flex justify-between border-t-2 border-ink pt-1 text-[22px] font-black">
              <span>순매출</span>
              <span className="tabular-nums">{formatWon(r.net)}</span>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2 text-center">
            {[
              ['응대', r.stats.served],
              ['완벽', r.stats.perfect],
              ['오류', r.stats.errors],
              ['이탈', r.stats.walkouts],
            ].map(([k, v]) => (
              <div key={k} className="rounded-[10px] bg-cream py-1">
                <div className="text-[11px] font-bold text-ink-soft">{k}</div>
                <div className="text-[20px] font-black tabular-nums">{v}</div>
              </div>
            ))}
          </div>
          <TodayMet />
          <div className="mt-5 flex gap-2">
            {r.passed ? (
              <button className="btn btn-primary h-11 flex-1 text-[16px]" onClick={onNext}>
                다음 날 (Day {r.day + 1})
              </button>
            ) : (
              <button className="btn btn-primary h-11 flex-1 text-[16px]" onClick={onRetry}>
                Day {r.day} 다시 도전
              </button>
            )}
            {r.passed && (
              <button className="btn h-11 px-4 text-[14px]" onClick={onRetry}>
                재도전
              </button>
            )}
            <button className="btn h-11 px-4 text-[14px]" onClick={onTitle}>
              타이틀
            </button>
          </div>
        </div>

        <Workshop embedded/>
      </div>
    </div>
  );
}

export function useDayEndActions() {
  const dispatch = useGameStore((s) => s.dispatch);
  const result = useGame((g) => g.dayResult);
  const dateKey = useGame((g) => g.dateKey);
  return {
    next: () => result && dispatch({ type: 'START_DAY', day: result.day + 1, dateKey, career: loadCareer(), visits: visitCounts() }),
    retry: () => result && dispatch({ type: 'START_DAY', day: result.day, dateKey, career: loadCareer(), visits: visitCounts() }),
    title: () => dispatch({ type: 'QUIT_TO_TITLE' }),
  };
}

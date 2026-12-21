import { useEffect, useState } from 'react';
import { useGame, useGameStore } from '../state/store';
import { useLayoutMode } from '../state/layout';
import { formatWon } from '../utils/scoring';
import { createShareCode, fetchLeaderboard, getNickname, saveDayResult, setNickname, type ScoreEntry } from '../utils/api';

/** 주문 1건 정산 (1.5초 표시) */
export function SettlementModal() {
  const phase = useGame((g) => g.phase);
  const r = useGame((g) => g.settlement);
  if (phase !== 'SETTLEMENT' || !r) return null;
  const ok = r.tags.length === 0;
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center rounded-[11px] bg-cream/75">
      <div key={r.orderId} className={`anim-pop panel w-[420px] px-5 py-4 ${ok ? '' : 'anim-shake'}`} role="status">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-bold text-ink-soft">
            정산 · {r.customerName}
          </span>
          <span className="rounded-full border-2 border-ink px-3 text-[15px] font-black" style={{ background: r.perfect ? 'var(--color-mint)' : ok ? 'var(--color-butter)' : '#FFB3B3' }}>
            {r.walkout ? '손님 이탈' : r.perfect ? 'PERFECT!' : ok ? 'GOOD' : '오류'}
          </span>
        </div>
        {r.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-[6px]">
            {r.tags.map((t) => (
              <span key={t} className="chip border-alert bg-[#FFF0EE] text-[14px] text-alert">
                {t}
              </span>
            ))}
          </div>
        )}
        <div className="mt-3 grid grid-cols-4 gap-2 text-center">
          {[
            ['매출', r.revenue, ''],
            ['팁', r.tip, 'text-[#00A866]'],
            ['오류 비용', -r.cost, 'text-alert'],
            ['합계', r.net, 'font-black'],
          ].map(([label, v, cls]) => (
            <div key={label as string} className="rounded-[10px] bg-cream py-1">
              <div className="text-[11px] font-bold text-ink-soft">{label}</div>
              <div className={`text-[16px] font-bold tabular-nums ${cls}`}>{formatWon(v as number)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const savedResults = new WeakSet<object>();

/** 하루 마감 결과 */
export function DayEndModal({ onNext, onRetry, onTitle }: { onNext: () => void; onRetry: () => void; onTitle: () => void }) {
  const r = useGame((g) => g.dayResult);
  const [board, setBoard] = useState<{ entries: ScoreEntry[]; source: string } | null>(null);
  const [code, setCode] = useState<string>('');
  const [nick, setNick] = useState(getNickname());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!r) return;
    let alive = true;
    setCode('');
    setCopied(false);
    // 같은 결과를 두 번 저장하지 않도록(StrictMode 이중 실행·재마운트 대비)
    const save = savedResults.has(r) ? Promise.resolve() : (savedResults.add(r), saveDayResult(r));
    save
      .then(() => fetchLeaderboard(r.dateKey))
      .then((b) => alive && setBoard(b));
    createShareCode(r).then((c) => alive && setCode(c));
    return () => {
      alive = false;
    };
  }, [r]);

  const mobile = useLayoutMode() === 'mobile';
  if (!r) return null;
  const rows: [string, number][] = [
    ['매출', r.revenue],
    ['팁', r.tips],
    ['비용(오류·토너)', -r.costs],
  ];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`굿프린터, 그레잇프린터 Day ${r.day} · ${formatWon(r.net)} · ${code}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-night/55">
      <div className={`anim-pop panel flex gap-5 p-6 ${mobile ? 'w-[660px] flex-col' : 'w-[760px]'}`}>
        <div className="flex-1">
          <div className="text-[13px] font-bold text-ink-soft">{r.dateKey} 영업 마감</div>
          <div className="mt-1 flex items-center gap-3">
            <h2 className="text-[30px] font-black">Day {r.day}</h2>
            <span className="rounded-full border-[3px] border-ink px-3 text-[18px] font-black" style={{ background: r.passed ? 'var(--color-mint)' : '#FFB3B3' }}>
              {r.passed ? '목표 달성' : '목표 미달'}
            </span>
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
            <div className="flex justify-between text-[14px] text-ink-soft">
              <span>목표</span>
              <span className="tabular-nums">{formatWon(r.target)}</span>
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

        <div className={`flex flex-col rounded-[14px] border-[3px] border-ink bg-cream p-3 ${mobile ? 'min-h-[260px] w-full' : 'w-[280px]'}`}>
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-black">오늘의 랭킹</span>
            <span className="text-[11px] text-ink-soft">{board?.source === 'remote' ? '온라인' : '이 기기'}</span>
          </div>
          <ol className="mt-2 flex flex-1 flex-col gap-[3px] text-[13px]">
            {board?.entries.slice(0, 7).map((e, i) => (
              <li key={`${e.at}-${i}`} className="flex justify-between gap-2">
                <span className="truncate">
                  {i + 1}. {e.name} <span className="text-ink-soft">D{e.day}</span>
                </span>
                <span className="font-bold tabular-nums">{formatWon(e.net)}</span>
              </li>
            ))}
            {!board && <li className="text-ink-soft">불러오는 중…</li>}
          </ol>
          <label className="mt-2 text-[11px] font-bold text-ink-soft">
            닉네임 (다음 기록부터 반영)
            <input
              className="mt-1 w-full rounded-[8px] border-2 border-ink bg-paper px-2 py-1 text-[13px] text-ink"
              value={nick}
              maxLength={12}
              onChange={(e) => {
                setNick(e.target.value);
                setNickname(e.target.value);
              }}
            />
          </label>
          <div className="mt-2 text-[11px] font-bold text-ink-soft">공유 코드</div>
          <div className="flex items-center gap-1">
            <code className="flex-1 truncate rounded-[8px] border-2 border-ink bg-paper px-2 py-1 text-[12px]">{code || '생성 중…'}</code>
            <button className="btn h-8 px-2 text-[12px]" onClick={copy} disabled={!code}>
              {copied ? '복사됨' : '복사'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function useDayEndActions() {
  const dispatch = useGameStore((s) => s.dispatch);
  const result = useGame((g) => g.dayResult);
  const dateKey = useGame((g) => g.dateKey);
  return {
    next: () => result && dispatch({ type: 'START_DAY', day: result.day + 1, dateKey }),
    retry: () => result && dispatch({ type: 'START_DAY', day: result.day, dateKey }),
    title: () => dispatch({ type: 'QUIT_TO_TITLE' }),
  };
}

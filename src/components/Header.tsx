import { useGame, useGameStore } from '../state/store';
import { formatClock } from '../state/gameMachine';
import { formatWon } from '../utils/scoring';
import { useLayoutMode } from '../state/layout';

export function Header() {
  const day = useGame((g) => g.day);
  const clock = useGame((g) => g.clock);
  const dayLength = useGame((g) => g.dayLength);
  const closed = useGame((g) => g.closed);
  const target = useGame((g) => g.target);
  const net = useGame((g) => g.revenue + g.tips - g.costs);
  const waiting = useGame((g) => g.queue.length + (g.active ? 1 : 0));
  const paused = useGame((g) => g.paused);
  const dispatch = useGameStore((s) => s.dispatch);
  const muted = useGameStore((s) => s.ui.muted);
  const setUi = useGameStore((s) => s.setUi);

  const progress = Math.min(1, clock / dayLength);
  const goal = Math.max(0, Math.min(1, net / target));
  const remain = Math.max(0, dayLength - clock);
  const urgent = remain < 20 && !closed;
  const mobile = useLayoutMode() === 'mobile';

  if (mobile) {
    // 목업 세로형: 1행 Day·시간·버튼 / 2행 목표·현재 매출·대기
    return (
      <header className="flex h-[96px] flex-col justify-center gap-2 border-b-[3px] border-ink bg-paper px-4 text-ink">
        <div className="flex items-center gap-3">
          <div className="chip text-[20px]">DAY {day}</div>
          <span className={`text-[26px] font-black tabular-nums ${urgent ? 'text-alert' : ''}`}>{closed ? '영업 종료' : formatClock(clock, dayLength)}</span>
          <div className="h-[14px] flex-1 overflow-hidden rounded-full border-2 border-ink bg-paper">
            <div className="h-full bg-ink" style={{ width: `${progress * 100}%` }} />
          </div>
          <button className={`btn h-[42px] w-[48px] text-[20px] ${muted ? '' : 'btn-on'}`} onClick={() => setUi({ muted: !muted })} aria-label={muted ? '사운드 켜기' : '음소거'}>
            {muted ? '×' : '♪'}
          </button>
          <button className={`btn h-[42px] w-[48px] text-[18px] ${paused ? 'btn-on' : ''}`} onClick={() => dispatch({ type: 'TOGGLE_PAUSE' })} aria-label="일시정지">
            {paused ? '▶' : 'Ⅱ'}
          </button>
          <button className="btn h-[42px] w-[42px] text-[18px]" onClick={() => setUi({ helpOpen: true })} aria-label="도움말">
            ?
          </button>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[15px] font-bold text-ink-soft">목표 {formatWon(target)}</span>
          <span className="text-[15px] font-bold text-ink-soft">/ 현재</span>
          <span className={`text-[22px] font-black tabular-nums ${net < 0 ? 'text-alert' : ''}`}>{formatWon(net)}</span>
          <div className="h-[14px] flex-1 overflow-hidden rounded-full border-2 border-ink bg-paper">
            <div className="h-full transition-[width] duration-300" style={{ width: `${goal * 100}%`, background: goal >= 1 ? 'var(--color-mint)' : 'var(--color-ink)' }} />
          </div>
          <span className="chip text-[15px]">대기 {waiting}명</span>
        </div>
      </header>
    );
  }

  return (
    <header className="flex h-[50px] items-center gap-3 border-b-[3px] border-ink bg-paper px-4 text-ink">
      <div className="chip bg-paper text-[17px]">Day {day}</div>

      {/* 영업시간 / 타이머 */}
      <div className="flex items-center gap-2">
        <span className={`text-[20px] font-black tabular-nums ${urgent ? 'text-alert' : ''}`}>{closed ? '영업 종료' : formatClock(clock, dayLength)}</span>
        <div className="relative h-3 w-[120px] overflow-hidden rounded-full border-2 border-ink bg-paper" title="09:00 ~ 18:00">
          <div className="h-full bg-ink" style={{ width: `${progress * 100}%` }} />
        </div>
        <span className="text-[12px] text-ink-soft tabular-nums">{closed ? '' : `${Math.ceil(remain)}초`}</span>
      </div>

      {/* 목표 / 현재 매출 */}
      <div className="ml-2 flex items-center gap-2">
        <span className="text-[13px] font-bold text-ink-soft">매출</span>
        <span className={`text-[19px] font-black tabular-nums ${net < 0 ? 'text-alert' : ''}`}>{formatWon(net)}</span>
        <span className="text-[13px] text-ink-soft">/ {formatWon(target)}</span>
        <div className="h-3 w-[110px] overflow-hidden rounded-full border-2 border-ink bg-paper">
          <div className="h-full transition-[width] duration-300" style={{ width: `${goal * 100}%`, background: goal >= 1 ? 'var(--color-mint)' : 'var(--color-blue)' }} />
        </div>
      </div>

      <div className="chip ml-2 bg-paper text-[15px]" title="대기 고객 수">
        대기 <span className="ml-1 tabular-nums">{waiting}</span>명
      </div>

      <div className="ml-auto flex items-center gap-2">
        <button className={`btn h-9 px-3 text-[14px] ${muted ? '' : 'btn-on'}`} onClick={() => setUi({ muted: !muted })} title="음소거 토글 (M)">
          {muted ? '× 음소거' : '♪ 사운드'}
        </button>
        <button className={`btn h-9 px-3 text-[14px] ${paused ? 'btn-on' : ''}`} onClick={() => dispatch({ type: 'TOGGLE_PAUSE' })} title="일시정지 (P / Esc)">
          {paused ? '▶ 계속' : 'Ⅱ 일시정지'}
        </button>
        <button className="btn h-9 w-9 text-[16px]" onClick={() => setUi({ helpOpen: true })} title="단축키 도움말 (?)">
          ?
        </button>
      </div>
    </header>
  );
}

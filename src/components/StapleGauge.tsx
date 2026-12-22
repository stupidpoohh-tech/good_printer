import { useGame } from '../state/store';
import { gaugePosition, GOOD_HALF, PERFECT_HALF, STAPLE_MAX_MISSES } from '../utils/scoring';
import { ASSETS } from '../data/assets';
import { Sprite } from './Sprite';
import { drawStapler } from '../utils/fallbackArt';


/** 스테이플 타이밍 게이지: GOOD / PERFECT / GOOD */
export function StapleGauge({ width: W = 340 }: { width?: number }) {
  const phase = useGame((g) => g.phase);
  const staple = useGame((g) => g.staple);
  const settlement = useGame((g) => g.settlement);
  const needsStaple = useGame((g) => !!g.active?.staple);

  const active = phase === 'STAPLING' && staple;
  const pos = active ? gaugePosition(staple.t, staple.speed) : 0.5;
  const lastResult = phase === 'SETTLEMENT' ? settlement?.staple?.result : null;
  const judgeText = active ? staple.lastJudge : lastResult;

  const goodL = (0.5 - GOOD_HALF) * W;
  const perfL = (0.5 - PERFECT_HALF) * W;

  return (
    <div className={`flex items-center gap-3 transition-opacity ${active || lastResult ? 'opacity-100' : needsStaple ? 'opacity-70' : 'opacity-35'}`}>
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-[12px] font-bold">
          <span>{active ? '지금 찍기!' : '스테이플'} {active ? <><span className="kbd ml-1">Space</span><span className="touch-only ml-1 text-ink-soft">(패널 탭)</span></> : needsStaple ? '(제본 대상)' : '(대상 아님)'}</span>
          {active && (
            <span className="text-ink-soft">
              MISS {staple.misses}/{STAPLE_MAX_MISSES}{staple.misses === 0 ? ' · 첫 실수 무료' : ''}
            </span>
          )}
        </div>
        {/* 타격 입력은 상위 출력 패널의 pointerdown 과 Space 키가 담당 */}
        <div className="relative h-[34px] overflow-hidden rounded-full border-[3px] border-ink bg-paper" style={{ width: W }} role="meter" aria-label="스테이플 게이지">
          <div className="absolute inset-y-0 bg-latte" style={{ left: goodL, width: GOOD_HALF * 2 * W }} />
          <div className="absolute inset-y-0 bg-mint" style={{ left: perfL, width: PERFECT_HALF * 2 * W }} />
          {active && <div className="absolute inset-y-[-2px] w-[6px] -translate-x-1/2 rounded-full border-2 border-paper bg-ink" style={{ left: pos * W }} />}
        </div>
        <div className="relative h-[12px] text-[10px] font-black leading-none text-ink-soft" style={{ width: W }} aria-hidden>
          <span className="absolute -translate-x-1/2" style={{ left: (goodL + perfL) / 2 - 12 }}>GOOD</span>
          <span className="absolute -translate-x-1/2 text-[#00A866]" style={{ left: W / 2 }}>PERFECT</span>
          <span className="absolute -translate-x-1/2" style={{ left: W - (goodL + perfL) / 2 + 12 }}>GOOD</span>
        </div>
      </div>
      <div className="relative flex w-[110px] flex-col items-center">
        <div className="origin-bottom transition-transform duration-100" style={{ transform: !active && lastResult ? 'scaleY(0.86)' : undefined }}>
          <Sprite src={ASSETS.stapler} width={100} height={64} draw={drawStapler(!active && !!lastResult)} drawKey={`${!active && !!lastResult}`} alt="스테이플러" />
        </div>
        {judgeText && (
          <div
            key={`${judgeText}-${staple?.misses ?? 0}`}
            className="anim-pop absolute -top-3 rounded-full border-2 border-ink px-2 text-[14px] font-black"
            style={{ background: judgeText === 'PERFECT' ? 'var(--color-mint)' : judgeText === 'GOOD' ? 'var(--color-butter)' : '#FFB3B3' }}
          >
            {judgeText === 'FAIL' ? 'MISS' : judgeText}
          </div>
        )}
      </div>
    </div>
  );
}

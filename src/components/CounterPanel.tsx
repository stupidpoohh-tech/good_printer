import { useGame } from '../state/store';
import { customerSprite } from '../data/orders';
import { ASSETS } from '../data/assets';
import { Sprite } from './Sprite';
import { drawCustomer, drawTipJar, type Mood } from '../utils/fallbackArt';
import type { Order } from '../types';

function moodOf(o: Order, settlementTags: string[] | null): Mood {
  if (settlementTags) return settlementTags.length === 0 ? 'happy' : 'angry';
  const r = o.patience / o.patienceMax;
  if (r > 0.6) return 'neutral';
  if (r > 0.3) return 'worried';
  return 'angry';
}

const TAG_STYLE: Record<string, string> = {
  양면: 'bg-[#D6F2FF]',
  컬러: 'bg-[#FFD6E0]',
  A3: 'bg-[#E7DBFF]',
  특수용지: 'bg-[#E7DBFF]',
  스테이플: 'bg-[#C9F2DD]',
};

export function CounterPanel() {
  const active = useGame((g) => g.active);
  const queue = useGame((g) => g.queue);
  const phase = useGame((g) => g.phase);
  const settlement = useGame((g) => g.settlement);
  const tipCount = useGame((g) => g.log.filter((r) => r.tip > 0).length);
  const closed = useGame((g) => g.closed);

  const showResult = phase === 'SETTLEMENT' && settlement && active && settlement.orderId === active.id;
  const mood = active ? moodOf(active, showResult ? settlement.tags : null) : 'neutral';
  const patienceRatio = active ? Math.max(0, active.patience / active.patienceMax) : 0;
  const bubble = active
    ? showResult
      ? settlement.walkout
        ? '너무 오래 걸리네요… 다음에 올게요.'
        : settlement.tags.length === 0
          ? '완벽해요! 감사합니다 :)'
          : '어… 이거 제가 말한 거 아닌데요?'
      : active.speech
    : closed
      ? '오늘 영업은 끝났습니다.'
      : '…';

  return (
    <section className="relative flex h-full w-[384px] flex-col" aria-label="카운터·주문 영역">
      {/* 대기열 */}
      <div className="flex h-[54px] items-center gap-2 px-3">
        <span className="chip bg-paper text-[13px]">대기열</span>
        {queue.map((o) => (
          <div key={o.id} className="anim-walkin relative flex flex-col items-center" title={`${o.customer.name} (${o.customer.role})`}>
            <Sprite src={customerSprite(o.customer.id)} width={36} height={44} draw={drawCustomer(o.customer.palette, o.patience / o.patienceMax < 0.35 ? 'worried' : 'neutral')} drawKey={`${o.customer.id}-${o.patience / o.patienceMax < 0.35}`} alt={o.customer.name} />
            <div className="mt-[1px] h-[4px] w-[30px] overflow-hidden rounded-full bg-ink/20">
              <div className="h-full bg-mint" style={{ width: `${(o.patience / o.patienceMax) * 100}%`, background: o.patience / o.patienceMax < 0.35 ? 'var(--color-alert)' : undefined }} />
            </div>
          </div>
        ))}
        {queue.length === 0 && <span className="text-[13px] text-ink-soft">비어 있음</span>}
      </div>

      {/* 말풍선 */}
      <div className="relative mx-4 mt-1 min-h-[96px]">
        {(active || closed) && (
          <div key={`${active?.id}-${showResult ? 'r' : 'o'}`} className="anim-pop panel relative px-4 py-3 text-[18px] font-bold leading-snug">
            {active && <div className="mb-1 text-[12px] font-bold text-ink-soft">{active.customer.name} · {active.customer.role}</div>}
            {bubble}
            <div className="absolute -bottom-[13px] left-[150px] h-0 w-0 border-x-[11px] border-t-[13px] border-x-transparent border-t-ink" />
            <div className="absolute -bottom-[8px] left-[153px] h-0 w-0 border-x-[8px] border-t-[9px] border-x-transparent border-t-paper" />
          </div>
        )}
      </div>

      {/* 고객 */}
      <div className="relative mt-3 flex h-[230px] items-end justify-center">
        {active ? (
          <div key={active.id} className={`anim-walkin ${mood === 'angry' && showResult ? 'anim-shake' : 'anim-bob'}`}>
            <Sprite src={customerSprite(active.customer.id)} width={190} height={230} draw={drawCustomer(active.customer.palette, mood)} drawKey={`${active.customer.id}-${mood}`} alt={active.customer.name} />
          </div>
        ) : (
          <div className="mb-16 text-[15px] font-bold text-ink-soft">{closed ? 'CLOSED' : '다음 손님을 기다리는 중…'}</div>
        )}
      </div>

      {/* 계산대 */}
      <div className="relative z-10 -mt-2 flex-1 rounded-t-[22px] border-[3px] border-b-0 border-ink bg-latte px-3 pt-3 shadow-[inset_0_6px_0_#d8b88d]">
        {/* 인내심 */}
        {active && phase !== 'SETTLEMENT' && (
          <div className="mb-2 flex items-center gap-2">
            <span className="text-[12px] font-bold">인내심</span>
            <div className="h-3 flex-1 overflow-hidden rounded-full border-2 border-ink bg-paper">
              <div className="h-full transition-[width] duration-200" style={{ width: `${patienceRatio * 100}%`, background: patienceRatio > 0.6 ? 'var(--color-mint)' : patienceRatio > 0.3 ? '#FFC24B' : 'var(--color-alert)' }} />
            </div>
          </div>
        )}
        <div className="flex gap-2">
          {/* 주문 요약 태그 칩 */}
          <div className="panel flex min-h-[112px] flex-1 flex-wrap content-start gap-[6px] p-2" aria-label="주문 요약">
            <div className="w-full text-[11px] font-bold text-ink-soft">ORDER {active ? `#${String(active.id).padStart(3, '0')}` : ''}</div>
            {active?.tags.map((t, i) => (
              <span key={t} className={`chip text-[15px] ${i === 0 ? 'bg-butter text-[16px]' : TAG_STYLE[t] ?? ''}`}>
                {t}
              </span>
            ))}
          </div>
          {/* 팁 jar */}
          <div className="flex w-[84px] flex-col items-center">
            <Sprite src={ASSETS.tipJar} width={80} height={96} draw={drawTipJar(tipCount)} drawKey={tipCount} alt="팁 병" />
          </div>
        </div>
      </div>
    </section>
  );
}

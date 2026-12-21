import { useGame } from '../state/store';
import { customerSprite } from '../data/orders';
import { ASSETS } from '../data/assets';
import { Sprite } from './Sprite';
import { drawCustomer, drawTipJar, makeCounterFrontDraw, makeCounterSceneDraw, type Mood } from '../utils/fallbackArt';
import { DESKTOP_SCENE, type SceneLayout } from '../data/sceneLayouts';
import type { Order } from '../types';

function moodOf(o: Order, settlementTags: string[] | null): Mood {
  if (settlementTags) return settlementTags.length === 0 ? 'happy' : 'angry';
  const r = o.patience / o.patienceMax;
  if (r > 0.6) return 'neutral';
  if (r > 0.3) return 'worried';
  return 'angry';
}

export function CounterPanel({ layout = DESKTOP_SCENE }: { layout?: SceneLayout }) {
  const L = layout;
  const SCENE = L;
  const CUSTOMER = L.customer;
  const TIP_JAR = L.tipJar;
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
      : null;

  return (
    <section className={`relative shrink-0 overflow-hidden bg-paper ${L.rounded ? 'rounded-[14px]' : ''}`} style={{ width: L.width, height: L.panelHeight }} aria-label="카운터·주문 영역">
      <div className="absolute inset-x-0" style={{ top: -L.offsetY, height: L.height }}>
      {/* 1. 배경 씬 */}
      <div className="absolute left-0 top-0">
        <Sprite src={L.scene} width={L.width} height={L.height} draw={makeCounterSceneDraw(L)} drawKey={L.scene} alt="" />
      </div>

      {/* 2. 고객 (카운터 뒤) */}
      {active ? (
        <div
          key={active.id}
          className={`anim-walkin absolute ${mood === 'angry' && showResult ? 'anim-shake' : ''}`}
          style={{ left: CUSTOMER.cx - CUSTOMER.w / 2, top: SCENE.counterLineY + 2 - CUSTOMER.h }}
        >
          <div className={mood === 'angry' && !showResult ? 'anim-shake' : ''}>
            <Sprite src={customerSprite(active.customer.id)} width={CUSTOMER.w} height={CUSTOMER.h} draw={drawCustomer(active.customer.palette, mood)} drawKey={`${active.customer.id}-${mood}`} alt={active.customer.name} />
          </div>
          {mood !== 'neutral' && (
            <div className="anim-pop absolute right-2 top-10 rounded-full border-[2.5px] border-ink bg-paper px-2 text-[18px] font-black leading-[26px]">
              {mood === 'happy' ? '♪' : mood === 'worried' ? '…' : '!!'}
            </div>
          )}
        </div>
      ) : (
        <div className="absolute text-center text-[15px] font-bold text-ink-soft" style={{ top: SCENE.counterLineY - 120, left: CUSTOMER.cx - 150, width: 300 }}>
          {closed ? 'CLOSED' : '다음 손님을 기다리는 중…'}
        </div>
      )}

      {/* 3. 카운터 앞면 전경 */}
      <div className="absolute left-0" style={{ top: SCENE.counterLineY - 1 }}>
        <Sprite src={L.front} width={L.width} height={L.height - L.counterLineY + 1} draw={makeCounterFrontDraw(L)} drawKey={L.front} alt="" />
      </div>

      {/* 4. 팁 jar (카운터 위) */}
      <div className="absolute" style={{ left: TIP_JAR.left, top: TIP_JAR.top }} title={`팁 ${tipCount}회`}>
        <Sprite src={ASSETS.tipJar} width={TIP_JAR.w} height={TIP_JAR.h} draw={drawTipJar(tipCount)} drawKey={tipCount} alt="팁 병" />
        {tipCount > 0 && (
          <span key={tipCount} className="anim-pop absolute -top-3 left-1/2 -translate-x-1/2 rounded-full border-2 border-ink bg-paper px-[6px] text-[11px] font-black tabular-nums">
            ×{tipCount}
          </span>
        )}
      </div>

      {/* 5. 대기열 (벽 상단) */}
      <div className="absolute flex h-[52px] items-center gap-2" style={{ left: L.queue.left, top: L.queue.top }}>
        <span className="chip text-[12px]">대기열</span>
        {queue.map((o) => {
          const r = o.patience / o.patienceMax;
          return (
            <div key={o.id} className="anim-walkin relative flex flex-col items-center" title={`${o.customer.name} (${o.customer.role})`}>
              <div className="h-[40px] w-[38px] overflow-hidden rounded-[8px] border-2 border-ink bg-paper">
                <div className="-mt-[6px]">
                  <Sprite src={customerSprite(o.customer.id)} width={38} height={46} draw={drawCustomer(o.customer.palette, r < 0.35 ? 'worried' : 'neutral')} drawKey={`${o.customer.id}-${r < 0.35}`} alt={o.customer.name} />
                </div>
              </div>
              <div className="mt-[2px] h-[4px] w-[34px] overflow-hidden rounded-full bg-ink/15">
                <div className="h-full" style={{ width: `${r * 100}%`, background: r < 0.35 ? 'var(--color-alert)' : 'var(--color-ink)' }} />
              </div>
            </div>
          );
        })}
        {queue.length === 0 && <span className="text-[12px] text-ink-soft">비어 있음</span>}
      </div>

      {/* 6. 말풍선 + 요약 태그 칩 (목업과 같이 말풍선 안에 배치) */}
      {bubble && (
        <div key={`${active?.id}-${showResult ? 'r' : 'o'}`} className={`anim-pop absolute z-10 rounded-[16px] border-[3px] border-ink bg-paper px-4 ${L.bubbleName ? 'py-3' : 'py-2'}`} style={{ left: L.bubble.left, right: L.bubble.right, top: L.bubble.top }}>
          {active && L.bubbleName && <div className="mb-1 text-[12px] font-bold text-ink-soft">{active.customer.name} · {active.customer.role}</div>}
          <div className={`font-black leading-snug ${L.bubbleName ? 'text-[17px]' : 'text-[16px]'}`}>{bubble}</div>
          {active && !showResult && (
            <div className="mt-2 flex flex-wrap gap-[5px]" aria-label="주문 요약">
              {active.tags.map((t, i) => (
                <span key={t} className={`chip text-[13px] ${i === 0 ? 'bg-ink text-paper' : ''}`}>
                  {t}
                </span>
              ))}
            </div>
          )}
          <div className="absolute -bottom-[14px] h-0 w-0 border-x-[11px] border-t-[14px] border-x-transparent border-t-ink" style={{ left: CUSTOMER.cx - L.bubble.left - 14 }} />
          <div className="absolute -bottom-[9px] h-0 w-0 border-x-[8px] border-t-[10px] border-x-transparent border-t-paper" style={{ left: CUSTOMER.cx - L.bubble.left - 11 }} />
        </div>
      )}

      {/* 7. 카운터 앞면 정보: 주문 번호 · 인내심 */}
      <div className="absolute" style={{ left: L.info.left, top: L.info.top, width: L.info.width }}>
        <div className="flex items-center justify-between text-[12px] font-black">
          <span>
            ORDER {active ? `#${String(active.id).padStart(3, '0')}` : '—'}
            {active && !L.bubbleName && <span className="ml-2 font-bold text-ink-soft">{active.customer.name} · {active.customer.role}</span>}
          </span>
          {active && phase !== 'SETTLEMENT' && <span className="text-ink-soft">인내심</span>}
        </div>
        {active && phase !== 'SETTLEMENT' && (
          <div className="mt-1 h-[14px] overflow-hidden rounded-full border-[2.5px] border-ink bg-paper">
            <div
              className="h-full transition-[width] duration-200"
              style={{
                width: `${patienceRatio * 100}%`,
                background: patienceRatio > 0.3 ? 'var(--color-ink)' : 'var(--color-alert)',
                backgroundImage: patienceRatio > 0.6 ? undefined : 'repeating-linear-gradient(45deg, transparent 0 4px, rgba(255,255,255,0.35) 4px 8px)',
              }}
            />
          </div>
        )}
      </div>

      </div>

      {/* 프레임 */}
      <div className={`pointer-events-none absolute inset-0 border-ink ${L.rounded ? 'rounded-[14px] border-[3px]' : 'border-y-[3px]'}`} />
    </section>
  );
}

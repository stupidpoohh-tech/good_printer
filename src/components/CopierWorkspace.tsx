import { useShallow } from 'zustand/react/shallow';
import { useGame, useGameStore } from '../state/store';
import { checklistTarget, MAX_COPIES } from '../state/gameMachine';
import { FORMS, getForm } from '../data/forms';
import { buildChecklist, lackingToner, pagesOf, tonerUsage } from '../utils/scoring';
import { MiniDoc } from './MiniDoc';
import { StapleGauge } from './StapleGauge';
import { SettlementModal } from './SettlementModal';
import { Sprite } from './Sprite';
import { useAsset } from '../utils/assetLoader';
import { drawSheet } from '../utils/fallbackArt';
import { ASSETS } from '../data/assets';
import type { Paper, TonerChannel } from '../types';
import { useLayoutMode } from '../state/layout';

function Seg<T extends string>({ value, options, onChange, hotkey, label }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; hotkey: string; label: string }) {
  return (
    <div className="flex flex-col gap-[3px]">
      <div className="flex items-center gap-1 text-[11px] font-bold text-ink-soft">
        {label} <span className="kbd">{hotkey}</span>
      </div>
      <div className="flex overflow-hidden rounded-[8px] border-[2.5px] border-ink">
        {options.map((o, i) => (
          <button
            key={o.v}
            type="button"
            onClick={() => onChange(o.v)}
            className={`h-[34px] whitespace-nowrap px-[9px] text-[14px] font-bold transition-colors ${i > 0 ? 'border-l-[2px] border-ink' : ''} ${value === o.v ? 'bg-ink text-paper' : 'bg-paper text-ink-soft hover:bg-butter'}`}
            aria-pressed={value === o.v}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const TONER_COLORS: Record<TonerChannel, string> = { c: '#00B7FF', m: '#FF4FA0', y: '#FFD23F', k: '#2B2118' };

function TonerGauge() {
  const toner = useGame((g) => g.toner);
  const settings = useGame((g) => g.settings);
  const dispatch = useGameStore((s) => s.dispatch);
  const lacking = settings.formId ? lackingToner(toner, tonerUsage(settings)) : [];
  return (
    <div className="flex flex-col gap-[3px]">
      <div className="whitespace-nowrap text-[11px] font-bold text-ink-soft" title="카트리지를 클릭하면 ₩2,000에 교체">토너 · 클릭=교체</div>
      <div className="flex h-[34px] items-end gap-[5px]">
        {(Object.keys(TONER_COLORS) as TonerChannel[]).map((ch) => {
          const v = Math.max(0, toner[ch]);
          const low = v < 20 || lacking.includes(ch);
          return (
            <button
              key={ch}
              type="button"
              onClick={() => dispatch({ type: 'REFILL_TONER', channel: ch })}
              className={`relative h-full w-[22px] overflow-hidden rounded-[6px] border-[2.5px] border-ink bg-paper ${low ? 'anim-bob' : ''}`}
              title={`${ch.toUpperCase()} ${Math.round(v)}% — 클릭하여 교체`}
            >
              <div className="absolute inset-x-0 bottom-0" style={{ height: `${v}%`, background: TONER_COLORS[ch] }} />
              <span className={`absolute inset-x-0 top-0 text-[10px] font-black ${ch === 'k' && v > 85 ? 'text-paper' : ''}`}>{ch.toUpperCase()}</span>
              {low && <span className="absolute inset-x-0 bottom-0 text-[11px] font-black text-alert">!</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SettingsStrip() {
  const s = useGame((g) => g.settings);
  const phase = useGame((g) => g.phase);
  const hasActive = useGame((g) => !!g.active);
  const dispatch = useGameStore((st) => st.dispatch);
  const canPrint = (phase === 'ORDER_ACTIVE' || phase === 'CONFIGURING') && hasActive && !!s.formId;
  const mobile = useLayoutMode() === 'mobile';

  return (
    <div className={`panel flex items-end gap-3 px-3 pb-3 pt-3 ${mobile ? 'flex-wrap gap-y-3' : ''}`}>
      <span className="panel-title">복합기 설정</span>
      <Seg label="색상" hotkey="Q" value={s.color} options={[{ v: 'mono', label: '흑백' }, { v: 'color', label: '컬러' }]} onChange={(color) => dispatch({ type: 'SET_COLOR', color })} />
      <Seg label="면" hotkey="W" value={s.duplex} options={[{ v: 'simplex', label: '단면' }, { v: 'duplex', label: '양면' }]} onChange={(duplex) => dispatch({ type: 'SET_DUPLEX', duplex })} />
      <Seg<Paper> label="용지" hotkey="E" value={s.paper} options={[{ v: 'A4', label: 'A4' }, { v: 'A3', label: 'A3' }, { v: 'special', label: '특수' }]} onChange={(paper) => dispatch({ type: 'SET_PAPER', paper })} />
      <div className="flex flex-col gap-[3px]">
        <div className="flex items-center gap-1 text-[11px] font-bold text-ink-soft">
          부수 <span className="kbd">−</span>
          <span className="kbd">+</span>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className={`btn h-[34px] text-[18px] ${mobile ? 'w-[40px]' : 'w-[30px]'}`} onClick={() => dispatch({ type: 'ADJUST_COPIES', delta: -1 })} disabled={s.copies <= 1} aria-label="부수 감소">
            −
          </button>
          <div className="w-[34px] text-center text-[22px] font-black tabular-nums">{s.copies}</div>
          <button type="button" className={`btn h-[34px] text-[18px] ${mobile ? 'w-[40px]' : 'w-[30px]'}`} onClick={() => dispatch({ type: 'ADJUST_COPIES', delta: 1 })} disabled={s.copies >= MAX_COPIES} aria-label="부수 증가">
            +
          </button>
        </div>
      </div>
      <button type="button" className="btn h-[34px] whitespace-nowrap px-2 text-[12px] text-ink-soft" onClick={() => dispatch({ type: 'RESET_SETTINGS' })} title="기본값으로 (R)">
        ↺ 초기화
      </button>
      <TonerGauge />
      <button
        type="button"
        onClick={() => dispatch({ type: 'PRINT' })}
        className={`btn ml-auto h-[52px] flex-col gap-0 text-[17px] ${mobile ? 'w-[200px]' : 'w-[118px]'} ${canPrint ? 'btn-primary' : ''}`}
        aria-disabled={!canPrint}
      >
        {phase === 'SPOOLING' ? '인쇄 중…' : '인쇄 시작'}
        <span className={`hint-key text-[10px] font-bold ${canPrint ? 'text-white/80' : 'text-ink-soft'}`}>Enter</span>
      </button>
    </div>
  );
}

function FormCard({ index, fill = false }: { index: number; fill?: boolean }) {
  const form = FORMS[index];
  const selected = useGame((g) => g.settings.formId === form.id);
  const dispatch = useGameStore((s) => s.dispatch);
  const sprite = useAsset(form.sprite);
  return (
    <button
      type="button"
      onClick={() => dispatch({ type: 'SELECT_FORM', formId: form.id })}
      className={`relative flex ${fill ? 'w-full py-[6px]' : 'w-[90px]'} flex-col items-center rounded-[8px] border-[2.5px] px-1 pb-1 pt-[5px] transition-transform ${selected ? '-translate-y-1 border-dashed border-ink bg-butter' : 'border-ink/25 bg-paper hover:-translate-y-[2px] hover:border-ink'}`}
      aria-pressed={selected}
    >
      <span className="kbd absolute left-1 top-1">{index + 1}</span>
      {sprite === 'loaded' ? <img src={form.sprite} alt="" className={fill ? 'h-[76px] w-[54px] object-contain' : 'h-[50px] w-[36px] object-contain'} draggable={false} /> : <MiniDoc form={form} scale={fill ? 0.45 : 0.3} />}
      <span className={`mt-[3px] w-full whitespace-nowrap text-center font-bold leading-tight tracking-tight ${fill ? 'text-[13px]' : 'text-[11.5px]'}`}>{form.name}</span>
    </button>
  );
}

function FormTray() {
  const mobile = useLayoutMode() === 'mobile';
  return (
    <div className={`panel px-3 pb-2 pt-4 ${mobile ? 'grid min-w-0 flex-1 grid-cols-4 content-center gap-2' : 'flex items-center justify-between'}`} aria-label="서식 선택 트레이">
      <span className="panel-title">서식 선택</span>
      {FORMS.map((_, i) => (
        <FormCard key={i} index={i} fill={mobile} />
      ))}
    </div>
  );
}

function InspectionBoard() {
  const settings = useGame((g) => g.settings);
  const target = useGame(useShallow(checklistTarget));
  const phase = useGame((g) => g.phase);
  const notice = useGame((g) => g.notice);
  const order = target.order;
  const form = settings.formId ? getForm(settings.formId) : null;
  const items = order ? buildChecklist(order, settings) : [];
  const allOk = items.length > 0 && items.every((i) => i.ok);
  const busy = phase === 'SPOOLING' || phase === 'STAPLING' || phase === 'SETTLEMENT';
  const compact = useLayoutMode() === 'mobile';

  return (
    <div className={`panel flex min-h-0 gap-4 pb-3 pt-4 ${compact ? 'w-[300px] shrink-0 px-3' : 'flex-1 px-4'}`} aria-label="인쇄 검수판">
      <span className="panel-title">인쇄 검수판</span>
      {/* 미리보기 */}
      <div className={`flex w-[260px] flex-col items-center ${compact ? 'hidden' : ''}`}>
        <div className="mb-1 self-start text-[12px] font-black text-ink-soft">미리보기</div>
        <div className="relative flex flex-1 items-center justify-center">
          {form ? (
            <div className="relative">
              {settings.duplex === 'duplex' && <div className="absolute left-[10px] top-[-8px] opacity-70"><MiniDoc form={form} color={settings.color} scale={settings.paper === 'A3' ? 1.15 : 1} /></div>}
              {settings.copies > 1 && <div className="absolute left-[5px] top-[-4px]"><MiniDoc form={form} color={settings.color} scale={settings.paper === 'A3' ? 1.15 : 1} /></div>}
              <MiniDoc form={form} color={settings.color} scale={settings.paper === 'A3' ? 1.15 : 1} className="relative" />
              <div className="absolute -bottom-2 -right-6 flex flex-col items-end gap-1">
                <span className="chip bg-paper text-[12px]">×{settings.copies}</span>
                {settings.paper !== 'A4' && <span className="chip bg-[#E7DBFF] text-[12px]">{settings.paper === 'A3' ? 'A3' : '특수'}</span>}
              </div>
            </div>
          ) : (
            <div className="flex h-[168px] w-[120px] items-center justify-center rounded-[4px] border-2 border-dashed border-ink/40 text-center text-[13px] font-bold text-ink-soft">
              서식을
              <br />
              골라 주세요
            </div>
          )}
        </div>
      </div>

      {/* 체크리스트 */}
      <div className="flex flex-1 flex-col">
        <div className="mb-[6px] flex items-center gap-2">
          <span className="text-[12px] font-black text-ink-soft">{compact && form ? <>선택: <span className="text-ink">{form.name}</span></> : '요구 조건 체크'}</span>
          {target.isPreview && <span className="chip bg-[#D6F2FF] text-[11px]">다음 손님 미리 준비</span>}
          {busy && !target.isPreview && <span className="chip text-[11px]">처리 중</span>}
        </div>
        {order ? (
          <ul className="flex flex-col gap-[4px]">
            {items.map((it) => (
              <li key={it.key} className={`flex h-[27px] items-center gap-2 rounded-[8px] border-2 px-2 ${it.ok ? 'border-ink/20 bg-[#EFFFF6]' : 'border-alert/60 bg-[#FFF0EE]'}`}>
                <span className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-ink text-[13px] font-black ${it.ok ? 'bg-mint' : 'bg-[#FFC24B]'}`}>{it.ok ? '✓' : '!'}</span>
                <span className="w-[34px] text-[13px] font-bold text-ink-soft">{it.label}</span>
                <span className="text-[16px] font-black">{it.want}</span>
                {it.hint && !compact && <span className="ml-auto text-[12px] font-bold text-alert">{it.hint}</span>}
                {it.hint && compact && it.key !== 'form' && <span className="ml-auto truncate text-[11px] font-bold text-alert">{it.hint}</span>}
              </li>
            ))}
            {order.staple && (
              <li className="flex h-[27px] items-center gap-2 rounded-[8px] border-2 border-ink/20 bg-butter px-2">
                <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-ink bg-violet text-[12px] font-black text-white">S</span>
                <span className="text-[13px] font-bold">{compact ? '스테이플 필요' : '출력 후 스테이플 타이밍 필요'}</span>
              </li>
            )}
          </ul>
        ) : (
          <div className="mt-6 text-center text-[14px] font-bold text-ink-soft">{busy ? '출력 처리 중 · 다음 손님이 오면 미리 준비할 수 있어요' : '대기 중인 주문이 없습니다'}</div>
        )}
        {order && !target.isPreview && !busy && allOk && (
          <div className="anim-pop mt-auto self-end rounded-full border-2 border-ink bg-mint px-3 py-[2px] text-[13px] font-black">준비 완료<span className="hint-key"> · Enter</span></div>
        )}
      </div>

      {notice && (
        <div key={notice.text} className="anim-pop absolute left-1/2 top-2 z-30 max-w-[95%] -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-ink bg-night px-4 py-1 text-[13px] font-bold text-paper">
          {notice.text}
        </div>
      )}
      {!compact && <SettlementModal />}
    </div>
  );
}

function OutputTray() {
  const phase = useGame((g) => g.phase);
  const dispatch = useGameStore((st) => st.dispatch);
  const mobile = useLayoutMode() === 'mobile';
  const spool = useGame((g) => g.spool);
  const job = useGame((g) => g.job);
  const visible = !!job && (phase === 'SPOOLING' || phase === 'STAPLING' || phase === 'SETTLEMENT');
  const total = job ? Math.min(10, pagesOf(job)) : 0;
  const shown = !visible ? 0 : phase === 'SPOOLING' && spool ? Math.max(1, Math.ceil((spool.elapsed / spool.duration) * total)) : total;
  const tint = job?.formId ? getForm(job.formId).tint : '#fff';
  const sheetTint = job?.color === 'mono' ? '#DDDDDD' : tint;

  return (
    <div
      className={`panel flex h-[128px] items-center gap-5 px-4 pt-2 ${phase === 'STAPLING' ? 'cursor-pointer' : ''}`}
      aria-label="출력 배출구"
      // 게이지 타격은 클릭보다 지연이 적은 pointerdown 으로 (패널 전체가 타격 영역)
      onPointerDown={(e) => {
        if (phase !== 'STAPLING') return;
        e.preventDefault();
        dispatch({ type: 'STAPLE_HIT' });
      }}
    >
      <span className="panel-title">출력 배출구 &amp; 스테이플러</span>
      <div className="flex flex-col">
        <div className="text-[12px] font-black text-ink-soft">출력물 {phase === 'SPOOLING' && <span className="text-blue">· 스풀링…</span>}</div>
        <div className={`relative mt-1 h-[86px] overflow-hidden ${mobile ? 'w-[180px]' : 'w-[200px]'} rounded-[10px] border-[3px] border-ink bg-[#222]`}>
          <div className="absolute inset-x-2 top-1 h-[6px] rounded-full bg-night/70" />
          {Array.from({ length: shown }, (_, i) => (
            <div key={`${job?.formId}-${i}`} className="anim-eject absolute left-1/2" style={{ top: 12 + i * 4, marginLeft: -36 + i * 2 }}>
              <Sprite src={ASSETS.paper} width={72} height={52} draw={drawSheet(sheetTint)} drawKey={sheetTint} />
            </div>
          ))}
          {!visible && <div className="absolute inset-0 flex items-center justify-center text-[12px] font-bold text-paper/60">비어 있음</div>}
        </div>
      </div>
      <div className="ml-auto">
        <StapleGauge width={mobile ? 330 : 340} />
      </div>
    </div>
  );
}

/** 모바일(세로): 목업처럼 설정 → [서식 선택 | 인쇄 검수판] → 배출구 순서 */
export function MobileWorkspace() {
  return (
    <section className="relative flex min-h-0 flex-1 flex-col gap-[18px] px-3 pb-3 pt-[18px]" aria-label="복합기 워크스페이스">
      <SettingsStrip />
      <div className="flex min-h-0 flex-1 gap-3">
        <FormTray />
        <InspectionBoard />
      </div>
      <OutputTray />
      <SettlementModal />
    </section>
  );
}

export function CopierWorkspace() {
  return (
    <section className="flex h-[646px] w-[806px] flex-col gap-[16px] pt-[4px]" aria-label="복합기 워크스페이스">
      <SettingsStrip />
      <FormTray />
      <InspectionBoard />
      <OutputTray />
    </section>
  );
}

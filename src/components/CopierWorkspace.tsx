import { useGame, useGameStore } from '../state/store';
import { MAX_COPIES, type ResultView } from '../state/gameMachine';
import { FORMS, getForm } from '../data/forms';
import { buildMatchRows, formatWon, lackingToner, pagesOf, SETTING_LABELS, tonerUsage } from '../utils/scoring';
import { MiniDoc } from './MiniDoc';
import { StapleGauge } from './StapleGauge';
import { Sprite } from './Sprite';
import { useAsset } from '../utils/assetLoader';
import { drawSheet } from '../utils/fallbackArt';
import { ASSETS } from '../data/assets';
import type { Paper, TonerChannel } from '../types';
import { useLayoutMode } from '../state/layout';

function Seg<T extends string>({ value, options, onChange, hotkey, label, grow = false }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; hotkey: string; label: string; grow?: boolean }) {
  return (
    <div className={`flex flex-col gap-[3px] ${grow ? 'flex-1' : ''}`}>
      <div className="flex items-center gap-1 text-[11px] font-bold text-ink-soft">
        {label} <span className="kbd">{hotkey}</span>
      </div>
      <div className="flex overflow-hidden rounded-[8px] border-[2.5px] border-ink">
        {options.map((o, i) => (
          <button
            key={o.v}
            type="button"
            onClick={() => onChange(o.v)}
            className={`${grow ? 'h-[42px] flex-1 text-[16px]' : 'h-[34px] text-[14px]'} whitespace-nowrap px-[9px] font-bold transition-colors ${i > 0 ? 'border-l-[2px] border-ink' : ''} ${value === o.v ? 'bg-ink text-paper' : 'bg-paper text-ink-soft hover:bg-butter'}`}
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

  const color = <Seg label="색상" hotkey="Q" grow={mobile} value={s.color} options={[{ v: 'mono', label: '흑백' }, { v: 'color', label: '컬러' }]} onChange={(c) => dispatch({ type: 'SET_COLOR', color: c })} />;
  const duplex = <Seg label="면" hotkey="W" grow={mobile} value={s.duplex} options={[{ v: 'simplex', label: '단면' }, { v: 'duplex', label: '양면' }]} onChange={(d) => dispatch({ type: 'SET_DUPLEX', duplex: d })} />;
  const paper = <Seg<Paper> label="용지" hotkey="E" grow={mobile} value={s.paper} options={[{ v: 'A4', label: 'A4' }, { v: 'A3', label: 'A3' }, { v: 'special', label: '특수' }]} onChange={(p) => dispatch({ type: 'SET_PAPER', paper: p })} />;
  const btnH = mobile ? 'h-[42px]' : 'h-[34px]';
  const copies = (
    <div className="flex flex-col gap-[3px]">
      <div className="flex items-center gap-1 text-[11px] font-bold text-ink-soft">
        부수 <span className="kbd">−</span>
        <span className="kbd">+</span>
      </div>
      <div className="flex items-center gap-1">
        <button type="button" className={`btn ${btnH} text-[18px] ${mobile ? 'w-[44px]' : 'w-[30px]'}`} onClick={() => dispatch({ type: 'ADJUST_COPIES', delta: -1 })} disabled={s.copies <= 1} aria-label="부수 감소">
          −
        </button>
        <div className="w-[34px] text-center text-[22px] font-black tabular-nums">{s.copies}</div>
        <button type="button" className={`btn ${btnH} text-[18px] ${mobile ? 'w-[44px]' : 'w-[30px]'}`} onClick={() => dispatch({ type: 'ADJUST_COPIES', delta: 1 })} disabled={s.copies >= MAX_COPIES} aria-label="부수 증가">
          +
        </button>
      </div>
    </div>
  );
  const reset = (
    <button type="button" className={`btn ${btnH} whitespace-nowrap px-2 text-[12px] text-ink-soft`} onClick={() => dispatch({ type: 'RESET_SETTINGS' })} title="기본값으로 (R)">
      ↺ 초기화
    </button>
  );
  const print = (
    <button
      type="button"
      onClick={() => dispatch({ type: 'PRINT' })}
      className={`btn ml-auto h-[52px] flex-col gap-0 text-[17px] ${mobile ? 'w-[190px]' : 'w-[118px]'} ${canPrint ? 'btn-primary' : ''}`}
      aria-disabled={!canPrint}
    >
      {phase === 'SPOOLING' ? '인쇄 중…' : '인쇄 시작'}
      <span className={`hint-key text-[10px] font-bold ${canPrint ? 'text-white/80' : 'text-ink-soft'}`}>Enter</span>
    </button>
  );

  if (mobile) {
    // 2단: 1행 색상·면·용지 / 2행 부수·초기화·토너·인쇄
    return (
      <div className="panel flex flex-col gap-3 px-3 pb-3 pt-3">
        <span className="panel-title">복합기 설정</span>
        <div className="flex items-end gap-3">
          {color}
          {duplex}
          {paper}
        </div>
        <div className="flex items-end gap-3">
          {copies}
          {reset}
          <TonerGauge />
          {print}
        </div>
      </div>
    );
  }
  return (
    <div className="panel flex items-end gap-3 px-3 pb-3 pt-3">
      <span className="panel-title">복합기 설정</span>
      {color}
      {duplex}
      {paper}
      {copies}
      {reset}
      <TonerGauge />
      {print}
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
      className={`relative flex ${fill ? 'h-full min-h-0 w-full justify-center overflow-hidden' : 'w-[90px]'} flex-col items-center rounded-[8px] border-[2.5px] px-1 pb-1 pt-[5px] transition-transform ${selected ? '-translate-y-1 border-dashed border-ink bg-butter' : 'border-ink/25 bg-paper hover:-translate-y-[2px] hover:border-ink'}`}
      aria-pressed={selected}
    >
      <span className="kbd absolute left-1 top-1">{index + 1}</span>
      {sprite === 'loaded' ? <img src={form.sprite} alt="" className={fill ? 'h-[76px] w-[54px] object-contain' : 'h-[50px] w-[36px] object-contain'} draggable={false} /> : <MiniDoc form={form} scale={fill ? 0.4 : 0.3} />}
      <span className={`mt-[3px] w-full whitespace-nowrap text-center font-bold leading-tight tracking-tight ${fill ? 'text-[13px]' : 'text-[11.5px]'}`}>{form.name}</span>
    </button>
  );
}

function FormTray() {
  const mobile = useLayoutMode() === 'mobile';
  return (
    <div className={`panel px-3 pb-2 pt-4 ${mobile ? 'grid min-h-[186px] flex-1 grid-cols-4 grid-rows-2 gap-2' : 'flex items-center justify-between'}`} aria-label="서식 선택 트레이">
      <span className="panel-title">서식 선택</span>
      {FORMS.map((_, i) => (
        <FormCard key={i} index={i} fill={mobile} />
      ))}
    </div>
  );
}

function PreviewDoc({ scale = 1 }: { scale?: number }) {
  const settings = useGame((g) => g.settings);
  const form = settings.formId ? getForm(settings.formId) : null;
  const sc = (settings.paper === 'A3' ? 1.15 : 1) * scale;
  if (!form) {
    return (
      <div className="flex items-center justify-center rounded-[4px] border-2 border-dashed border-ink/40 text-center text-[13px] font-bold text-ink-soft" style={{ width: 120 * scale, height: 168 * scale }}>
        서식을
        <br />
        골라 주세요
      </div>
    );
  }
  return (
    <div className="relative">
      {settings.duplex === 'duplex' && <div className="absolute left-[10px] top-[-8px] opacity-70"><MiniDoc form={form} color={settings.color} scale={sc} /></div>}
      {settings.copies > 1 && <div className="absolute left-[5px] top-[-4px]"><MiniDoc form={form} color={settings.color} scale={sc} /></div>}
      <MiniDoc form={form} color={settings.color} scale={sc} className="relative" />
    </div>
  );
}

/** 현재 설정 요약 (판정 없이 값만 표시) */
function CurrentSettings({ compact }: { compact: boolean }) {
  const s = useGame((g) => g.settings);
  const rows: [string, string][] = [
    ['양식', s.formId ? getForm(s.formId).name : '미선택'],
    ['색상', SETTING_LABELS.color[s.color]],
    ['면', SETTING_LABELS.duplex[s.duplex]],
    ['용지', SETTING_LABELS.paper[s.paper]],
    ['부수', `${s.copies}부`],
  ];
  return (
    <ul className={compact ? 'grid grid-cols-5 gap-2' : 'flex flex-col gap-[4px]'}>
      {rows.map(([k, v]) => (
        <li key={k} className={`flex items-center rounded-[8px] border-2 border-ink/20 bg-paper px-2 ${compact ? 'h-[46px] flex-col justify-center gap-0' : 'h-[30px] gap-3'}`}>
          <span className={`font-bold text-ink-soft ${compact ? 'text-[11px]' : 'w-[34px] text-[13px]'}`}>{k}</span>
          <span className={`truncate font-black ${compact ? 'max-w-full text-[14px]' : 'text-[16px]'}`}>{v}</span>
        </li>
      ))}
    </ul>
  );
}

/** 출력 결과: 주문 vs 출력 매칭 */
function MatchResult({ view, compact }: { view: ResultView; compact: boolean }) {
  const { order, job, result } = view;
  const ok = result.tags.length === 0;
  const badge = result.walkout ? '손님 이탈' : result.perfect ? 'PERFECT!' : ok ? '일치' : '불일치';
  const rows = job ? buildMatchRows(order, job) : [];
  const staple = order.staple ? result.staple : null;
  return (
    <div key={result.orderId} className={`anim-pop flex min-h-0 flex-1 flex-col ${ok ? '' : 'anim-shake'}`} role="status">
      <div className="mb-[6px] flex items-center gap-2">
        <span className="text-[12px] font-black text-ink-soft">출력 결과 · {result.customerName}</span>
        <span className="ml-auto rounded-full border-2 border-ink px-3 text-[14px] font-black" style={{ background: result.perfect ? 'var(--color-mint)' : ok ? 'var(--color-butter)' : '#FFB3B3' }}>
          {badge}
        </span>
      </div>
      {result.walkout ? (
        <div className="py-3 text-center text-[14px] font-bold text-alert">대기 초과로 손님이 떠났습니다</div>
      ) : (
        <ul className={compact ? 'grid grid-cols-2 gap-x-2 gap-y-[4px]' : 'flex flex-col gap-[4px]'}>
          {rows.map((r) => (
            <li key={r.key} className={`flex h-[27px] items-center gap-2 rounded-[8px] border-2 px-2 ${r.ok ? 'border-ink/20 bg-[#EFFFF6]' : 'border-alert/60 bg-[#FFF0EE]'}`}>
              <span className={`flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full border-2 border-ink text-[12px] font-black ${r.ok ? 'bg-mint' : 'bg-alert text-paper'}`}>{r.ok ? '✓' : '✕'}</span>
              <span className="w-[30px] shrink-0 text-[12px] font-bold text-ink-soft">{r.label}</span>
              <span className="truncate text-[14px] font-black">{r.want}</span>
              {!r.ok && <span className="ml-auto shrink-0 truncate text-[12px] font-bold text-alert">출력 {r.got}</span>}
            </li>
          ))}
          {staple && (
            <li className={`flex h-[27px] items-center gap-2 rounded-[8px] border-2 px-2 ${staple.result === 'FAIL' ? 'border-alert/60 bg-[#FFF0EE]' : 'border-ink/20 bg-[#EFFFF6]'}`}>
              <span className={`flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full border-2 border-ink text-[12px] font-black ${staple.result === 'FAIL' ? 'bg-alert text-paper' : 'bg-mint'}`}>{staple.result === 'FAIL' ? '✕' : '✓'}</span>
              <span className="w-[30px] shrink-0 text-[12px] font-bold text-ink-soft">제본</span>
              <span className="truncate text-[14px] font-black">{staple.result === 'FAIL' ? '타점 이탈' : staple.result}</span>
              {staple.misses > 0 && <span className="ml-auto shrink-0 text-[12px] font-bold text-ink-soft">MISS {staple.misses}</span>}
            </li>
          )}
        </ul>
      )}
      {!compact && (
        <div className="mt-auto flex items-center gap-3 pt-[6px] text-[13px] font-bold tabular-nums">
          <span className="text-ink-soft">매출 <span className="text-ink">{formatWon(result.revenue)}</span></span>
          <span className="text-ink-soft">팁 <span className="text-[#00A866]">{formatWon(result.tip)}</span></span>
          <span className="text-ink-soft">오류 비용 <span className="text-alert">{formatWon(-result.cost)}</span></span>
          <span className="ml-auto text-[16px] font-black">합계 {formatWon(result.net)}</span>
        </div>
      )}
      {compact && <div className="mt-auto grid grid-cols-4 gap-2 pt-2 text-center">
        {(
          [
            ['매출', result.revenue, ''],
            ['팁', result.tip, 'text-[#00A866]'],
            ['오류 비용', -result.cost, 'text-alert'],
            ['합계', result.net, 'font-black'],
          ] as const
        ).map(([label, v, cls]) => (
          <div key={label} className="rounded-[8px] bg-cream py-[2px]">
            <div className="text-[10px] font-bold text-ink-soft">{label}</div>
            <div className={`text-[14px] font-bold tabular-nums ${cls}`}>{formatWon(v)}</div>
          </div>
        ))}
      </div>}
    </div>
  );
}

function InspectionBoard() {
  const phase = useGame((g) => g.phase);
  const notice = useGame((g) => g.notice);
  const view = useGame((g) => g.resultView);
  const hasActive = useGame((g) => !!g.active);
  const compact = useLayoutMode() === 'mobile';
  const checking = phase === 'SPOOLING' || phase === 'STAPLING';

  let body;
  if (view) body = <MatchResult view={view} compact={compact} />;
  else if (checking)
    body = (
      <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
        <div className="text-[16px] font-black">{phase === 'STAPLING' ? '스테이플 대기 중…' : '출력 중…'}</div>
        <div className="text-[12px] font-bold text-ink-soft">출력이 끝나면 주문과 맞는지 결과가 나옵니다 · 그동안 다음 손님 설정을 준비할 수 있어요</div>
      </div>
    );
  else
    body = (
      <div className="flex flex-1 flex-col">
        <div className="mb-[6px] flex items-center gap-2">
          <span className="text-[12px] font-black text-ink-soft">현재 설정</span>
          <span className="text-[11px] font-bold text-ink-soft">{hasActive ? '· 맞는지 여부는 출력 후 공개' : '· 손님을 기다리는 중'}</span>
        </div>
        <CurrentSettings compact={compact} />
      </div>
    );

  return (
    <div className={`panel flex min-h-0 gap-4 pb-3 pt-4 ${compact ? 'h-[206px] shrink-0 px-3' : 'flex-1 px-4'}`} aria-label="인쇄 검수판">
      <span className="panel-title">인쇄 검수판</span>
      {!compact && (
        <div className="flex w-[240px] shrink-0 flex-col items-center">
          <div className="mb-1 self-start text-[12px] font-black text-ink-soft">미리보기</div>
          <div className="flex flex-1 items-center justify-center">
            <PreviewDoc />
          </div>
        </div>
      )}
      {body}
      {notice && (
        <div key={notice.text} className="anim-pop absolute left-1/2 top-2 z-30 max-w-[95%] -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-ink bg-night px-4 py-1 text-[13px] font-bold text-paper">
          {notice.text}
        </div>
      )}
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

/** 모바일(세로): 설정(2단) → 서식 선택(2단) → 인쇄 검수판(출력 후 결과) → 배출구 */
export function MobileWorkspace() {
  return (
    <section className="relative flex min-h-0 flex-1 flex-col gap-[15px] px-3 pb-[10px] pt-[16px]" aria-label="복합기 워크스페이스">
      <SettingsStrip />
      <FormTray />
      <InspectionBoard />
      <OutputTray />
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

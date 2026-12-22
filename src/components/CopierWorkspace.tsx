import { useState } from 'react';
import { useGame, useGameStore } from '../state/store';
import { MAX_COPIES, type ResultView } from '../state/gameMachine';
import { FORMS, getForm } from '../data/forms';
import { TONER_REFILL_COST, buildMatchRows, formatWon, lackingToner, pagesOf, tonerUsage } from '../utils/scoring';
import { StapleGauge } from './StapleGauge';
import { Sprite } from './Sprite';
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
  const [open, setOpen] = useState(false);
  const toner = useGame((g) => g.toner);
  const settings = useGame((g) => g.settings);
  const dispatch = useGameStore((s) => s.dispatch);
  const lacking = settings.formId ? lackingToner(toner, tonerUsage(settings)) : [];
  const channels = Object.keys(TONER_COLORS) as TonerChannel[];
  return (
    <div className="ink-supply">
      <button className="supply-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{lacking.length ? '토너 부족' : '토너'}</span>
        {channels.map(ch => <i key={ch} style={{background: 'linear-gradient(to top,' + TONER_COLORS[ch] + ' ' + toner[ch] + '%,white 0)'}} />)}
      </button>
      {open && <>
        <button className="supply-back" aria-label="토너 관리 닫기" onClick={() => setOpen(false)} />
        <div className="supply-menu">
          <div>토너 교체 · 개당 {formatWon(TONER_REFILL_COST)} <button onClick={() => setOpen(false)}>닫기</button></div>
          {channels.map(ch => <button key={ch} disabled={toner[ch] >= 99.5}
            onClick={() => {dispatch({type:'REFILL_TONER', channel:ch}); setOpen(false)}}>
            <i style={{background:TONER_COLORS[ch]}} />{ch.toUpperCase()} {Math.floor(toner[ch])}% 교체
          </button>)}
        </div>
      </>}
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
      disabled={!canPrint}
    >
      {phase === 'SPOOLING' ? '인쇄 중…' : phase === 'STAPLING' ? '↓ 제본 대기' : '인쇄 시작'}
      <span className={`hint-key text-[10px] font-bold ${canPrint ? 'text-white/80' : 'text-ink-soft'}`}>Enter</span>
    </button>
  );

  return (
    <div className="console-deck">
      <div className="switch-bank">{color}{duplex}{paper}{copies}</div>
      <div className="command-bank">
        <div className="lcd" aria-live="polite">
          <i />{phase === 'STAPLING' ? '중앙에 맞춰 찍으세요' : phase === 'SPOOLING' ? '출력 중' : s.formId ? getForm(s.formId).name + ' · ' + s.copies + '부' : '서식을 선택하세요'}
        </div>
        {reset}{print}
      </div>
    </div>
  );
}

// All marks share a 24 x 30 pixel grid. Folded corners, seals and ruling
// remain distinct even in portrait mode.
function PaperIcon({index}: {index:number}) {
  const marks = [
    <path d="M6 5h6v2H6zM6 10h13v6H6z M7 11v4h3v-4z M11 11v4h3v-4z M15 11v4h3v-4z M6 18h13v1H6zM6 21h9v1H6z" fillRule="evenodd"/>,
    <path d="M6 5h5v2H6zM14 10h5v5h-5zM15 11v3h3v-3zM6 11h6v1H6zM6 14h5v1H6zM6 18h13v1H6zM6 21h7v1H6z" fillRule="evenodd"/>,
    <path d="M6 5h7v2H6zM6 10h13v12H6zM7 13v2h6v-2zM14 13v2h4v-2zM7 16v2h6v-2zM14 16v2h4v-2zM7 19v2h6v-2zM14 19v2h4v-2z" fillRule="evenodd"/>,
    <path d="M6 5h7v2H6zM6 10h13v1H6zM6 13h13v1H6zM6 16h13v1H6zM6 19h13v1H6zM6 10h1v10H6zM18 10h1v10h-1zM10 10h1v10h-1zM14 10h1v10h-1zM6 22h5v1H6z"/>,
    <path d="M7 6h6v2H7zM6 11h13v1H6zM6 14h10v1H6zM6 17h5v1H6zM14 17h4v1h1v4h-1v1h-4v-1h-1v-4h1zM15 19v2h2v-2z" fillRule="evenodd"/>,
    <path d="M6 5h4v1H7v1h2v1H7v1h3v1H6zM11 5h1v1h1v1h1V5h1v5h-1V9h-1V8h-1v2h-1zM6 13h13v1H6zM6 16h9v1H6zM14 19h5v4h-5z"/>,
    <path d="M6 5h5v2H6zM6 10h13v1H6zM6 14h13v1H6zM6 17h13v1H6zM6 20h6v1H6zM16 20h3v3h-3z"/>,
    <>{Array.from({length:12},(_,i)=><rect key={i} x={6+i%3*5} y={7+Math.floor(i/3)*4} width="4" height="3"/>)}</>
  ];
  return <svg aria-hidden="true" viewBox="0 0 24 30" shapeRendering="crispEdges" fill="#121212">
    <path d="M3 1h13v2h2v2h2v2h2v20h-2v2H1V3h2z"/>
    <path fill="white" d="M3 3h12v6h5v16H3zM17 5h1v2h-1z"/>
    <path fill="white" d="M3 26h16v1H3z"/>
    {marks[index]}
  </svg>;
}

function FormCard({ index, fill = false }: { index: number; fill?: boolean }) {
  const form = FORMS[index];
  const selected = useGame((g) => g.settings.formId === form.id);
  const dispatch = useGameStore((s) => s.dispatch);
  return (
    <button
      type="button"
      onClick={() => dispatch({ type: 'SELECT_FORM', formId: form.id })}
      className={`relative flex ${fill ? 'h-full min-h-0 w-full justify-center overflow-hidden' : 'w-[90px]'} flex-col items-center rounded-[8px] border-[2.5px] px-1 pb-1 pt-[5px] transition-transform ${selected ? '-translate-y-1 border-dashed border-ink bg-butter' : 'border-ink/25 bg-paper hover:-translate-y-[2px] hover:border-ink'}`}
      aria-pressed={selected}
    >
      <span className="kbd absolute left-1 top-1">{index + 1}</span>
      <div className="doc-thumb"><PaperIcon index={index} /></div>
      <span className={`mt-[3px] w-full whitespace-nowrap text-center font-bold leading-tight tracking-tight ${fill ? 'mt-[6px] text-[15px]' : 'text-[11.5px]'}`}>{form.name}</span>
    </button>
  );
}

function FormTray() {
  return (
    <div className="paper-rack grid min-h-0 flex-1 grid-cols-4 grid-rows-2 gap-[10px] px-3 pb-3 pt-5" aria-label="서식 선택 트레이">
      
      {FORMS.map((_, i) => (
        <FormCard key={i} index={i} fill />
      ))}
    </div>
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

/** 출력이 끝난 직후 잠깐 뜨는 결과 카드. 터치는 아래 서식 카드로 통과합니다. */
function ResultOverlay() {
  const view = useGame((g) => g.resultView);
  const visible = useGame((g) => g.phase === 'SETTLEMENT');
  if (!view || !visible) return null;
  return (
    <div className="match-layer absolute inset-0 z-20 flex items-center justify-center">
      <div className="panel flex w-[600px] max-w-[96%] flex-col px-4 pb-3 pt-3 shadow-[0_8px_0_rgba(0,0,0,0.15)]">
        <MatchResult view={view} compact />
      </div>
    </div>
  );
}

function Notice() {
  const notice = useGame((g) => g.notice);
  if (!notice) return null;
  return (
    <div key={notice.text} className="anim-pop pointer-events-none absolute left-1/2 top-4 z-30 max-w-[95%] -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-ink bg-night px-4 py-1 text-[13px] font-bold text-paper">
      {notice.text}
    </div>
  );
}

/** 서식 선택 + 결과 카드·알림이 겹쳐 뜨는 영역 */
function FormArea() {
  return (
    <div className="rack-wrap relative flex min-h-0 flex-1 flex-col">
      <FormTray />
      <ResultOverlay />
      <Notice />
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
      className={`outlet ${phase === 'STAPLING' ? 'hit-now' : ''} flex h-[128px] items-center gap-5 px-4 pt-2 ${phase === 'STAPLING' ? 'cursor-pointer' : ''}`}
      aria-label="출력 배출구"
      // 게이지 타격은 클릭보다 지연이 적은 pointerdown 으로 (패널 전체가 타격 영역)
      onPointerDown={(e) => {
        if (phase !== 'STAPLING') return;
        e.preventDefault();
        dispatch({ type: 'STAPLE_HIT' });
      }}
    >
      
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
        <StapleGauge width={mobile ? 338 : 360} />
      </div>
    </div>
  );
}


export function MobileWorkspace() {
  return <CopierWorkspace />;
}

export function CopierWorkspace() {
  const busy = useGame(g => g.phase === 'SPOOLING' || g.phase === 'STAPLING');
  return (
    <section className="printer" aria-label="복합기 워크스페이스">
      <div className="machine-rail">
        <svg aria-hidden="true" className="printer-mark" viewBox="0 0 20 16" shapeRendering="crispEdges">
          <path d="M4 0h12v5h3v1h1v7h-4v3H4v-3H0V6h1V5h3z"/>
          <path fill="white" d="M6 1h8v4H6zM2 7h16v5h-2v-2H4v2H2zM6 11h8v4H6z"/>
          <path d="M14 8h2v1h-2zM7 12h6v1H7z"/>
        </svg>
        <i className={busy ? 'busy' : ''} />
        <span>서식 선택</span>
        <div className="vents" />
        <TonerGauge />
      </div>
      <FormArea />
      <SettingsStrip />
      <OutputTray />
    </section>
  );
}

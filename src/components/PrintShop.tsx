import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { useGame, useGameStore } from '../state/store';
import { canRepeat, repeatDoc, MAX_COPIES, SUPPLY_LIMIT, TONER_STOCK_LIMIT, formatClock, paperName, type Doc, type GameState } from '../state/gameMachine';
import { tintHex } from '../data/tints';
import { useNotebook } from '../utils/notebook';
import { RewardPop, useCountUp } from './Rewards';
import { DragLayer, useDrag, useDraggable } from './drag';
import { create } from 'zustand';

/** 소모품 주문 창 (CMYK 칸·선반의 주문 버튼 어디서 열어도 같은 창) */
const useSupplyMenu = create<{ open: boolean }>(() => ({ open: false }));
const setSupplyMenu = (open: boolean) => useSupplyMenu.setState({ open });
import { CUSTOMERS } from '../data/orders';
import { FORMS, MAIN_FORMS, getForm } from '../data/forms';
import { GOOD_HALF, PAPER_DELIVERY, PAPER_PRICE, PERFECT_HALF, TONER_DELIVERY, TONER_PRICE, gaugePosition, lackingToner, paperCapacity, tonerUsage } from '../utils/scoring';
import { formatWon } from '../utils/scoring';
import type { JobKind, Order, Paper, PrintSettings, TonerChannel } from '../types';

export const ART = '/assets/print-shop.png';
export const PETS = '/assets/shop-pets.png';
const money = (n: number) => n.toLocaleString('ko-KR') + '원';

// The approved 1671 by 941 illustration is the shared sprite atlas.
// Only the ink artwork is visible. Labels, controls and feedback are live.
export function Art({ box, className = '' }: { box: string; className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox={box} preserveAspectRatio="none">
      <image href={ART} width="1671" height="941" />
    </svg>
  );
}

/** 토너 색: 시안은 회사 키컬러, 나머지는 인쇄 CMYK 원색 */
export const TONER_COLORS: Record<TonerChannel, string> = { c: '#00B7FF', m: '#FF3D9A', y: '#FFD21F', k: '#111111' };
const CHANNELS: TonerChannel[] = ['c', 'm', 'y', 'k'];

function ShiftDisplay(){
  const paid=useGame(g=>g.clock-g.resultShownAt<3.2?g.settlement:null);
  const notice=useGame(g=>g.notice);
  const paidTint=useGame(g=>g.handoff?.order.id===paid?.orderId?g.handoff?.order.tint:undefined);
  const grade=paid?.tags.length?'error':paid?.perfect?'perfect':'good';
  if(paid) return <div key={paid.orderId} role="status" className={'shift-result '+grade}>
    <b><OrderTag id={paid.orderId} tint={paidTint}/> {grade==='error'?'실수!':grade==='perfect'?'PERFECT!':'GOOD!'}</b>
    <span>{paid.net>=0?'+':''}{formatWon(paid.net)}</span>
    {paid.tags.length>0 && <small>{paid.tags.join(' · ')}</small>}
  </div>;
  if(notice) return <div role="status" className={'shift-notice'+(/빗나감|초과|부족|떨어|비었|걸림|없어요/.test(notice.text)?' miss':'')}>{notice.text}</div>;
  return <strong><Art box="35 24 55 59"/>스!프린트, 달려라! 제본실 인턴!</strong>;
}

function TopLine() {
  const day = useGame((g) => g.day);
  const time = useGame((g) => formatClock(g.clock, g.dayLength));
  const closed = useGame((g) => g.closed);
  const net = useCountUp(useGame((g) => g.revenue + g.tips - g.costs));
  const fresh = useNotebook((n) => n.freshCount);
  const dispatch = useGameStore((s) => s.dispatch);
  const muted = useGameStore((s) => s.ui.muted);
  const setUi = useGameStore((s) => s.setUi);
  return (
    <header className="shop-top">
      <ShiftDisplay/>
      <div className="shift">
        DAY {day}　|　{closed ? '퇴근 시간' : time}
      </div>
      <div className="sales">
        <Coin />
        <span className={net < 0 ? 'minus' : ''}>{money(net)}</span>
      </div>
      <nav>
        <button aria-label={muted ? '사운드 켜기' : '음소거'} onClick={() => setUi({ muted: !muted })}>
          {muted ? '♩' : '♫'}
        </button>
        <button className={'notebook-btn' + (fresh ? ' has-new' : '')} aria-label={'사내 인물수첩' + (fresh ? ' · 새 기록 ' + fresh : '')} title="사내 인물수첩 (N)" onClick={() => setUi({ notebookOpen: true })}>
          <NotebookIcon />
          {fresh > 0 && <i aria-hidden="true">N</i>}
        </button>
        <button aria-label="일시정지" onClick={() => dispatch({ type: 'TOGGLE_PAUSE' })}>
          Ⅱ
        </button>
        <button aria-label="게임 방법" onClick={() => setUi({ helpOpen: true })}>
          ?
        </button>
      </nav>
    </header>
  );
}

const animals = [
  [373, 52, 350, 320],
  [726, 20, 350, 350],
  [1070, 30, 350, 340],
  [29, 390, 350, 330],
  [375, 389, 350, 332],
  [725, 391, 350, 330],
  [1072, 385, 350, 336],
  [25, 744, 350, 325],
  [368, 744, 350, 325],
  [726, 744, 350, 325],
  [1070, 744, 350, 325],
  [35, 20, 350, 350],
];
/** 마지막 칸은 제본실 직원(고양이) */
export const CLERK = 11;

export function Pet({ order, waiting = true, index }: { order?: Order; waiting?: boolean; index?: number }) {
  const i = index ?? Math.max(0,CUSTOMERS.findIndex(c=>c.id===order?.customer.id));
  const [x,y,width,height]=animals[i];
  const id = 'heat' + useId().replace(/:/g, '');
  const remaining = order ? order.patience / order.patienceMax : 1;
  const heat = order && waiting ? Math.min(1, Math.max(0, order.urgent ? 1 - 0.7 * remaining : 1 - remaining / 0.7)) : 0;
  // Tint the white pixels, preserving the black contours and transparent surround.
  const color=i===CLERK?'#ffffff':tintHex(i);
  const urgency=Math.round(heat*20)/20;
  const [red,green,blue]=[1,3,5].map((off,k)=>
    Number.parseInt(color.slice(off,off+2),16)/255*(1-urgency)+(k===0?1:.25)*urgency);
  return (
    <svg aria-hidden="true" viewBox={animals[i].join(' ')} preserveAspectRatio="xMidYMax meet">
      {i!==CLERK && (
        <defs>
          <filter id={id} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={`${red} 0 0 0 0  0 ${green} 0 0 0  0 0 ${blue} 0 0  0 0 0 1 0`} />
          </filter>
        </defs>
      )}
      <svg x={x} y={y} width={width} height={height} overflow="hidden">
      <image x={-x} y={-y} filter={i!==CLERK ? 'url(#' + id + ')' : undefined} href={PETS} width="1448" height="1086" /></svg>
    </svg>
  );
}

/** 1비트 종이 아이콘 (원본·완성품 표시용) */
function Sheet({ lines = 4, stapled = false }: { lines?: number; stapled?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 30" shapeRendering="crispEdges">
      <path d="M2 1h14l6 6v22H2z" fill="white" stroke="#111" strokeWidth="2" />
      <path d="M16 1v6h6" fill="none" stroke="#111" strokeWidth="2" />
      {Array.from({ length: lines }, (_, i) => (
        <rect key={i} x="5" y={10 + i * 4} width={i % 2 ? 9 : 13} height="2" fill="#111" />
      ))}
      {stapled && <rect x="3" y="3" width="6" height="2" fill="#111" transform="rotate(-30 6 4)" />}
    </svg>
  );
}

/** 주문 색 인덱스 */
export function OrderTag({ tint, className = '' }: { id: number; tint?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={'color-tab ' + className} style={{ '--tint': tintHex(tint) } as React.CSSProperties}/>
  );
}

/**
 * 출력된 서류 묶음: 흰 종이·겹친 윤곽선·본문 줄·색 인덱스 스티커.
 * 부수가 많을수록 두꺼워지고, 찍었으면 왼쪽 위에 철심.
 */
export function DocStack({ order, job, stapled = false }: { order: Order; job?: PrintSettings; stapled?: boolean }) {
  const copies = job?.copies ?? order.copies;
  const layers = Math.min(4, 1 + Math.ceil((copies - 1) / 3));
  return (
    <span className="doc-stack" style={{ '--tint': tintHex(order.tint) } as React.CSSProperties}>
      <svg aria-hidden="true" viewBox="0 0 44 54" shapeRendering="crispEdges">
        {Array.from({ length: layers - 1 }, (_, i) => {
          const o = (layers - 1 - i) * 2.5;
          return <path key={i} d={`M${2 + o} ${2 + o}h28l6 6v36h-34z`} fill="white" stroke="#111" strokeWidth="2" />;
        })}
        <path d="M2 2h28l6 6v36H2z" fill="white" stroke="#111" strokeWidth="2" />
        <path d="M30 2v6h6" fill="none" stroke="#111" strokeWidth="2" />
        {[13, 18, 23, 28, 33].map((y, i) => (
          <rect key={y} x="7" y={y} width={i % 2 ? 16 : 22} height="2" fill="#111" />
        ))}
        <rect className="index" x="33" y="13" width="9" height="11" stroke="#111" strokeWidth="2" />
        {stapled && <path d="M4 9l8-5" stroke="#111" strokeWidth="3" />}
      </svg>

    </span>
  );
}

function NotebookIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" shapeRendering="crispEdges">
      <path d="M5 2h12v16H5z" fill="white" stroke="currentColor" strokeWidth="2" />
      <path d="M2 5h5M2 10h5M2 15h5" stroke="currentColor" strokeWidth="2" />
      <path d="M9 6h5M9 9h5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/** 노란 동전 */
export function Coin() {
  return (
    <svg className="coin" aria-hidden="true" viewBox="0 0 20 20" shapeRendering="crispEdges">
      <path d="M6 1h8v1h2v1h1v2h1v2h1v6h-1v2h-1v2h-1v1h-2v1H6v-1H4v-1H3v-2H2v-2H1V7h1V5h1V3h1V2h2z" fill="#111" />
      <path d="M6 3h8v1h1v1h1v2h1v6h-1v2h-1v1h-1v1H6v-1H5v-1H4v-2H3V7h1V5h1V4h1z" fill="#FFD21F" />
      <path d="M6 4h5v1H7v1H6v2H5V6h1z" fill="#FFF3A6" />
      <path d="M8 6h4v1h1v2h-1v1H9v2h4v2H7v-4h1V9h3V8H8z" fill="#B88A00" />
    </svg>
  );
}

/** 토너 한 통 상자 */
function TonerBox({ ch }: { ch: TonerChannel }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 30" shapeRendering="crispEdges">
      <path d="M2 8L10 2H38V22L30 28H2Z" fill="white" stroke="#111" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M2 8H30V28M30 8L38 2" fill="none" stroke="#111" strokeWidth="2.5" />
      <rect x="5" y="11" width="22" height="14" fill={TONER_COLORS[ch]} stroke="#111" strokeWidth="1.5" />
      <text x="16" y="22.5" textAnchor="middle" fontSize="11" fontWeight="900" fill={ch === 'y' ? '#111' : 'white'}>
        {ch.toUpperCase()}
      </text>
    </svg>
  );
}

/** 용지 한 묶음(리엄) */
function Ream({ paper }: { paper: Paper }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 30" shapeRendering="crispEdges">
      <path d="M2 10L12 3H38V19L28 27H2Z" fill="white" stroke="#111" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M2 10H28V27M28 10L38 3" fill="none" stroke="#111" strokeWidth="2.5" />
      <rect x="2" y="15" width="26" height="6" fill={paper === 'A3' ? '#2870ff' : '#00DC84'} />
      <path d="M3 13H27M3 23H27" stroke="#111" strokeWidth="1" />
    </svg>
  );
}

const kindName = (o: Order) => (o.kind === 'scan' ? '스캔' : o.kind === 'copy' ? '복사 ' + o.copies + '부' : getForm(o.formId).name + ' ' + o.copies + '부');

type StepState = 'done' | 'doing' | 'todo';
/** 주문서 체크리스트: 요구 사항이 아니라 '실제로 한 일'로만 체크. 정답을 알려 주지 않음 */
function stepsOf(o: Order, g: Pick<GameState, 'printing' | 'docs' | 'glass' | 'held'>): { label: string; state: StepState }[] {
  const doc = g.docs.find((d) => d.order.id === o.id);
  const printing = g.printing?.id === o.id;
  const out: { label: string; state: StepState }[] = [];
  if (o.scanFirst)out.push({label:'스캔',state:o.scanned?'done':printing||g.glass===o.id?'doing':'todo'});
  else if (o.kind !== 'print')
    out.push({ label: '원본', state: doc || printing || g.glass === o.id ? 'done' : g.held === o.id ? 'doing' : 'todo' });
  out.push({ label: o.kind === 'scan' ? '스캔' : o.kind === 'copy' ? '복사' : '출력', state: doc ? 'done' : o.scanFirst&&!o.scanned?'todo':printing?'doing':'todo' });
  if (o.staple) out.push({ label: '스테이플', state: doc?.staple ? 'done' : doc?.at === 'stapler' ? 'doing' : 'todo' });
  out.push({ label: '전달', state: doc && (doc.at === 'counter' || (!o.staple && doc.at === 'outlet') || doc.staple) ? 'doing' : 'todo' });
  return out;
}

function Tickets() {
  const active = useGame((g) => g.active);
  const queue = useGame((g) => g.queue);
  const drafts = useGame((g) => g.drafts);
  const dispatch = useGameStore((s) => s.dispatch);
  const docs = useGame((g) => g.docs);
  const printing = useGame((g) => g.printing);
  const glass = useGame((g) => g.glass);
  const held = useGame((g) => g.held);
  const fault = useGame((g) => g.fault);
  const repeatId=useGame(g=>g.repeat?.id);
  const work = docs.map((r) => r.order);
  if (printing) work.push(printing);
  const orders = [...work, ...(active ? [active] : []), ...queue].sort((a, b) => a.id - b.id);
  return (
    <div className={'slips' + (orders.length > 5 ? ' crowded' : '')} aria-label="주문서">
      {!orders.length && <span>주문서가 여기에 쌓여요</span>}
      {orders.map((o) => {
        const inWork = work.some((w) => w.id === o.id);
        const stack=docs.find(d=>d.order.id===o.id);
        const repeatable=!!stack && canRepeat(stack);
        const steps = stepsOf(o, { printing, docs, glass, held });
        const stalled = printing?.id === o.id && !!fault;
        const urgent = o.urgent || o.patience < 9;
        const label = '주문서 ' + o.customer.name + ' ' + o.tags.join(' ') + ' · ' + steps.map((st) => st.label + (st.state === 'done' ? ' 완료' : st.state === 'doing' ? ' 진행 중' : '')).join(', ');
        return (
          <button
            key={o.id}
            className={(inWork ? 'in-work' : '') + (urgent ? ' hurry' : '')}
            aria-disabled={inWork&&!repeatable}
            aria-pressed={(repeatId??active?.id) === o.id}
            aria-label={label}
            data-repeat={repeatable?'true':undefined} title={repeatable?'같은 설정으로 더 인쇄하기':label}
            style={{ '--tint': tintHex(o.tint) } as React.CSSProperties}
            onClick={() => (!inWork||repeatable) && dispatch({ type: 'PICK', id: o.id })}
          >
            <b className="tab">
              <Pet order={o} waiting={!inWork} /> {repeatable ? stack.job.copies+'부 출력' : o.urgent ? '긴급' : o.revised ? '변경' : !inWork && drafts[o.id]?.formId ? '✎' : ''}
            </b>
            <strong>{kindName(o)}</strong>
            <small>
              {o.tags
                .slice(o.kind === 'scan' ? 1 : 2)
                .filter((t) => t !== '스테이플')
                .join(' ') || '흑백 단면'}
            </small>
            <ol className="steps">
              {steps.map((st) => (
                <li key={st.label} className={st.state + (stalled && st.state === 'doing' ? ' stalled' : '')}>
                  {st.label}
                </li>
              ))}
            </ol>
            <i style={{ width: Math.max(0, o.patience / o.patienceMax) * 100 + '%' }} />
          </button>
        );
      })}
    </div>
  );
}

const IdleCue=createContext<string|null>(null);

// Point at one object at a time. Time spent in a modal or holding a pointer
// never contributes to the idle delay.
function useIdleCue(){
  const open=useSupplyMenu(s=>s.open);
  const modal=useGameStore(s=>s.ui.notebookOpen||s.ui.settingsOpen||s.ui.helpOpen||s.ui.shopOpen||s.ui.introOpen);
  const dragging=useDrag(s=>!!s.ghost);
  const task=useGame(g=>{
    if(g.paused||g.phase==='TITLE'||g.phase==='DAY_END'||g.spool||g.gauge)return null;
    const d=g.docs.find(item=>item.at==='outlet')??g.docs[0];
    if(!d)return null;
    if(d.job.mode!=='scan' && d.job.copies<d.order.copies && !d.staple)return null;
    const dest=d.order.staple && !d.staple && g.day>=3?'stapler':'pickup-'+d.order.id;
    return 'stack-'+d.order.id+'|'+dest;
  });
  const [target,setTarget]=useState<string|null>(null);
  const blocked=open||modal||dragging||!task;
  useEffect(()=>{
    if(blocked||!task){setTarget(null);return}
    const [source,destination]=task.split('|');
    let timer=0;
    const stop=()=>{window.clearTimeout(timer);setTarget(null)};
    const start=()=>{
      stop();
      if(document.hidden)return;
      timer=window.setTimeout(()=>{
        setTarget(source);
        timer=window.setTimeout(()=>{
          setTarget(destination);
          timer=window.setTimeout(start,1450);
        },1150);
      },3200);
    };
    start();
    window.addEventListener('pointerdown',stop,true);
    window.addEventListener('pointerup',start,true);
    window.addEventListener('pointercancel',start,true);
    window.addEventListener('keydown',start,true);
    window.addEventListener('blur',stop);
    window.addEventListener('focus',start);
    document.addEventListener('visibilitychange',start);
    return ()=>{
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown',stop,true);
      window.removeEventListener('pointerup',start,true);
      window.removeEventListener('pointercancel',start,true);
      window.removeEventListener('keydown',start,true);
      window.removeEventListener('blur',stop);
      window.removeEventListener('focus',start);
      document.removeEventListener('visibilitychange',start);
    };
  },[blocked,task]);
  return blocked?null:target;
}
function HintArrow({at}:{at:string}){
  const target=useContext(IdleCue);
  if(at!==target)return null;
  return <span className="idle-arrow" aria-hidden="true">
    <svg viewBox="0 0 16 15" shapeRendering="crispEdges">
      <path d="M5 0H11V5H16V8H14V10H12V12H10V14H6V12H4V10H2V8H0V5H5Z" fill="#111"/>
      <path d="M7 2H9V7H13V8H11V10H9V12H7V10H5V8H3V7H7Z" fill="#ffdc51"/>
    </svg>
  </span>;
}

/** 끌 수 있는 서류 묶음 (배출구·스테이플러·카운터 어디서든 같은 규칙) */
function DraggableDoc({ doc, className = '', selected = false, onTap }: { doc: Doc; className?: string; selected?: boolean; onTap?: () => void }) {
  const id = doc.order.id;
  const stack = <DocStack order={doc.order} job={doc.job} stapled={!!doc.staple} />;
  const { lifted, bind } = useDraggable({ kind: 'doc', id }, stack, [60, 72]);
  const where = doc.at === 'outlet' ? '배출구' : doc.at === 'stapler' ? '스테이플러' : '카운터';
  return (
    <button
      type="button"
      className={'doc-item ' + className + (lifted ? ' lifted' : '')}
      aria-pressed={selected}
      aria-label={where + '의 서류 · ' + doc.order.customer.name + (doc.staple ? ' · 철심 찍음' : '') + ' · 끌어서 옮기기 또는 손님 쪽으로 튕기기'}
      {...bind}
      onClick={() => {
        if (!useDrag.getState().ghost) onTap?.();
      }}
    >
      {stack}
      <HintArrow at={'stack-'+id}/>
    </button>
  );
}

function OriginalOffer() {
  const { lifted, bind } = useDraggable({ kind: 'original' }, <Sheet lines={5} />, [44, 56]);
  return (
    <div className={'original-offer' + (lifted ? ' lifted' : '')} aria-label="원본, 스캐너로 끌어 올리기" {...bind}>
      <Sheet lines={5} />
      <b>
        원본 <small>→ 스캐너로</small>
      </b>
    </div>
  );
}

function HeldOriginal() {
  const { lifted, bind } = useDraggable({ kind: 'held' }, <Sheet lines={5} />, [44, 56]);
  return (
    <div className={'in-hand' + (lifted ? ' lifted' : '')} {...bind}>
      <Sheet lines={5} />
      <b>원본</b>
    </div>
  );
}

function Counter() {
  const order = useGame((g) => g.active);
  const dispatch = useGameStore((s) => s.dispatch);
  const waiting = useGame((g) => g.queue);
  const title = useGame((g) => g.phase === 'TITLE');
  const handoff = useGame((g) => g.handoff);


  const printing = useGame((g) => g.printing);
  const docs = useGame((g) => g.docs);
  const meetFx = useGame((g) => g.fx.filter((f) => f.kind === 'meet').slice(-1)[0]);

  const held=useGame(g=>g.held);
  const glass=useGame(g=>g.glass);
  const greeting=!!order && order.greet>0;
  const [chosen,choose]=useState<number|null>(null);
  const lifted=useDrag(d=>d.lifted);
  const selected=docs.find(r=>lifted ? lifted==='doc'+r.order.id : chosen===r.order.id)?.order.id;
  const work=[...docs.map(r=>r.order),...(printing?[printing]:[])];
  const leaving=handoff && (handoff.result.walkout || !work.some(o=>o.bay===handoff.order.bay)) ? handoff.order : null;
  const people=[...waiting,...(order?[order]:[]),...work,...(leaving?[leaving]:[])];

  let bubble: React.ReactNode=null;
  if (order && greeting) {
    bubble = (
      <>
        <small>
          {order.customer.name} {order.customer.role}
        </small>
        <b className="line">{order.chat}</b>
        <span className="next-mark">▼</span>
      </>
    );
  } else if (order) {
    bubble = (
      <>
        <small>
          {order.customer.name} {order.urgent ? ' · 긴급 +500원' : order.revised ? ' · 부수 변경' : ''}
        </small>
        <b>{order.speech}</b>
        <div className="shop-tags">
          {order.tags.map((tag, i) => (
            <span key={tag} className={i === 0 && order.kind !== 'print' ? 'kind' : ''}>
              {tag}
            </span>
          ))}
          
        </div>
      </>
    );
  }

  return (
    <section aria-label="제본실 카운터" className={'shop-scene ' + (title ? '' : 'open-counter')}>
      <div className="counter-stage">
        <div className="shop-picture">
          {!title && <Art className="back-copier" box="646 400 294 164" />}
          <svg className="office-clerk" viewBox="16 96 928 823" preserveAspectRatio="none" aria-hidden="true">
            <image href={ART} width="1671" height="941" />
            {/* Keep the clerk silhouette where the sample speech crossed its ear. */}
            <path fill="white" d="M320 96H944V403H644V510H555V416H401V375H320Z" />
            <path fill="white" d="M327 367H435V414H401V384H327Z" />
            <path fill="black" d="M354 406V396H357V388H362V383H368V379H387V381H394V386H398V393H402V415H354Z" />
            {!title && (
              <g>
                <path fill="white" d="M480 697H500L516 656V602H555L570 571H639L672 575L696 589L743 620L779 673V722H827V904H480Z" />
                <path stroke="#111" strokeWidth="5" fill="white" d="M510 624H588L617 669V714H478M478 693H617M588 624V714M480 854H946" />
                <path stroke="#111" strokeWidth="4" fill="white" d="M653 570V636H719V646H731V635H754M653 588H754M653 611H754M674 595H695" />
              </g>
            )}
          </svg>
        </div>
        {!title && (
          <>
            <div className="desk" aria-hidden="true" />
            <WallClock />
            <SupplyShelf />
            {handoff && !handoff.result.walkout && <div className="thank-you" role="status">{handoff.line}</div>}
            {handoff && <RewardPop key={'pay-'+handoff.order.id} handoff={handoff}/>}
            <div className="visitors">
              {people.map(o=>{
                const id=o.id;
                const queueIndex=waiting.findIndex(w=>w.id===id);
                const receipt=o.bay!==undefined;
                const done=docs.some(r=>r.order.id===id);
                const exiting=leaving===o;
                const center = exiting && !receipt ? 7 : o.bay !== undefined ? 66.5 + 13*o.bay : queueIndex >= 0 ? 34 - 9.5*queueIndex : 50;
                const owner=glass===id && printing?.id!==id;
                const highlight=selected===id || (owner && lifted==='glass'+id);
                const role=exiting?'퇴장':receipt?'수령':queueIndex>=0?'대기':'접수';
                return <button key={id} className={'visitor '+(receipt?'receiver':queueIndex>=0?'queued':'speaking')+
                  (highlight?' beckon':'')+(exiting?(receipt?' departing':' walking-out'):'')+(o.patience<9?' impatient':'')}
                  style={{left:center+'%'}} aria-label={role+' 손님 '+o.customer.name}
                  data-drop={exiting?undefined:receipt?'pickup-'+id:owner?'owner-'+id:'visitor-'+id}
                  onClick={()=>{
                    if(exiting || useDrag.getState().ghost)return;
                    if(selected!=null){
                      dispatch({type:'HANDOFF',id:selected,recipient:id});
                      if(id===selected)choose(null);
                    }else if(queueIndex>=0)dispatch({type:'PICK',id});
                    else if(done)choose(id);
                    else if(o===order && greeting)dispatch({type:'SKIP_GREET'});
                  }}>
                  <Pet order={o} waiting={!exiting && (!receipt || done)}/>
                  {receipt && !exiting && <HintArrow at={'pickup-'+id}/>}
                  {meetFx && meetFx.who===o.customer.id && o===order && <MeetBurst key={meetFx.id}/>}
                  {exiting && receipt && !handoff?.result.walkout && <span className="carried"><DocStack order={o} stapled={!!handoff?.result.staple}/></span>}
                </button>;
              })}
            </div>
            {work.map(o=>{
              const item=docs.find(r=>r.order.id===o.id);
              const here=item?.at==='counter';
              return <div key={o.id} className="desk-place" style={{left:(66.5+13*o.bay!)+'%'}} data-drop={here?undefined:'bay-'+o.id}>
                {here?<DraggableDoc doc={item} selected={selected===o.id}
                  onTap={()=>choose(chosen===o.id?null:o.id)}/>:
                  selected===o.id && <span className="place-guide" style={{'--tint':tintHex(o.tint)} as React.CSSProperties}>놓기</span>}
              </div>;
            })}
            {order?.original==='customer' && <OriginalOffer key={'orig-'+order.id}/>}
            {held!==null && <HeldOriginal/>}
            {order && <div key={'talk-'+order.id+(greeting?'g':'r')} className={'shop-bubble anim-pop'+(greeting?' greeting':'')}
              aria-live="polite" onClick={()=>greeting && dispatch({type:'SKIP_GREET'})}>
              {bubble}
            </div>}
          </>
        )}
      </div>
      {!title && <Tickets />}
    </section>
  );
}

function Shelf() {
  const selected = useGame((g) => (repeatDoc(g)?.job??g.settings).formId);
  const mode = useGame(g=>(repeatDoc(g)?.job??g.settings).mode);
  const dispatch = useGameStore((s) => s.dispatch);
  const [more, setMore] = useState(false);
  const gesture=useRef<{x:number;y:number;id:number}|null>(null);
  const swiped=useRef(false);
  const forms = more ? FORMS.filter((f) => f.trapOf) : MAIN_FORMS;
  const off = mode !== 'print';
  if(off)return <section className="shop-shelf scan-bed" aria-label="스캐너 유리" data-drop="glass">
    <div className="platen"><ScannerGlass/><ScanBeam/></div>
    <span className="scan-caption">{mode==='copy'?'복사':'스캔'} · 원본대</span>
  </section>;
  return (
    <section className="shop-shelf" aria-label="서식 선택"
      onPointerDown={e=>{
        swiped.current=false;
        if(e.isPrimary && e.pointerType!=='mouse')gesture.current={x:e.clientX,y:e.clientY,id:e.pointerId};
      }}
      onPointerMove={e=>{
        const g=gesture.current;
        if(!g||g.id!==e.pointerId)return;
        const dx=e.clientX-g.x;
        if(Math.abs(dx)<28||Math.abs(dx)<Math.abs(e.clientY-g.y)*1.3)return;
        gesture.current=null;
        swiped.current=true;
        setMore(dx<0);
      }}
      onPointerCancel={()=>{gesture.current=null}}
      onPointerUp={()=>{gesture.current=null}}
      onClickCapture={e=>{if(e.detail && swiped.current){e.stopPropagation();e.preventDefault();swiped.current=false}}}>

      <h2>서식 선택</h2>
      <button className="second-shelf" onClick={() => setMore(!more)}>
        {more ? '‹ 기본 서식' : '다른 서식 ›'}
      </button>
      <div key={String(more)} className={more ? 'reams alternate' : 'reams'}>
        {forms.map((f) => {
          const n = MAIN_FORMS.findIndex((m) => m.id === (f.trapOf ?? f.id));
          return (
            <button key={f.id} title={f.name + ' (' + (FORMS.indexOf(f) + 1) + ')'} aria-pressed={selected === f.id} onClick={() => dispatch({ type: 'SELECT_FORM', formId: f.id })}>
              <svg viewBox="0 0 120 100" aria-hidden="true" fill="white" stroke="#111" strokeWidth="4" strokeLinejoin="round">
                {[22, 12, 2].map((y) => (
                  <g key={y} className={y===2?'top-sheet':''} transform={'translate(0 ' + y + ')'}>
                    <path d="M8 56L41 5H111V18L80 68H8Z" />
                    <path d="M8 56H80L111 5M80 56V68" fill="none" />
                  </g>
                ))}
                <g className="sheet-ink" transform="translate(46 19) skewX(-32)" stroke="#555" strokeWidth="2" fill="none">
                  {n === 0 && <path d="M0 0H46V24H0ZM0 8H46M0 16H46M16 0V24M31 0V24" />}
                  {n === 1 && <path d="M4 0H43M0 9H48M0 17H48M0 25H36" />}
                  {n === 2 && <path d="M0 0H46V7H0ZM6 12H40M6 18H40M6 24H28" />}
                  {n === 3 && <path d="M0 0H46V24H0ZM0 0L23 16L46 0" />}
                  {n === 4 && <path d="M0 0h18v9H0zM26 0h18v9H26zM0 15h18v9H0zM26 15h18v9H26z" />}
                </g>
              </svg>
              <span>{f.name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** 누르고 있으면 점점 빨라지며 반복 (부수 조절 손맛) */
function useRepeat(fn: () => void) {
  const timer = useRef<number | undefined>(undefined);
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      fn();
      let delay = 360;
      const loop = () => {
        fn();
        delay = Math.max(45, delay * 0.78);
        timer.current = window.setTimeout(loop, delay);
      };
      timer.current = window.setTimeout(loop, delay);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onClick: (e: React.MouseEvent) => {
      // 키보드(Enter/Space)로 누른 경우에만 클릭으로 처리
      if (!e.detail) fn();
    },
  };
}

const MODE_LABEL: Record<JobKind, string> = { print: '인쇄', copy: '복사', scan: '스캔' };

function Cartridges() {
  const open = useSupplyMenu((m) => m.open);
  const toner = useGame((g) => g.toner);
  const deliveries = useGame((g) => g.deliveries);
  const settings=useGame(g=>g.settings);
  const extra=useGame(repeatDoc);
  const count=useGame(g=>g.repeat?.copies);
  const s=extra?{...extra.job,copies:count??1}:settings;
  const big = useGame((g) => g.upgrades.bigToner);
  const low = lackingToner(toner, tonerUsage(s, big));
  return (
    <button className="cartridges" aria-label="소모품 주문" aria-expanded={open} onClick={() => setSupplyMenu(!open)}>
      {CHANNELS.map((ch) => {
        const pending = deliveries.some((d) => d.kind === 'toner' && d.ch === ch);
        return (
          <span key={ch} data-drop={'toner-' + ch} className={(low.includes(ch) || toner[ch] < 12 ? 'low ' : '') + (pending ? 'coming' : '')}>
            <i style={{ height: Math.max(0, toner[ch]) + '%', background: TONER_COLORS[ch] }} />
            <b>{ch.toUpperCase()}</b>
          </span>
        );
      })}
    </button>
  );
}

const PAPERS: Paper[] = ['A4', 'A3'];

/** 소모품 주문: 토너·용지 (도착하면 인턴 옆 선반에 놓임) */
function SupplyMenu({ close }: { close: () => void }) {
  const toner = useGame((g) => g.toner);
  const stock = useGame((g) => g.tonerStock);
  const paper = useGame((g) => g.paper);
  const reams = useGame((g) => g.paperStock);
  const deliveries = useGame((g) => g.deliveries);
  const big = useGame((g) => g.upgrades.bigToner);
  const bigTray = useGame((g) => g.upgrades.bigTray);
  const dispatch = useGameStore((s) => s.dispatch);
  return (
    <>
      <button className="shop-dismiss" aria-label="주문 메뉴 닫기" onClick={close} />
      <div className="shop-ink" role="dialog" aria-label="소모품 주문">
        <div className="ink-head">
          <span>
            소모품 주문 <small>도착하면 인턴 옆 선반에 놓여요 · 끌어서 넣기</small>
          </span>
          <button onClick={close}>닫기</button>
        </div>
        <div className="ink-sub">
          토너{big ? ' · 대용량' : ''} <small>{money(TONER_PRICE)} · {TONER_DELIVERY}초</small>
        </div>
        {CHANNELS.map((ch) => {
          const eta = deliveries.filter((d) => d.kind === 'toner' && d.ch === ch).map((d) => Math.ceil(d.eta));
          return (
            <div key={ch} className="ink-row">
              <b style={{ background: TONER_COLORS[ch], color: ch === 'y' ? '#111' : 'white' }}>{ch.toUpperCase()}</b>
              <span className="meter">
                <i style={{ width: Math.max(0, toner[ch]) + '%', background: TONER_COLORS[ch] }} />
                <small>{Math.floor(toner[ch])}%</small>
              </span>
              <span className="stock">
                재고 {stock[ch]}
                {eta.length > 0 && <em>배송 {eta[0]}초</em>}
              </span>
              <button disabled={stock[ch] + eta.length >= TONER_STOCK_LIMIT} onClick={() => dispatch({ type: 'ORDER_TONER', channel: ch })}>
                주문
              </button>
            </div>
          );
        })}
        <div className="ink-sub">
          용지 <small>{PAPER_DELIVERY}초</small>
        </div>
        {PAPERS.map((p) => {
          const eta = deliveries.filter((d) => d.kind === 'paper' && d.paper === p).map((d) => Math.ceil(d.eta));
          const cap = paperCapacity(p, bigTray);
          return (
            <div key={p} className="ink-row">
              <b className="paper-chip">{paperName(p)}</b>
              <span className="meter">
                <i style={{ width: (paper[p] / cap) * 100 + '%', background: '#111' }} />
                <small>{paper[p]}장</small>
              </span>
              <span className="stock">
                재고 {reams[p]}
                {eta.length > 0 && <em>배송 {eta[0]}초</em>}
              </span>
              <button disabled={reams[p] + eta.length >= SUPPLY_LIMIT} onClick={() => dispatch({ type: 'ORDER_PAPER', paper: p })}>
                {money(PAPER_PRICE[p])}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}

function Controls() {
  const settings=useGame(g=>g.settings);
  const extra=useGame(repeatDoc);
  const count=useGame(g=>g.repeat?.copies);
  const s=extra?{...extra.job,copies:count??1}:settings;
  const busy = useGame((g) => !!g.spool);
  const full=useGame(g=>g.docs.length>=3);
  const active = useGame((g) => g.active);
  const glass = useGame((g) => g.glass);
  const dispatch = useGameStore((st) => st.dispatch);
  const scan = s.mode === 'scan';
  const ready = s.mode === 'print' ? !!s.formId : !!active && glass === active.id;
  const canPrint = !busy && (!!extra || (!!active && ready && !full));
  const limit=MAX_COPIES-(extra?.job.copies??0);
  const minus = useRepeat(() => dispatch({ type: 'ADJUST_COPIES', delta: -1 }));
  const plus = useRepeat(() => dispatch({ type: 'ADJUST_COPIES', delta: 1 }));
  const readout = extra ? `기존 ${extra.job.copies}부 + ${s.copies}부` :
    s.mode === 'print'
      ? s.formId
        ? getForm(s.formId).name + ' · ' + s.copies + '부'
        : '서식 선택'
      : glass !== null
        ? '원본' + (scan ? ' 스캔' : ' · ' + s.copies + '부')
        : '원본을 올려 주세요';
  return (
    <section className="shop-controls" aria-label="복합기 설정">
      <h2>복합기 설정</h2>
      <div className="mode-tabs" role="tablist" aria-label="작업 종류">
        {(['print', 'copy', 'scan'] as const).map((m) => (
          <button key={m} role="tab" aria-selected={s.mode === m} onClick={() => dispatch({ type: 'SET_MODE', mode: m })}>
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>
      <div className="options">
        <div>
          {(['mono', 'color'] as const).map((color, i) => (
            <button key={color} aria-pressed={s.color === color} onClick={() => dispatch({ type: 'SET_COLOR', color })}>
              {i ? '컬러' : '흑백'}
            </button>
          ))}
        </div>
        <div>
          {(['simplex', 'duplex'] as const).map((duplex, i) => (
            <button key={duplex} aria-pressed={s.duplex === duplex} onClick={() => dispatch({ type: 'SET_DUPLEX', duplex })}>
              {i ? '양면' : '단면'}
            </button>
          ))}
        </div>
        <div className={scan ? 'muted' : ''}>
          {(['A4', 'A3'] as const).map((paper) => (
            <button key={paper} disabled={scan} aria-pressed={!scan && s.paper === paper} onClick={() => dispatch({ type: 'SET_PAPER', paper })}>
              {paper}
            </button>
          ))}
        </div>
        <div className={'quantity' + (scan ? ' muted' : '')}>
          <button aria-label="부수 감소" disabled={scan || s.copies <= 1} {...minus}>
            −
          </button>
          <span key={s.copies} className="count">
            {scan ? 1 : s.copies}
          </span>
          <button aria-label="부수 증가" disabled={scan || s.copies >= limit} {...plus}>
            +
          </button>
          <button className="five" aria-label="부수 5 증가" disabled={scan || s.copies >= limit}
            onClick={()=>dispatch({type:'ADJUST_COPIES',delta:5})}>+5</button>
        </div>
      </div>
      <div className="run-row">
        <Cartridges />
        <button className="readout" aria-label="설정 초기화" title="설정 초기화 (R)" onClick={() => dispatch({ type: 'RESET_SETTINGS' })}>
          {extra?<OrderTag id={extra.order.id} tint={extra.order.tint}/>:active && <OrderTag id={active.id} tint={active.tint} className="configuring" />}
          {readout}{!extra && ' ↺'}
        </button>
        <button className="print-now" disabled={!canPrint} onClick={() => dispatch({ type: 'PRINT' })}>
          <svg aria-hidden="true" viewBox="0 0 28 26" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round">
            <path d="M6 9V2H22V9M6 20H2V9H26V20H22M6 15H22V24H6ZM9 19H19" />
          </svg>
          {busy ? '작업 중' : !extra && full ? '전달 먼저' : MODE_LABEL[s.mode] + ' 시작'}
        </button>
      </div>
    </section>
  );
}

function PrinterStatus() {
  const spool = useGame((g) => g.spool);
  const printing = useGame((g) => g.printing);
  const job = useGame((g) => g.job);
  const fault = useGame((g) => g.fault);
  const blocked = useGame((g) => g.ejectWaiting);
  if (!spool || !printing || !job) return null;
  return (
    <div className={'press-progress ' + (fault || blocked ? 'jammed' : '')} role="status">
      {blocked ? (
        <div className="need-paper">
          <OrderTag id={printing.id} tint={printing.tint} /> 출력 완료 · 배출구를 비워 주세요 ↓
        </div>
      ) : fault === 'jam' ? (
        <div className="need-paper">용지 걸림! 배출구의 종이를 아래로 당겨 주세요 ↓</div>
      ) : fault === 'paper' ? (
        <div className="need-paper">{paperName(job.paper)} 용지 없음 · 용지 묶음을 급지대로 끌어 주세요 ↓</div>
      ) : (
        <>
          <b>
            <OrderTag id={printing.id} tint={printing.tint} /> {job.mode === 'scan' ? '스캔' : job.mode === 'copy' ? '복사' : '인쇄'} 중 · {(spool.duration - spool.elapsed).toFixed(1)}초
          </b>
          <div>
            <i style={{ width: (100 * spool.elapsed) / spool.duration + '%' }} />
          </div>
        </>
      )}
    </div>
  );
}

/** 복합기 뚜껑 위 스캐너 유리: 원본을 끌어다 놓는 자리 */
function ScanBeam(){
  const position=useGame(g=>g.spool && g.job?.mode!=='print' ? g.spool.elapsed/g.spool.duration : null);
  return position===null?null:<i aria-hidden="true" className="scan-beam" style={{left:4+92*position+'%'}}/>;
}

function ScannerGlass() {
  const held = useGame((g) => g.held);
  const glass = useGame((g) => g.glass);
  const offer = useGame((g) => (g.active?.original === 'customer' ? g.active.id : null));
  const printing = useGame((g) => g.printing);
  const job = useGame((g) => g.job);
  const working = glass !== null && printing?.id === glass;
  const { lifted, bind } = useDraggable(glass !== null && !working ? { kind: 'glass', id: glass } : null, <Sheet lines={5} />, [44, 56]);
  if (glass === null) {
    if (held === null && offer === null) return <span className="glass-empty">원본 대기</span>;
    return (
      <div className="scanner-glass place" data-drop="glass">
        <span className="slot-mark" />
        <b>원본을 여기에 놓기</b>
      </div>
    );
  }
  return (
    <div className={'scanner-glass' + (working ? ' working' : '') + (lifted ? ' lifted' : '')} data-drop="glass" title="끌어서 손님에게 돌려주기" {...bind}>
      <Sheet lines={5} />
      <b>
        원본 · {working ? (job?.mode === 'scan' ? '스캔 중' : '복사 중') : '대기'}
      </b>
    </div>
  );
}

function MachineLid(){
  const mode=useGame(g=>(repeatDoc(g)?.job??g.settings).mode);
  const hasOriginal=useGame(g=>g.glass!==null || g.held!==null || g.active?.original==='customer');
  const scan=useGame(g=>!!g.spool && g.job?.mode!=='print');
  const open=mode!=='print' && !scan;
  const working=useGame(g=>!!g.spool && !g.fault && !g.paused);
  return <div className={'lid-unit'+(open?' opened':'')+(working?' running':'')} data-drop={hasOriginal?'glass':undefined}>
    <svg viewBox="0 0 540 100" preserveAspectRatio="none" aria-hidden="true">
      <g fill="white" stroke="#111" strokeWidth="4" strokeLinejoin="round">
        <path d="M8 99L40 69H497L531 99M36 70L80 43H484L503 70Z"/>
        <path fill="#ddd" d="M70 63L92 50H460L472 63Z"/>
        <g className="hinge">
          <path d="M40 53L81 11H486L502 53V68H40Z"/>
          <path d="M40 53H502M65 47L95 17H290L268 47ZM346 46L363 27H464L472 46Z"/>
          <path d="M94 34H232M246 33H259" fill="none"/>
        </g>
      </g>
    </svg>
    {mode==='print' && hasOriginal && <ScannerGlass/>}
  </div>;
}

function JamSheet(){
  const dispatch=useGameStore(s=>s.dispatch);
  const grip=useRef<{pointer:number;y:number;length:number}|null>(null);
  const [pull,setPull]=useState(0);
  const reset=()=>{grip.current=null;setPull(0)};
  return <button className="jam-sheet" aria-label="걸린 종이 아래로 당기기"
    style={{transform:'translateY('+pull*62+'%) rotate('+(pull*7-5)+'deg)'}}
    onPointerDown={e=>{
      if(!e.isPrimary||e.button!==0)return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      grip.current={pointer:e.pointerId,y:e.clientY,length:Math.max(20,e.currentTarget.getBoundingClientRect().height*.52)};
    }}
    onPointerMove={e=>{
      const g=grip.current;
      if(!g||g.pointer!==e.pointerId)return;
      const distance=Math.max(0,(e.clientY-g.y)/g.length);
      if(distance>=1){reset();dispatch({type:'FIX',fault:'jam'})}
      else setPull(distance);
    }}
    onLostPointerCapture={reset} onPointerCancel={reset} onPointerUp={reset}
    onClick={e=>{if(e.detail===0)dispatch({type:'FIX',fault:'jam'})}}>
    <svg viewBox="0 0 100 76" aria-hidden="true" fill="white" stroke="#111" strokeWidth="3">
      <path d="M14 3H94L85 27L91 34L83 39L78 69L57 66L42 72L4 66L10 38L5 32L12 27Z"/>
      <path d="M12 27L41 31L55 25L85 27L91 34L57 32L42 39L10 38L5 32Z" fill="#ddd"/>
      <path d="M24 12H73M23 20H60" />
      <path d="M46 42V61M36 52L46 62L56 52" fill="none" stroke="#c32939" strokeWidth="5"/>
    </svg>
  </button>;
}

function PaperFeed() {
  const spool = useGame((g) => g.spool);
  const fault = useGame((g) => g.fault);
  const outlet = useGame((g) => g.docs.find((d) => d.at === 'outlet') ?? null);
  const tint = useGame((g) => g.printing?.tint);
  // The simulation clock stops during a jam, pause or refill.
  const sheets = spool?.sheets ?? 0;
  const count = spool && sheets ? (sheets * spool.elapsed) / spool.duration : 0;
  const phase=count%1;
  // Roller catches, feeds at speed, then lets go for the last short drop.
  const progress = Math.min(1, phase<.14 ? phase*.62 : .087+(phase-.14)*1.35);
  const step=Math.round(progress*22)/22;
  const flex=Math.round(Math.sin(step*Math.PI)*10);
  const drop=progress===1?Math.round(Math.sin((phase-.816)*17)*6):0;
  const drift=Math.round(Math.sin(step*Math.PI)*4)*(Math.floor(count)%2?1:-1);
  // 쌓인 장수만큼 두께가 늘어남 (레이어는 최대 5장만 재사용)
  const stack = outlet ? 0 : Math.min(5, Math.ceil(Math.floor(count) / Math.max(1, sheets / 5)));
  const feeding = !!spool && sheets > 0 && fault !== 'paper' && !outlet;
  return (
    <div className="slot">
      <svg aria-hidden="true" viewBox="0 0 200 130" className="feed">
        {feeding && fault!=='jam' && <path d="M2 8L9 14M5 31H0M191 14L198 8M195 31H200" fill="none" stroke="#111" strokeWidth="4" opacity={step<.5?1:0}/>} 
        <rect x="14" y="10" width="172" height="31" rx="3" fill="#111" />
        <rect x="24" y="19" width="151" height="4" fill="#666" />
        <svg y="25" width="200" height="105" overflow="hidden">
          {Array.from({ length: stack }, (_, i) => (
            <path key={i} transform={'translate('+ (i%2 ? -2 : 1) +' ' + (16 - i * 4) + ')'} d="M37 0H164L141 82H9Z" fill="white" stroke="black" strokeWidth="4" />
          ))}
          {feeding && fault!=='jam' && (
            <g transform={'translate('+drift+' ' + (Math.round((step - 1) * 84)+drop) + ') skewX('+(-drift*.6)+')'} className={'moving-page feed-step-' + Math.min(3, Math.floor(progress * 4))}>
              <path d={'M37 -4H164L141 81Q74 '+(81+flex)+' 9 81Z'} fill="white" stroke="#111" strokeWidth="4" />
              {flex>2 && <path d={'M10 80Q74 '+(81+flex)+' 140 80L142 74Q74 '+(74+flex)+' 12 74Z'} fill="#ddd"/>}
              <path d="M49 14H108M44 27H137M40 39H133M36 51H128M32 63H98" stroke="#111" strokeWidth="4" />
              {tint !== undefined && <path d="M142 2H160L156 18H138Z" fill={tintHex(tint)} stroke="#111" strokeWidth="3" />}
            </g>
          )}
        </svg>
      </svg>
      {fault==='jam' && <JamSheet/>}
      {outlet && <DraggableDoc doc={outlet} className="at-outlet" />}
      {!outlet && fault!=='jam' && feeding && (
        <span className="bound-number">
          {Math.min(sheets, Math.floor(count) + 1)} / {sheets}장
        </span>
      )}
    </div>
  );
}

function BindingFeedback(){
  const event=useGame(g=>g.fx.slice().reverse().find(e=>e.kind.startsWith('staple_')));
  const [shown,setShown] = useState(0);
  useEffect(()=>{
    if(!event)return;
    setShown(event.id);
    const timer=window.setTimeout(()=>setShown(0),650);
    return ()=>window.clearTimeout(timer);
  },[event]);
  if(!event||shown!==event.id)return null;
  const grade=event.kind.slice(7);
  return <span key={event.id} className={'stamp-effect '+grade} role="status">
    <svg className="impact-rays" viewBox="0 0 80 56" aria-hidden="true">
      <path d="M28 23L16 11M23 32H4M30 40L21 49M46 20L50 6M55 26L70 17" fill="none" stroke="currentColor" strokeWidth="4"/>
    </svg>
    {grade==='perfect' && [0,1,2,3,4].map(i=><i key={i} className={'star s'+i} aria-hidden="true"/>)}
    <b>{grade.toUpperCase()}!</b>
  </span>;
}

// Re-trigger physical recoil on every hit, even on an immediate retry.
function ImpactMotion(){
  const event=useGame(g=>g.fx.slice().reverse().find(e=>e.kind.startsWith('staple_')));
  const anchor=useRef<HTMLSpanElement>(null);
  const seen=useRef(event?.id);
  useEffect(()=>{
    if(!event || seen.current===event.id)return;
    seen.current=event.id;
    const root=anchor.current?.parentElement;
    if(!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const arm=root.querySelector('.stamp-arm');
    const paper=root.querySelector('.on-stapler .doc-stack');
    const base=root.querySelector('.stapler svg');
    const opts={duration:200,easing:'linear'};
    arm?.animate([
      {transform:'rotate(0deg)'},{transform:'rotate(-13deg)',offset:.14},
      {transform:'rotate(-13deg)',offset:.32},{transform:'rotate(3deg)',offset:.68},
      {transform:'rotate(0deg)'}
    ],opts);
    paper?.animate([
      {transform:'none'},{transform:'translateY(4px) scale(1.05,.88)',offset:.14},
      {transform:'translateY(4px) scale(1.05,.88)',offset:.32},
      {transform:'translateY(-3px) scale(.98,1.04)',offset:.65},{transform:'none'}
    ],opts);
    base?.animate([{translate:'0 0'},{translate:'-2px 3px'},{translate:'2px 0'},{translate:'0 0'}],
      {delay:28,duration:92,easing:'steps(6)'});
  },[event]);
  return <span hidden ref={anchor}/>;
}

function Output() {
  const bindingLocked=useGame(g=>g.day<3);
  const pins = useGame((g) => g.pins);
  const gauge = useGame((g) => g.gauge);
  const onStapler = useGame((g) => g.docs.find((d) => d.at === 'stapler') ?? null);
  const finisher = useGame((g) => g.upgrades.finisher);
  const dispatch = useGameStore((s) => s.dispatch);
  const on = !!gauge && pins > 0 && !!onStapler && !onStapler.staple;
  const pos = on ? gaugePosition(gauge.t, gauge.speed) : 0.57;
  const point = (t: number, r: number) => {
    const a = (t - 0.5) * 1.96;
    return [150 + Math.sin(a) * r, 182 - Math.cos(a) * r].join(' ');
  };
  const shape = (left: number, right: number) =>
    'M' + point(left, 142) + ' A142 142 0 0 1 ' + point(right, 142) + ' L' + point(right, 119) + ' A119 119 0 0 0 ' + point(left, 119) + 'Z';
  const hit = () => dispatch({ type: pins ? 'STAPLE_HIT' : 'RELOAD_PINS' });
  const canHit = on || (!pins && !!onStapler);
  if(bindingLocked)return <div className="shop-output"><PaperFeed/></div>;
  return (
    <div className={'shop-output ' + (on ? 'strike' : '')}>
      <PaperFeed />
      <ImpactMotion />
      <button
        className="staple-zone"
        data-drop="stapler"
        disabled={!canHit}
        aria-label={!pins ? '스테이플러 심 보충' : onStapler ? onStapler.order.customer.name + ' 서류에 스테이플 찍기' : '스테이플러 · 서류를 끌어다 놓기'}
        onPointerDown={(e) => {
          if (canHit && e.button===0 && e.isPrimary) {
            e.preventDefault();
            hit();
          }
        }}
        onClick={(e) => {
          if (!e.detail && canHit) hit();
        }}
      >
        <BindingFeedback />
        <HintArrow at="stapler"/>

        <svg className="arc" viewBox="0 0 300 166" aria-label="스테이플 게이지">
          <g textAnchor="middle" fontSize="22" fontWeight="900" stroke="white" strokeWidth="5" paintOrder="stroke">
            <text x="43" y="48" fill="#0a8fd0">GOOD</text>
            <text x="150" y="28" fill="#00a866">PERFECT</text>
            <text x="257" y="48" fill="#0a8fd0">GOOD</text>
          </g>
          <g stroke="#111" strokeWidth="4">
            <path d={shape(0, 1)} fill={on ? '#ffd9dd' : '#f4f4f4'} />
            <path d={shape(0.5 - GOOD_HALF, 0.5 + GOOD_HALF)} fill={on ? '#00b7ff' : '#bfeaff'} />
            <path d={shape(0.5 - PERFECT_HALF, 0.5 + PERFECT_HALF)} fill={on ? '#00DC84' : '#b8f3da'} />
          </g>
          <g stroke="black" strokeWidth="5" fill="none" transform={'rotate(' + (pos - 0.5) * 112.3 + ' 150 182)'}>
            <path d="M150 151V72M140 84L150 72L160 84" />
            <circle fill="black" cx="150" cy="151" r="4" />
          </g>
        </svg>
        <div className="stapler">
          <svg viewBox="0 0 130 86" aria-hidden="true" stroke="#111" strokeWidth="5" fill="white" strokeLinejoin="round">
            <path d="M6 69H121V80H6ZM86 52H117V69H86Z" />
            <g className="stamp-arm">
              <path d="M14 28L113 50V64L14 39Z" />
              <path d="M9 11H23V7L94 21L111 29L121 40V55L5 29V18H9Z" />
              <path d="M15 32V47H23V35" fill="#111" />
            </g>
          </svg>
          <span>{!pins ? '심 보충!' : on ? '지금 콕!' : onStapler ? '완료' : finisher ? 'AUTO' : '스테이플러'}</span>
        </div>
      </button>
      {onStapler && <DraggableDoc doc={onStapler} className="on-stapler" onTap={() => on && hit()} />}
    </div>
  );
}

function Shredder(){
  const event=useGame(g=>g.fx.slice().reverse().find(f=>f.kind==='shred')?.id);
  const clip=useId().replace(/:/g,'')+'bin';
  return <div className="shredder" data-drop="shredder" role="img" aria-label="파쇄기">
    <svg viewBox="0 0 106 146" aria-hidden="true" fill="white" stroke="#111" strokeWidth="2.8" strokeLinejoin="round">
      <defs><clipPath id={clip}><path d="M22 83H69V122H22Z"/></clipPath></defs>
      <path fill="#dededb" stroke="none" d="M3 139H87L105 129V134L88 144H3Z"/>
      <path fill="#111" d="M14 131H24V140H14ZM69 131H79V140H69ZM88 121H95V130H88Z"/>
      <path d="M8 57H84V134H8Z"/>
      <path d="M84 57L99 46V122L84 134Z" fill="#d4d4d1"/>
      <path d="M9 65H83L99 53" fill="none"/>
      <path d="M34 72H57" strokeWidth="4"/>
      <rect x="20" y="81" width="51" height="43" rx="3" fill="#333"/>
      <g clipPath={'url(#'+clip+')'} strokeWidth="1.6">
        {Array.from({length:18},(_,i)=><path key={i} d="M-10 0H10V4H-10Z"
          transform={`translate(${24+i%5*11} ${122-Math.floor(i/5)*5-i%3*2}) rotate(${i*47%96-48})`}/>)}
        {event && <g key={event} className="cuttings">
          {[25,32,39,46,53,60,67].map((x,i)=><rect key={x} x={x} y={56+i%3*4} width="4" height="30" />)}
        </g>}
      </g>
      <path d="M4 42L20 29H102V51L86 62H4Z"/>
      <path d="M86 42L102 29V51L86 62Z" fill="#c7c7c4"/>
      <path d="M4 42H86M91 48L98 43M91 53L98 48"/>
      <path d="M17 37L23 33H88L82 37Z" fill="#111" className="blade"/>
      <svg x="22" y="0" width="62" height="36" overflow="hidden">
        <g key={event??0} className={event?'chewing':''}>
          <path d="M4 39L12 4H52L59 12L53 39Z"/>
          <path d="M52 4L51 12H59M17 15H40M16 21H48M14 27H45M13 33H29" fill="none" strokeWidth="2"/>
        </g>
      </svg>
      <path d="M11 50H22M11 55H22" strokeWidth="2"/>
      <rect className="lamp" x="70" y="49" width="8" height="6" fill="#9de5c1" strokeWidth="2"/>
    </svg>
  </div>;
}

/** 복합기 아래 급지대: 용지 묶음을 끌어다 넣는 자리 */
function PaperTrays() {
  const paper = useGame((g) => g.paper);
  const big = useGame((g) => g.upgrades.bigTray);
  const fault = useGame((g) => g.fault);
  const jobPaper = useGame((g) => g.job?.paper);
  const current = useGame((g) => (repeatDoc(g)?.job??g.settings).paper);
  return (
    <div className="paper-trays" aria-label="급지대">
      {PAPERS.map((p) => {
        const cap= paperCapacity(p, big);
        const ratio = paper[p] / cap;
        const empty = fault === 'paper' && jobPaper === p;
        return (
          <div
            key={p}
            data-drop={'tray-' + p}
            className={(empty ? 'empty ' : ratio < 0.2 ? 'low ' : '') + (current === p ? 'current' : '')}
            aria-label={`${paperName(p)} 급지대 ${paper[p]}장 / ${cap}장`}
          >
            <b>{paperName(p)}</b>
            <span className="ream">
              <i style={{ width: ratio * 100 + '%' }} />
            </span>
            <small>{paper[p]}</small>
          </div>
        );
      })}
    </div>
  );
}

function SupplyItem({ payload, count, label, children }: { payload: { kind: 'toner'; ch: TonerChannel } | { kind: 'paper'; paper: Paper }; count: number; label: string; children: React.ReactNode }) {
  const { lifted, bind } = useDraggable(payload, children, [58, 44]);
  return (
    <span className={'supply' + (lifted ? ' lifted' : '')} aria-label={label} title={label} {...bind}>
      <span className="stock-art" key={count}>{children}</span>
      {count > 1 && <em>×{count}</em>}
    </span>
  );
}

/** One shelf cell per supply type, including the next delivery. */
function WallClock() {
  const time = useGame(g => formatClock(g.clock, g.dayLength));
  const [hour, minute] = time.split(':').map(Number);
  return <svg className="wall-clock" viewBox="0 0 60 60" aria-hidden="true" stroke="#222" strokeWidth="3" fill="white">
    <path d="M19 3H41V6H48V11H53V18H57V42H53V49H48V54H41V57H19V54H12V49H7V42H3V18H7V11H12V6H19Z"/>
    <path d="M30 7v5M30 48v5M7 30h5M48 30h5"/>
    <path d="M30 32V17" strokeWidth="4" transform={'rotate('+(hour*30+minute/2)+' 30 30)'}/>
    <path d="M30 32V10" transform={'rotate('+minute*6+' 30 30)'}/>
  </svg>;
}

function SupplyShelf(){
  const stock=useGame(g=>g.tonerStock);
  const paper=useGame(g=>g.paperStock);
  const deliveries=useGame(g=>g.deliveries);
  const open=useSupplyMenu(m=>m.open);
  const cells=[
    ...CHANNELS.map(ch=>({kind:'toner' as const,ch})),
    ...PAPERS.map(paper=>({kind:'paper' as const,paper}))
  ];
  return <section className="supply-rack" aria-label="인턴 옆 소모품 선반">
    <svg className="wall-door" preserveAspectRatio="none" viewBox="0 0 150 150" fill="white" stroke="#343434" strokeWidth="3" aria-hidden="true">
      <path d="M8 150V15H138V150M16 150V23H130V150"/>
      <path d="M29 37H117V109H29Z"/>
      <path d="M41 75L65 51M45 87L58 74" stroke="#ddd" />
      <path d="M107 125h14v8h-14z" fill="#111"/>
    </svg>
    <svg className="rack-frame" aria-hidden="true" viewBox="0 0 160 124" preserveAspectRatio="none" stroke="#151515" strokeWidth="3" fill="white">
      <path d="M6 115V16L19 5H155V105L143 115Z" fill="#f8f7f1"/>
      <path d="M19 5V105H155M19 105L6 115M143 16V115"/>
      <path d="M4 16L18 4H157L143 16ZM4 16H143V22H4ZM143 16L157 4V10L143 22Z"/>
      <path d="M4 62L18 52H157L143 62ZM4 62H143V68H4ZM143 62L157 52V58L143 68Z"/>
      <path d="M4 111L18 101H157L143 111ZM4 111H143V117H4ZM143 111L157 101V107L143 117Z"/>
      <path d="M10 117v6m126-6v6" strokeWidth="6"/>
    </svg>
    <div className="rack-bins" role="group">
      {cells.map(payload=>{
        const key=payload.kind==='paper'?payload.paper:payload.ch;
        const count=payload.kind==='paper'?paper[payload.paper]:stock[payload.ch];
        const eta=deliveries.find(d=>d.kind==='paper'?d.paper===key:d.ch===key)?.eta;
        const name=payload.kind==='paper'?paperName(payload.paper)+' 용지':payload.ch.toUpperCase()+' 토너';
        const label=name+' '+count+(payload.kind==='paper'?'묶음 · 급지대로 끌기':'통 · 같은 색 칸으로 끌기');
        const icon=payload.kind==='paper'?<><Ream paper={payload.paper}/><small className="ream-name">{paperName(payload.paper)}</small></>:<TonerBox ch={payload.ch}/>;
        return <div key={key} className={'rack-bin '+payload.kind}>
          {count>0 ? <SupplyItem payload={payload} count={count} label={label}>{icon}</SupplyItem>
            : eta!==undefined ? <span className="supply coming">{icon}</span> : null}
          {eta!==undefined && <small className="eta" aria-label={name+' 배송 중'}>{Math.ceil(eta)}초</small>}
        </div>
      })}
      <button className="rack-order" aria-expanded={open} aria-label="선반에서 소모품 주문" onClick={()=>setSupplyMenu(!open)} title="소모품 주문">
        <svg viewBox="0 0 62 42" aria-hidden="true" fill="white" stroke="#111" strokeWidth="3" strokeLinejoin="round">
          <path d="M6 36L13 13H49L56 36V40H6Z"/>
          <path d="M4 17V9L10 4H51L58 9V17H44L41 12H20L18 17Z" fill="#111"/>
          <path d="M20 23h5m3 0h5m3 0h5M19 29h6m3 0h5m3 0h6"/>
        </svg><b>발주</b>
      </button>
    </div>
  </section>;
}

/** 처음 만난 직원 곁의 반짝임 + NEW */
function MeetBurst() {
  const first = useNotebook((n) => n.lastMeet?.first);
  if (!first) return null;
  return (
    <span className="meet-burst" aria-hidden="true">
      <i className="spark a" />
      <i className="spark b" />
      <i className="spark c" />
      <em>NEW</em>
    </span>
  );
}

function OrderWindow(){
  const open=useSupplyMenu(m=>m.open);
  useEffect(()=>()=>setSupplyMenu(false),[]);
  return open?<SupplyMenu close={()=>setSupplyMenu(false)}/>:null;
}

export function PrintShop() {
  const title = useGame((g) => g.phase === 'TITLE');
  return (
    <IdleCue.Provider value={useIdleCue()}>
    <div className="print-shop">
      <TopLine />
      <Counter />
      <section className="shop-machine" aria-label="복합기">
        <MachineLid/>
        <PrinterStatus />
        <Shelf />
        <Controls />
        <Output />
        <div className="drawer-wrap">
          <Art className="drawer" box="955 835 699 86" />
          {!title && <PaperTrays />}
        </div>
        {!title && <Shredder/>}
        {!title && <OrderWindow />}
      </section>
      <DragLayer />
    </div>
    </IdleCue.Provider>
  );
}

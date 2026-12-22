import type { Order, PrintSettings, SettlementResult, StapleJudge, StapleOutcome, Toner, TonerChannel, FormId, ColorMode, DuplexMode, Paper } from '../types';
import { buildTags, generateOrder } from '../data/orders';
import { getForm } from '../data/forms';
import { hashString, withRng } from '../utils/rng';
import {
  dayTarget,
  evaluateOrder,
  gaugePosition,
  gaugeSpeed,
  judgeStaple,
  lackingToner,
  pagesOf,
  STAPLE_MAX_MISSES,
  TONER_REFILL_COST,
  tonerUsage,
  walkoutResult,
} from '../utils/scoring';

// ── 상수 ───────────────────────────────────────────────────────
export const DAY_LENGTH = 150; // 영업시간 09:00~18:00 을 실시간 150초로 압축
export const SETTLEMENT_DURATION = 1.5;
/** 출력 결과 카드 표시 시간(게임 시간 기준, 설정을 바꾸면 즉시 내려감) */
export const RESULT_SHOW_SECONDS = 3;
export const MAX_QUEUE = 4;
export const QUEUE_PATIENCE_RATE = 0.5; // 줄 선 손님은 절반 속도로 인내심 감소
export const MAX_COPIES = 20;

export const DEFAULT_SETTINGS: PrintSettings = {
  formId: null,
  color: 'mono',
  duplex: 'simplex',
  paper: 'A4',
  copies: 1,
};

export type Phase = 'TITLE' | 'ORDER_ACTIVE' | 'CONFIGURING' | 'SPOOLING' | 'STAPLING' | 'SETTLEMENT' | 'DAY_END';

export const PLAY_PHASES: Phase[] = ['ORDER_ACTIVE', 'CONFIGURING', 'SPOOLING', 'STAPLING', 'SETTLEMENT'];

export type FxKind =
  | 'click'
  | 'deny'
  | 'arrive'
  | 'print'
  | 'eject'
  | 'staple_perfect'
  | 'staple_good'
  | 'staple_miss'
  | 'coin'
  | 'error'
  | 'walkout'
  | 'refill'
  | 'dayend';

export interface FxEvent {
  id: number;
  kind: FxKind;
}

export interface SpoolState {
  elapsed: number;
  duration: number;
  pages: number;
}

export interface StapleState {
  t: number;
  speed: number;
  misses: number;
  lastJudge: StapleJudge | null;
}

export interface DayStats {
  served: number;
  perfect: number;
  errors: number;
  walkouts: number;
  perfectStaples: number;
}

export interface DayResult {
  day: number;
  dateKey: string;
  revenue: number;
  tips: number;
  costs: number;
  net: number;
  target: number;
  passed: boolean;
  stats: DayStats;
}

/** 출력이 끝난 뒤 결과 카드에 보여줄 결과 (주문 vs 실제 출력) */
export interface ResultView {
  order: Order;
  /** 손님 이탈이면 null */
  job: PrintSettings | null;
  result: SettlementResult;
}

export interface Work {order: Order; job: PrintSettings}
export const TRAY_LIMIT = 3;
export interface GameState {
  printing: Order | null;
  tray: Work[];
  drafts: Record<number,PrintSettings>;
  fault: 'jam'|'paper'|null;
  runs: number;
  pins: number;

  phase: Phase;
  paused: boolean;
  day: number;
  dateKey: string;
  rngSeed: number;
  clock: number;
  dayLength: number;
  closed: boolean;
  target: number;
  revenue: number;
  tips: number;
  costs: number;
  queue: Order[];
  active: Order | null;
  nextArrivalIn: number;
  orderCounter: number;
  settings: PrintSettings;
  /** 인쇄 시작 시점의 설정 스냅샷 (정산 기준) */
  job: PrintSettings | null;
  toner: Toner;
  spool: SpoolState | null;
  staple: StapleState | null;
  settlement: SettlementResult | null;
  settlementTimer: number;
  resultView: ResultView | null;
  /** resultView 가 생긴 시점의 clock */
  resultShownAt: number;
  stats: DayStats;
  log: SettlementResult[];
  dayResult: DayResult | null;
  notice: { text: string; ttl: number } | null;
  fx: FxEvent[];
  fxCounter: number;
}

export type GameAction =
  | { type: 'START_DAY'; day: number; dateKey: string }
  | { type: 'TICK'; dt: number }
  | { type: 'SELECT_FORM'; formId: FormId }
  | { type: 'SET_COLOR'; color: ColorMode }
  | { type: 'SET_DUPLEX'; duplex: DuplexMode }
  | { type: 'SET_PAPER'; paper: Paper }
  | { type: 'TOGGLE_COLOR' }
  | { type: 'TOGGLE_DUPLEX' }
  | { type: 'CYCLE_PAPER' }
  | { type: 'ADJUST_COPIES'; delta: number }
  | { type: 'RESET_SETTINGS' }
  | { type: 'PICK'; id:number }
  | { type: 'FIX'; fault:'jam'|'paper' }
  | { type: 'RELOAD_PINS' }
  | { type: 'PRINT' }
  | { type: 'STAPLE_HIT' }
  | { type: 'REFILL_TONER'; channel: TonerChannel }
  | { type: 'TOGGLE_PAUSE' }
  | { type: 'SET_PAUSED'; paused: boolean }
  | { type: 'QUIT_TO_TITLE' };

const emptyStats = (): DayStats => ({ served: 0, perfect: 0, errors: 0, walkouts: 0, perfectStaples: 0 });

export function createInitialState(): GameState {
  return {
    phase: 'TITLE',
    paused: false,
    day: 1,
    dateKey: '',
    rngSeed: 1,
    clock: 0,
    dayLength: DAY_LENGTH,
    closed: false,
    target: dayTarget(1),
    revenue: 0,
    tips: 0,
    costs: 0,
    printing:null, tray:[], drafts:{}, fault:null, runs:0, pins:5,
    queue: [],
    active: null,
    nextArrivalIn: 1,
    orderCounter: 0,
    settings: { ...DEFAULT_SETTINGS },
    job: null,
    toner: { c: 72, m: 58, y: 84, k: 64 },
    spool: null,
    staple: null,
    settlement: null,
    settlementTimer: 0,
    resultView: null,
    resultShownAt: 0,
    stats: emptyStats(),
    log: [],
    dayResult: null,
    notice: null,
    fx: [],
    fxCounter: 0,
  };
}

// ── 헬퍼 ───────────────────────────────────────────────────────
function pushFx(s: GameState, ...kinds: FxKind[]): GameState {
  let counter = s.fxCounter;
  const added = kinds.map((kind) => ({ id: ++counter, kind }));
  return { ...s, fx: [...s.fx, ...added].slice(-24), fxCounter: counter };
}

function notice(s: GameState, text: string): GameState {
  return { ...s, notice: { text, ttl: 1.8 } };
}

export function isPlaying(s: GameState): boolean {
  return PLAY_PHASES.includes(s.phase);
}

function arrivalInterval(rng: () => number, day: number): number {
  return Math.max(3.1, 5.1 + rng()*3.5 - (day-1)*.38);
}

function takeOrder(s:GameState,id?:number):GameState {
  const index=id===undefined?0:s.queue.findIndex(o=>o.id===id);
  const next=s.queue[index];
  if (!next) return s;
  const drafts={...s.drafts};
  if(s.active) drafts[s.active.id]=s.settings;
  const settings=drafts[next.id]??{...DEFAULT_SETTINGS};
  delete drafts[next.id];
  const queue=s.queue.filter(o=>o.id!==next.id);
  if(s.active) queue.push(s.active);
  return {...s,active:next,settings,drafts,queue:queue.sort((a,b)=>a.id-b.id)};
}

// phase remains a presentation hint. Printer, order selection and binding run independently.
function sync(s:GameState):GameState {
  if(!isPlaying(s)) return s;
  const phase=s.staple?'STAPLING':s.spool?'SPOOLING':s.active?
    (s.settings.formId?'CONFIGURING':'ORDER_ACTIVE'):s.settlementTimer>0?'SETTLEMENT':'ORDER_ACTIVE';
  return {...s,phase};
}

function settle(s: GameState, work:Work, staple: StapleOutcome | null): GameState {
  const {order,job}=work;
  const result = evaluateOrder(order,job,staple,order.patience/order.patienceMax);
  if(order.urgent && !result.tags.length){result.tip+=500; result.net+=500}
  const stats: DayStats = {
    ...s.stats,
    served: s.stats.served + 1,
    perfect: s.stats.perfect + (result.perfect ? 1 : 0),
    errors: s.stats.errors + (result.tags.length > 0 ? 1 : 0),
    perfectStaples: s.stats.perfectStaples + (staple?.result === 'PERFECT' ? 1 : 0),
  };
  const next: GameState = {
    ...s,
    revenue: s.revenue + result.revenue,
    tips: s.tips + result.tip,
    costs: s.costs + result.cost,
    stats,
    settlement: result,
    settlementTimer: SETTLEMENT_DURATION,
    resultView: { order, job, result },
    resultShownAt: s.clock,
    log: [...s.log, result],
  };
  return pushFx(next, result.tags.length > 0 ? 'error' : 'coin');
}

function readyGauge(day:number):StapleState {
  return {t:0,speed:gaugeSpeed(day),misses:0,lastJudge:null};
}

function bind(s:GameState,outcome:StapleOutcome):GameState {
  const [work,...tray]=s.tray;
  return settle({...s,tray,notice:s.notice?.text.startsWith('빗나감')?null:s.notice,staple:tray.length?readyGauge(s.day):null,pins:s.pins-1},work,outcome);
}

function finishDay(s: GameState): GameState {
  const net = s.revenue + s.tips - s.costs;
  const dayResult: DayResult = {
    day: s.day,
    dateKey: s.dateKey,
    revenue: s.revenue,
    tips: s.tips,
    costs: s.costs,
    net,
    target: s.target,
    passed: net >= s.target,
    stats: s.stats,
  };
  return pushFx({ ...s, phase: 'DAY_END', dayResult, paused: false, active: null, queue: [] }, 'dayend');
}

function updateSettings(s: GameState, patch: Partial<PrintSettings>): GameState {
  if (!isPlaying(s)) return s;
  const settings = { ...s.settings, ...patch };
  settings.copies = Math.max(1, Math.min(MAX_COPIES, settings.copies));
  return pushFx({ ...s, settings }, 'click');
}

function tick(state:GameState,rawDt:number):GameState {
  if(!isPlaying(state)||state.paused) return state;
  const dt=Math.max(0,Math.min(.1,rawDt));
  const clock=state.clock+dt;
  const timer=Math.max(0,state.settlementTimer-dt);
  let s:GameState={...state,clock,settlementTimer:timer,resultView:timer?state.resultView:null,
    notice:state.notice && state.notice.ttl>dt?{...state.notice,ttl:state.notice.ttl-dt}:null};
  if(!s.closed && clock>=s.dayLength) {
    s=notice({...s,closed:true,queue:[],drafts:{}},'영업 종료! 접수 중인 주문과 제본을 마쳐 주세요.');
  }
  if(!s.closed){
    s.nextArrivalIn-=dt;
    if(s.nextArrivalIn<=0){
      const id=s.orderCounter+1;
      const [{order,interval},seed]=withRng(s.rngSeed,rng=>({
        order:generateOrder(rng,s.day,id),interval:arrivalInterval(rng,s.day)
      }));
      s.rngSeed=seed;s.orderCounter=id;
      // Groups arrive together, followed by a quieter interval.
      s.nextArrivalIn=id===1?2.6:id%6===2?2.9:id%6===3?interval+2:interval;
      if(s.queue.length<MAX_QUEUE){
        if(id%9===6){
          order.urgent=true;
          order.patience=order.patienceMax=18;
          s=notice(s,'긴급 주문 #'+id+' · 정확히 인쇄하면 팁 +500원');
        }
        s=pushFx({...s,queue:[...s.queue,order]},'arrive');
      }
    }
  }
  if(!s.active) s=takeOrder(s);
  const expired:Order[]=[];
  s.queue=s.queue.map(o=>({...o,patience:o.patience-dt*(o.urgent?1:QUEUE_PATIENCE_RATE)}))
    .filter(o=>{if(o.patience>0)return true;expired.push(o);return false});
  if(s.active) {
    let o={...s.active,patience:s.active.patience-dt};
    if(o.id%10===8 && !o.revised && o.patienceMax-o.patience>2 && o.copies<MAX_COPIES){
      o={...o,copies:o.copies+1,revised:true};
      o.tags=buildTags(o);
      s=notice(s,'#'+o.id+' 한 부 더 부탁해요! 총 '+o.copies+'부');
    }
    s.active=o;
    if(o.patience<=0){
      expired.push(o);
      s=takeOrder({...s,active:null,settings:{...DEFAULT_SETTINGS}});
    }
  }
  if(expired.length){
    const drafts={...s.drafts};
    for(const o of expired)delete drafts[o.id];
    s=pushFx(notice({...s,drafts,log:[...s.log,...expired.map(walkoutResult)],
      stats:{...s.stats,walkouts:s.stats.walkouts+expired.length}},'#'+expired.map(o=>o.id).join(', #')+' 대기 시간 초과'),'walkout');
  }
  if(s.staple && s.pins) s.staple={...s.staple,t:s.staple.t+dt};
  if(s.spool && s.printing && s.job && !s.fault){
    const elapsed=s.spool.elapsed+dt;
    if(s.spool.elapsed<s.spool.duration*.4 && elapsed>=s.spool.duration*.4 && s.runs%12===4){
      s=pushFx({...s,fault:'jam',spool:{...s.spool,elapsed}},'deny');
    } else if(elapsed>=s.spool.duration){
      const work={order:s.printing,job:s.job};
      s=pushFx({...s,spool:null,printing:null,job:null},'eject');
      if(work.order.staple){
        s={...s,tray:[...s.tray,work],staple:s.staple??readyGauge(s.day)};
      } else s=settle(s,work,null);
    } else s.spool={...s.spool,elapsed};
  }
  if(s.closed && !s.active && !s.spool && !s.tray.length && !s.settlementTimer) return finishDay(s);
  return s;
}

// ── 리듀서 ─────────────────────────────────────────────────────
export function gameReducer(state:GameState,action:GameAction):GameState {
  if(state.paused && !['SET_PAUSED','TOGGLE_PAUSE','QUIT_TO_TITLE','START_DAY'].includes(action.type))return state;
  const next=reduceGame(state,action);
  return next===state?state:sync(next);
}

function reduceGame(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'START_DAY': {
      const base = createInitialState();
      return {
        ...base,
        phase: 'ORDER_ACTIVE',
        day: action.day,
        dateKey: action.dateKey,
        rngSeed: hashString(`${action.dateKey}:${action.day}`),
        target: dayTarget(action.day),
        toner: state.phase === 'TITLE' ? base.toner : state.toner,
        fxCounter: state.fxCounter,
      };
    }
    case 'TICK':
      return tick(state, action.dt);

    case 'SELECT_FORM':
      return updateSettings(state, { formId: action.formId });
    case 'SET_COLOR':
      return updateSettings(state, { color: action.color });
    case 'SET_DUPLEX':
      return updateSettings(state, { duplex: action.duplex });
    case 'SET_PAPER':
      return updateSettings(state, { paper: action.paper });
    case 'TOGGLE_COLOR':
      return updateSettings(state, { color: state.settings.color === 'mono' ? 'color' : 'mono' });
    case 'TOGGLE_DUPLEX':
      return updateSettings(state, { duplex: state.settings.duplex === 'simplex' ? 'duplex' : 'simplex' });
    case 'CYCLE_PAPER': {
      const order: Paper[] = ['A4', 'A3', 'special'];
      const i = order.indexOf(state.settings.paper);
      return updateSettings(state, { paper: order[(i + 1) % order.length] });
    }
    case 'ADJUST_COPIES':
      return updateSettings(state, { copies: state.settings.copies + action.delta });
    case 'RESET_SETTINGS':
      return updateSettings(state, { ...DEFAULT_SETTINGS });

    case 'PICK':
      return isPlaying(state)?takeOrder(state,action.id):state;
    case 'FIX':
      return state.fault===action.fault?pushFx(notice({...state,fault:null},'인쇄를 재개합니다'),'refill'):state;
    case 'RELOAD_PINS':
      return isPlaying(state)&&state.pins===0?pushFx({...state,pins:5},'refill'):state;
    case 'PRINT': {
      if (!isPlaying(state))return state;
      if(state.spool)return pushFx(notice(state,'인쇄 중 · 다음 주문 설정은 가능합니다'),'deny');
      if(state.tray.length>=TRAY_LIMIT)return pushFx(notice(state,'배출구가 가득 찼어요! 먼저 제본해 주세요.'),'deny');
      if (!state.active) return pushFx(notice(state, '대기 중인 주문이 없습니다'), 'deny');
      if (!state.settings.formId) return pushFx(notice(state, '서식을 먼저 선택하세요'), 'deny');
      const usage = tonerUsage(state.settings);
      const lacking = lackingToner(state.toner, usage);
      if (lacking.length) {
        return pushFx(notice(state, `토너 부족: ${lacking.map((c) => c.toUpperCase()).join('·')} 교체 필요`), 'deny');
      }
      const pages = pagesOf(state.settings);
      const toner: Toner = {
        c: state.toner.c - usage.c,
        m: state.toner.m - usage.m,
        y: state.toner.y - usage.y,
        k: state.toner.k - usage.k,
      };
      const runs=state.runs+1;
      const duration=Math.min(6,1.2 + pages*.32 + (state.settings.color==='color'?.85:0));
      return pushFx(takeOrder({...state,runs,active:null,printing:state.active,
        job:{...state.settings},settings:{...DEFAULT_SETTINGS},toner,
        fault:runs%12===10?'paper':null,spool:{elapsed:0,duration,pages}}),'print');
    }

    case 'STAPLE_HIT': {
      if(!state.pins || !state.tray.length)return state;
      if (state.phase !== 'STAPLING' || !state.staple || state.paused) return state;
      const judge = judgeStaple(gaugePosition(state.staple.t, state.staple.speed));
      if (judge === 'MISS') {
        const misses = state.staple.misses + 1;
        let s = pushFx({ ...state, staple: { ...state.staple, misses, lastJudge: 'MISS' } }, 'staple_miss');
        if (misses >= STAPLE_MAX_MISSES) return bind(s, { result: 'FAIL', misses });
        s = notice(s, misses === 1 ? '빗나감! 1회 재시도 가능' : `빗나감 ×${misses} (감점 누적)`);
        return s;
      }
      const s = pushFx({ ...state, staple: { ...state.staple, lastJudge: judge } }, judge === 'PERFECT' ? 'staple_perfect' : 'staple_good');
      return bind(s, { result: judge, misses: state.staple.misses });
    }

    case 'REFILL_TONER': {
      if (!isPlaying(state)) return state;
      if (state.toner[action.channel] >= 99.5) return state;
      return pushFx(
        notice(
          { ...state, toner: { ...state.toner, [action.channel]: 100 }, costs: state.costs + TONER_REFILL_COST },
          `${action.channel.toUpperCase()} 토너 교체 (-₩${TONER_REFILL_COST.toLocaleString('ko-KR')})`,
        ),
        'refill',
      );
    }

    case 'TOGGLE_PAUSE':
      if (!isPlaying(state)) return state;
      return { ...state, paused: !state.paused };
    case 'SET_PAUSED':
      if (!isPlaying(state)) return state;
      return { ...state, paused: action.paused };

    case 'QUIT_TO_TITLE':
      return { ...createInitialState(), fxCounter: state.fxCounter };

    default:
      return state;
  }
}

export function formatClock(clock: number, dayLength: number): string {
  const minutes = 9 * 60 + Math.min(1, clock / dayLength) * 9 * 60;
  const h = Math.floor(minutes / 60);
  const m = Math.floor(minutes % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const formName = (id: FormId | null) => (id ? getForm(id).name : '미선택');

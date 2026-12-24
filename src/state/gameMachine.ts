import type {
  Career,
  ColorMode,
  DuplexMode,
  FormId,
  JobKind,
  Order,
  Paper,
  PaperStock,
  PrintSettings,
  SettlementResult,
  StapleJudge,
  StapleOutcome,
  Toner,
  TonerChannel,
  Upgrades,
} from '../types';
import { CUSTOMERS, buildSpeech, buildTags, generateOrder, GREET_SECONDS, MAX_COPIES } from '../data/orders';
import { visitLine } from '../data/people';
import { getForm } from '../data/forms';
import { hashString, withRng } from '../utils/rng';
import { defaultCareer } from '../utils/career';
import {
  dayTarget,
  evaluateOrder,
  gaugePosition,
  gaugeSpeed,
  judgeStaple,
  lackingToner,
  pagesOf,
  paperCapacity,
  sheetsOf,
  STAPLE_MAX_MISSES,
  TONER_DELIVERY,
  TONER_PRICE,
  PAPER_DELIVERY,
  PAPER_PRICE,
  tonerUsage,
  walkoutResult,
} from '../utils/scoring';

export { MAX_COPIES };

// ── 상수 ───────────────────────────────────────────────────────
export const DAY_LENGTH = 150; // 업무시간 09:00~18:00 을 실시간 150초로 압축
export const SETTLEMENT_DURATION = 1.5;
export const RESULT_SHOW_SECONDS = 3;
export const MAX_QUEUE = 4;
export const QUEUE_PATIENCE_RATE = 0.4; // 줄 선 손님은 천천히 인내심 감소
/** 순차 작업 날(DAY 1~3)에는 줄 선 손님이 더 느긋함 */
export const EARLY_QUEUE_PATIENCE_RATE = 0.22;
export const READY_PATIENCE_RATE = 0.4; // 완성품을 기다리는 손님
/** 수령 자리 = 카운터 전달 대기 최대 수 */
export const READY_LIMIT = 3;
/** 퇴근 뒤 남은 서류를 마무리할 수 있는 시간(초) */
export const CLOSING_GRACE = 45;
export const HANDOFF_SECONDS = 1.05;
/** 자동 피니셔가 대신 찍기까지의 시간 */
export const FINISHER_DELAY = 1.6;
export const TONER_STOCK_LIMIT = 3;
export const SUPPLY_LIMIT = 3;
export const URGENT_PATIENCE = 28;

export const DEFAULT_SETTINGS: PrintSettings = {
  mode: 'print',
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
  | 'leaf'
  | 'roller'
  | 'deny'
  | 'arrive'
  | 'print'
  | 'scan'
  | 'eject'
  | 'staple_perfect'
  | 'staple_good'
  | 'staple_miss'
  | 'coin'
  | 'error'
  | 'walkout'
  | 'shred'
  | 'refill'
  | 'paper'
  | 'order'
  | 'deliver'
  | 'receive'
  | 'place'
  | 'handoff'
  | 'mode'
  | 'pick'
  | 'meet'
  | 'unlock'
  | 'dayend';

export interface FxEvent {
  id: number;
  kind: FxKind;
  /** meet: 카운터에 온 직원 id */
  who?: string;
  /** meet: 이번에 요청한 인쇄물 이름 */
  what?: string;
}

/**
 * 날짜별 동시 작업 단계
 * 1 (DAY 1~3): 한 주문씩. 앞 주문을 건네야 다음 손님이 카운터로 옴
 * 2 (DAY 4): 인쇄하는 동안 다음 주문을 설정할 수 있음 (출력은 앞 주문 전달 뒤)
 * 3 (DAY 5~): 인쇄와 앞 서류의 제본·전달을 동시에
 */
export type WorkLevel = 1 | 2 | 3;
export const workLevel = (day: number): WorkLevel => (day <= 3 ? 1 : day === 4 ? 2 : 3);

const UNLOCK_NOTES: Record<number, string> = {
  2: '컬러·양면·A3 주문이 들어오기 시작해요.',
  3: '스테이플·복사·스캔 주문이 들어와요. 찍을지는 직접 판단하세요!',
  4: '다음 주문도 바로 인쇄할 수 있어요. 스캔 후 출력 주문도 들어와요!',
  5: '인쇄는 복합기에 맡기고, 밀린 서류를 정리해 보세요.',
};

export interface SpoolState {
  elapsed: number;
  duration: number;
  pages: number;
  /** 이번 작업에 필요한 종이 장수 */
  sheets: number;
  /** 지금까지 급지대에서 빠진 장수 */
  fed: number;
  /** One more copy from the cached job. Only the extra copy consumes supplies. */
  previousCopies?: number;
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
  /** 정산 후 지갑 */
  wallet: number;
}

/** 출력이 끝난 뒤 결과 카드에 보여줄 결과 (주문 vs 실제 출력) */
export interface ResultView {
  order: Order;
  job: PrintSettings | null;
  result: SettlementResult;
}

/** 출력된 서류가 놓일 수 있는 곳: 배출구 · 스테이플러 작업대 · 카운터(수령 자리) */
export type DocAt = 'outlet' | 'stapler' | 'counter';
/**
 * 출력이 끝난 서류 한 묶음. 제본 필요 여부와 관계없이 같은 규칙으로 움직임.
 * job 은 인쇄 시작 순간의 설정 스냅샷, staple 은 실제로 찍은 결과(안 찍었으면 null).
 */
export interface Doc {
  order: Order;
  job: PrintSettings;
  at: DocAt;
  staple: StapleOutcome | null;
}
/** 손님이 결과물을 받고 한마디 하는 순간 */
export interface Handoff {
  order: Order;
  result: SettlementResult;
  line: string;
  until: number;
}
/** 배송 중인 소모품: 토너 한 통 또는 용지 한 묶음 */
export type Delivery = { id: number; eta: number } & ({ kind: 'toner'; ch: TonerChannel } | { kind: 'paper'; paper: Paper });

export interface GameState {
  printing: Order | null;
  /** 출력된 서류들 (배출구 1 · 스테이플러 1 · 카운터 최대 3) */
  docs: Doc[];
  /** 출력이 끝났는데 배출구가 막혀 기다리는 중 */
  ejectWaiting: boolean;
  level: WorkLevel;
  /** 직원별 누적 만남 횟수 (인물수첩) */
  visits: Record<string, number>;
  handoff: Handoff | null;
  drafts: Record<number, PrintSettings>;
  fault: 'jam' | 'paper' | null;
  runs: number;
  pins: number;
  /** 손에 든 원본(주문 id) */
  held: number | null;
  /** 스캐너 유리 위 원본(주문 id) */
  glass: number | null;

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
  repeat?: {id:number;copies:number};
  settings: PrintSettings;
  job: PrintSettings | null;

  wallet: number;
  upgrades: Upgrades;
  toner: Toner;
  tonerStock: Toner;
  paperStock: PaperStock;
  deliveries: Delivery[];
  deliveryCounter: number;
  paper: PaperStock;

  spool: SpoolState | null;
  /** 스테이플러 위 서류에 도는 타이밍 게이지 */
  gauge: StapleState | null;
  settlement: SettlementResult | null;
  settlementTimer: number;
  resultView: ResultView | null;
  resultShownAt: number;
  stats: DayStats;
  log: SettlementResult[];
  dayResult: DayResult | null;
  notice: { text: string; ttl: number } | null;
  fx: FxEvent[];
  fxCounter: number;
}

export type GameAction =
  | { type: 'START_DAY'; day: number; dateKey: string; career?: Career; visits?: Record<string, number> }
  | { type: 'TICK'; dt: number }
  | { type: 'SELECT_FORM'; formId: FormId }
  | { type: 'SET_MODE'; mode: JobKind }
  | { type: 'CYCLE_MODE' }
  | { type: 'SET_COLOR'; color: ColorMode }
  | { type: 'SET_DUPLEX'; duplex: DuplexMode }
  | { type: 'SET_PAPER'; paper: Paper }
  | { type: 'TOGGLE_COLOR' }
  | { type: 'TOGGLE_DUPLEX' }
  | { type: 'CYCLE_PAPER' }
  | { type: 'ADJUST_COPIES'; delta: number }
  | { type: 'RESET_SETTINGS' }
  | { type: 'SHRED'; id:number }
  | { type: 'PICK'; id: number }
  | { type: 'SKIP_GREET' }
  | { type: 'RECEIVE' }
  | { type: 'PLACE' }
  | { type: 'LIFT' }
  | { type: 'FIX'; fault: 'jam' | 'paper' }
  | { type: 'RELOAD_PINS' }
  | { type: 'PRINT' }
  | { type: 'STAPLE_HIT' }
  | { type: 'MOVE_DOC'; id: number; to: DocAt }
  | { type: 'HANDOFF'; id?: number; recipient?: number }
  | { type: 'ORDER_TONER'; channel: TonerChannel }
  | { type: 'REPLACE_TONER'; channel: TonerChannel }
  | { type: 'REFILL_PAPER'; paper: Paper }
  | { type: 'ORDER_PAPER'; paper: Paper }
  | { type: 'PLACE_ORIGINAL' }
  | { type: 'HINT'; text: string }
  | { type: 'RETURN_ORIGINAL' }
  | { type: 'TOGGLE_PAUSE' }
  | { type: 'SET_PAUSED'; paused: boolean }
  | { type: 'QUIT_TO_TITLE' };

const emptyStats = (): DayStats => ({ served: 0, perfect: 0, errors: 0, walkouts: 0, perfectStaples: 0 });

export function createInitialState(career: Career = defaultCareer()): GameState {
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
    printing: null,
    docs: [],
    ejectWaiting: false,
    level: 1,
    visits: {},
    handoff: null,
    drafts: {},
    fault: null,
    runs: 0,
    pins: 5,
    held: null,
    glass: null,
    queue: [],
    active: null,
    nextArrivalIn: 1.5,
    orderCounter: 0,
    settings: { ...DEFAULT_SETTINGS },
    job: null,
    wallet: career.wallet,
    upgrades: { ...career.upgrades },
    toner: { ...career.toner },
    tonerStock: { ...career.tonerStock },
    paperStock: { ...career.paperStock },
    deliveries: [],
    deliveryCounter: 0,
    paper: { ...career.paper },
    spool: null,
    gauge: null,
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

/** 하루를 마친 상태에서 다음 날로 이어갈 살림 */
export function careerOf(s: GameState): Career {
  const tonerStock = { ...s.tonerStock };
  const paperStock = { ...s.paperStock };
  for (const d of s.deliveries) {
    if (d.kind === 'toner') tonerStock[d.ch] += 1;
    else paperStock[d.paper] += 1;
  }
  return { wallet: s.wallet, upgrades: { ...s.upgrades }, toner: { ...s.toner }, tonerStock, paper: { ...s.paper }, paperStock };
}

// ── 헬퍼 ───────────────────────────────────────────────────────
function pushFx(s: GameState, ...kinds: FxKind[]): GameState {
  let counter = s.fxCounter;
  const added = kinds.map((kind) => ({ id: ++counter, kind }));
  return { ...s, fx: [...s.fx, ...added].slice(-24), fxCounter: counter };
}

function notice(s: GameState, text: string, ttl = 1.8): GameState {
  return { ...s, notice: { text, ttl } };
}

/** 지금 살아 있는 주문 (색을 쥐고 있는 주문) */
export function liveOrders(s: GameState): Order[] {
  const list = [...s.queue, ...s.docs.map((d) => d.order)];
  if (s.active) list.push(s.active);
  if (s.printing) list.push(s.printing);
  // 방금 건넨 주문의 색은 반응이 끝날 때까지 쉬게 함
  if (s.handoff) list.push(s.handoff.order);
  return list;
}


/** 진행 중인 작업(출력 중 + 출력된 서류)이 있는지 */
const hasWork = (s: GameState) => !!s.printing || s.docs.length > 0;
/** 다음 손님을 카운터로 불러도 되는지 (DAY 1~3 은 한 주문씩) */
const canServeNext = (s: GameState) => !(s.printing?.scanFirst && !s.printing.scanned) && (s.level >= 2 || !hasWork(s));
export const docAt = (s: GameState, at: DocAt) => s.docs.find((d) => d.at === at) ?? null;

/** 손님이 실제로 카운터에 온 순간: 인물수첩 만남 기록 + 반복 방문 대사 */
function meet(s: GameState, o: Order): [GameState, Order] {
  if (o.met) return [s, o];
  const who = o.customer.id;
  const count = (s.visits[who] ?? 0) + 1;
  const line = visitLine(who, count);
  const met: Order = { ...o, met: true, ...(line ? { chat: line, greet: Math.max(o.greet, GREET_SECONDS) } : {}) };
  const counter = s.fxCounter + 1;
  const what = o.kind === 'print' ? getForm(o.formId).name : o.kind === 'copy' ? '복사' : '스캔';
  const fx = [...s.fx, { id: counter, kind: 'meet' as const, who, what }].slice(-24);
  return [{ ...s, visits: { ...s.visits, [who]: count }, fx, fxCounter: counter }, met];
}

const deny = (s: GameState, text: string) => pushFx(notice(s, text), 'deny');

export function isPlaying(s: GameState): boolean {
  return PLAY_PHASES.includes(s.phase);
}

const PAPER_NAME: Record<Paper, string> = { A4: 'A4', A3: 'A3' };
export const paperName = (p: Paper) => PAPER_NAME[p];

/** 손님 간격: 하루 시작은 한산하고, 점심 전후로 붐빔 */
function arrivalInterval(rng: () => number, day: number, id: number): number {
  const warmup = id <= 2 ? 3 : id <= 5 ? 1.5 : 0;
  return Math.max(5, 9 + rng() * 4 - (day - 1) * 0.5) + warmup;
}

/** id 로 대기·활성 주문을 찾아 고침 */
function patchOrder(s: GameState, id: number, patch: Partial<Order>): GameState {
  if (s.active?.id === id) return { ...s, active: { ...s.active, ...patch } };
  return { ...s, queue: s.queue.map((o) => (o.id === id ? { ...o, ...patch } : o)) };
}

function takeOrder(s: GameState, id?: number): GameState {
  const index = id === undefined ? 0 : s.queue.findIndex((o) => o.id === id);
  const picked = s.queue[index];
  if (!picked) return s;
  const drafts = { ...s.drafts };
  if (s.active) drafts[s.active.id] = s.settings;
  const settings = drafts[picked.id] ?? { ...DEFAULT_SETTINGS,mode:picked.scanFirst&&!picked.scanned?'scan' as const:DEFAULT_SETTINGS.mode };
  delete drafts[picked.id];
  const queue = s.queue.filter((o) => o.id !== picked.id);
  if (s.active) queue.push(s.active);
  const [met, next] = meet(s, picked);
  return { ...met, repeat:undefined, active: next, settings, drafts, queue: queue.sort((a, b) => a.id - b.id) };
}

// phase 는 화면용 힌트. 프린터·주문 선택·제본·전달은 독립적으로 굴러감
function sync(s: GameState): GameState {
  if (!isPlaying(s)) return s;
  const phase = s.gauge
    ? 'STAPLING'
    : s.spool
      ? 'SPOOLING'
      : s.active
        ? s.settings.formId || s.settings.mode !== 'print'
          ? 'CONFIGURING'
          : 'ORDER_ACTIVE'
        : s.settlementTimer > 0
          ? 'SETTLEMENT'
          : 'ORDER_ACTIVE';
  return { ...s, phase };
}

const REACTIONS = {
  perfect: ['와, 딱 맞아요!', '완벽해요! 역시 제본실이에요.', '딱 원하던 거예요. 고마워요!'],
  good: ['고마워요~ 잘 쓸게요!', '오, 빠르네요. 감사해요!', '덕분에 살았어요!'],
  error: ['음… 신경 좀 써주세요.', '어… 이거 제가 말한 거 아닌데요?', '다음엔 꼼꼼하게 부탁해요.'],
  staple: ['철심이 비뚤게 찍혔어요…'],
  missingStaple: ['이거 한 번만 찍어주시면 되는데…'],
  extraStaple: ['아, 이건 낱장으로 쓰려고 했는데…'],
  walkout: ['너무 오래 걸리네요… 다음에 올게요.', '회의 시작했어요. 그냥 갈게요…'],
};

export function reactionLine(r: SettlementResult, seed: number): string {
  const pool = r.walkout
    ? REACTIONS.walkout
    : r.tags.length === 1 && r.tags[0] === '타점 이탈'
      ? REACTIONS.staple
      : r.tags.length === 1 && r.tags[0] === '제본 누락'
        ? REACTIONS.missingStaple
        : r.tags.length === 1 && r.tags[0] === '불필요한 제본'
          ? REACTIONS.extraStaple
      : r.tags.length
        ? REACTIONS.error
        : r.perfect
          ? REACTIONS.perfect
          : REACTIONS.good;
  return pool[seed % pool.length];
}

function settle(s: GameState, item: Doc): GameState {
  const { order, job, staple } = item;
  const result = evaluateOrder(order, job, staple, order.patience / order.patienceMax);
  if (order.urgent && !result.tags.length) {
    result.tip += 500;
    result.net += 500;
  }
  const stats: DayStats = {
    ...s.stats,
    served: s.stats.served + 1,
    perfect: s.stats.perfect + (result.perfect ? 1 : 0),
    errors: s.stats.errors + (result.tags.length > 0 ? 1 : 0),
    perfectStaples: s.stats.perfectStaples + (order.staple && staple?.result === 'PERFECT' ? 1 : 0),
  };
  const next: GameState = {
    ...s,
    revenue: s.revenue + result.revenue,
    tips: s.tips + result.tip,
    costs: s.costs + result.cost,
    stats,
    notice: s.notice?.text.includes('손님에게 건네주세요') ? null : s.notice,
    settlement: result,
    settlementTimer: SETTLEMENT_DURATION,
    resultView: { order, job, result },
    resultShownAt: s.clock,
    handoff: { order, result, line: reactionLine(result, order.id), until: s.clock + HANDOFF_SECONDS },
    log: [...s.log, result],
  };
  return pushFx(next, 'handoff', result.tags.length > 0 ? 'error' : 'coin');
}

function readyGauge(day: number): StapleState {
  return { t: 0, speed: gaugeSpeed(day), misses: 0, lastJudge: null };
}

/** 스테이플러 위 서류에 철심을 박음 (필요 여부는 따지지 않음) */
function bind(s: GameState, outcome: StapleOutcome): GameState {
  return {
    ...s,
    docs: s.docs.map((d) => (d.at === 'stapler' ? { ...d, staple: outcome } : d)),
    notice: s.notice?.text.startsWith('빗나감') ? null : s.notice,
    gauge: null,
    pins: s.pins - 1,
  };
}

export function canRepeat(doc:Doc){
  return !doc.staple && doc.job.mode!=='scan' && doc.job.copies<MAX_COPIES;
}
export function repeatDoc(s:GameState){
  return s.docs.find(d=>d.order.id===s.repeat?.id && canRepeat(d));
}
// Keep an unfinished customer's draft when a returned job takes the counter.
function resumeOrder(s:GameState, order:Order, settings:PrintSettings):GameState{
  const drafts={...s.drafts};
  if(s.active) drafts[s.active.id]=s.settings;
  const queue=s.active?[s.active,...s.queue]:s.queue;
  return {...s,queue,drafts,repeat:undefined,active:{...order,bay:undefined,greet:0},settings};
}

/** 출력이 끝난 작업을 배출구로. 배출구가 막혀 있으면 사라지지 않고 기다림 */
function eject(s: GameState): GameState {
  if (!s.printing || !s.job) return s;
  if(s.printing.scanFirst && !s.printing.scanned && s.job.mode==='scan'){
    const copy=s.printing.kind==='copy';
    const next:Order={...s.printing,scanned:s.job,original:copy?'glass':undefined};
    next.speech=buildSpeech(next);
    const ready=resumeOrder({...s,printing:null,job:null,spool:null,ejectWaiting:false,
      glass:copy?next.id:null},next,{...DEFAULT_SETTINGS,mode:next.kind});
    return pushFx(notice(ready,copy?'스캔 완료 · 원본을 그대로 복사해 주세요':'스캔 완료 · 이제 서식을 골라 인쇄해 주세요'),'receive');
  }
  if (docAt(s, 'outlet')) return s.ejectWaiting ? s : notice({ ...s, ejectWaiting: true }, '배출구가 막혔어요! 서류를 옮겨 주세요');
  const order: Order = { ...s.printing, original: s.printing.original ? 'out' : undefined };
  const previous=s.spool?.previousCopies ?? 0;
  const job=previous ? {...s.job,copies:previous+s.job.copies} : s.job;
  const doc: Doc = { order, job, at: 'outlet', staple: null };
  return pushFx({ ...s, docs: [...s.docs, doc],
    repeat: !s.active && canRepeat(doc) ? {id:order.id,copies:1} : s.repeat, spool: null, printing: null, job: null, ejectWaiting: false, glass: s.glass === order.id ? null : s.glass }, 'eject');
}

function finishDay(s: GameState): GameState {
  const net = s.revenue + s.tips - s.costs;
  const wallet = Math.max(0, s.wallet + net);
  const dayResult: DayResult = {
    day: s.day,
    dateKey: s.dateKey,
    revenue: s.revenue,
    tips: s.tips,
    costs: s.costs,
    net,
    target: s.target,
    // 목표 금액 없이 하루를 마치면 다음 날이 열림
    passed: true,
    stats: s.stats,
    wallet,
  };
  return pushFx({ ...s, wallet, phase: 'DAY_END', dayResult, paused: false, active: null, queue: [], handoff: null, gauge: null }, 'dayend');
}

function updateSettings(s: GameState, patch: Partial<PrintSettings>, fx: FxKind = 'click'): GameState {
  if (!isPlaying(s)) return s;
  const settings = { ...s.settings, ...patch };
  settings.copies = Math.max(1, Math.min(MAX_COPIES, settings.copies));
  return pushFx({ ...s, settings }, fx);
}

function jobDuration(s: GameState, job: PrintSettings): number {
  const pages = pagesOf(job);
  const base =
    job.mode === 'scan'
      ? 1.4 + (job.duplex === 'duplex' ? 0.8 : 0) + (job.color === 'color' ? 0.4 : 0)
      : Math.min(6, 1.2 + pages * 0.32 + (job.color === 'color' ? 0.85 : 0));
  return base * (s.upgrades.pro ? 0.6 : 1);
}

function tick(state: GameState, rawDt: number): GameState {
  if (!isPlaying(state) || state.paused) return state;
  const dt = Math.max(0, Math.min(0.1, rawDt));
  const clock = state.clock + dt;
  const timer = Math.max(0, state.settlementTimer - dt);
  let s: GameState = {
    ...state,
    clock,
    settlementTimer: timer,
    resultView: timer ? state.resultView : null,
    handoff: state.handoff && clock < state.handoff.until ? state.handoff : null,
    notice: state.notice && state.notice.ttl > dt ? { ...state.notice, ttl: state.notice.ttl - dt } : null,
  };
  if (!s.closed && clock >= s.dayLength) {
    s = notice({ ...s, closed: true, queue: [], drafts: {} }, '퇴근 시간! 받은 일과 완성품만 마무리해 주세요.');
  }
  if (!s.closed) {
    s.nextArrivalIn -= dt;
    if (s.nextArrivalIn <= 0) {
      const id = s.orderCounter + 1;
      const [{ order, interval }, seed] = withRng(s.rngSeed, (rng) => ({
        order: generateOrder(rng, s.day, id),
        interval: arrivalInterval(rng, s.day, id),
      }));
      s.rngSeed = seed;
      s.orderCounter = id;
      // 손님은 무리 지어 오고, 그 뒤엔 한동안 조용함
      s.nextArrivalIn = id > 6 && id % 6 === 2 ? 4 : interval;
      if (s.queue.length < MAX_QUEUE) {
        const present = new Set(liveOrders(s).map((o) => o.customer.id));
        const start = CUSTOMERS.indexOf(order.customer);
        for (let off=0;off<CUSTOMERS.length;off++) {
          const person = CUSTOMERS[(start+off)%CUSTOMERS.length];
          if (!present.has(person.id)) { order.customer=person; break; }
        }
        if (id % 9 === 6) {
          order.urgent = true;
          order.patience = order.patienceMax = URGENT_PATIENCE;
          order.speech = buildSpeech(order);
          s = notice(s, '긴급 주문 · 정확히 처리하면 팁 +500원');
        }
        order.tint = CUSTOMERS.indexOf(order.customer);
        s = pushFx({ ...s, queue: [...s.queue, order] }, 'arrive');
      }
    }
  }
  if (!s.active && canServeNext(s)) s = takeOrder(s);
  const expired: Order[] = [];
  const queueRate = s.level === 1 ? EARLY_QUEUE_PATIENCE_RATE : QUEUE_PATIENCE_RATE;
  s.queue = s.queue
    .map((o) => ({ ...o, patience: o.patience - dt * (o.urgent ? 1 : queueRate) }))
    .filter((o) => {
      if (o.patience > 0) return true;
      expired.push(o);
      return false;
    });
  // 받는 손님이 한마디 하는 동안엔 카운터 손님도 잠깐 멈춤
  if (s.active) {
    let o = { ...s.active };
    if (o.greet > 0) o.greet = Math.max(0, o.greet - dt);
    else o.patience -= dt;
    if (o.id % 10 === 8 && !o.revised && o.greet === 0 && o.patienceMax - o.patience > 2 && o.copies < MAX_COPIES && o.kind !== 'scan') {
      o = { ...o, copies: o.copies + 1, revised: true };
      o.tags = buildTags(o);
      o.speech = buildSpeech(o);
      s = notice(s, o.customer.name + ' · 한 부 더요! 총 ' + o.copies + '부');
    }
    s.active = o;
    if (o.patience <= 0) {
      expired.push(o);
      s = { ...s, active: null, settings: { ...DEFAULT_SETTINGS } };
      if (canServeNext(s)) s = takeOrder(s);
    }
  }
  if (expired.length) {
    const drafts = { ...s.drafts };
    const gone = new Set(expired.map((o) => o.id));
    for (const o of expired) delete drafts[o.id];
    const walk = expired.map(walkoutResult);
    const last = expired[expired.length - 1];
    s = pushFx(
      notice(
        {
          ...s,
          drafts,
          held: s.held !== null && gone.has(s.held) ? null : s.held,
          glass: s.glass !== null && gone.has(s.glass) ? null : s.glass,
          handoff: s.handoff ?? { order: last, result: walk[walk.length - 1], line: reactionLine(walk[walk.length - 1], last.id), until: clock + HANDOFF_SECONDS },
          log: [...s.log, ...walk],
          stats: { ...s.stats, walkouts: s.stats.walkouts + expired.length },
        },
        expired.map((o) => o.customer.name).join(', ') + ' 대기 시간 초과',
      ),
      'walkout',
    );
  }
  // 완성품을 기다리는 손님도 조금씩 지침(팁이 줄어듦)
  if (s.docs.length) {
    s.docs = s.docs.map((r) => ({ ...r, order: { ...r.order, patience: Math.max(0.01, r.order.patience - dt * READY_PATIENCE_RATE) } }));
  }
  // 토너 배송
  if (s.deliveries.length) {
    const arrived: Delivery[] = [];
    const left: Delivery[] = [];
    for (const d of s.deliveries) {
      const eta = d.eta - dt;
      if (eta <= 0) arrived.push(d);
      else left.push({ ...d, eta });
    }
    s.deliveries = left;
    if (arrived.length) {
      const tonerStock = { ...s.tonerStock };
      const paperStock = { ...s.paperStock };
      for (const d of arrived) {
        if (d.kind === 'toner') tonerStock[d.ch] += 1;
        else paperStock[d.paper] += 1;
      }
      const names = arrived.map((d) => (d.kind === 'toner' ? d.ch.toUpperCase() + ' 토너' : paperName(d.paper) + ' 용지')).join('·');
      s = pushFx(notice({ ...s, tonerStock, paperStock }, `${names} 도착! 인턴 옆 선반에서 꺼내세요`), 'deliver');
    }
  }
  if (s.gauge && s.pins) {
    s.gauge = { ...s.gauge, t: s.gauge.t + dt };
    if (s.upgrades.finisher && s.gauge.t >= FINISHER_DELAY) {
      s = pushFx(notice(s, '자동 피니셔가 찍었어요 · GOOD'), 'staple_good');
      s = bind(s, { result: 'GOOD', misses: s.gauge!.misses });
    }
  }
  if (s.ejectWaiting && !docAt(s, 'outlet')) s = eject(s);
  if (s.spool && s.printing && s.job && !s.fault && !s.ejectWaiting) {
    let printing = s.printing;
    const sp = s.spool;
    const job = s.job;
    const elapsed = Math.min(sp.duration, sp.elapsed + dt);
    if (printing.id%10===8 && !printing.revised && printing.kind!=='scan' &&
        printing.copies<MAX_COPIES && elapsed>=sp.duration*.55){
      printing={...printing,revised:true,copies:printing.copies+1};
      printing.tags=buildTags(printing);
      printing.speech=buildSpeech(printing);
      s=notice({...s,printing}, printing.customer.name+' · 아, 한 부 더요! 총 '+printing.copies+'부');
    }
    const jamAt = sp.duration * 0.4;
    if (!s.upgrades.pro && sp.sheets > 0 && sp.elapsed < jamAt && elapsed >= jamAt && s.runs % 12 === 4) {
      s = pushFx({ ...s, fault: 'jam', spool: { ...sp, elapsed } }, 'deny');
    } else {
      // 종이는 진행에 맞춰 한 장씩 급지대에서 빠짐
      const need = sp.sheets ? Math.min(sp.sheets, Math.floor((elapsed / sp.duration) * sp.sheets) + 1) : 0;
      let fed = sp.fed;
      if (need > fed) {
        const take = Math.min(need - fed, s.paper[job.paper]);
        s.paper = { ...s.paper, [job.paper]: s.paper[job.paper] - take };
        fed += take;
        if (take > 0) s=pushFx(s,'roller');
      }
      if (fed < need) {
        s = pushFx(notice({ ...s, fault: 'paper', spool: { ...sp, fed } }, `${paperName(job.paper)} 용지가 떨어졌어요! 용지 묶음을 급지대로 끌어 주세요`), 'deny');
      } else if (elapsed >= sp.duration) {
        s = eject({ ...s, spool: { ...sp, elapsed: sp.duration, fed }, printing });
      } else s.spool = { ...sp, elapsed, fed };
    }
  }
  // 퇴근 뒤 한참 지나도 남은 서류는 손님이 포기하고 돌아감 (하루가 끝나지 않는 일 방지)
  if (s.closed && s.clock >= s.dayLength + CLOSING_GRACE && (s.docs.length || s.printing || s.active)) {
    const left = [...s.docs.map((d) => d.order), ...(s.printing ? [s.printing] : []), ...(s.active ? [s.active] : [])];
    s = {
      ...s,
      docs: [],
      printing: null,
      spool: null,
      job: null,
      ejectWaiting: false,
      gauge: null,
      active: null,
      handoff: null,
      settlementTimer: 0,
      log: [...s.log, ...left.map(walkoutResult)],
      stats: { ...s.stats, walkouts: s.stats.walkouts + left.length },
    };
  }
  if (s.closed && !s.active && !s.spool && !s.docs.length && !s.settlementTimer && !s.handoff) return finishDay(s);
  return s;
}

// ── 리듀서 ─────────────────────────────────────────────────────
export function gameReducer(state: GameState, action: GameAction): GameState {
  if (state.paused && !['SET_PAUSED', 'TOGGLE_PAUSE', 'QUIT_TO_TITLE', 'START_DAY'].includes(action.type)) return state;
  // The repeat panel owns only its quantity. Other settings belong to the next ticket.
  if(state.repeat && /^(SET_MODE|CYCLE_MODE|SELECT_FORM|SET_COLOR|SET_DUPLEX|SET_PAPER|TOGGLE_COLOR|TOGGLE_DUPLEX|CYCLE_PAPER|RESET_SETTINGS)$/.test(action.type)){
    if(action.type==="RESET_SETTINGS")return {...state,repeat:{id:state.repeat.id,copies:1}};
    if(!state.active)return notice(state,'다른 설정으로 다시 뽑으려면 기존 서류를 파쇄하세요.');
    state={...state,repeat:undefined};
  }
  const next = reduceGame(state, action);
  if(next===state)return state;
  if(next.repeat&&!repeatDoc(next))return sync({...next,repeat:undefined});
  return sync(next);
}

const MODES: JobKind[] = ['print', 'copy', 'scan'];

function reduceGame(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'START_DAY': {
      const career = action.career ?? careerOf(state);
      const base = createInitialState(career);
      const started: GameState = {
        ...base,
        phase: 'ORDER_ACTIVE',
        day: action.day,
        dateKey: action.dateKey,
        level: workLevel(action.day),
        visits: { ...(action.visits ?? state.visits) },
        rngSeed: hashString(`${action.dateKey}:${action.day}`),
        target: dayTarget(action.day),
        fxCounter: state.fxCounter,
      };
      const note = UNLOCK_NOTES[action.day];
      return note ? pushFx(notice(started, note, 4.2), 'unlock') : started;
    }
    case 'TICK':
      return tick(state, action.dt);

    case 'SELECT_FORM':
      return updateSettings(state, { formId: action.formId, mode: 'print' }, 'leaf');
    case 'SET_MODE':
      return state.settings.mode === action.mode ? state : updateSettings(state, { mode: action.mode }, 'mode');
    case 'CYCLE_MODE':
      return updateSettings(state, { mode: MODES[(MODES.indexOf(state.settings.mode) + 1) % MODES.length] }, 'mode');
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
      const order: Paper[] = ['A4', 'A3'];
      const i = order.indexOf(state.settings.paper);
      return updateSettings(state, { paper: order[(i + 1) % order.length] });
    }
    case 'ADJUST_COPIES': {
      const doc=repeatDoc(state);
      if(doc && state.repeat) return pushFx({...state,repeat:{id:doc.order.id,
        copies:Math.max(1,Math.min(MAX_COPIES-doc.job.copies,state.repeat.copies+action.delta))}},'click');
      const copies = Math.max(1, Math.min(MAX_COPIES, state.settings.copies + action.delta));
      return copies === state.settings.copies ? state : updateSettings(state, { copies });
    }
    case 'RESET_SETTINGS':
      return updateSettings(state, { ...DEFAULT_SETTINGS });

    case 'PICK': {
      if(!isPlaying(state))return state;
      const doc=state.docs.find(d=>d.order.id===action.id);
      if(doc && canRepeat(doc)) return {...state,repeat:{id:action.id,copies:1}};
      state={...state,repeat:undefined};
      if(state.active?.id===action.id)return state;
      if (!canServeNext(state)) return deny(state, '지금 주문을 손님께 건넨 뒤에 다음 손님을 받아요');
      return takeOrder(state, action.id);
    }
    case 'SKIP_GREET':
      return state.active && state.active.greet > 0 ? { ...state, active: { ...state.active, greet: 0 } } : state;

    case 'RECEIVE': {
      const o = state.active;
      if (!isPlaying(state) || !o || o.original !== 'customer') return state;
      if (state.held !== null) return deny(state, '손에 다른 원본이 있어요. 먼저 스캐너에 올려 주세요');
      return pushFx({ ...state, held: o.id, active: { ...o, original: 'hand', greet: 0 } }, 'receive');
    }
    case 'PLACE': {
      if (!isPlaying(state) || state.held === null) return state;
      if (state.glass !== null) return deny(state, `스캐너에 다른 원본이 있어요`);
      const id = state.held;
      return pushFx(patchOrder({ ...state, held: null, glass: id }, id, { original: 'glass' }), 'place');
    }
    case 'LIFT': {
      // 아직 작업 전인 원본을 유리에서 다시 집어 듦
      const id = state.glass;
      if (!isPlaying(state) || id === null || state.held !== null || state.printing?.id === id) return state;
      return pushFx(patchOrder({ ...state, glass: null, held: id }, id, { original: 'hand' }), 'receive');
    }

    case 'FIX':
      if (state.fault !== action.fault) return state;
      if (action.fault === 'paper') return deny(state, '용지 묶음을 급지대로 끌어다 넣어 주세요');
      return pushFx(notice({ ...state, fault: null }, '걸린 종이를 뺐어요 · 인쇄 재개'), 'refill');
    case 'RELOAD_PINS': {
      if (!isPlaying(state) || state.pins !== 0) return state;
      const waiting = docAt(state, 'stapler');
      return pushFx({ ...state, pins: 5, gauge: waiting && !waiting.staple ? readyGauge(state.day) : state.gauge }, 'refill');
    }

    case 'SHRED': {
      if(!isPlaying(state))return state;
      const doc=state.docs.find(d=>d.order.id===action.id);
      if(!doc)return state;
      if(doc.job.mode==='scan')return deny(state,'스캔 원본은 파쇄할 수 없어요.');
      const order:Order={...doc.order,original:doc.order.kind==='print'?undefined:'customer'};
      const ready=resumeOrder({...state,docs:state.docs.filter(d=>d!==doc),
        gauge:doc.at==='stapler'?null:state.gauge},order,{...doc.job});
      return pushFx(notice(ready,order.customer.name+' · 파쇄 완료! 설정을 고쳐 다시 출력하세요.'),'shred');
    }
    case 'PRINT': {
      if (!isPlaying(state)) return state;
      const extra=repeatDoc(state);
      const s = extra ? {...extra.job,copies:state.repeat!.copies} : state.settings;
      if (state.spool) return deny(state, state.level >= 2 ? '복합기는 한 번에 한 작업만 · 다음 설정은 미리 해 두세요' : '작업 중이에요');
      // Move the previous stack to its owner's counter spot before the next run.
      const parked=state.docs.filter(d=>d!==extra).map(d=>d.at==='outlet'?{...d,at:'counter' as const}:d);
      const taken = new Set(state.docs.map((w) => w.order.bay));
      const bay = extra?.order.bay ?? Array.from({ length: READY_LIMIT }, (_, i) => i).find((i) => !taken.has(i));
      if (bay === undefined) return deny(state, '수령 자리가 찼어요. 서류를 먼저 건네 주세요');
      const o = extra?.order ?? state.active;
      if (!o) return deny(state, '대기 중인 주문이 없습니다');
      if(o.scanFirst && !o.scanned && s.mode!=='scan')return deny(state,'먼저 원본을 스캔해 주세요.');
      if(o.scanFirst && o.scanned && s.mode==='scan')return deny(state,'스캔은 끝났어요. 남은 주문을 확인하세요.');
      if (s.mode === 'print') {
        if (!s.formId) return deny(state, '서식을 먼저 선택하세요');
      } else if (!extra && state.glass !== o.id) {
        if (state.glass !== null) return deny(state, `다른 손님의 원본이에요`);
        if (o.original === 'customer') return deny(state, '손님 원본을 스캐너로 끌어다 올려 주세요');
        if (state.held === o.id) return deny(state, '원본을 스캐너에 올려 주세요');
        return deny(state, '이 주문은 원본이 없어요 · 인쇄 모드로 바꿔 주세요');
      }
      const sheets = sheetsOf(s);
      if (sheets > 0 && state.paper[s.paper] === 0) return deny(state, `${paperName(s.paper)} 급지대가 비었어요! 용지를 채워 주세요`);
      const usage = tonerUsage(s, state.upgrades.bigToner);
      const lacking = lackingToner(state.toner, usage);
      if (lacking.length) return deny(state, `토너 부족: ${lacking.map((c) => c.toUpperCase()).join('·')} · 토너를 교체해 주세요`);
      const toner: Toner = {
        c: state.toner.c - usage.c,
        m: state.toner.m - usage.m,
        y: state.toner.y - usage.y,
        k: state.toner.k - usage.k,
      };
      const runs = state.runs + 1;
      // 인쇄 시작 순간의 설정 스냅샷: 이후 다른 주문 설정을 바꿔도 영향 없음
      const job: PrintSettings = { ...s, formId: s.mode === 'print' ? s.formId : null, copies: s.mode === 'scan' ? 1 : s.copies };
      const printingState: GameState = {
          ...state,
          runs,
          active: extra ? state.active : null,
          docs: parked,
          repeat: undefined,
          gauge: extra?.at==='stapler'?null:state.gauge,
          printing: { ...o, greet: 0, bay },
          job,
          settings: extra ? state.settings : { ...DEFAULT_SETTINGS },
          toner,
          fault: null,
          spool: { elapsed: 0, duration: jobDuration(state, job), pages: pagesOf(job), sheets, fed: 0, previousCopies:extra?.job.copies },
      };
      return pushFx(!extra && canServeNext(printingState) ? takeOrder(printingState) : printingState, s.mode === 'scan' ? 'scan' : 'print');
    }

    case 'MOVE_DOC': {
      if (!isPlaying(state)) return state;
      const doc = state.docs.find((d) => d.order.id === action.id);
      if (!doc || doc.at === action.to) return state;
      const to = action.to;
      if (to === 'stapler') {
        const other = docAt(state, 'stapler');
        if (other) return deny(state, `스테이플러에 ${other.order.customer.name} 서류가 있어요`);
        if (doc.job.mode === 'scan') return deny(state, '스캔은 원본만 돌려주면 돼요');
        if (doc.staple) return deny(state, '이미 철심을 찍은 서류예요');
      }
      if (to === 'outlet' && docAt(state, 'outlet')) return deny(state, '배출구에 다른 서류가 있어요');
      const docs = state.docs.map((d) => (d === doc ? { ...d, at: to } : d));
      const gauge = to === 'stapler' ? readyGauge(state.day) : doc.at === 'stapler' ? null : state.gauge;
      return pushFx({ ...state, docs, gauge }, 'place');
    }

    case 'STAPLE_HIT': {
      const doc = docAt(state, 'stapler');
      if (!state.pins || !doc || doc.staple || !state.gauge || state.paused) return state;
      const judge = judgeStaple(gaugePosition(state.gauge.t, state.gauge.speed));
      if (judge === 'MISS') {
        if (state.upgrades.finisher) {
          return bind(pushFx(notice(state, '빗나감 · 피니셔가 바로잡았어요'), 'staple_good'), { result: 'GOOD', misses: state.gauge.misses });
        }
        const misses = state.gauge.misses + 1;
        let s = pushFx({ ...state, gauge: { ...state.gauge, misses, lastJudge: 'MISS' } }, 'staple_miss');
        if (misses >= STAPLE_MAX_MISSES) return bind(notice(s, '철심이 비뚤게 박혔어요'), { result: 'FAIL', misses });
        s = notice(s, misses === 1 ? '빗나감! 1회 재시도 가능' : `빗나감 ×${misses} (감점 누적)`);
        return s;
      }
      const s = pushFx({ ...state, gauge: { ...state.gauge, lastJudge: judge } }, judge === 'PERFECT' ? 'staple_perfect' : 'staple_good');
      return bind(s, { result: judge, misses: state.gauge.misses });
    }

    case 'HANDOFF': {
      if (!isPlaying(state) || !state.docs.length) return state;
      const order: DocAt[] = ['counter', 'stapler', 'outlet'];
      const item =
        action.id === undefined
          ? [...state.docs].sort((a, b) => order.indexOf(a.at) - order.indexOf(b.at))[0]
          : state.docs.find((r) => r.order.id === action.id);
      if (!item) return state;
      if (action.recipient !== undefined && action.recipient !== item.order.id) return deny(state, item.order.customer.name + ' 손님에게 건네주세요.');
      const rest = state.docs.filter((d) => d !== item);
      const next: GameState = { ...state, docs: rest, gauge: item.at === 'stapler' ? null : state.gauge };
      const settled = settle(next, item);
      return !settled.active && canServeNext(settled) ? takeOrder(settled) : settled;
    }

    case 'ORDER_TONER': {
      if (!isPlaying(state)) return state;
      const ch = action.channel;
      const pending = state.deliveries.filter((d) => d.kind === 'toner' && d.ch === ch).length;
      if (state.tonerStock[ch] + pending >= TONER_STOCK_LIMIT) return deny(state, `${ch.toUpperCase()} 토너는 이미 넉넉해요`);
      const id = state.deliveryCounter + 1;
      return pushFx(
        notice(
          { ...state, costs: state.costs + TONER_PRICE, deliveryCounter: id, deliveries: [...state.deliveries, { id, kind: 'toner', ch, eta: TONER_DELIVERY }] },
          `${ch.toUpperCase()} 토너 주문 (-${TONER_PRICE.toLocaleString('ko-KR')}원) · ${TONER_DELIVERY}초 뒤 도착`,
        ),
        'order',
      );
    }
    case 'REPLACE_TONER': {
      if (!isPlaying(state)) return state;
      const ch = action.channel;
      if (state.toner[ch] >= 99.5) return state;
      if (!state.tonerStock[ch]) return deny(state, `${ch.toUpperCase()} 예비 토너가 없어요 · 먼저 주문하세요`);
      return pushFx(
        notice({ ...state, toner: { ...state.toner, [ch]: 100 }, tonerStock: { ...state.tonerStock, [ch]: state.tonerStock[ch] - 1 } }, `${ch.toUpperCase()} 토너 교체 완료`),
        'refill',
      );
    }
    case 'REFILL_PAPER': {
      if (!isPlaying(state)) return state;
      const p = action.paper;
      const cap = paperCapacity(p, state.upgrades.bigTray);
      if (state.paper[p] >= cap) return deny(state, `${paperName(p)} 급지대는 이미 가득해요`);
      if (!state.paperStock[p]) return deny(state, `${paperName(p)} 용지 묶음이 없어요 · 먼저 주문하세요`);
      const fixed = state.fault === 'paper' && state.job?.paper === p;
      return pushFx(
        notice(
          { ...state, paper: { ...state.paper, [p]: cap }, paperStock: { ...state.paperStock, [p]: state.paperStock[p] - 1 }, fault: fixed ? null : state.fault },
          `${paperName(p)} 용지 ${cap}장 채움${fixed ? ' · 인쇄 재개' : ''}`,
        ),
        'paper',
      );
    }
    case 'ORDER_PAPER': {
      if (!isPlaying(state)) return state;
      const p = action.paper;
      const pending = state.deliveries.filter((d) => d.kind === 'paper' && d.paper === p).length;
      if (state.paperStock[p] + pending >= SUPPLY_LIMIT) return deny(state, `${paperName(p)} 용지는 이미 넉넉해요`);
      const id = state.deliveryCounter + 1;
      return pushFx(
        notice(
          { ...state, costs: state.costs + PAPER_PRICE[p], deliveryCounter: id, deliveries: [...state.deliveries, { id, kind: 'paper', paper: p, eta: PAPER_DELIVERY }] },
          `${paperName(p)} 용지 주문 (-${PAPER_PRICE[p].toLocaleString('ko-KR')}원) · ${PAPER_DELIVERY}초 뒤 도착`,
        ),
        'order',
      );
    }
    case 'HINT':
      return isPlaying(state) ? deny(state, action.text) : state;
    case 'PLACE_ORIGINAL': {
      // 손님 원본을 끌어서 바로 스캐너 유리에 올림
      const o = state.active;
      if (!isPlaying(state) || !o || o.original !== 'customer') return state;
      if (state.glass !== null) return deny(state, `스캐너에 다른 원본이 있어요`);
      return pushFx({ ...state, glass: o.id, held: null, active: { ...o, original: 'glass', greet: 0 } }, 'place');
    }
    case 'RETURN_ORIGINAL': {
      // 작업 전 원본을 유리에서 꺼내 손님에게 돌려줌
      const id = state.glass;
      if (!isPlaying(state) || id === null || state.printing?.id === id) return state;
      return pushFx(patchOrder({ ...state, glass: null }, id, { original: 'customer' }), 'receive');
    }

    case 'TOGGLE_PAUSE':
      if (!isPlaying(state)) return state;
      return { ...state, paused: !state.paused };
    case 'SET_PAUSED':
      if (!isPlaying(state)) return state;
      return { ...state, paused: action.paused };

    case 'QUIT_TO_TITLE':
      return { ...createInitialState(careerOf(state)), fxCounter: state.fxCounter };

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

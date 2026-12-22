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
import { CUSTOMERS, buildSpeech, buildTags, generateOrder, MAX_COPIES } from '../data/orders';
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
export const READY_PATIENCE_RATE = 0.4; // 완성품을 기다리는 손님
export const TRAY_LIMIT = 3;
export const READY_LIMIT = 3;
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
  | 'refill'
  | 'paper'
  | 'order'
  | 'deliver'
  | 'receive'
  | 'place'
  | 'handoff'
  | 'mode'
  | 'dayend';

export interface FxEvent {
  id: number;
  kind: FxKind;
}

export interface SpoolState {
  elapsed: number;
  duration: number;
  pages: number;
  /** 이번 작업에 필요한 종이 장수 */
  sheets: number;
  /** 지금까지 급지대에서 빠진 장수 */
  fed: number;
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

export interface Work {
  order: Order;
  job: PrintSettings;
}
/** 손님에게 건네기만 하면 되는 완성품 */
export interface Ready extends Work {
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
  tray: Work[];
  ready: Ready[];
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
  staple: StapleState | null;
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
  | { type: 'START_DAY'; day: number; dateKey: string; career?: Career }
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
  | { type: 'PICK'; id: number }
  | { type: 'SKIP_GREET' }
  | { type: 'RECEIVE' }
  | { type: 'PLACE' }
  | { type: 'LIFT' }
  | { type: 'FIX'; fault: 'jam' | 'paper' }
  | { type: 'RELOAD_PINS' }
  | { type: 'PRINT' }
  | { type: 'STAPLE_HIT' }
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
    tray: [],
    ready: [],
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

function notice(s: GameState, text: string): GameState {
  return { ...s, notice: { text, ttl: 1.8 } };
}

const deny = (s: GameState, text: string) => pushFx(notice(s, text), 'deny');

export function isPlaying(s: GameState): boolean {
  return PLAY_PHASES.includes(s.phase);
}

const PAPER_NAME: Record<Paper, string> = { A4: 'A4', A3: 'A3', special: '특수' };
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
  const next = s.queue[index];
  if (!next) return s;
  const drafts = { ...s.drafts };
  if (s.active) drafts[s.active.id] = s.settings;
  const settings = drafts[next.id] ?? { ...DEFAULT_SETTINGS };
  delete drafts[next.id];
  const queue = s.queue.filter((o) => o.id !== next.id);
  if (s.active) queue.push(s.active);
  return { ...s, active: next, settings, drafts, queue: queue.sort((a, b) => a.id - b.id) };
}

// phase 는 화면용 힌트. 프린터·주문 선택·제본·전달은 독립적으로 굴러감
function sync(s: GameState): GameState {
  if (!isPlaying(s)) return s;
  const phase = s.staple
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
  perfect: ['와 오늘도 최고에요!', '완벽해요! 역시 제본실이에요.', '딱 원하던 거예요. 고마워요!'],
  good: ['고마워요~ 잘 쓸게요!', '오, 빠르네요. 감사해요!', '덕분에 살았어요!'],
  error: ['음… 신경 좀 써주세요.', '어… 이거 제가 말한 거 아닌데요?', '다음엔 꼼꼼하게 부탁해요.'],
  staple: ['철심이 비뚤게 찍혔어요…'],
  walkout: ['너무 오래 걸리네요… 다음에 올게요.', '회의 시작했어요. 그냥 갈게요…'],
};

export function reactionLine(r: SettlementResult, seed: number): string {
  const pool = r.walkout
    ? REACTIONS.walkout
    : r.tags.length === 1 && r.tags[0] === '타점 이탈'
      ? REACTIONS.staple
      : r.tags.length
        ? REACTIONS.error
        : r.perfect
          ? REACTIONS.perfect
          : REACTIONS.good;
  return pool[seed % pool.length];
}

function settle(s: GameState, item: Ready): GameState {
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
    perfectStaples: s.stats.perfectStaples + (staple?.result === 'PERFECT' ? 1 : 0),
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

/** 제본 완료 → 완성품 더미로 */
function bind(s: GameState, outcome: StapleOutcome): GameState {
  const [work, ...tray] = s.tray;
  return {
    ...s,
    tray,
    ready: [...s.ready, { ...work, staple: outcome }],
    notice: s.notice?.text.startsWith('빗나감') ? null : s.notice,
    staple: tray.length ? readyGauge(s.day) : null,
    pins: s.pins - 1,
  };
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
  return pushFx({ ...s, wallet, phase: 'DAY_END', dayResult, paused: false, active: null, queue: [], handoff: null }, 'dayend');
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
        const present = new Set([s.active, ...s.queue, s.printing, ...s.tray.map(w=>w.order),
          ...s.ready.map(w=>w.order), s.handoff?.order].map(o=>o?.customer.id));
        const start = CUSTOMERS.indexOf(order.customer);
        for (let off=0;off<CUSTOMERS.length;off++) {
          const person = CUSTOMERS[(start+off)%CUSTOMERS.length];
          if (!present.has(person.id)) { order.customer=person; break; }
        }
        if (id % 9 === 6) {
          order.urgent = true;
          order.patience = order.patienceMax = URGENT_PATIENCE;
          order.speech = buildSpeech(order);
          s = notice(s, '긴급 주문 #' + id + ' · 정확히 처리하면 팁 +500원');
        }
        s = pushFx({ ...s, queue: [...s.queue, order] }, 'arrive');
      }
    }
  }
  if (!s.active) s = takeOrder(s);
  const expired: Order[] = [];
  s.queue = s.queue
    .map((o) => ({ ...o, patience: o.patience - dt * (o.urgent ? 1 : QUEUE_PATIENCE_RATE) }))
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
      s = notice(s, '#' + o.id + ' 한 부 더 부탁해요! 총 ' + o.copies + '부');
    }
    s.active = o;
    if (o.patience <= 0) {
      expired.push(o);
      s = takeOrder({ ...s, active: null, settings: { ...DEFAULT_SETTINGS } });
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
        '#' + expired.map((o) => o.id).join(', #') + ' 대기 시간 초과',
      ),
      'walkout',
    );
  }
  // 완성품을 기다리는 손님도 조금씩 지침(팁이 줄어듦)
  if (s.ready.length) {
    s.ready = s.ready.map((r) => ({ ...r, order: { ...r.order, patience: Math.max(0.01, r.order.patience - dt * READY_PATIENCE_RATE) } }));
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
  if (s.staple && s.pins) {
    s.staple = { ...s.staple, t: s.staple.t + dt };
    if (s.upgrades.finisher && s.staple.t >= FINISHER_DELAY) {
      s = pushFx(notice(s, '자동 피니셔가 찍었어요 · GOOD'), 'staple_good');
      s = bind(s, { result: 'GOOD', misses: s.staple!.misses });
    }
  }
  if (s.spool && s.printing && s.job && !s.fault) {
    const printing = s.printing;
    const sp = s.spool;
    const job = s.job;
    const elapsed = Math.min(sp.duration, sp.elapsed + dt);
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
        const order: Order = { ...printing, original: printing.original ? 'out' : undefined };
        const work: Work = { order, job };
        s = pushFx({ ...s, spool: null, printing: null, job: null, glass: s.glass === order.id ? null : s.glass }, 'eject');
        if (order.staple && job.mode !== 'scan') {
          s = { ...s, tray: [...s.tray, work], staple: s.staple ?? readyGauge(s.day) };
        } else {
          s = { ...s, ready: [...s.ready, { ...work, staple: null }] };
        }
      } else s.spool = { ...sp, elapsed, fed };
    }
  }
  if (s.closed && !s.active && !s.spool && !s.tray.length && !s.ready.length && !s.settlementTimer && !s.handoff) return finishDay(s);
  return s;
}

// ── 리듀서 ─────────────────────────────────────────────────────
export function gameReducer(state: GameState, action: GameAction): GameState {
  if (state.paused && !['SET_PAUSED', 'TOGGLE_PAUSE', 'QUIT_TO_TITLE', 'START_DAY'].includes(action.type)) return state;
  const next = reduceGame(state, action);
  return next === state ? state : sync(next);
}

const MODES: JobKind[] = ['print', 'copy', 'scan'];

function reduceGame(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'START_DAY': {
      const career = action.career ?? careerOf(state);
      const base = createInitialState(career);
      return {
        ...base,
        phase: 'ORDER_ACTIVE',
        day: action.day,
        dateKey: action.dateKey,
        rngSeed: hashString(`${action.dateKey}:${action.day}`),
        target: dayTarget(action.day),
        fxCounter: state.fxCounter,
      };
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
      const order: Paper[] = ['A4', 'A3', 'special'];
      const i = order.indexOf(state.settings.paper);
      return updateSettings(state, { paper: order[(i + 1) % order.length] });
    }
    case 'ADJUST_COPIES': {
      const copies = Math.max(1, Math.min(MAX_COPIES, state.settings.copies + action.delta));
      return copies === state.settings.copies ? state : updateSettings(state, { copies });
    }
    case 'RESET_SETTINGS':
      return updateSettings(state, { ...DEFAULT_SETTINGS });

    case 'PICK':
      return isPlaying(state) ? takeOrder(state, action.id) : state;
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
      if (state.glass !== null) return deny(state, `스캐너에 #${state.glass} 원본이 있어요`);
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
    case 'RELOAD_PINS':
      return isPlaying(state) && state.pins === 0 ? pushFx({ ...state, pins: 5 }, 'refill') : state;

    case 'PRINT': {
      if (!isPlaying(state)) return state;
      const s = state.settings;
      if (state.spool) return deny(state, '작업 중 · 다음 주문 설정은 미리 해 두세요');
      if (state.tray.length >= TRAY_LIMIT) return deny(state, '배출구가 가득 찼어요! 먼저 제본해 주세요');
      const taken = new Set([...state.ready,...state.tray].map(w=>w.order.bay));
      const bay = Array.from({length:READY_LIMIT},(_,i)=>i).find(i=>!taken.has(i));
      if (bay===undefined) return deny(state, '수령 자리가 찼어요. 제본하거나 서류를 건네주세요.');
      const o = state.active;
      if (!o) return deny(state, '대기 중인 주문이 없습니다');
      if (s.mode === 'print') {
        if (!s.formId) return deny(state, '서식을 먼저 선택하세요');
      } else if (state.glass !== o.id) {
        if (state.glass !== null) return deny(state, `스캐너 위 원본은 #${state.glass} 것이에요`);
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
      const job = { ...s, formId: s.mode === 'print' ? s.formId : null, copies: s.mode === 'scan' ? 1 : s.copies };
      return pushFx(
        takeOrder({
          ...state,
          runs,
          active: null,
          printing: { ...o, greet: 0, bay },
          job,
          settings: { ...DEFAULT_SETTINGS },
          toner,
          fault: null,
          spool: { elapsed: 0, duration: jobDuration(state, job), pages: pagesOf(job), sheets, fed: 0 },
        }),
        s.mode === 'scan' ? 'scan' : 'print',
      );
    }

    case 'STAPLE_HIT': {
      if (!state.pins || !state.tray.length || !state.staple || state.paused) return state;
      const judge = judgeStaple(gaugePosition(state.staple.t, state.staple.speed));
      if (judge === 'MISS') {
        if (state.upgrades.finisher) {
          return bind(pushFx(notice(state, '빗나감 · 피니셔가 바로잡았어요'), 'staple_good'), { result: 'GOOD', misses: state.staple.misses });
        }
        const misses = state.staple.misses + 1;
        let s = pushFx({ ...state, staple: { ...state.staple, misses, lastJudge: 'MISS' } }, 'staple_miss');
        if (misses >= STAPLE_MAX_MISSES) return bind(s, { result: 'FAIL', misses });
        s = notice(s, misses === 1 ? '빗나감! 1회 재시도 가능' : `빗나감 ×${misses} (감점 누적)`);
        return s;
      }
      const s = pushFx({ ...state, staple: { ...state.staple, lastJudge: judge } }, judge === 'PERFECT' ? 'staple_perfect' : 'staple_good');
      return bind(s, { result: judge, misses: state.staple.misses });
    }

    case 'HANDOFF': {
      if (!isPlaying(state) || !state.ready.length) return state;
      const index = action.id === undefined ? 0 : state.ready.findIndex((r) => r.order.id === action.id);
      if (index < 0) return state;
      const item = state.ready[index];
      if (action.recipient !== undefined && action.recipient !== item.order.id)
        return deny(state, '#'+item.order.id+' 손님에게 건네주세요.');
      return settle({ ...state, ready: state.ready.filter((_, i) => i !== index) }, item);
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
      if (state.glass !== null) return deny(state, `스캐너에 #${state.glass} 원본이 있어요`);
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

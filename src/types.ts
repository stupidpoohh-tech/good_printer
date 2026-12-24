export type FormId =
  | 'draft'
  | 'draft_memo'
  | 'expense'
  | 'expense_old'
  | 'proposal'
  | 'proposal_draft'
  | 'official'
  | 'label';

export type ColorMode = 'mono' | 'color';
export type DuplexMode = 'simplex' | 'duplex';
export type Paper = 'A4' | 'A3';
/** 작업 종류: 서식 인쇄 / 원본 복사 / 원본 스캔 */
export type JobKind = 'print' | 'copy' | 'scan';

export interface PrintSettings {
  mode: JobKind;
  formId: FormId | null;
  color: ColorMode;
  duplex: DuplexMode;
  paper: Paper;
  copies: number;
}

export interface CustomerDef {
  id: string;
  name: string;
  role: string;
}

/** 복사·스캔 원본의 위치: 손님 손 → 내 손 → 스캐너 유리 → 작업 끝 */
export type OriginalAt = 'customer' | 'hand' | 'glass' | 'out';

export interface Order {
  /** 수령 자리(0~2). 출력을 시작하면 정해짐 */
  bay?: number;
  /** 주문 식별 색 번호 (ORDER_TINTS). 활성 주문끼리 겹치지 않음 */
  tint: number;
  /** 카운터에 와서 인물수첩에 기록됐는지 */
  met?: boolean;
  urgent?: boolean;
  revised?: boolean;
  /** The original is scanned before the printed part of this order. */
  scanFirst?: boolean;
  scanned?: PrintSettings;
  id: number;
  kind: JobKind;
  customer: CustomerDef;
  /** 인쇄면 서식, 복사·스캔이면 원본 문서의 종류 */
  formId: FormId;
  color: ColorMode;
  duplex: DuplexMode;
  paper: Paper;
  copies: number;
  staple: boolean;
  patience: number;
  patienceMax: number;
  /** 요청 전에 건네는 한마디 */
  chat: string;
  /** 한마디를 보여 주는 남은 시간(초). 0 이 되면 요청이 뜸 */
  greet: number;
  /** 요청 문장 */
  speech: string;
  tags: string[];
  original?: OriginalAt;
}

export type StapleJudge = 'PERFECT' | 'GOOD' | 'MISS';

export interface StapleOutcome {
  result: 'PERFECT' | 'GOOD' | 'FAIL';
  misses: number;
}

export type ErrorTag =
  | '작업 불일치'
  | '양식 불일치'
  | '양면 누락'
  | '불필요 양면'
  | '컬러 불일치'
  | '용지 불일치'
  | '부수 오차'
  | '타점 이탈'
  | '제본 누락'
  | '불필요한 제본'
  | '대기 초과';

export interface SettlementResult {
  orderId: number;
  customerName: string;
  tags: ErrorTag[];
  revenue: number;
  tip: number;
  cost: number;
  net: number;
  perfect: boolean;
  staple: StapleOutcome | null;
  walkout: boolean;
}

export interface Toner {
  c: number;
  m: number;
  y: number;
  k: number;
}

export type TonerChannel = keyof Toner;

export type PaperStock = Record<Paper, number>;

export type UpgradeId = 'pro' | 'finisher' | 'bigTray' | 'bigToner';
export type Upgrades = Record<UpgradeId, boolean>;

/** 날을 넘어 이어지는 제본실 살림: 지갑, 장비, 소모품 */
export interface Career {
  wallet: number;
  upgrades: Upgrades;
  toner: Toner;
  tonerStock: Toner;
  paper: PaperStock;
  /** 복합기 앞에 놓인 용지 묶음(리엄) */
  paperStock: PaperStock;
}

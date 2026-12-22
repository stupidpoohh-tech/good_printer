export type FormId =
  | 'draft'
  | 'draft_memo'
  | 'expense'
  | 'expense_old'
  | 'employment'
  | 'employment_en'
  | 'official'
  | 'label';

export type ColorMode = 'mono' | 'color';
export type DuplexMode = 'simplex' | 'duplex';
export type Paper = 'A4' | 'A3' | 'special';

export interface PrintSettings {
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
  palette: { skin: string; hair: string; shirt: string; accent: string };
  /** 말버릇: 주문 문장 앞에 붙는 한마디 */
  opener: string[];
}

export interface Order {
  urgent?: boolean;
  revised?: boolean;
  id: number;
  customer: CustomerDef;
  formId: FormId;
  color: ColorMode;
  duplex: DuplexMode;
  paper: Paper;
  copies: number;
  staple: boolean;
  patience: number;
  patienceMax: number;
  speech: string;
  tags: string[];
}

export type StapleJudge = 'PERFECT' | 'GOOD' | 'MISS';

export interface StapleOutcome {
  result: 'PERFECT' | 'GOOD' | 'FAIL';
  misses: number;
}

export type ErrorTag =
  | '양식 불일치'
  | '양면 누락'
  | '불필요 양면'
  | '컬러 불일치'
  | '용지 불일치'
  | '부수 오차'
  | '타점 이탈'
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

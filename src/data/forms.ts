import type { FormId } from '../types';

export type FormLayout = 'approval' | 'table' | 'cert' | 'letter' | 'labels';

export interface FormDef {
  id: FormId;
  name: string;
  /** 함정 양식이면 헷갈리기 쉬운 원본 양식 id */
  trapOf?: FormId;
  basePrice: number;
  tint: string;
  layout: FormLayout;
  /** 미리보기 하단에 작게 표시되는 식별 단서 */
  note: string;
  /** 스프라이트 썸네일(선택). 없으면 CSS 미니 문서로 폴백 */
  sprite: string;
}

const sprite = (id: FormId) => `/assets/sprites/form_${id}.png`;

/** 서식 트레이 표시 순서 = 단축키 1~8 순서 (함정 양식은 원본 바로 옆) */
export const FORMS: FormDef[] = [
  { id: 'draft', name: '기안서', basePrice: 600, tint: '#FFE3A3', layout: 'approval', note: '결재란 3칸', sprite: sprite('draft') },
  { id: 'draft_memo', name: '기안메모', trapOf: 'draft', basePrice: 600, tint: '#FFEBC0', layout: 'approval', note: '결재란 1칸', sprite: sprite('draft_memo') },
  { id: 'expense', name: '지출결의서', basePrice: 800, tint: '#C9F2DD', layout: 'table', note: '2026 개정', sprite: sprite('expense') },
  { id: 'expense_old', name: '지출결의서(구)', trapOf: 'expense', basePrice: 800, tint: '#DDEFE4', layout: 'table', note: '2019 구양식', sprite: sprite('expense_old') },
  { id: 'employment', name: '재직서', basePrice: 1200, tint: '#D6E6FF', layout: 'cert', note: '국문·직인', sprite: sprite('employment') },
  { id: 'employment_en', name: '재직서(영문)', trapOf: 'employment', basePrice: 1200, tint: '#E2ECFF', layout: 'cert', note: 'Certificate', sprite: sprite('employment_en') },
  { id: 'official', name: '공문', basePrice: 900, tint: '#E7DBFF', layout: 'letter', note: '수신·발신', sprite: sprite('official') },
  { id: 'label', name: '라벨지', basePrice: 1500, tint: '#FFD6E0', layout: 'labels', note: '3×7 라벨', sprite: sprite('label') },
];

export const MAIN_FORMS = FORMS.filter((f) => !f.trapOf);

const FORM_MAP = new Map(FORMS.map((f) => [f.id, f]));

export function getForm(id: FormId): FormDef {
  const f = FORM_MAP.get(id);
  if (!f) throw new Error(`unknown form: ${id}`);
  return f;
}

import type { CustomerDef, FormId, Order, Paper } from '../types';
import { getForm } from './forms';
import { pick } from '../utils/rng';

export const CUSTOMERS: CustomerDef[] = [
  { id: 'rookie', name: '김신입', role: '신입사원', palette: { skin: '#FFE0C7', hair: '#4A3426', shirt: '#BFE3FF', accent: '#2870FF' }, opener: ['저기… ', '죄송한데요, ', ''] },
  { id: 'manager', name: '박팀장', role: '영업팀장', palette: { skin: '#F6D2B5', hair: '#2B2118', shirt: '#C8C2F5', accent: '#6F36FF' }, opener: ['급해요! ', '회의 5분 전이에요. ', ''] },
  { id: 'hr', name: '이인사', role: '인사팀', palette: { skin: '#FFE6D2', hair: '#8A5A3C', shirt: '#FFD6E0', accent: '#E0577A' }, opener: ['안녕하세요~ ', '', '부탁 하나만요. '] },
  { id: 'finance', name: '최회계', role: '재무팀', palette: { skin: '#F3D5BC', hair: '#5B4636', shirt: '#C9F2DD', accent: '#00A866' }, opener: ['정확하게요. ', '', '마감이라서요. '] },
  { id: 'intern', name: '정인턴', role: '인턴', palette: { skin: '#FFE9D6', hair: '#C98A4B', shirt: '#FFE3A3', accent: '#E0A21B' }, opener: ['헉, ', '안녕하세요! ', ''] },
  { id: 'visitor', name: '한방문', role: '외부 방문객', palette: { skin: '#EBC6A6', hair: '#3E3E46', shirt: '#D8D8D8', accent: '#00B7FF' }, opener: ['실례합니다. ', '', ''] },
];

export const customerSprite = (id: string) => `/assets/sprites/customer_${id}.png`;

const FORM_WEIGHTS: [FormId, number][] = [
  ['draft', 3],
  ['expense', 4],
  ['employment', 2],
  ['official', 3],
  ['label', 1.5],
];

function weightedForm(rng: () => number): FormId {
  const total = FORM_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [id, w] of FORM_WEIGHTS) {
    r -= w;
    if (r <= 0) return id;
  }
  return 'draft';
}

export function buildTags(o: Pick<Order, 'formId' | 'copies' | 'duplex' | 'color' | 'paper' | 'staple'>): string[] {
  const tags = [getForm(o.formId).name, `${o.copies}부`];
  if (o.duplex === 'duplex') tags.push('양면');
  if (o.color === 'color') tags.push('컬러');
  if (o.paper === 'A3') tags.push('A3');
  if (o.paper === 'special') tags.push('특수용지');
  if (o.staple) tags.push('스테이플');
  return tags;
}

function buildSpeech(rng: () => number, c: CustomerDef, o: Omit<Order, 'speech' | 'tags' | 'id' | 'customer' | 'patience' | 'patienceMax'>): string {
  const name = getForm(o.formId).name;
  const parts = [`${pick(rng, c.opener)}${name} ${o.copies}부 부탁드려요.`];
  if (o.duplex === 'duplex') parts.push(pick(rng, ['양면으로요.', '앞뒤로 뽑아 주세요.']));
  if (o.color === 'color') parts.push(pick(rng, ['컬러로요!', '색이 들어가야 해요.']));
  if (o.paper === 'A3') parts.push('A3로 크게요.');
  if (o.paper === 'special') parts.push('라벨 용지에요.');
  if (o.staple) parts.push(pick(rng, ['스테이플 찍어 주세요.', '한 묶음으로 찍어 주세요.']));
  return parts.join(' ');
}

export function patienceFor(day: number): number {
  return Math.max(22, 42 - (day - 1) * 3);
}

/** 일자·난수 기반 주문 생성 (같은 시드 → 같은 주문 순서 → 일일 랭킹 공정성) */
export function generateOrder(rng: () => number, day: number, id: number): Order {
  const customer = pick(rng, CUSTOMERS);
  const formId = weightedForm(rng);
  const maxCopies = Math.min(9, 3 + day);
  const copies = 1 + Math.floor(rng() * maxCopies);
  const duplex = rng() < Math.min(0.55, 0.25 + day * 0.05) ? 'duplex' : 'simplex';
  const color = rng() < Math.min(0.5, 0.2 + day * 0.05) ? 'color' : 'mono';
  let paper: Paper = 'A4';
  if (formId === 'label') paper = 'special';
  else if (rng() < Math.min(0.3, 0.08 + day * 0.04)) paper = 'A3';
  const staple = formId !== 'label' && (copies >= 2 || duplex === 'duplex') && rng() < Math.min(0.75, 0.4 + day * 0.07);
  const patienceMax = patienceFor(day);
  const base = { formId, color, duplex, paper, copies, staple } as const;
  return {
    id,
    customer,
    ...base,
    patience: patienceMax,
    patienceMax,
    speech: buildSpeech(rng, customer, base),
    tags: buildTags(base),
  };
}

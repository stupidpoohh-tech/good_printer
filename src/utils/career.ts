import type { Career, UpgradeId, Upgrades } from '../types';
import { paperCapacity } from './scoring';

const KEY = 'gp_career_v1';
const INTRO_KEY = 'gp_intro_seen';

export const NO_UPGRADES: Upgrades = { pro: false, finisher: false, bigTray: false, bigToner: false };

export function defaultCareer(): Career {
  return {
    wallet: 0,
    upgrades: { ...NO_UPGRADES },
    toner: { c: 72, m: 58, y: 84, k: 64 },
    tonerStock: { c: 0, m: 0, y: 0, k: 1 },
    paperStock: { A4: 1, A3: 0, special: 0 },
    paper: { A4: paperCapacity('A4', false), A3: paperCapacity('A3', false), special: paperCapacity('special', false) },
  };
}

export function loadCareer(): Career {
  const base = defaultCareer();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const c = JSON.parse(raw) as Partial<Career>;
    return {
      wallet: Math.max(0, Number(c.wallet) || 0),
      upgrades: { ...base.upgrades, ...c.upgrades },
      toner: { ...base.toner, ...c.toner },
      tonerStock: { ...base.tonerStock, ...c.tonerStock },
      paper: { ...base.paper, ...c.paper },
      paperStock: { ...base.paperStock, ...c.paperStock },
    };
  } catch {
    return base;
  }
}

export function saveCareer(c: Career) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* 저장 공간이 없으면 이번 세션만 유지 */
  }
}

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  price: number;
  desc: string;
}

export const UPGRADES: UpgradeDef[] = [
  { id: 'pro', name: '더 좋은 복합기', price: 80000, desc: '인쇄 속도 40% 향상 · 용지 걸림이 거의 없음' },
  { id: 'finisher', name: '자동 피니셔', price: 50000, desc: '제본을 놓쳐도 피니셔가 GOOD으로 찍어 줌 · 빗나감 감점 없음' },
  { id: 'bigTray', name: '대용량 급지함', price: 25000, desc: '급지대에 종이가 2.5배 들어감' },
  { id: 'bigToner', name: '대용량 토너', price: 35000, desc: '토너 한 통으로 두 배 오래 씀' },
];

/** 구매 성공 시 새 Career, 실패 시 null */
export function buyUpgrade(c: Career, id: UpgradeId): Career | null {
  const def = UPGRADES.find((u) => u.id === id)!;
  if (c.upgrades[id] || c.wallet < def.price) return null;
  const next: Career = { ...c, wallet: c.wallet - def.price, upgrades: { ...c.upgrades, [id]: true } };
  if (id === 'bigTray') {
    // 새 급지함은 가득 채워서 설치
    next.paper = { A4: paperCapacity('A4', true), A3: paperCapacity('A3', true), special: paperCapacity('special', true) };
  }
  return next;
}

export function introSeen(): boolean {
  try {
    return localStorage.getItem(INTRO_KEY) === '1';
  } catch {
    return false;
  }
}
export function markIntroSeen() {
  try {
    localStorage.setItem(INTRO_KEY, '1');
  } catch {
    /* noop */
  }
}

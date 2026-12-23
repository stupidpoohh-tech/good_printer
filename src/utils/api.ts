import type { DayResult } from '../state/gameMachine';

/**
 * 점수/공유 API 클라이언트.
 * VITE_API_BASE 가 설정되어 있으면 Cloudflare Worker(workers/leaderboard.ts)를 호출하고,
 * 없거나 실패하면 localStorage 로 폴백해 오프라인/단독 동작을 보장합니다.
 */
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? '';

export interface ScoreEntry {
  name: string;
  day: number;
  net: number;
  perfect: number;
  at: number;
}

const LS = {
  board: (date: string) => `gp.board.${date}`,
  best: 'gp.best',
  progress: 'gp.progress',
  nickname: 'gp.nickname',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장 불가 환경(시크릿 모드 등) 무시 */
  }
}

export function getNickname(): string {
  return readJson<string>(LS.nickname, '') || '익명 복사왕';
}
export function setNickname(name: string) {
  writeJson(LS.nickname, name.slice(0, 12));
}

export function getUnlockedDay(): number {
  return Math.max(1, readJson<number>(LS.progress, 1));
}

export function getBestByDay(): Record<number, number> {
  return readJson<Record<number, number>>(LS.best, {});
}

/** 하루 결과 저장: 이 기기의 진행도·최고 기록만 갱신 */
export async function saveDayResult(r: DayResult): Promise<void> {
  const best = getBestByDay();
  if (best[r.day] === undefined || r.net > best[r.day]) best[r.day] = r.net;
  writeJson(LS.best, best);
  if (r.passed) writeJson(LS.progress, Math.max(getUnlockedDay(), r.day + 1));

}

/** 오프라인에서도 만들 수 있는 결과 코드 (예: GP-20261221-D3-2F4K-7) */
export function localShareCode(r: DayResult): string {
  const date = r.dateKey.replace(/-/g, '');
  const net = Math.max(0, Math.round(r.net / 10)).toString(36).toUpperCase();
  const check = ((r.day * 31 + r.net + r.stats.perfect * 7) % 36 + 36) % 36;
  return `GP-${date}-D${r.day}-${net}-${check.toString(36).toUpperCase()}`;
}

export async function createShareCode(r: DayResult): Promise<string> {
  if (API_BASE) {
    try {
      const res = await fetch(`${API_BASE}/api/share`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: getNickname(), ...r }),
      });
      if (res.ok) return ((await res.json()) as { code: string }).code;
    } catch {
      /* 폴백 */
    }
  }
  return localShareCode(r);
}

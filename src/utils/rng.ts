/** 순수 함수형 시드 난수(mulberry32). 상태를 숫자로 들고 다녀 리듀서 순수성을 유지합니다. */
export function nextRandom(seed: number): [number, number] {
  const next = (seed + 0x6d2b79f5) | 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, next];
}

/** 콜백 안에서 rng()를 여러 번 쓰고, 최종 시드를 함께 돌려받습니다. */
export function withRng<T>(seed: number, fn: (rng: () => number) => T): [T, number] {
  let s = seed;
  const rng = () => {
    const [v, n] = nextRandom(s);
    s = n;
    return v;
  };
  const result = fn(rng);
  return [result, s];
}

export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

export function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

export function todayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

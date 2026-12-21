/**
 * 굿프린터 API Worker (선택) — 일일 랭킹 · 공유 결과 코드
 *
 *   POST /api/scores            { date, name, day, net, perfect, at }
 *   GET  /api/leaderboard?date=YYYY-MM-DD
 *   POST /api/share             DayResult JSON  → { code }
 *   GET  /api/share/:code
 *
 * KV 바인딩 `GP_KV` 를 사용합니다. D1로 옮길 경우 아래 Store 구현만 교체하면 됩니다.
 * 프론트엔드는 VITE_API_BASE 가 없거나 이 API가 실패하면 localStorage 로 폴백합니다.
 */

// @cloudflare/workers-types 의존성 없이 쓰기 위한 최소 KV 타입
interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface Env {
  GP_KV: KVNamespace;
  /** 허용할 프론트엔드 Origin (콤마 구분). 비우면 * */
  ALLOWED_ORIGINS?: string;
}

interface ScoreEntry {
  name: string;
  day: number;
  net: number;
  perfect: number;
  at: number;
}

const BOARD_TTL = 60 * 60 * 24 * 14; // 14일
const SHARE_TTL = 60 * 60 * 24 * 30; // 30일
const BOARD_SIZE = 50;

function cors(env: Env, req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const allow = allowed.length === 0 ? '*' : allowed.includes(origin) ? origin : allowed[0];
  return {
    'access-control-allow-origin': allow,
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type',
    vary: 'origin',
  };
}

function json(data: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });
}

const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

function sanitizeEntry(body: Record<string, unknown>): ScoreEntry | null {
  const day = Number(body.day);
  const net = Number(body.net);
  const perfect = Number(body.perfect ?? 0);
  if (!Number.isInteger(day) || day < 1 || day > 999) return null;
  if (!Number.isFinite(net) || Math.abs(net) > 10_000_000) return null;
  const name = String(body.name ?? '익명').replace(/[<>]/g, '').slice(0, 12) || '익명';
  return { name, day, net: Math.round(net), perfect: Math.max(0, Math.min(999, Math.round(perfect))), at: Date.now() };
}

function randomCode(): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return 'GP-' + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const h = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const url = new URL(req.url);

    try {
      if (url.pathname === '/api/scores' && req.method === 'POST') {
        const body = (await req.json()) as Record<string, unknown>;
        if (!isDate(body.date)) return json({ error: 'invalid date' }, 400, h);
        const entry = sanitizeEntry(body);
        if (!entry) return json({ error: 'invalid entry' }, 400, h);
        // 주의: KV는 원자적 갱신이 아니므로 동시 제출이 많아지면 D1 또는 Durable Object로 전환하세요.
        const key = `board:${body.date}`;
        const list = JSON.parse((await env.GP_KV.get(key)) ?? '[]') as ScoreEntry[];
        list.push(entry);
        list.sort((a, b) => b.day - a.day || b.net - a.net);
        await env.GP_KV.put(key, JSON.stringify(list.slice(0, BOARD_SIZE)), { expirationTtl: BOARD_TTL });
        return json({ ok: true }, 201, h);
      }

      if (url.pathname === '/api/leaderboard' && req.method === 'GET') {
        const date = url.searchParams.get('date');
        if (!isDate(date)) return json({ error: 'invalid date' }, 400, h);
        const list = JSON.parse((await env.GP_KV.get(`board:${date}`)) ?? '[]') as ScoreEntry[];
        return json({ date, entries: list.slice(0, 10) }, 200, { ...h, 'cache-control': 'public, max-age=30' });
      }

      if (url.pathname === '/api/share' && req.method === 'POST') {
        const body = await req.text();
        if (body.length > 4096) return json({ error: 'too large' }, 413, h);
        JSON.parse(body); // 유효성 확인
        const code = randomCode();
        await env.GP_KV.put(`share:${code}`, body, { expirationTtl: SHARE_TTL });
        return json({ code }, 201, h);
      }

      const share = url.pathname.match(/^\/api\/share\/(GP-[A-Z0-9]{8})$/);
      if (share && req.method === 'GET') {
        const data = await env.GP_KV.get(`share:${share[1]}`);
        if (!data) return json({ error: 'not found' }, 404, h);
        return json(JSON.parse(data), 200, h);
      }

      return json({ error: 'not found' }, 404, h);
    } catch {
      return json({ error: 'bad request' }, 400, h);
    }
  },
};

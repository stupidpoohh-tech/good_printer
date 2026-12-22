import { create } from 'zustand';
import { PEOPLE, STORY_IDS, STORY_UNLOCKS, type StoryId } from '../data/people';

/**
 * 사내 인물수첩 저장 데이터.
 * 게임 진행 저장(gp_career_v1, gp.progress)과 따로 두어 예전 저장과 충돌하지 않음.
 * version 이 바뀌면 migrate 에서 옮겨 담음.
 */
export const NOTEBOOK_KEY = 'gp_notebook';
export const NOTEBOOK_VERSION = 1;

export interface PersonRecord {
  characterId: string;
  discovered: boolean;
  firstMetDay: number | null;
  encounterCount: number;
  unlockedStoryIds: StoryId[];
  readStoryIds: StoryId[];
  /** 새로 등록됐거나 새 기록이 열렸는데 아직 안 본 상태 */
  isNew: boolean;
  /** 요청한 인쇄물 이름별 횟수 (자주 요청하는 인쇄물) */
  requests: Record<string, number>;
}

export interface NotebookSave {
  version: number;
  people: Record<string, PersonRecord>;
}

export const blankRecord = (characterId: string): PersonRecord => ({
  characterId,
  discovered: false,
  firstMetDay: null,
  encounterCount: 0,
  unlockedStoryIds: [],
  readStoryIds: [],
  isNew: false,
  requests: {},
});

const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);
const stories = (v: unknown): StoryId[] => (Array.isArray(v) ? STORY_IDS.filter((id) => v.includes(id)) : []);

/** 망가졌거나 예전 형식인 저장도 안전하게 읽어 들임 */
export function migrate(raw: unknown): NotebookSave {
  const people: Record<string, PersonRecord> = {};
  const src = raw && typeof raw === 'object' && 'people' in raw ? (raw as { people: unknown }).people : null;
  for (const p of PEOPLE) {
    const r = src && typeof src === 'object' ? (src as Record<string, Partial<PersonRecord>>)[p.id] : undefined;
    const base = blankRecord(p.id);
    if (!r || typeof r !== 'object') {
      people[p.id] = base;
      continue;
    }
    const encounterCount = num(r.encounterCount, 0);
    const discovered = !!r.discovered || encounterCount > 0;
    const unlocked = unlockedFor(encounterCount);
    people[p.id] = {
      characterId: p.id,
      discovered,
      firstMetDay: discovered ? num(r.firstMetDay, 1) || 1 : null,
      encounterCount,
      // 열린 기록은 만남 횟수로 다시 계산해 어긋나지 않게 함
      unlockedStoryIds: unlocked,
      readStoryIds: stories(r.readStoryIds).filter((s) => unlocked.includes(s)),
      isNew: !!r.isNew && discovered,
      requests: r.requests && typeof r.requests === 'object' ? Object.fromEntries(Object.entries(r.requests).filter(([, v]) => typeof v === 'number')) : {},
    };
  }
  return { version: NOTEBOOK_VERSION, people };
}

export function unlockedFor(count: number): StoryId[] {
  return STORY_IDS.filter((_, i) => count >= STORY_UNLOCKS[i]);
}

export function loadNotebook(): NotebookSave {
  try {
    const raw = localStorage.getItem(NOTEBOOK_KEY);
    return migrate(raw ? JSON.parse(raw) : null);
  } catch {
    return migrate(null);
  }
}

function persist(save: NotebookSave) {
  try {
    localStorage.setItem(NOTEBOOK_KEY, JSON.stringify(save));
  } catch {
    /* 저장 불가 환경 무시 */
  }
}

export interface MeetNews {
  who: string;
  first: boolean;
  /** 이번 만남으로 새로 열린 기록 */
  unlocked: StoryId | null;
  at: number;
}

/** 순수 함수: 한 번의 만남을 기록 */
export function applyMeet(save: NotebookSave, who: string, what: string | undefined, day: number): [NotebookSave, MeetNews | null] {
  const prev = save.people[who];
  if (!prev) return [save, null];
  const encounterCount = prev.encounterCount + 1;
  const unlockedStoryIds = unlockedFor(encounterCount);
  const opened = unlockedStoryIds.find((s) => !prev.unlockedStoryIds.includes(s)) ?? null;
  const first = !prev.discovered;
  const next: PersonRecord = {
    ...prev,
    discovered: true,
    firstMetDay: prev.firstMetDay ?? day,
    encounterCount,
    unlockedStoryIds,
    isNew: prev.isNew || !!opened,
    requests: what ? { ...prev.requests, [what]: (prev.requests[what] ?? 0) + 1 } : prev.requests,
  };
  return [{ ...save, people: { ...save.people, [who]: next } }, { who, first, unlocked: opened, at: Date.now() }];
}

export function favoriteRequest(r: PersonRecord): string | null {
  const best = Object.entries(r.requests).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}

interface NotebookState {
  save: NotebookSave;
  freshCount: number;
  lastMeet: MeetNews | null;
  /** 오늘 새로 만난 직원 (하루 결과 화면용) */
  today: { day: number; ids: string[] };
  /** 이미 반영한 만남 이벤트 id (중복 기록 방지) */
  seenFx: number;
}

const countFresh = (save: NotebookSave) => Object.values(save.people).filter((p) => p.isNew).length;

export const useNotebook = create<NotebookState>(() => {
  const save = typeof localStorage === 'undefined' ? migrate(null) : loadNotebook();
  return { save, freshCount: countFresh(save), lastMeet: null, today: { day: 0, ids: [] }, seenFx: 0 };
});

/** 게임의 visits 초기값 (START_DAY 에 넘김) */
export function visitCounts(): Record<string, number> {
  return Object.fromEntries(Object.values(useNotebook.getState().save.people).map((p) => [p.characterId, p.encounterCount]));
}

export function recordMeet(fxId: number, who: string, what: string | undefined, day: number) {
  const st = useNotebook.getState();
  if (fxId <= st.seenFx) return;
  const [save, news] = applyMeet(st.save, who, what, day);
  persist(save);
  const today = st.today.day === day ? st.today : { day, ids: [] };
  useNotebook.setState({
    save,
    freshCount: countFresh(save),
    seenFx: fxId,
    lastMeet: news,
    today: news?.first ? { day, ids: [...today.ids, who] } : today,
  });
}

/** 상세를 보면 NEW 가 사라지고 열린 기록은 읽음 처리 */
export function markViewed(who: string) {
  const st = useNotebook.getState();
  const r = st.save.people[who];
  if (!r || !r.discovered || (!r.isNew && r.readStoryIds.length === r.unlockedStoryIds.length)) return;
  const save = { ...st.save, people: { ...st.save.people, [who]: { ...r, isNew: false, readStoryIds: [...r.unlockedStoryIds] } } };
  persist(save);
  useNotebook.setState({ save, freshCount: countFresh(save) });
}

/** 새 하루 시작 시 오늘 목록 초기화. fx id 는 게임 상태가 새로 만들어져도 이어지므로 그대로 둠 */
export function startNotebookDay(day: number) {
  useNotebook.setState({ today: { day, ids: [] }, lastMeet: null });
}

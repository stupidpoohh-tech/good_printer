import { describe, expect, it } from 'vitest';
import { applyMeet, migrate, unlockedFor } from './notebook';
import { PEOPLE } from '../data/people';
import { CUSTOMERS } from '../data/orders';

describe('사내 인물수첩 데이터', () => {
  it('주문 손님 전원이 수첩에 등록돼 있고 기록이 서로 다름', () => {
    expect(PEOPLE.map((p) => p.id).sort()).toEqual(CUSTOMERS.map((c) => c.id).sort());
    const notes = PEOPLE.flatMap((p) => p.notes);
    expect(new Set(notes).size).toBe(notes.length);
  });
  it('빈 저장·망가진 저장도 안전하게 초기화', () => {
    for (const raw of [null, undefined, 42, 'x', { people: 'bad' }, { people: { rookie: { encounterCount: -3 } } }]) {
      const s = migrate(raw);
      expect(Object.keys(s.people).length).toBe(PEOPLE.length);
      expect(s.people.rookie.encounterCount).toBe(0);
      expect(s.people.rookie.discovered).toBe(false);
    }
  });
  it('예전 저장의 열린 기록은 만남 횟수로 다시 맞춤', () => {
    const s = migrate({ version: 0, people: { books: { encounterCount: 4, unlockedStoryIds: ['n1', 'n2', 'n3', 'n4'], readStoryIds: ['n1', 'n4'], discovered: true, firstMetDay: 2 } } });
    expect(s.people.books.unlockedStoryIds).toEqual(['n1', 'n2']);
    expect(s.people.books.readStoryIds).toEqual(['n1']);
    expect(s.people.books.firstMetDay).toBe(2);
  });
  it('만남 1·3·5·10번째에 기록이 열림', () => {
    expect(unlockedFor(0)).toEqual([]);
    expect(unlockedFor(1)).toEqual(['n1']);
    expect(unlockedFor(4)).toEqual(['n1', 'n2']);
    expect(unlockedFor(10)).toEqual(['n1', 'n2', 'n3', 'n4']);
  });
  it('첫 만남은 등록 + NEW, 이후 만남은 횟수만', () => {
    let s = migrate(null);
    const [a, first] = applyMeet(s, 'books', '기안서', 3);
    expect(first).toMatchObject({ who: 'books', first: true, unlocked: 'n1' });
    expect(a.people.books).toMatchObject({ discovered: true, firstMetDay: 3, encounterCount: 1, isNew: true });
    s = { ...a, people: { ...a.people, books: { ...a.people.books, isNew: false } } };
    const [b, second] = applyMeet(s, 'books', '기안서', 4);
    expect(second).toMatchObject({ first: false, unlocked: null });
    expect(b.people.books.isNew).toBe(false);
    expect(b.people.books.firstMetDay).toBe(3);
    expect(b.people.books.requests['기안서']).toBe(2);
    const [c, third] = applyMeet(b, 'books', '공문', 5);
    expect(third?.unlocked).toBe('n2');
    expect(c.people.books.isNew).toBe(true);
  });
  it('모르는 직원은 무시', () => {
    const s = migrate(null);
    expect(applyMeet(s, 'nobody', undefined, 1)).toEqual([s, null]);
  });
});

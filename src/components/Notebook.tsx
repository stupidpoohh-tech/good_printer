import { useEffect, useState } from 'react';
import { useGameStore } from '../state/store';
import { CUSTOMERS } from '../data/orders';
import { PEOPLE, STORY_UNLOCKS, getPerson } from '../data/people';
import { favoriteRequest, markViewed, useNotebook, type PersonRecord } from '../utils/notebook';
import { sound } from '../utils/sound';
import { Pet } from './PrintShop';

const nameOf = (id: string) => CUSTOMERS.find((c) => c.id === id)?.name ?? '???';
const petIndex = (id: string) => Math.max(0, CUSTOMERS.findIndex((c) => c.id === id));

function Lock() {
  return (
    <svg className="nb-lock" aria-hidden="true" viewBox="0 0 12 14" shapeRendering="crispEdges">
      <path d="M3 6V4h1V2h4v2h1v2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M1 6h10v7H1z" fill="currentColor" />
      <path d="M5 8h2v3H5z" fill="white" />
    </svg>
  );
}

function Face({ id, known }: { id: string; known: boolean }) {
  return (
    <span className={'nb-face' + (known ? '' : ' unknown')}>
      <Pet index={petIndex(id)} waiting={false} />
    </span>
  );
}

/** 잠긴 칸: 몇 번째 만남에 열리는지만 알려 줌 */
function Locked({ at }: { at: number }) {
  return (
    <p className="nb-locked">
      <Lock /> {at}번째 만남에 열려요
    </p>
  );
}

function Detail({ id, rec, onBack }: { id: string; rec: PersonRecord; onBack: () => void }) {
  const p = getPerson(id)!;
  const known = rec.discovered;
  const count = rec.encounterCount;
  const fav = favoriteRequest(rec) ?? p.usual;
  const has = (n: number) => count >= n;
  return (
    <div className="nb-detail-inner" key={id}>
      <button className="nb-back" onClick={onBack}>
        ‹ 목록
      </button>
      <div className="nb-portrait">
        <Face id={id} known={known} />
        {has(10) && <span className="nb-stamp">기록 완료</span>}
      </div>
      <h3>{known ? nameOf(id) : '???'}</h3>
      <dl className="nb-facts">
        <dt>부서</dt>
        <dd>{known ? p.dept : '???'}</dd>
        <dt>직급</dt>
        <dd>{known ? p.rank : '???'}</dd>
        <dt>처음 만난 날</dt>
        <dd>{known ? 'DAY ' + rec.firstMetDay : '—'}</dd>
        <dt>만난 횟수</dt>
        <dd>{count}번</dd>
        <dt>자주 요청</dt>
        <dd>{has(3) ? fav : <Lock />}</dd>
        <dt>업무 습관</dt>
        <dd>{has(5) ? p.habit : <Lock />}</dd>
      </dl>
      <h4>관찰 기록</h4>
      <ol className="nb-notes">
        {STORY_UNLOCKS.map((at, i) =>
          has(at) ? (
            <li key={at} className={rec.readStoryIds.includes(('n' + (i + 1)) as never) ? '' : 'fresh'}>
              {p.notes[i]}
            </li>
          ) : (
            <li key={at} className="locked">
              <Locked at={at} />
            </li>
          ),
        )}
      </ol>
      {has(10) && <p className="nb-episode">{p.episode}</p>}
    </div>
  );
}

/**
 * 사내 인물수첩. 열려 있는 동안 게임 시간이 멈추고(게임 루프가 TICK 을 건너뜀),
 * 닫으면 원래 상태(일시정지였다면 그대로 일시정지)로 돌아감.
 */
export function NotebookModal() {
  const open = useGameStore((s) => s.ui.notebookOpen);
  const setUi = useGameStore((s) => s.setUi);
  const save = useNotebook((n) => n.save);
  const [pick, setPick] = useState<string | null>(null);
  const [tab, setTab] = useState<'all' | 'new'>('all');
  const people = save.people;
  const met = PEOPLE.filter((p) => people[p.id]?.discovered).length;
  const selected = pick ?? PEOPLE.find((p) => people[p.id]?.isNew)?.id ?? PEOPLE.find((p) => people[p.id]?.discovered)?.id ?? null;

  useEffect(() => {
    if (open) sound.play('flip');
    else setPick(null);
  }, [open]);
  useEffect(() => {
    if (open && selected && people[selected]?.discovered) markViewed(selected);
  }, [open, selected, people]);

  if (!open) return null;
  const list = PEOPLE.filter((p) => tab === 'all' || people[p.id]?.isNew);
  const choose = (id: string) => {
    if (id !== selected) sound.play('flip');
    setPick(id);
  };
  return (
    <div className="nb-backdrop" onClick={() => setUi({ notebookOpen: false })}>
      <div className={'notebook' + (pick ? ' detail-open' : '')} role="dialog" aria-label="사내 인물수첩" onClick={(e) => e.stopPropagation()}>
        <div className="nb-rings" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        <div className="nb-tabs" role="tablist" aria-label="목록 보기">
          <button role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>
            전체
          </button>
          <button role="tab" aria-selected={tab === 'new'} onClick={() => setTab('new')}>
            NEW
          </button>
        </div>
        <section className="nb-page nb-list">
          <header>
            <h2>사내 인물수첩</h2>
            <span>
              만난 동료 {met} / {PEOPLE.length}
            </span>
          </header>
          <ul>
            {list.map((p) => {
              const r = people[p.id];
              const known = !!r?.discovered;
              return (
                <li key={p.id}>
                  <button aria-pressed={selected === p.id} onClick={() => choose(p.id)} aria-label={known ? nameOf(p.id) + ' ' + p.dept : '아직 만나지 않은 동료'}>
                    <Face id={p.id} known={known} />
                    <span>
                      <b>{known ? nameOf(p.id) : '???'}</b>
                      <small>{known ? p.dept + ' · ' + p.rank : '아직 만나지 않았어요'}</small>
                    </span>
                    {r?.isNew && <em>NEW</em>}
                  </button>
                </li>
              );
            })}
            {!list.length && <li className="nb-empty">새 기록이 없어요</li>}
          </ul>
        </section>
        <section className="nb-page nb-detail">
          {selected && people[selected] ? (
            <Detail id={selected} rec={people[selected]} onBack={() => setPick(null)} />
          ) : (
            <p className="nb-empty">카운터에서 동료를 만나면 여기에 기록돼요.</p>
          )}
        </section>
        <button className="nb-close" onClick={() => setUi({ notebookOpen: false })} aria-label="인물수첩 닫기">
          닫기
        </button>
      </div>
    </div>
  );
}

/** 처음 만난 동료 알림 (작게, 게임을 멈추지 않음, 직원마다 한 번) */
export function MeetToast() {
  const news = useNotebook((n) => n.lastMeet);
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (!news || (!news.first && !news.unlocked)) return;
    setShown(news.at);
    const t = window.setTimeout(() => setShown(null), news.first ? 3200 : 2200);
    return () => window.clearTimeout(t);
  }, [news]);
  if (!news || shown !== news.at) return null;
  const p = getPerson(news.who);
  if (!p) return null;
  return (
    <div className={'meet-toast' + (news.first ? ' first' : '')} role="status">
      <span className="nb-face">
        <Pet index={petIndex(news.who)} waiting={false} />
      </span>
      <span>
        {news.first ? (
          <>
            <b>새로운 동료를 만났어요!</b>
            <strong>
              {p.dept} {nameOf(news.who)}
            </strong>
            <small>인물수첩에 등록되었습니다.</small>
          </>
        ) : (
          <>
            <b>인물수첩 기록이 늘었어요</b>
            <strong>{nameOf(news.who)}</strong>
            <small>관찰 기록이 새로 열렸어요.</small>
          </>
        )}
      </span>
    </div>
  );
}

/** 하루 결과 화면: 오늘 새로 만난 동료 */
export function TodayMet() {
  const today = useNotebook((n) => n.today.ids);
  const setUi = useGameStore((s) => s.setUi);
  if (!today.length) return null;
  return (
    <div className="today-met">
      <b>오늘 새로 만난 동료</b>
      <span>
        {today.map((id) => (
          <span key={id} className="nb-face" title={nameOf(id)}>
            <Pet index={petIndex(id)} waiting={false} />
          </span>
        ))}
      </span>
      <button className="underline" onClick={() => setUi({ notebookOpen: true })}>
        인물수첩 보기
      </button>
    </div>
  );
}

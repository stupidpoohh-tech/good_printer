import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { useGameStore } from '../state/store';
import { paperName } from '../state/gameMachine';
import type { Paper, TonerChannel } from '../types';
import { flickIndex } from './flick';
import { sound } from '../utils/sound';

/** 끌 수 있는 물건 */
export type DragPayload =
  | { kind: 'original' } // 손님이 내민 원본
  | { kind: 'held' } // 손에 든 원본
  | { kind: 'glass'; id: number } // 스캐너 위 원본
  | { kind: 'doc'; id: number } // 완성품
  | { kind: 'toner'; ch: TonerChannel }
  | { kind: 'paper'; paper: Paper };

/**
 * 놓을 자리(data-drop 값)
 * glass: 스캐너 유리 · customer: 카운터 손님 · toner-c 등: 토너 칸 · tray-A4 등: 급지대
 */
const keyOf = (p: DragPayload) => p.kind + ('id' in p ? p.id : 'ch' in p ? p.ch : 'paper' in p ? p.paper : '');

function accepts(p: DragPayload, target: string): boolean {
  switch (p.kind) {
    case 'original':
    case 'held':
      return target === 'glass';
    case 'glass':
      return target === 'owner-' + p.id;
    case 'doc':
      // 서류는 같은 번호 손님·같은 번호 수령 자리·스테이플러로
      return target === 'pickup-' + p.id || target === 'bay-' + p.id || target === 'stapler' || target === 'shredder';
    case 'toner':
      return target === 'toner-' + p.ch;
    case 'paper':
      return target === 'tray-' + p.paper;
  }
}

function drop(p: DragPayload, target:string): void {
  const dispatch = useGameStore.getState().dispatch;
  switch (p.kind) {
    case 'original':
      return dispatch({ type: 'PLACE_ORIGINAL' });
    case 'held':
      return dispatch({ type: 'PLACE' });
    case 'glass':
      return dispatch({ type: 'RETURN_ORIGINAL' });
    case 'doc':
      if (target === 'shredder') return dispatch({type:'SHRED',id:p.id});
      if (target === 'stapler') return dispatch({ type: 'MOVE_DOC', id: p.id, to: 'stapler' });
      if (target.startsWith('bay-')) return dispatch({ type: 'MOVE_DOC', id: p.id, to: 'counter' });
      return dispatch({ type: 'HANDOFF', id: p.id, recipient: Number(target.slice(7)) });
    case 'toner':
      return dispatch({ type: 'REPLACE_TONER', channel: p.ch });
    case 'paper':
      return dispatch({ type: 'REFILL_PAPER', paper: p.paper });
  }
}

/** 비슷한 자리에 잘못 놓았을 때 알려 줌 */
function miss(p: DragPayload, target: string) {
  const dispatch = useGameStore.getState().dispatch;
  if (p.kind === 'doc' && (target.startsWith('pickup-') || target.startsWith('bay-'))) {
    dispatch({ type: 'HINT', text: '같은 색 표시의 손님에게 건네주세요.' });
  } else if (p.kind === 'glass' && target) {
    dispatch({ type: 'HINT', text: '원본을 맡긴 손님에게 돌려주세요.' });
  } else if (p.kind === 'toner' && target.startsWith('toner-')) {
    const c = p.ch.toUpperCase();
    dispatch({ type: 'HINT', text: `${c} 토너는 ${c} 칸에 넣어 주세요` });
  } else if (p.kind === 'paper' && target.startsWith('tray-')) {
    const n = paperName(p.paper);
    dispatch({ type: 'HINT', text: `${n} 용지는 ${n} 급지대에 넣어 주세요` });
  }
}

interface DragState {
  /** 지금 들고 있는 물건의 키 (원래 자리를 흐리게) */
  lifted: string | null;
  ghost: { node: React.ReactNode; x: number; y: number; w: number; h: number; angle: number; back: boolean } | null;
}
export const useDrag = create<DragState>(() => ({ lifted: null, ghost: null }));

/** 무대(.stage)가 화면에 맞춰 늘고 줄어든 배율 */
function stageScale(): number {
  const el = document.querySelector('.stage') as HTMLElement | null;
  if (!el || !el.offsetWidth) return 1;
  return el.getBoundingClientRect().width / el.offsetWidth;
}

function targetAt(x: number, y: number): HTMLElement | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const t = (el as HTMLElement).closest?.('[data-drop]') as HTMLElement | null;
    if (t) return t;
  }
  return null;
}

/**
 * 누르고 끌어서 놓는 물건. 클릭만으로는 아무 일도 없음.
 * ghost 는 끄는 동안 손가락을 따라오는 모양(무대 px 크기 w×h).
 */
export function useDraggable(payload: DragPayload | null, ghost: React.ReactNode, size: [number, number] = [64, 78]) {
  const key = payload ? keyOf(payload) : '';
  const lifted = useDrag((s) => s.lifted === key && !!key);
  const live = useRef({ payload, ghost, size });
  live.current = { payload, ghost, size };
  const cleanup = useRef<() => void>(() => {});
  useEffect(() => () => {
    cleanup.current();
    if (key && useDrag.getState().lifted===key) {
      delete document.body.dataset.dragging;
      useDrag.setState({lifted:null,ghost:null});
      document.querySelectorAll('.drop-over,.drop-wrong').forEach(el=>el.classList.remove('drop-over','drop-wrong'));
    }
  }, [key]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (!e.isPrimary || !live.current.payload || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (useDrag.getState().ghost && !useDrag.getState().ghost?.back) return;
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    const fromStapler=e.currentTarget.classList.contains("on-stapler");
    const origin=e.currentTarget.getBoundingClientRect();
    let started = false;
    cleanup.current();
    const samples=[{x:sx,y:sy,t:e.timeStamp}];
    const record=(ev:PointerEvent)=>{
      samples.push({x:ev.clientX,y:ev.clientY,t:ev.timeStamp});
      while(samples.length>1 && ev.timeStamp-samples[0].t>100)samples.shift();
    };
    let lastX=sx;
    let still=0;
    const touch=e.pointerType!=='mouse';
    let hover: HTMLElement | null = null;
    const p = live.current.payload;
    const scale = stageScale();
    const [w, h] = live.current.size.map((v) => v * scale);
    const setHover = (t: HTMLElement | null) => {
      if (hover === t) return;
      hover?.classList.remove('drop-over', 'drop-wrong');
      hover = t;
      if (t) t.classList.add(accepts(p, t.dataset.drop!) ? 'drop-over' : 'drop-wrong');
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      if(p.kind==='doc') record(ev);
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        started = true;
        document.body.dataset.dragging = p.kind;
        useDrag.setState({ lifted: keyOf(p) });
        sound.play('pick');
      }
      // 움직이는 방향으로 5~8도 기울고, 멈추면 0도로
      const dx=ev.clientX-lastX;
      const angle=Math.abs(dx)<1?0:Math.sign(dx)*Math.min(8,5+Math.abs(dx)*.15);
      lastX=ev.clientX;
      // 손가락에 가리지 않게 터치는 위로 띄움
      const y=ev.clientY-(touch?h*.55:0);
      useDrag.setState({ ghost: { node: live.current.ghost, x: ev.clientX, y, w, h, angle, back: false } });
      window.clearTimeout(still);
      still=window.setTimeout(()=>useDrag.setState((st)=>({ghost:st.ghost&&!st.ghost.back?{...st.ghost,angle:0}:st.ghost})),90);
      setHover(targetAt(ev.clientX, y) ?? targetAt(ev.clientX, ev.clientY));
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      window.clearTimeout(still);
      cleanup.current();
      if (!started) return;
      let t = targetAt(ev.clientX, ev.clientY - (touch ? h * 0.55 : 0)) ?? targetAt(ev.clientX, ev.clientY);
      let thrown=false;
      if(p.kind==='doc' && (!t || (t.dataset.drop==='stapler' && fromStapler))){
        record(ev);
        const people=Array.from(document.querySelectorAll<HTMLElement>('.receiver[data-drop^="pickup-"]'));
        const boxes=people.map(el=>el.getBoundingClientRect());
        const own=people.findIndex(el=>accepts(p,el.dataset.drop!));
        const box=boxes[own];
        if(box){
          // Accept the space around a pet's paws, and a broad throw in its direction.
          const gap=Math.hypot(Math.max(0,box.left-ev.clientX,ev.clientX-box.right),
            Math.max(0,box.top-ev.clientY,ev.clientY-box.bottom));
          if(gap<=Math.max(20,42*scale) || flickIndex(samples,[box],scale)===0){
            t=people[own]; thrown=true;
          }
        }
      }
      setHover(null);
      delete document.body.dataset.dragging;
      const ok = !!t && accepts(p, t.dataset.drop!);
      if(ok && thrown && t){
        const ghost=document.querySelector<HTMLElement>('.drag-ghost');
        if(ghost && !window.matchMedia('(prefers-reduced-motion: reduce)').matches){
          const box=t.getBoundingClientRect();
          const copy=ghost.cloneNode(true) as HTMLElement;
          document.body.appendChild(copy);
          const x=box.left+box.width*.5-ghost.offsetLeft;
          const y=box.top+box.height*.62-ghost.offsetTop;
          const flight=copy.animate([
            {translate:'0px 0px',scale:1},
            {translate:x*.55+'px '+(y*.55-32*scale)+'px',scale:1.08},
            {translate:x+'px '+y+'px',scale:.64,opacity:.25}
          ],{duration:145,easing:'ease-out'});
          flight.onfinish=flight.oncancel=()=>copy.remove();
        }
        sound.play('flip');
      }
      if (ok) drop(p,t!.dataset.drop!);
      else miss(p,t?.dataset.drop ?? '');
      if (ok) {
        useDrag.setState({ lifted: null, ghost: null });
      } else {
        // 제자리로 돌아가는 모습
        useDrag.setState((s) => ({ ghost: s.ghost && { ...s.ghost, x: origin.left+origin.width/2, y: origin.top+origin.height/2, angle:0, back: true } }));
        const returning=useDrag.getState().ghost;
        window.setTimeout(() => {
          if (useDrag.getState().ghost===returning) useDrag.setState({lifted:null,ghost:null});
        },190);
      }
    };
    const cancel = () => {
      window.clearTimeout(still);
      cleanup.current();
      setHover(null);
      delete document.body.dataset.dragging;
      useDrag.setState({ lifted: null, ghost: null });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', cancel);
    // 창 밖에서 놓거나 화면이 가려지면 원래 자리로 (잃어버리거나 복제되지 않음)
    window.addEventListener('blur', cancel);
    cleanup.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
      cleanup.current = () => {};
    };
  };

  return {
    lifted,
    bind: {
      onPointerDown,
      'data-drag': payload ? payload.kind : undefined,
      onDragStart: (e: React.DragEvent) => e.preventDefault(),
    },
  };
}

/** 끌고 있는 물건을 손가락 위에 그림 */
export function DragLayer() {
  const ghost = useDrag((s) => s.ghost);
  if (!ghost) return null;
  return createPortal(
    <div
      className={'drag-ghost' + (ghost.back ? ' back' : '')}
      style={{ left: ghost.x, top: ghost.y, width: ghost.w, height: ghost.h, rotate: (ghost.back?0:ghost.angle)+'deg' }}
      aria-hidden="true"
    >
      {ghost.node}
    </div>,
    document.body,
  );
}

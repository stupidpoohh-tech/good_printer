import { useState } from 'react';
import { useGame, useGameStore } from '../state/store';
import { MAX_COPIES, formatClock } from '../state/gameMachine';
import { FORMS, MAIN_FORMS, getForm } from '../data/forms';
import { formatWon, gaugePosition, GOOD_HALF, PERFECT_HALF, TONER_REFILL_COST, lackingToner, tonerUsage } from '../utils/scoring';
import type { TonerChannel } from '../types';

export const ART = '/assets/print-shop.png';
const money = (n:number) => n.toLocaleString('ko-KR')+'원';

// The approved 1671 by 941 illustration is the shared sprite atlas.
// Only the ink artwork is visible. Labels, controls and feedback are live.
function Art({box, className=''}:{box:string; className?:string}) {
  return <svg aria-hidden="true" className={className} viewBox={box} preserveAspectRatio="none">
    <image href={ART} width="1671" height="941" />
  </svg>;
}

function TopLine() {
  const day=useGame(g=>g.day);
  const time=useGame(g=>formatClock(g.clock,g.dayLength));
  const target=useGame(g=>g.target);
  const net=useGame(g=>g.revenue+g.tips-g.costs);
  const dispatch=useGameStore(s=>s.dispatch);
  const muted=useGameStore(s=>s.ui.muted);
  const setUi=useGameStore(s=>s.setUi);
  return <header className="shop-top">
    <strong><Art box="35 24 55 59"/>굿프린터, 그레잇프린터</strong>
    <div className="shift">DAY {day}　|　{time}</div>
    <div className="sales">목표 {money(target)} / 현재 {money(net)}</div>
    <nav>
      <button aria-label={muted?'사운드 켜기':'음소거'} onClick={()=>setUi({muted:!muted})}>{muted?'♩':'♫'}</button>
      <button aria-label="일시정지" onClick={()=>dispatch({type:'TOGGLE_PAUSE'})}>Ⅱ</button>
      <button aria-label="게임 방법" onClick={()=>setUi({helpOpen:true})}>?</button>
    </nav>
  </header>;
}

function Counter() {
  const order=useGame(g=>g.active);
  const waiting=useGame(g=>g.queue.length);
  const title=useGame(g=>g.phase==='TITLE');
  const paid=useGame(g=>g.phase==='SETTLEMENT'?g.settlement:null);
  const notice=useGame(g=>g.notice);
  const ratio=order?Math.max(0,order.patience/order.patienceMax):0;
  const request=order && [order.speech.split('부 부탁드려요.')[0]+'부 부탁해요!',
    [order.color==='color'?'컬러':'',order.paper==='A3'?'A3':order.paper==='special'?'특수용지':'',order.duplex==='duplex'?'양면으로요.':''].filter(Boolean).join(' · '),
    order.staple?'위에 스테이플러도 콕 찍어 주세요.':''].filter(Boolean);
  return <section aria-label="출력 가게" className="shop-scene">
    <div className="shop-picture">
      <svg viewBox="16 96 928 823" preserveAspectRatio="none" aria-hidden="true">
        <image href={ART} width="1671" height="941"/>
        {/* Keep the clerk silhouette where the sample speech crossed its ear. */}
        <path fill="white" d="M320 96H944V403H644V510H555V416H401V375H320Z"/>
        <path fill="white" d="M327 367H435V414H401V384H327Z"/>
        <path fill="black" d="M354 406V396H357V388H362V383H368V379H387V381H394V386H398V393H402V415H354Z"/>
        {!title && !order && <g>
          <path fill="white" d="M480 697H500L516 656V621H542L570 571H639L672 575L696 589L743 620L779 673V722H827V904H480Z"/>
          <path stroke="#111" strokeWidth="5" fill="white" d="M514 624H588L617 669V714H478M478 693H617M588 624V714M480 854H830"/>
          <path stroke="#111" strokeWidth="4" fill="white" d="M653 570V636H719V646H731V635H733M653 588H708M653 611H726M674 595H695"/>
        </g>}
      </svg>
    </div>
    {!title && <div key={order?.id??0} className="shop-bubble anim-pop" aria-live="polite">
      {paid ? <>
        <b>{paid.walkout?'다음에 올게요…':paid.tags.length ? paid.tags.join(' · ') : '고마워요! 딱 맞아요 ♡'}</b>
        <div className="receipt">매출 {formatWon(paid.revenue)}　팁 {formatWon(paid.tip)}　비용 {formatWon(paid.cost)}</div>
        <b>{paid.staple?.result}　{paid.net>0?'+':''}{money(paid.net)}</b>
      </> : order ? <>
        <b>{request?.join(' ')}</b>
        <div className="shop-tags">{order.tags.map(tag=><span key={tag}>{tag}</span>)}<em>♡</em></div>
      </> : '다음 손님을 기다리는 중…'}
    </div>}
    {order && <div className="shop-line"><span>{order.customer.name} · {order.customer.role}</span>
      <div aria-label="남은 인내심"><i style={{width:ratio*100+'%',background:ratio<.25?'#bc3535':'#111'}}/></div>
      {waiting>0 && <span>대기 {waiting}명</span>}
    </div>}
    {notice && !paid && <div className="shop-note">{notice.text}</div>}
  </section>;
}

function Shelf() {
  const selected=useGame(g=>g.settings.formId);
  const dispatch=useGameStore(s=>s.dispatch);
  const [more,setMore]=useState(false);
  const forms=more?FORMS.filter(f=>f.trapOf):MAIN_FORMS;
  return <section className="shop-shelf" aria-label="서식 선택">
    <h2>서식 선택</h2>
    <button className="second-shelf" onClick={()=>setMore(!more)}>{more?'‹ 기본 서식':'다른 서식 ›'}</button>
    <div className={more?'reams alternate':'reams'}>
      {forms.map(f=>{
        const n=MAIN_FORMS.findIndex(m=>m.id===(f.trapOf??f.id));
        return <button key={f.id} title={f.name+' ('+(FORMS.indexOf(f)+1)+')'} aria-pressed={selected===f.id}
          onClick={()=>dispatch({type:'SELECT_FORM',formId:f.id})}>
          <svg viewBox="0 0 120 100" aria-hidden="true" fill="white" stroke="#111" strokeWidth="4" strokeLinejoin="round">
            {[22,12,2].map(y=><g key={y} transform={'translate(0 '+y+')'}>
              <path d="M8 56L41 5H111V18L80 68H8Z"/><path d="M8 56H80L111 5M80 56V68" fill="none"/>
            </g>)}
            <g transform="translate(46 19) skewX(-32)" stroke="#555" strokeWidth="2" fill="none">
              {n===0 && <path d="M0 0H46V24H0ZM0 8H46M0 16H46M16 0V24M31 0V24"/>}
              {n===1 && <path d="M4 0H43M0 9H48M0 17H48M0 25H36"/>}
              {n===2 && <><path d="M3 0H36M0 9H38"/><circle cx="41" cy="22" r="6"/></>}
              {n===3 && <path d="M0 0H46V24H0ZM0 0L23 16L46 0"/>}
              {n===4 && <path d="M0 0h18v9H0zM26 0h18v9H26zM0 15h18v9H0zM26 15h18v9H26z"/>}
            </g>
          </svg>
          <span>{f.name}</span>
        </button>
      })}
    </div>
  </section>;
}
function Controls() {
  const s=useGame(g=>g.settings);
  const phase=useGame(g=>g.phase);
  const active=useGame(g=>!!g.active);
  const dispatch=useGameStore(st=>st.dispatch);
  const toner=useGame(g=>g.toner);
  const [open,setOpen]=useState(false);
  const canPrint=active && !!s.formId && (phase==='ORDER_ACTIVE'||phase==='CONFIGURING');
  const old=useGame(g=>g.job);
  const shown=old && (phase==='SPOOLING'||phase==='STAPLING')?old:s;
  const channels:TonerChannel[]=['c','m','y','k'];
  const low=lackingToner(toner,tonerUsage(s));
  return <section className="shop-controls" aria-label="복합기 설정">
    <h2>복합기 설정</h2>
    <div className="options">
      <div>{(['mono','color'] as const).map((color,i)=><button key={color} aria-pressed={s.color===color} onClick={()=>dispatch({type:'SET_COLOR',color})}>{i?'컬러':'흑백'}</button>)}</div>
      <div>{(['simplex','duplex'] as const).map((duplex,i)=><button key={duplex} aria-pressed={s.duplex===duplex} onClick={()=>dispatch({type:'SET_DUPLEX',duplex})}>{i?'양면':'단면'}</button>)}</div>
      <div>{(['A4','A3','special'] as const).map(paper=><button key={paper} aria-pressed={s.paper===paper} onClick={()=>dispatch({type:'SET_PAPER',paper})}>{paper==='special'?'특수':paper}</button>)}</div>
      <div className="quantity"><button aria-label="부수 감소" disabled={s.copies<=1} onClick={()=>dispatch({type:'ADJUST_COPIES',delta:-1})}>−</button>{s.copies}<button aria-label="부수 증가" disabled={s.copies>=MAX_COPIES} onClick={()=>dispatch({type:'ADJUST_COPIES',delta:1})}>+</button></div>
    </div>
    <div className="run-row">
      <button className="cartridges" aria-label="토너 관리" aria-expanded={open} onClick={()=>setOpen(!open)}>
        {channels.map(ch=><span key={ch} style={{color:low.includes(ch)?'#c00':'#111'}}>{ch.toUpperCase()}<i style={{width:toner[ch]+'%'}}/></span>)}
      </button>
      <button className="readout" aria-label="설정 초기화" title="설정 초기화 (R)" onClick={()=>dispatch({type:'RESET_SETTINGS'})}>
        {shown.formId?getForm(shown.formId).name+' · '+shown.copies+'부':'서식 선택'} ↺
      </button>
      <button className="print-now" disabled={!canPrint} onClick={()=>dispatch({type:'PRINT'})}>
        <svg aria-hidden="true" viewBox="0 0 28 26" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"><path d="M6 9V2H22V9M6 20H2V9H26V20H22M6 15H22V24H6ZM9 19H19"/></svg>
        {phase==='STAPLING'?'제본 대기':phase==='SPOOLING'?'인쇄 중':'인쇄 시작'}
      </button>
    </div>
    {open && <><button className="shop-dismiss" aria-label="토너 메뉴 닫기" onClick={()=>setOpen(false)}/>
    <div className="shop-ink"><div>토너 교체 · 개당 {money(TONER_REFILL_COST)} <button onClick={()=>setOpen(false)}>닫기</button></div>
    {channels.map(ch=><button key={ch} disabled={toner[ch]>=99.5} onClick={()=>{dispatch({type:'REFILL_TONER',channel:ch});setOpen(false)}}>{ch.toUpperCase()} {Math.floor(toner[ch])}% 교체</button>)}</div></>}
  </section>;
}

function Output() {
  const phase=useGame(g=>g.phase);
  const staple=useGame(g=>g.staple);
  const dispatch=useGameStore(s=>s.dispatch);
  const showPaper=useGame(g=>!!g.job || (g.phase==='SETTLEMENT' && !!g.resultView?.job));
  const on=phase==='STAPLING' && !!staple;
  const pos=on?gaugePosition(staple.t,staple.speed):.57;
  const point=(t:number,r:number)=>{
    const a=(t-.5)*1.96;
    return [150+Math.sin(a)*r,182-Math.cos(a)*r].join(' ');
  };
  const shape=(left:number,right:number)=>'M'+point(left,142)+' A142 142 0 0 1 '+point(right,142)+' L'+point(right,119)+' A119 119 0 0 0 '+point(left,119)+'Z';
  const hit=()=>dispatch({type:'STAPLE_HIT'});
  return <button className={'shop-output '+(on?'strike':'')} disabled={!on} aria-label="스테이플 찍기"
    onPointerDown={e=>{if(on){e.preventDefault();hit()}}} onClick={e=>{if(!e.detail)hit()}}>
    <div className="slot">{showPaper && <Art className="paper-out" box="976 705 200 122"/>}</div>
    <svg className="arc" viewBox="0 0 300 166" aria-label="스테이플 게이지">
      <g textAnchor="middle" fontSize="22" fontWeight="900"><text x="43" y="48">GOOD</text><text x="150" y="28">PERFECT</text><text x="257" y="48">GOOD</text></g>
      <g stroke="#111" strokeWidth="4"><path d={shape(0,1)} fill="white"/>
        <path d={shape(.5-GOOD_HALF,.5+GOOD_HALF)} fill={on?'#ddd':'white'}/>
        <path d={shape(.5-PERFECT_HALF,.5+PERFECT_HALF)} fill={on?'#111':'white'}/>
      </g>
      <g stroke="black" strokeWidth="5" fill="none" transform={'rotate('+((pos-.5)*112.3)+' 150 182)'}>
        <path d="M150 151V72M140 84L150 72L160 84"/><circle fill="black" cx="150" cy="151" r="4"/>
      </g>
    </svg>
    <div className="stapler"><Art box="1472 688 129 86"/><span>{on?'지금 콕!':'SPACE'}</span></div>
  </button>;
}

export function PrintShop() {
  return <div className="print-shop">
    <TopLine/>
    <Counter/>
    <section className="shop-machine" aria-label="복합기">
      <Art className="lid" box="955 98 699 156"/>
      <Shelf/>
      <Controls/>
      <Output/>
      <Art className="drawer" box="955 835 699 86"/>
    </section>
  </div>;
}

/// <reference types="node" />
import { createServer } from 'vite';
import { it, expect } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable, Writable } from 'node:stream';

// Isolated tab on a clean CI runner. No account, user storage or score submissions.
it.skipIf(!process.env.GITHUB_ACTIONS || !existsSync('/usr/bin/google-chrome'))('first visit, audio, notebook and local reset in a fresh profile', async () => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
  await server.listen();
  const chrome = spawn('/usr/bin/google-chrome',['--headless=new','--disable-dev-shm-usage','--no-first-run','--remote-debugging-pipe','--user-data-dir='+mkdtempSync(join(tmpdir(),'printroom-'))],{stdio:['ignore','ignore','ignore','pipe','pipe']});
  let id=0, buf='', sessionId:string|undefined;
  const callbacks=new Map<number,(v:any)=>void>();
  (chrome.stdio[4] as Readable).setEncoding('utf8').on('data', chunk=>{
    const messages=(buf+chunk).split('\0');
    buf=messages.pop()!;
    for(const message of messages){
      const entry=JSON.parse(message);
      callbacks.get(entry.id)?.(entry.result??entry.error);
      callbacks.delete(entry.id);
    }
  });
  const send=(method:string,params:object={})=>new Promise<any>(resolve=>{
    callbacks.set(++id,resolve);
    (chrome.stdio[3] as Writable).write(JSON.stringify({id,sessionId,method,params})+'\0');
  });
  const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
  const read=async(expression:string)=>(await send('Runtime.evaluate',{expression,returnByValue:true})).result?.value;
  try{
    const {targetId}=await send('Target.createTarget',{url:'about:blank'});
    sessionId=(await send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
    const size=async(width:number,height:number)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await size(1280,720);
    await send('Page.navigate',{url:server.resolvedUrls!.local[0]});
    for(let i=0;i<30 && !(await read("!!document.querySelector('.intro-skip,.open-shop')"));i++)await wait(250);
    if(!(await read("!!document.querySelector('.intro-skip')"))) throw Error("Intro did not load");
    await wait(1400);
    const click=async(sel:string)=>{await read("document.querySelector("+JSON.stringify(sel)+")?.click()");await wait(300)};
    await click('.intro-skip');
    await size(375,667);await wait(350);
    expect(await read("document.querySelector('.shop-intro h1').offsetHeight")).toBeGreaterThan(48);
    await size(1280,720);await wait(350);
    await click('.intro-help button:last-child');
    await click('.fader button');
    expect(await read("document.querySelector('.prefs output')?.textContent")).toContain('70%');
    await click('.pref-line');
    expect(await read("!!document.querySelector('.prefs')")).toBe(true);
    await click('.danger');
    await click('.prefs footer button:first-child');
    await click('.prefs header button');
    await click('.open-shop');
    await wait(900);
    expect(await read("getComputedStyle(document.querySelector('.print-shop')).display")).toBe('grid');
    expect(await read("!!document.querySelector('.wall-clock')")).toBe(true);
    const until=async(selector:string)=>{
      for(let i=0;i<90;i++){
        if(await read('!!document.querySelector('+JSON.stringify(selector)+')'))return;
        await wait(100);
      }
      throw Error('Missing '+selector+' '+await read('document.body.innerText.slice(0,500)'));
    };
    const center=async(selector:string)=>read('(()=>{const b=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()');
    const drag=async(from:string,to:string)=>{
      const a=await center(from), b=await center(to);
      for(const [type,pos] of [['mousePressed',a],['mouseMoved',b],['mouseReleased',b]] as const){
        await send('Input.dispatchMouseEvent',{type,...pos,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
      }
      await wait(120);
    };
    await until('.visitor.speaking');
    await click('.shop-bubble');
    await click('.reams button');
    await click('.second-shelf');
    await until('.reams.alternate');
    await click('.second-shelf');
    await click('.five');
    expect(await read("document.querySelector('.quantity .count').textContent")).toBe('6');
    await click('.print-now');
    await until('.moving-page');
    await until('.at-outlet');
    await wait(350);
    expect(await read("!!document.querySelector('.staple-zone')")).toBe(false);
    expect(await read("/#[0-9]+/.test(document.body.innerText)")).toBe(false);
    expect(await read("!!document.querySelector('.idle-arrow,.catch-tip')")).toBe(false);
    await until('.at-outlet .idle-arrow');
    await until('.receiver .idle-arrow');
    await drag('.at-outlet','.receiver');
    expect(await read("!!document.querySelector('.idle-arrow')")).toBe(false);
    console.log('UIQA idle handoff cue OK');
    await until('.departing .carried');
    expect(await read("!!document.querySelector('.drag-ghost,.on-stapler')")).toBe(false);
    console.log('UIQA first day print and handoff OK');
    await size(375,667);
    await wait(500);
    await send('Emulation.setTouchEmulationEnabled',{enabled:true});
    const swipe=async(dx:number)=>{
      const pos=await center('.reams');
      for(const i of [0,1,2,3])await send('Input.dispatchTouchEvent',{
        type:i?'touchMove':'touchStart',touchPoints:[{x:pos.x+i*dx,y:pos.y}]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await wait(220);
    };
    await swipe(-26);
    await until('.reams.alternate');
    await swipe(26);
    await until('.reams:not(.alternate)');
    console.log('UIQA mobile shelf swipe OK');
    await until('.visitor.speaking');
    await click('.shop-bubble');
    await click('.reams button');
    await click('.print-now');
    await until('.at-outlet');
    await wait(350);
    const start=await center('.at-outlet');
    const goal=await center('.receiver[data-drop]');
    const touch=async(type:string,fraction:number)=>send('Input.dispatchTouchEvent',{
      type,touchPoints:type==='touchEnd'?[]:[{
        x:start.x+(goal.x-start.x)*fraction,y:start.y+(goal.y-start.y)*fraction
      }]
    });
    await send('Emulation.setTouchEmulationEnabled',{enabled:true});
    await touch('touchStart',0);
    await touch('touchMove',.1);
    await touch('touchMove',.22);
    await touch('touchMove',.32);
    await touch('touchEnd',.32);
    await until('.departing .carried');
    await wait(240);
    expect(await read("!!document.querySelector('.drag-ghost,.at-outlet')")).toBe(false);
    console.log('UIQA portrait touch flick OK');
    await click('.notebook-btn');
    expect(await read("!!document.querySelector('.nb-page')")).toBe(true);
    await click('.nb-close');
    await click('[aria-label="일시정지"]');
    await click('.panel button:nth-of-type(3)');
    expect(await read("!!document.querySelector('.prefs')")).toBe(true);
    // Only this local Vite test tab uses accelerated fixtures.
    const fixture=async(patch:string)=>{const result=await send('Runtime.evaluate',{awaitPromise:true,
      expression:"import(location.origin+'/src/state/store.ts').then(({useGameStore:s})=>s.setState(({game:g})=>({game:{...g,"+patch+"}})))"});
      if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails).slice(0,480));
    };
    await click('.prefs header button');
    await fixture("paused:false,day:1,runs:3,nextArrivalIn:0,queue:[],active:null,orderCounter:7");
    await until('.visitor.speaking');
    const slot=()=>read("JSON.stringify(document.querySelector('.slot').getBoundingClientRect())");
    const early=await slot();
    await fixture("day:2");
    await wait(100);
    expect(await slot()).toEqual(early);
    expect(await read("!!document.querySelector('.staple-zone')")).toBe(false);
    await fixture("day:3,active:{...g.active,greet:0,copies:1}");
    await until('.staple-zone');
    expect(await slot()).toEqual(early);
    expect(await read("document.querySelector('.shredder').innerText.trim()")).toBe('');
    expect(await read("document.querySelector('.shredder').getBoundingClientRect().left>document.querySelector('.staple-zone').getBoundingClientRect().right")).toBe(true);
    console.log('UIQA identical outlet geometry and shredder clearance OK');
    await until('.visitor.speaking');
    await click('.reams button');
    await click('.print-now');
    await until('.jam-sheet');
    const jam=await center('.jam-sheet');
    for(const i of [0,1,2,3])await send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:jam.x,y:jam.y+i*16}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await until('.at-outlet');
    await until('.print-now:enabled');
    await click('[aria-label="부수 증가"]');
    await click('.print-now');
    await until('.at-outlet');
    expect(await read("document.querySelector('.readout').innerText")).toContain('기존 3부');
    await wait(320);
    await drag('.at-outlet','.shredder');
    await until('.visitor.speaking');
    await click('.print-now');
    await until('.at-outlet');
    await wait(320);
    await drag('.at-outlet','.staple-zone');
    await until('.on-stapler');
    await click('.staple-zone');
    await until('.stamp-effect');
    await fixture("closed:true,clock:g.dayLength+200,queue:[],active:null,docs:[],gauge:null,settlementTimer:0,handoff:null,wallet:999999");
    await until('.inline-store');
    expect(await read("document.body.innerText.includes('랭킹')")).toBe(false);
    await click('.inline-store li button:not(:disabled)');
    await until('.inline-store li.owned');
    console.log('UIQA jam, manual copies, shred and retry, binding, end shop OK');
    await send('Page.reload');
    await wait(1800);
    expect(await read("!!document.querySelector('.open-shop')")).toBe(true);
    expect(await read("getComputedStyle(document.querySelector('.print-shop')).display")).toBe('flex');
    await click('.intro-help button:last-child');
    await click('.danger');
    await click('.erase');
    for(let i=0;i<25 && !(await read("!!document.querySelector('.intro-skip')"));i++) await wait(200);
    expect(await read("!!document.querySelector('.intro-skip')")).toBe(true);
  } finally {
    chrome.kill();
    await server.close();
  }
},95000);

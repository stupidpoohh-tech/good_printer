/// <reference types="node" />
import { it, expect } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable, Writable } from 'node:stream';

// Isolated tab on a clean CI runner. No account, user storage or score submissions.
it.skipIf(!process.env.GITHUB_ACTIONS || !existsSync('/usr/bin/google-chrome'))('production print-room interaction smoke test', async () => {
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
  const capture=async(label:string)=>{
    const {data}=await send('Page.captureScreenshot',{format:'jpeg',quality:57});
    if(data) for(let i=0;i<data.length;i+=5000) console.log('SHOT'+label+' '+data.slice(i,i+5000));
  };
  try{
    const {targetId}=await send('Target.createTarget',{url:'about:blank'});
    sessionId=(await send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
    const size=async(width:number,height:number)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await size(1280,720);
    await send('Page.navigate',{url:'https://good-printer.pages.dev/'});
    for(let i=0;i<30 && !(await read("!!document.querySelector('.intro-skip,.open-shop')"));i++)await wait(250);
    console.log('UIQA',await read("document.title+' '+document.body.innerText.slice(0,120)"));
    console.log('UIQA styles',await read("JSON.stringify(Array.from(document.styleSheets,s=>[s.href,s.cssRules.length]))"),await read("JSON.stringify(performance.getEntriesByType('resource').filter(e=>e.name.includes('.css')).map(e=>[e.name,e.responseStatus,e.decodedBodySize]))"));
    if(!(await read("!!document.querySelector('.intro-skip')"))) throw Error("Intro did not load");
    await wait(1400);
    console.log('UIQA FONT', await read("JSON.stringify([...document.fonts].map(f=>[f.family,f.status]))"));
    await capture('Intro');
    const click=async(sel:string)=>{await read("document.querySelector("+JSON.stringify(sel)+")?.click()");await wait(300)};
    await click('.intro-skip');
    await capture('Home');
    await size(375,667);await wait(350);await capture('Small');
    await size(1280,720);await wait(350);
    await click('.intro-help button:last-child');
    await capture("Prefs");
    await click('.fader button');
    expect(await read("document.querySelector('.prefs output')?.textContent")).toContain('70%');
    await click('.pref-line');
    expect(await read("!!document.querySelector('.prefs')")).toBe(true);
    await click('.danger');
    await click('.prefs footer button:first-child');
    await click('.prefs header button');
    await click('.open-shop');
    await wait(4250);
    await capture('Desk');
    expect(await read("getComputedStyle(document.querySelector('.print-shop')).display")).toBe('grid');
    expect(await read("!!document.querySelector('.wall-clock')")).toBe(true);
    await size(375,667);
    await wait(500);
    await capture('Phone');
    await click('.notebook-btn');
    await capture('Book');
    await click('.nb-close');
    await click('[aria-label="일시정지"]');
    await click('.panel button:nth-of-type(3)');
    await capture('Paused');
    await send('Page.reload');
    await wait(1800);
    expect(await read("!!document.querySelector('.open-shop')")).toBe(true);
    expect(await read("getComputedStyle(document.querySelector('.print-shop')).display")).toBe('flex');
    console.log('UIQA completed');
  } finally { chrome.kill(); }
},65000);

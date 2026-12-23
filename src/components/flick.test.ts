import {it,expect} from 'vitest';
import {flickIndex} from './flick';

const aim=(x:number,y:number,t:number,centers=[100],scale=1)=>
  flickIndex([{x:500*scale,y:100*scale,t:0},{x:x*scale,y:y*scale,t}],
    centers.map(c=>({left:50*scale,top:(c-56)*scale,width:100*scale,height:100*scale})),scale);
it('selects by direction at either stage size',()=>{
  expect(aim(380,100,80,[200,100])).toBe(1);
  expect(aim(380,100,80,[100,200],.48)).toBe(0);
  expect(flickIndex([{x:100,y:500,t:0},{x:100,y:380,t:80}],
    [{left:50,top:50,width:100,height:100}],1)).toBe(0);
});
it('rejects ambiguous, short, slow, reversed and stale gestures',()=>{
  expect(aim(380,100,80,[50,150])).toBe(-1);
  expect(aim(490,100,8)).toBe(-1);
  expect(aim(430,100,100)).toBe(0);
  expect(aim(465,100,100)).toBe(-1);
  expect(aim(600,100,60)).toBe(-1);
  expect(aim(380,100,140)).toBe(-1);
  expect(aim(380,180,70)).toBe(-1);
});

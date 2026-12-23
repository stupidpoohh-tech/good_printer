export type Sample = {x:number; y:number; t:number};
type Box = {left:number; top:number; width:number; height:number};

// Only geometry participates. Order ownership is checked after choosing a target.
export function flickIndex(samples:Sample[], boxes:Box[], scale:number) {
  const end=samples[samples.length-1];
  const start=samples.find(s=>end.t-s.t<=100);
  if (!start || scale<=0) return -1;
  const dx=end.x-start.x, dy=end.y-start.y;
  const distance=Math.hypot(dx,dy);
  const speed=distance/Math.max(16,end.t-start.t)/scale;
  if(distance<Math.max(12,26*scale) || speed<.40) return -1;
  let best=Infinity, next=Infinity, index=-1;
  boxes.forEach((box,i)=>{
    const x=box.left+box.width/2-end.x, y=box.top+box.height*.56-end.y;
    const along=(dx*x+dy*y)/distance;
    const across=Math.abs(dx*y-dy*x)/distance;
    if(along<=0 || along>scale*Math.min(1080,420+610*speed))return;
    const radius=Math.min(box.width,box.height);
    if(!radius || across>Math.min(radius*1.45,along*.34+radius*.52))return;
    const score=across/radius+along/(scale*3200);
    if(score<best){next=best;best=score;index=i}
    else next=Math.min(next,score);
  });
  return next-best<.13 ? -1 : index;
}

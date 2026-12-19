'use strict';
const el = id => document.getElementById(id);
const show = (id,text) => { el(id).textContent=text; };
const format = n => n.toLocaleString('en-US');
const demo = '@ 29.97df 00:00:58;00 00:01:02;02\nA01 00:00:58;00 00:00:59;15\nB01 00:00:59;16 00:01:00;23\nC01 00:01:00;22 00:01:02;02';
const samples = {
  damage: demo,
  clean: demo.replace('59;16','59;15').replace('00;22','00;23'),
  midnight:'@ 24 23:59:59:00 +1/00:00:01:00\nN1 23:59:59:00 +1/00:00:00:00\nN2 +1/00:00:00:00 +1/00:00:01:00',
  invalid:demo.replace('00;23','00;01'),
  outside:'@ 25 01:00:00:00 01:00:03:00\nA 00:59:59:20 01:00:01:12\nB 01:00:01:12 01:00:03:08'
};
const names={missing:'Missing',repeated:'Repeated',outside:'Outside',clean:'Covered'};
const colors={missing:'#ff8b67',repeated:'#ffdb78',outside:'#85ceff',clean:'#b1d58a'};
const pageSize=6;
let result,clock,issues=[],selected=-1,page=0;
function add(parent,tag,text,cls=''){
  const node=document.createElement(tag);node.textContent=text;node.className=cls;
  parent.append(node);return node;
}

function draw(){
  if(!result)return;
  const canvas=el('timeline'), ratio=Math.min(3,window.devicePixelRatio || 1);
  const w=canvas.clientWidth,h=canvas.clientHeight;
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
  const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);
  const begin=result.spans[0].start, size=result.spans.at(-1).end-begin;
  const x=f=>(f-begin)/size*w;
  for(const s of result.spans){
    ctx.fillStyle=colors[s.kind];
    ctx.fillRect(x(s.start),13,x(s.end)-x(s.start),h-22);
  }
  ctx.fillStyle='#172726';
  if(size<=w/3)for(let f=1;f<size;f++)ctx.fillRect(f*w/size,13,1,h-22);
  // Very short faults get a marker even when they are smaller than one pixel.
  for(const {span:s} of issues){
    ctx.fillStyle=colors[s.kind];
    ctx.fillRect(Math.min(w-2,x(s.start)),9,Math.max(2,x(s.end)-x(s.start)),4);
  }
  if(selected>=0){
    const s=issues[selected].span;
    const px=Math.min(w-3,x(s.start));
    ctx.strokeStyle='#fffef9';ctx.lineWidth=2;
    ctx.strokeRect(px,7,Math.max(3,x(s.end)-px),h-12);
  }
}

function log(){
  show('issues','');show('witness','');
  el('pages').hidden=issues.length<=pageSize;
  el('previous').disabled=page===0;
  el('next').disabled=(page+1)*pageSize>=issues.length;
  show('where',(page+1)+' / '+Math.ceil(issues.length/pageSize));
  issues.slice(page*pageSize,page*pageSize+pageSize).forEach(({span:s},k)=>{
    const i=page*pageSize+k;
    const btn=add(el('issues'),'button','','issue '+s.kind);
    const label=add(btn,'span','');add(label,'i','');add(label,'span',names[s.kind]);
    add(btn,'strong',clock.format(s.start)+' → '+clock.format(s.end));
    btn.setAttribute('aria-pressed',String(i===selected));
    btn.onclick=()=>{selected=i;log();el('issues').children[k].focus({preventScroll:true});};
  });
  const detail=el('witness');
  if(selected>=0){
    const {index,span:s}=issues[selected];
    const rows=Frameproof.witness(result,index);
    add(detail,'b',format(s.size)+' frame position'+(s.size===1?'':'s')+' · '+format(s.depth)+'× coverage');
    if(!rows.length){
      const before=result.clips.filter(c=>c.end===s.start);
      const after=result.clips.filter(c=>c.start===s.end);
      const side=(list,fallback)=>list.length?list[0].id+(list.length>1?' and others':''):fallback;
      add(detail,'p','Check the cut between '+side(before,'the reel start')+' and '+side(after,'the reel end')+
        '. No clip supplies '+clock.format(s.start)+'.');
    }else{
      const names=rows.slice(0,12).map(c=>c.id+' (line '+c.line+')').join(', ');
      add(detail,'p',names+(rows.length>12?' and '+format(rows.length-12)+' more. See the JSON for the full input.':'.'));
      add(detail,'p',s.kind==='repeated'?'Keep one copy of each position in this interval. Verify the source before trimming.':
        'Check the declared reel limits before discarding this footage.');
    }
  }else if(result?.pass) add(detail,'b','Every expected frame is covered exactly once.');
  draw();
}
function reset(state,message){
  result=null;selected=-1;page=0;issues=[];
  el('panel').dataset.status=state;show('status',state);show('summary',message);
  for(const key of ['numbers','clips','count','spec','issues','witness','guide'])show(key,'');
  el('export').disabled=true;el('track').hidden=true;el('pages').hidden=true;
}
function inspect(){
  let r;
  try { r=Frameproof.audit(el('source').value); }
  catch(e){reset('INVALID',e.message);show('guide','Fix the manifest to see a complete report.');return;}
  const title=r.pass?'Every frame accounted for.':
    r.target===r.supplied?'A coverage error hides in the total.':'The reel and the manifest disagree.';
  reset(r.pass?'PASS':'CHECK',title);
  result=r;clock=Timecode.clock(r.rate);
  el('export').disabled=false;el('track').hidden=false;
  show('spec',r.rate.toUpperCase()+'  /  '+clock.seconds(r.target)+' s expected');
  show('clips',r.clips.length+' clip'+(r.clips.length===1?'':'s'));
  for(const [key,name] of [['target','Expected'],['supplied','Supplied'],['missing','Missing'],['repeated','Repeated'],['outside','Outside']]){
    const cell=add(el('numbers'),'div',name,'metric '+key+(r[key]?' flag':''));
    add(cell,'b',format(r[key]));
  }
  show('first',clock.format(r.spans[0].start));show('last',clock.format(r.spans.at(-1).end));
  issues=r.spans.map((span,index)=>({span,index})).filter(x=>x.span.kind!=='clean');
  selected=issues.length?0:-1;
  show('count',format(issues.length)+' interval'+(issues.length===1?'':'s'));
  show('guide',issues.length?'Choose a range to trace it to the manifest. The right edge is exclusive.':'Clip order and image content are outside this check.');
  log();
}
function load(){el('source').value=samples[el('preset').value];inspect();}
show('rates',Frameproof.rates.join(' · '));
el('preset').onchange=load;
el('source').oninput=()=>{el('preset').value='custom';reset('EDITING','Inspect the updated manifest.');};
el('source').onkeydown=e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();inspect();}};
el('inspect').onclick=inspect;
el('previous').onclick=()=>{page--;selected=page*pageSize;log();};
el('next').onclick=()=>{page++;selected=page*pageSize;log();};
el('export').onclick=()=>{
  if(!result)return;
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
  a.download='frameproof-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
window.addEventListener('resize',draw);
load();

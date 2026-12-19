'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {clock,rates} = require('./timecode.js');
const {audit,witness,limits} = require('./audit.js');
const example = readFileSync(__dirname + '/demo.txt', 'utf8');
const ok = '@ 24 00:00:00:00 00:00:00:02\nC 00:00:00:00 00:00:00:02';
const run = (input,...args) => spawnSync(process.execPath,[__dirname + '/cli.js',...args],{input,encoding:'utf8'});

test('Published landmarks, rational duration, next day, and valid separators',()=>{
  const df=clock('29.97df'), h=clock('59.94df');
  assert.equal(df.format(1799),'00:00:59;29');
  assert.equal(df.format(1800),'00:01:00;02');
  assert.equal(df.format(17982),'00:10:00;00');
  assert.equal(df.parse('01:00:00;00'),107892);
  assert.equal(df.format(2589408),'+1/00:00:00;00');
  assert.equal(df.parse('23:59:59;29'),2589407);
  assert.equal(h.format(3600),'00:01:00;04');
  assert.equal(h.format(35964),'00:10:00;00');
  assert.equal(h.day,5178816);
  assert.equal(clock('29.97ndf').parse('01:00:00:00'),108000);
  assert.equal(clock('23.976').seconds(24000),'1001.000');
  assert.equal(clock('25').seconds(1),'0.040');
  assert.equal(df.seconds(1),'0.033');
  assert.equal(h.seconds(30),'0.501'); // 500.5 ms, half-up
  assert.equal(df.seconds(107892),'3599.996');
  assert.equal(df.seconds(51840000000),'1729728000.000');
});

test('Independent minute walk checks every daily boundary in all 10 formats',()=>{
  const pad=x=>String(x).padStart(2,'0');
  // Walk a clock minute by minute. Do not reuse the production conversion formulas.
  for(const name of rates) {
    const base=Math.round(parseFloat(name)), c=clock(name);
    const skip=name==='29.97df'?2:name==='59.94df'?4:0;
    const sep=skip?';':':';
    let pos=0;
    for(let hour=0;hour<24;hour++)for(let minute=0;minute<60;minute++){
      const n=minute%10===0?0:skip;
      const prefix=pad(hour)+':'+pad(minute)+':';
      for(let f=0;f<n;f++) assert.throws(()=>c.parse(prefix+'00'+sep+pad(f)),/Skipped/);
      const first=prefix+'00'+sep+pad(n);
      assert.equal(c.parse(first),pos);
      assert.equal(c.format(pos),first);
      pos+=60*base-n;
      const last=prefix+'59'+sep+pad(base-1);
      assert.equal(c.parse(last),pos-1);
      assert.equal(c.format(pos-1),last);
    }
    assert.equal(c.day,pos);
    for(const frame of [0,1,7,base,45678,pos-1,pos,pos+4321,pos*2-1])
      assert.equal(c.parse(c.format(frame)),frame);
    assert.throws(()=>c.format(2*pos));
  }
});

test('Every real label in a full ten-minute drop pattern, at both rates',()=>{
  for (const [name,n] of [['29.97df',17982],['59.94df',35964]]) {
    const c=clock(name);
    for(let i=0;i<n;i++) assert.equal(c.parse(c.format(i)),i);
  }
});

test('Balanced damage cannot pass. Witness identifies both input rows',()=>{
  const r=audit(example);
  assert.deepEqual([r.pass,r.target,r.supplied,r.missing,r.repeated,r.outside],[false,120,120,1,1,0]);
  const gap = r.spans.findIndex(s=>s.kind==='missing');
  const overlap = r.spans.findIndex(s=>s.kind==='repeated');
  assert.deepEqual(witness(r,gap),[]);
  assert.deepEqual(witness(r,overlap).map(c=>c.id),['B01','C01']);
  assert.throws(()=>witness(r,-1));
  assert.throws(()=>witness(r,r.spans.length));
  assert.throws(()=>witness(r,'1'));
  const repaired = example.replace('00:00:59;16','00:00:59;15').replace('00:01:00;22','00:01:00;23');
  assert.equal(audit(repaired).pass,true);
});

test('Explicit rollover, leading and trailing losses, outside footage, clean abutment',()=>{
  const header='@ 25 23:59:59:23 +1/00:00:00:02\n';
  const clips='Z 23:59:59:23 +1/00:00:00:00\nA +1/00:00:00:00 +1/00:00:00:02';
  assert.equal(audit(header+clips).pass,true);
  const x = audit(header+'C 23:59:59:24 +1/00:00:00:01');
  assert.equal(x.missing,2);
  assert.equal(x.target,4);
  const y=audit(header+'A 23:59:59:21 +1/00:00:00:04\nB 23:59:59:22 +1/00:00:00:03');
  assert.deepEqual([y.outside,y.repeated,y.missing],[6,4,0]);
  assert.throws(()=>audit(header.replace('+1/','')+clips),/OUT/);
  const z = audit('@ 25 00:00:00:00 00:00:00:01\nA 00:00:00:02 00:00:00:03');
  assert.deepEqual([z.missing,z.outside,z.pass],[1,1,false]);
});

test('Deterministic differential oracle. 1,000 short reels, shuffled, nested and disjoint',()=>{
  let state=5191;
  function rand(n) { state=(Math.imul(state,1664525)+1013904223)>>>0;return state%n; }
  for(let i=0;i<1000;i++){
    const c=clock(rates[i%rates.length]);
    const origin=i%2 ? c.day-32 : 1780;
    const stamp=i=>c.format(origin+i);
    const a=rand(32), b=a+1+rand(64-a);
    const header='@ '+c.rate+' '+stamp(a)+' '+stamp(b)+'\n';
    const histogram=Array(64).fill(0),clips=[];
    for(let j=rand(25);j>=0;j--){
      const l=rand(64), h=l+1+rand(64-l);
      clips.push('T'+j+' '+stamp(l)+' '+stamp(h));
      for(let k=l;k<h;k++)histogram[k]++;
    }
    let lost=0,extra=0,out=0;
    histogram.forEach((v,f)=>{
      if(f<a||f>=b)out+=v;
      else if(v===0)lost++;
      else extra+=v-1;
    });
    const res=audit(header+clips.join('\n'));
    const reverse=audit(header+clips.reverse().join('\n'));
    assert.deepEqual(res.spans,reverse.spans);
    assert.deepEqual([res.missing,res.repeated,res.outside,res.pass],[lost,extra,out,lost+extra+out===0]);
    for(const [k,s] of res.spans.entries()){
      assert.equal(witness(res,k).length,s.depth);
      for(let frame=s.start;frame<s.end;frame++)assert.equal(s.depth,histogram[frame-origin]);
    }
  }
});

test('Reject malformed or ambiguous labels and manifests without partial results',()=>{
  for(const r of ['29.97','29.97Df','24p','59.94',24,'toString','__proto__',null])assert.throws(()=>clock(r));
  const c=clock('24');
  for(const f of [-1,0.5,NaN,Infinity,'0',Number.MAX_SAFE_INTEGER+1,null]){
    assert.throws(()=>c.format(f));
    assert.throws(()=>c.seconds(f));
  }
  for(const t of ['00:00:00:24','23:60:00:00','00:00:60:00','24:00:00:00','0:00:00:00',
    '00:00:00;01','00:00:00:००','00:00:00:00\n','-1/00:00:00:00','00:00:00:0x','+2/00:00:00:00',' 00:00:00:00',null,[]])
    assert.throws(()=>c.parse(t));
  assert.throws(()=>clock('59.94df').parse('00:09:00;03'),/Skipped/);
  assert.throws(()=>clock('29.97df').parse('00:01:00:02'),/use ;/);
  assert.throws(()=>audit(ok+'\nC 00:00:00:02 00:00:00:03'),/Line 3.*Repeated/);
  assert.throws(()=>audit(ok.replace('C ','? ')),/Line 2/);
  for(const bad of [0,'',null,'\n\t',ok.split('\n')[0],ok.replace('@','C'),ok.replace('C ','@ '),
    ok.replace('C ','X'.repeat(33)+' '),ok+' extra',ok.replace('\n','\r'),ok+'\x00',ok+'\u200B',ok+'\n# note',
    ok.replace('C ','-a '),ok.replace('C 00:00:00:00','C 00:00:00:02'),ok.replace('C 00:00:00:00','C 00:00:00:03')])
    assert.throws(()=>audit(bad));
  assert.ok(audit('\t'+ok.replace('\n','\r\n\n').replace(/ /g,'\t')+'\r\n').pass);
});

test('Worst nested valid input and every size guard',()=>{
  const c=clock('60');
  const lines=Array.from({length:limits.rows},(_,i)=>'X'+i+' '+c.format(i)+' '+c.format(2*c.day-1-i));
  const header='@ 60 00:00:00:00 +1/23:59:59:59\n';
  const bulk=header+lines.join('\n');
  const r=audit(bulk);
  assert.equal(r.spans.length,9999);
  assert.equal(r.spans[4999].depth,5000);
  assert.equal(r.repeated,r.supplied-r.target);
  assert.equal(r.supplied,limits.rows*(2*c.day-limits.rows));
  assert.throws(()=>audit(bulk+'\n'+lines[0]),/5,000/);
  assert.throws(()=>audit('A'.repeat(limits.chars+1)),/524,288/);
  for (const ending of ['','\n','\r\n'])
    assert.ok(audit('\n'.repeat(limits.lines-2)+ok+ending).pass);
  assert.throws(()=>audit('\n'.repeat(limits.lines-1)+ok+'\n'),/physical lines/);
  assert.throws(()=>audit(' '.repeat(limits.width+1)),/128/);
});

test('CLI separates damaged footage, malformed input, and valid coverage',()=>{
  assert.equal(run(ok).status,0);
  assert.equal(run(example).status,1);
  const json=run(example,'--json');
  assert.equal(json.status,1);
  assert.deepEqual(JSON.parse(json.stdout),audit(example));
  const bad=run(ok+'\nwrong','--json');
  assert.equal(bad.status,2);assert.equal(bad.stdout,'');assert.match(bad.stderr,/Line 3/);
  assert.equal(run('','--invalid').status,2);
  assert.equal(run('A'.repeat(600000)).status,2);
});

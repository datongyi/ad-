'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {summary,stages,printable,valid,answerCounts}=require('./clinical.js');
const skipPdfCheck=process.env.SKIP_PDF_CHECK==='1';
const fields=kind=>stages[kind].flatMap(s=>s.fields);
const fill=(kind,fn)=>Object.fromEntries(fields(kind).map(f=>[f.id,fn(f)]));
const repoRoot=path.resolve(__dirname,'../..');
const originalPath=original=>[path.join(repoRoot,original),path.join(__dirname,'../AD量表',original)].find(fs.existsSync);
test('四类空草稿均无分；未问不等于零',()=>{for(const kind of Object.keys(stages)){assert.equal(summary(kind,{}).score,null);assert.equal(summary(kind,{}).complete,false)}});
test('显式零分、缺失状态与门控保留原始作答',()=>{
 const wrap=value=>Object.freeze({answer_state:'answered',value});
 const a=fill('MoCA-B',f=>wrap(f.text?'记录':f.number?0:f.id.startsWith('ori.')?'正确':f.opts.at(-1)));
 const scalar=Object.fromEntries(Object.entries(a).map(([k,v])=>[k,v.value]));
 assert.deepEqual(summary('MoCA-B',a),summary('MoCA-B',scalar));
 assert.deepEqual(printable('MoCA-B',a),printable('MoCA-B',scalar));
 assert.equal(printable('MoCA-B',a).observations.find(x=>x.label.includes('付款方式数')).value,0);
 for(const [id,state] of Object.entries({pay:'refused',fluency:'interrupted','att.white':'not_checked','att.black':'unknown'}))
  a[id]=Object.freeze({answer_state:state,value:0});
 Object.freeze(a);
 assert.equal(summary('MoCA-B',a).score,null);
 assert.deepEqual(answerCounts('MoCA-B',a),{unanswered:0,refused:1,interrupted:1,unchecked:1,unknown:1,otherMissing:0});
 assert.equal(printable('MoCA-B',a).checks.length,4);
 assert.equal(a.pay.value,0);
 const scd={inter0:wrap('否'),'inter0.a':{answer_state:'refused',value:null}};
 assert.equal(answerCounts('SCD',scd).refused,0);
});
test('首次咨询只接受非负整月或 NA，打印按访谈门控列缺项',()=>{
 for(const f of fields('SCD').filter(f=>f.id.endsWith('.e'))){
  for(const v of ['3个月','-1','0.5','na',''])assert.equal(valid(f,v),false);
  for(const v of ['NA','0','3'])assert.equal(valid(f,v),true);
 }
 assert.equal(printable('SCD',{s0:'是'}).missing.length,8);
 const a={inter0:'是',informant:'无知情者',family0:'是'};
 assert.equal(printable('SCD',a).missing.filter(s=>s.includes('首次咨询')).length,1);
 a.inter0='否';a['inter0.e']='3';
 assert.equal(printable('SCD',a).observations.some(o=>o.label.includes('首次咨询')),false);
 assert.ok(!printable('SCD',a).missing.some(s=>s.includes('变化何时开始')));
});
test('SCD 频率半分与脚注错字分流',()=>{
const a=Object.fromEntries(stages.SCD.slice(0,9).map((s,i)=>['s'+i,s.fields[0].opts.includes('偶尔')?'偶尔':'否']));
assert.equal(summary('SCD',a).score,1.5);
a.s4='从未';const r=summary('SCD',a);assert.equal(r.score,null);assert.match(r.detail,/待核对/);
});
test('结构访谈修改父题后不再呈现无效追问，不删除历史',()=>{
const s=stages.SCD.find(s=>s.fields.some(f=>f.id==='inter0.a')),a={inter0:'是','inter0.a':'是'};
assert.ok(s.fields[1].when(a));a.inter0='否';assert.equal(s.fields[1].when(a),false);assert.equal(a['inter0.a'],'是');
});
test('MoCA 满分30；提示找回不计；两试任缺一词不出总分',()=>{
const a=fill('MoCA-B',f=> f.text?'原话':f.number?({fluency:13,pay:3}[f.id]??0):f.id.startsWith('delay.')?'自由找回':f.id.startsWith('ori.')?'正确':f.opts.at(-1));
assert.equal(summary('MoCA-B',a).score,30);
a['delay.2']='分类提示后找回';assert.equal(summary('MoCA-B',a).score,29);
a['att.black']=3;assert.equal(summary('MoCA-B',a).score,28);
a['att.black']=4;assert.equal(summary('MoCA-B',a).score,27);
a['ori.0']='待核对';assert.equal(summary('MoCA-B',a).score,null);
a['ori.0']='正确';delete a['imm1.4'];assert.equal(summary('MoCA-B',a).complete,false);
});
test('CDR 缺失词不作证据，保留六域 SB 和含状态字样的原话',()=>{
 const a=fill('CDR',f=>f.text?'之前拒答，今天能独立回忆近期事件':.5);
 assert.equal(summary('CDR',a).complete,true);
 for(const f of fields('CDR').filter(f=>f.text)){
  for(const word of ['拒答','中断','未问','待核对','不适用','不能完成','规则跳过','REFUSED','interrupted','not_asked','未知','无法完成']){
   const raw={...a,[f.id]:'  '+word+' '},r=summary('CDR',raw);
   assert.equal(r.score,3);assert.equal(r.complete,false,word);
   assert.equal(printable('CDR',raw).checks.length,1);
  }
 }
 const counts=answerCounts('CDR',{...a,'cdr.family':' 拒答 ','cdr.self':' 中断 '});
 assert.deepEqual([counts.refused,counts.interrupted],[1,1]);
});
test('CDR 两条命中异值，SB 仍可算，不能用排序遮掉冲突',()=>{
const a=Object.fromEntries([0,0,0,0,1,1].map((v,i)=>['cdr.'+i,v]));
const r=summary('CDR',a);assert.equal(r.global,null);assert.equal(r.score,2);assert.deepEqual(r.matches,[{rule:'3.1',value:0},{rule:'4.3',value:.5}]);assert.equal(r.complete,false);
for(const f of fields('CDR'))if(f.text)a[f.id]='模拟观察';assert.equal(summary('CDR',a).complete,true);
});
function goldenCdr(id){
 const cases=fs.readFileSync(path.join(repoRoot,'datasets/golden/assessments.ndjson'),'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line));
 const record=cases.find(a=>a.scenario.id===id);
 const items=Object.fromEntries(record.answers.map(a=>[a.item_id,a]));
 const domains=['memory','orientation','judgment','community','home_hobbies','personal_care'].map(k=>items['cdr.'+k].value);
 const result=summary('CDR',Object.fromEntries(domains.map((v,i)=>['cdr.'+i,v])));
 assert.equal(result.score,items['cdr.sb'].value);
 return {record,items,domains,result};
}
test('黄金 G08 六域按规则 4.1 和 4.4 得出不同候选，保留 SB 并暂缓 Global',()=>{
 const {record,items,domains,result}=goldenCdr('G08');
 assert.deepEqual(domains,[1,0,0,0,1,2]);
 assert.equal(result.score,4);
 assert.deepEqual(result.matches,[{rule:'4.1',value:0},{rule:'4.4',value:.5}]);
 assert.deepEqual(items['cdr.global.candidates'].value,result.matches.map(m=>m.value));
 for(const key of ['cdr.global.candidates','cdr.global']){
  assert.equal(items[key].source_refs[0].item,'rules '+result.matches.map(m=>m.rule).join('/'));
 }
 assert.equal(result.global,null);
 assert.equal(record.completion_status,'needs_review');
 assert.equal(items['cdr.global'].status,'unknown');
 assert.equal(items['cdr.global'].value,'needs_review');
});
test('黄金 G04 保留人工给定的 Global，单独核对工作台候选',()=>{
 const {record,items,domains,result}=goldenCdr('G04');
 assert.deepEqual(domains,[1,.5,.5,.5,1,0]);
 assert.equal(result.score,3.5);
 assert.deepEqual(result.matches,[{rule:'4.1',value:.5}]);
 assert.equal(result.global,.5);
 assert.equal(items['cdr.global'].value,1);
 assert.ok(record.scenario.coverage.includes('manual_global'));
 assert.match(items['cdr.global'].note,/人工/);
});
test('ADAS Q1 精确 5/3；Q7 仅计漏认目标；Q8 来自同次 Q7；缺轮不出分',()=>{
const a=fill('ADAS',f=>f.number?0:f.opts[0]);for(const [r,n] of [1,2,2].entries())for(let i=0;i<n;i++)a['q1.'+r+'.'+i]='未回忆';
a['q7.0.0']='回答错误';a['q7.0.1']='回答错误';a['remind.0']=4;
let r=summary('ADAS',a);assert.deepEqual(r.q1,{numerator:5,denominator:3});assert.deepEqual(r.q7,{numerator:1,denominator:3});assert.equal(r.q8,3);assert.equal(r.complete,true);assert.equal(r.score,null);
delete a['q7.2.23'];r=summary('ADAS',a);assert.equal(r.complete,false);assert.equal(r.q7,null);assert.equal(r.q8,null);
});
test('全部90个页图都能定位；资产只含指定图版；源和裁切内容符合清单摘要',()=>{
const pages=require('./sources/pages.json'),assets=require('./sources/assets.json'),white=require('./assets/stimuli.json');
assert.deepEqual(pages.map(r=>r.pages.length),[33,31,1,12,8,5]);
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
for(const r of pages){if(!skipPdfCheck){const original=originalPath(r.original);assert.ok(original,`缺少原件 PDF: ${r.original}`);assert.equal(hash(original),r.sha256);}for(const p of r.pages)assert.ok(fs.statSync(path.join(__dirname,'sources',p.preview)).size>100);}
assert.deepEqual(white,assets.map(c=>c.url));for(const c of assets){assert.match(c.url,/^assets\/s\d\d\.png$/);assert.equal(hash(path.join(__dirname,c.url)),c.sha256)}
if(skipPdfCheck)console.log('已按 SKIP_PDF_CHECK=1 跳过本地原件 PDF 核对，临床规则测试全部通过');
});
test('MoCA-B 流畅性、视知觉、注意与延迟回忆各阈值分段精确',()=>{
const base=()=>fill('MoCA-B',f=>f.text?'原话':f.number?({fluency:13,pay:3}[f.id]??0):f.id.startsWith('delay.')?'自由找回':f.id.startsWith('ori.')?'正确':f.opts.at(-1));
for(const [val,pts] of [[0,0],[7,0],[8,1],[12,1],[13,2],[20,2]]){const a=base();a.fluency=val;assert.equal(summary('MoCA-B',a).parts[1],pts);}
for(const [hits,pts] of [[0,0],[3,0],[4,1],[5,1],[6,2],[8,2],[9,3],[10,3]]){const a=base();for(let i=0;i<10;i++)a['visual.'+i]=i<hits?'命中':'未命中';assert.equal(summary('MoCA-B',a).parts[6],pts);}
for(const [err,pts] of [[0,1],[1,1],[2,0]]){const a=base();a['att.white']=err;assert.equal(summary('MoCA-B',a).parts[8],pts);}
for(const [err,pts] of [[0,2],[2,2],[3,1],[4,0]]){const a=base();a['att.black']=err;assert.equal(summary('MoCA-B',a).parts[9],pts);}
const cueCase=base();cueCase['delay.0']='分类提示后找回';cueCase['delay.1']='多选提示后找回';cueCase['delay.2']='未找回';
assert.equal(summary('MoCA-B',cueCase).parts[5],2);assert.equal(summary('MoCA-B',cueCase).score,27);
});
test('CDR 规则 3.1–3.5 与 4.1–4.4 覆盖及冲突保守退回',()=>{
const cdr=vals=>summary('CDR',Object.fromEntries(vals.map((v,i)=>['cdr.'+i,v])));
assert.equal(cdr([1,1,1,1,0.5,2]).global,1); // 3.1
assert.equal(cdr([1,1,0.5,0.5,2,2]).global,1); // 3.2
const split33=cdr([1,0.5,0.5,0.5,2,2]); // 3.3(1) 与 4.1(0.5) 并存，保守待裁决
assert.equal(split33.global,null);
assert.deepEqual(split33.matches,[{rule:'3.3',value:1},{rule:'4.1',value:0.5}]);
const m05=cdr([0.5,0,0,0,0.5,0.5]); // 3.4(0.5) 与 4.1(0) 并存，保守待裁决
assert.equal(m05.global,null);
assert.ok(m05.matches.some(x=>x.rule==='3.4'&&x.value===0.5));
assert.equal(cdr([0,0,0,0,0,0.5]).global,0); // 3.1 + 3.5 同指 0
assert.equal(cdr([0.5,1,1,1,1,0.5]).global,1); // 4.1 + 4.2 同指 1
assert.equal(cdr([0,0,0,0.5,0.5,0.5]).global,0.5); // 4.1 + 4.3 同指 0.5
const m1zero=cdr([1,0,0,0,0.5,0.5]); // 4.1(0) 与 4.4(0.5) 并存
assert.equal(m1zero.global,null);
assert.ok(m1zero.matches.some(x=>x.rule==='4.4'&&x.value===0.5));
assert.equal(cdr([2,0,0,0,1,3]).global,null); // 多规则冲突
assert.equal(cdr([1,2,2,2,2,0.5]).global,2); // 4.1 唯一多数
});
test('ADAS Q7 干扰词错误单列且 Q8 提醒阶梯严格对应 0–5',()=>{
const base=()=>fill('ADAS',f=>f.number?0:f.opts[0]);
const a=base();
a['q7.0.0']='回答错误'; // 寂静 (目标)
a['q7.0.1']='回答错误'; // 肘 (干扰)
a['q7.1.0']='回答错误'; // 气泡 (干扰)
const r=summary('ADAS',a);
assert.deepEqual(r.q7counts,[1,0,0]);
assert.deepEqual(r.q7DistractorCounts,[1,1,0]);
assert.deepEqual(r.q7,{numerator:1,denominator:3});
for(const [rem,expected] of [[0,0],[1,1],[2,2],[3,3],[4,3],[5,4],[6,4],[7,5],[12,5]]){
 const t=base();t['remind.0']=rem;assert.equal(summary('ADAS',t).q8,expected);
}
});
test('SCD 知情者条件门控与拒答/无知情者分流',()=>{
const informantStage=stages.SCD.find(s=>s.title==='知情者访谈');
const fam0=informantStage.fields.find(f=>f.id==='family0');
const fam0a=informantStage.fields.find(f=>f.id==='family0.a');
for(const hidden of ['无知情者','受访者不希望知情者提供信息']){
 assert.equal(fam0.when({informant:hidden}),false);
 assert.equal(fam0a.when({informant:hidden,family0:'是'}),false);
}
assert.equal(fam0.when({informant:'配偶'}),true);
assert.equal(fam0a.when({informant:'配偶',family0:'否'}),false);
assert.equal(fam0a.when({informant:'配偶',family0:'是'}),true);
});
test('未知量表名称回退为安全未完成结构',()=>{
const r=summary('UNKNOWN-SCALE',{});
assert.equal(r.complete,false);assert.equal(r.score,null);assert.match(r.detail,/未知量表/);
});

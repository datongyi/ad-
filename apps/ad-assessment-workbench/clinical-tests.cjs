'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {summary,stages}=require('./clinical.js');
const skipPdfCheck=process.env.SKIP_PDF_CHECK==='1';
const fields=kind=>stages[kind].flatMap(s=>s.fields);
const fill=(kind,fn)=>Object.fromEntries(fields(kind).map(f=>[f.id,fn(f)]));
const repoRoot=path.resolve(__dirname,'../..');
const originalPath=original=>[path.join(repoRoot,original),path.join(__dirname,'../AD量表',original)].find(fs.existsSync);
test('四类空草稿均无分；未问不等于零',()=>{for(const kind of Object.keys(stages)){assert.equal(summary(kind,{}).score,null);assert.equal(summary(kind,{}).complete,false)}});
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
test('CDR 两条命中异值，SB 仍可算，不能用排序遮掉冲突',()=>{
const a=Object.fromEntries([0,0,0,0,1,1].map((v,i)=>['cdr.'+i,v]));
const r=summary('CDR',a);assert.equal(r.global,null);assert.equal(r.score,2);assert.deepEqual(r.matches,[{rule:'3.1',value:0},{rule:'4.3',value:.5}]);assert.equal(r.complete,false);
for(const f of fields('CDR'))if(f.text)a[f.id]='模拟观察';assert.equal(summary('CDR',a).complete,true);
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

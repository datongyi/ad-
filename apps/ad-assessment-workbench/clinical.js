/* Course version 2026.11.24. Sources are the six local PDFs, physical page numbers. */
(function(global){
'use strict';
const words=s=>s.split(' '),range=n=>Array.from({length:n},(_,i)=>i),choices=(...x)=>x;
const yes=['是','否'],binary=['未命中','命中'], recall=words('桃花 萝卜 沙发 蓝色 筷子');
const scd=['你认为自己有记忆问题吗？','你回忆 3–5 天前的对话有困难吗？','你觉得自己近两年有记忆问题吗？','下列问题经常发生吗：忘记对个人来说重要的日期（如生日等）','下列问题经常发生吗：忘记常用号码','总的来说，你是否认为自己对要做的事或要说的话容易忘记？','下列问题经常发生吗：到了商店忘记要买什么','你认为自己的记忆力比 5 年前要差吗？','你认为自己越来越记不住东西放哪儿了吗？'];
const domains=words('记忆力 定向力 判断与解决问题 社会事务 家务与业余爱好 个人自理能力');
const anchors=[
['无缺损或偶尔轻微健忘','经常轻微健忘，可部分回忆','近事遗忘突出，妨碍日常','仅能记住以前熟悉的事','仅存片段记忆'],
['完全正确定向','仅时间关联轻微困难','时间关联中度困难，部分场合地理定向障碍','时间严重困难，常有地点失定向','仅对本人有定向力'],
['日常、财务判断良好','解决问题或辨别异同轻微缺损','中度困难，通常维持社交判断','严重损害，社会判断通常受损','不能做判断或解决问题'],
['可独立处理工作、购物等','相关活动仅轻微损害','不能独立，可做部分活动','不能独立外出，可被带出参加活动','不能独立外出，不能被带出参加活动'],
['家务、爱好、智力兴趣保持','家务、爱好、兴趣轻微损害','放弃难度大的家务和复杂爱好','只能做简单家务，兴趣明显受限','丧失有意义的家庭活动'],
['完全自理','完全自理（与 0 档同一原文）','需要督促或提醒','穿衣、卫生、个人事务需帮助','严重依赖，经常大小便失禁']];
const q1=['家庭 硬币 铁路 儿童 军队 旗子 皮肤 图书馆 麦子 海洋','皮肤 儿童 家庭 军队 硬币 铁路 麦子 旗子 图书馆 海洋','铁路 儿童 硬币 旗子 皮肤 图书馆 海洋 麦子 家庭 军队'].map(words);
const q7=['寂静 肘 女儿 粉末 运河 前额 老虎 黎明 龙 卧室 姐姐 乞丐 回声 侄子 义务 村庄 角落 橄榄树 音乐 勇气 容器 丝带 物体 项链','气泡 角落 珠宝 淋浴器 村庄 前额 寂静 老虎 会议 容器 汽车 洋葱 乞丐 警报 回声 勇气 女儿 物体 器官 饮料 水盆 夹克 黎明 市长','猴子 寂静 岛屿 季节 黎明 针 回声 牛 角落 王国 老虎 物体 乞丐 喷泉 村庄 人民 猎人 前额 投手 容器 女儿 勇气 贝壳 百合'].map(words);
const targets=new Set(words('寂静 女儿 前额 老虎 黎明 乞丐 回声 村庄 角落 勇气 容器 物体'));
const clinicalVersion='course-2026.11.24';
const F=(id,label,opts,more={})=>({id,label,opts,...more});
const nums=(id,label,max)=>F(id,label,null,{number:true,max});
const note=(id,label)=>F(id,label,null,{text:true});
const mapFields=(prefix,labels,opts)=>labels.map((x,i)=>F(prefix+i,x,opts));
const step=(title,source,help,fields,asset)=>({title,source,help,fields,asset});
const stages={};
stages.SCD=scd.map((q,i)=>step('自评 '+(i+1)+' / 9','F1 p7 · D'+(i+1),'请由受试者本人回答。',[
 F('s'+i,q,[3,4,6].includes(i)?words('经常 偶尔 从未'):yes)]));
const sxTopics=words('记性变差 找词困难 做计划困难 不专心时更易犯错 其他认知问题');
const fPeriods=['近 6 个月内','6 个月–2 年','2–5 年','超过 5 年','不清楚'];
stages.SCD.push(step('首次主诉','F1 p8 · E','请受访者即刻回答。',mapFields('initial',words('记忆力 语言/找词 组织/计划 注意力/专心 其他认知功能'),yes)));
for(const [i,v] of sxTopics.entries()){
 const k='inter'+i;const gate={when:a=>a[k]==='是',parent:k};
 stages.SCD.push(step('受访者访谈 · '+v,'F1 p8–9 · E'+(i+1),'只有主问题回答“是”才追问 A–E；更改主问题后保留此前记录。',[
 F(k,v+'？',yes),F(k+'.a','A · 是否担心？',yes,gate),F(k+'.b','B · 什么时候变差？',fPeriods,gate),F(k+'.c','C · 是否比同龄人差？',yes,gate),F(k+'.d','D · 之前是否咨询医生？',yes,gate),{...note(k+'.e','E · 首次咨询在几个月前（不适用填 NA）'),...gate}]));
}
stages.SCD.push(step('知情者访谈','F1 p9–10 · E','请根据您观察到的情况回答；无知情者和拒绝提供信息分别记录。',[
 F('informant','本次信息提供者',words('配偶 孩子 兄弟姐妹 朋友 其他 无知情者 受访者不希望知情者提供信息')),
 ...[...sxTopics,'行为或性格变化'].flatMap((v,i)=>{
 const gate=a=>words('配偶 孩子 兄弟姐妹 朋友 其他').includes(a.informant),k='family'+i;
 return [F(k,v+'？',yes,{when:gate,parent:'informant'}),F(k+'.a','变化何时开始？',fPeriods,{when:a=>gate(a)&&a[k]==='是',parent:k})];})]));
stages.SCD.push(step('附加信息','F1 p10 · E','由评估者记录。',[F('extra0','其他已知病因',yes),F('extra1','认知表现明显波动',yes),F('extra2','认知主诉出现形式',words('突然的 不知道 慢性的')),F('extra3','认知损害进展特点',words('迅速 不知道 缓慢 阶梯式'))]));
stages['MoCA-B']=[
 step('执行功能','F1 p30 · F4 p10','数字和点数交替递增，从数字 1 连到六点方框；任一错误记 0。',[F('exec','施测者观察',['未完全按顺序','完全按顺序'])],'s01'),
 ...[0,1].map(r=>step('即刻回忆 · 第 '+(r+1)+' 试','F1 p30 · F4 p10','每秒一词，听完后自由回忆。两次均须记录，均不计分。',mapFields('imm'+r+'.',recall,binary))),
 step('词语流畅性','F1 p30 · F4 p10','请在 1 分钟内尽可能多地说出水果名。记录原话，医护确认有效个数。',[note('fluency.note','水果原话（可分四个 15 秒区间）'),nums('fluency','有效水果个数')]),
 step('定向','F1 p30 · F4 p10','记录六项判断；纸面时间栏为 ±2 小时，SOP 时间误差措辞有歧义，无法判断时请选择待核对。',mapFields('ori.',words('时间 星期 月份 年份 地点 城市'),['不正确','正确','待核对'])),
 step('计算','F1 p30 · F4 p10–11','用 1、5、10 元给 13 元，不找零；记录三种付款方式。',[note('pay.note','受试者原答'),nums('pay','正确付款方式数',3)]),
 step('抽象','F1 p30 · F4 p11','先做水果类别练习，再问三组类别。',mapFields('abstract.',words('火车和轮船 锣鼓和笛子 北方和南方'),binary)),
 step('延迟回忆','F1 p30 · F4 p11','先自由回忆，再分类提示、多选提示。只有未经提示找回的词计分。',mapFields('delay.',recall,['自由找回','分类提示后找回','多选提示后找回','未找回'])),
 step('视知觉','F1 p30 · F3 p1 · F4 p11','展示叠图，限时 60 秒。不要告知物品总数。',mapFields('visual.',words('剪刀 T恤 香蕉 台灯 蜡烛 手表 杯子 叶子 钥匙 勺子'),binary),'s02'),
 step('命名','F1 p30 · F3 p1 · F4 p11–12','自左向右、自上而下；屏幕仅展示动物图。',mapFields('name.',words('斑马 孔雀 老虎 蝴蝶'),binary),'s03'),
 step('注意 · 白底','F3 p1 · F4 p12','按顺序读圆形里的数字；由医护核对并记录错误数。',[nums('att.white','错误个数')],'s04'),
 step('注意 · 黑底','F3 p1 · F4 p12','按顺序读圆形和正方形里的数字；采用 F3 图版，纸面键差异由医护复核。',[nums('att.black','错误个数')],'s05')];
stages.CDR=[
 step('知情者证据','F5 p1–4','先向知情者询问近期事件与功能表现，不向受试者泄露其叙述。',[note('cdr.family','知情者提供的近期事件与功能事实')]),
 step('受试者证据','F5 p4–6','请受试者回忆近期事件，并独立记录；不预填知情者答案。',[note('cdr.self','受试者的独立叙述')]),
 ...domains.map((d,i)=>step('域 '+(i+1)+' · '+d,'F5 p8','只评估由认知减退引起的功能变化；下面是对照原页的简写锚点。',[
 note('cdr.basis'+i,'评分依据 / 引用的证据'),F('cdr.'+i,'医护确认域分',[0,.5,1,2,3],{captions:anchors[i]})]))];
stages.ADAS=[...q1.map((row,r)=>step('Q1 单词回忆 · 第 '+(r+1)+' 试','F6 p1','按原次序出示单词，记录每词是否回忆。三轮未回忆数的均值保留为分数。',mapFields('q1.'+r+'.',row,['能回忆','未回忆']))),
 ...q7.map((row,r)=>step('Q7 单词辨认 · 第 '+(r+1)+' 试','F6 p4–5','原页的“是 / 否”记录回答正确与否。目标词错误进入 Q7，干扰词错误单列。提醒次数从本试记录，包含零次。',[
 ...mapFields('q7.'+r+'.',row.map(x=>x+' · '+(targets.has(x)?'目标':'干扰')),['回答正确','回答错误']),nums('remind.'+r,'本轮忘记指令 / 提醒次数')]))];
const visible=(f,a)=>!f.when||f.when(a);
// Keep the event objects intact. Only answered values participate in branching and scoring.
function answerParts(raw){
 if(raw&&typeof raw==='object'&&!Array.isArray(raw)){
  return {state:raw.answer_state,value:raw.answer_state==='answered'?raw.value:null};
 }
 return {state:'answered',value:raw};
}
function valuesOf(raw){
 return Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,k.startsWith('__')?v:answerParts(v).value]));
}
const missingLabels={refused:'拒答',informant_refused:'知情者拒答',interrupted:'中断',not_checked:'待核对',
 unknown:'未知',blank:'未作答',not_tested:'未施测',not_obtained:'未获取',not_applicable:'不适用',
 na:'不适用',skipped:'跳过',unable:'无法完成',no_informant:'无知情者'};
const evidenceWords=new Map([...Object.entries(missingLabels),...Object.values(missingLabels).map(v=>[v,v]),
 ['未问','未问'],['not_asked','未问'],['skipped_by_rule','规则跳过'],['规则跳过','规则跳过'],['依规则跳过','依规则跳过'],
 ['unanswered','未作答'],['unable_to_complete','不能完成'],
 ['不能完成','不能完成'],['受访者不希望知情者提供信息','知情者拒答']]);
function evidenceLabel(f,v){
 return f.text&&f.id.startsWith('cdr.')&&typeof v==='string'?evidenceWords.get(v.trim().toLowerCase()):'';
}
function missingLabel(f,raw){
 const {state,value}=answerParts(raw);
 if(state==='answered')return evidenceLabel(f,value)||'';
 return missingLabels[state]||'待核对';
}
function optionalField(kind,f,a){
 return (kind==='MoCA-B'&&f.text)||(kind==='SCD'&&!/^s\d$/.test(f.id)
   &&!Object.keys(a).some(k=>/^(initial|inter|family|extra|informant)/.test(k)))||Boolean(f.v1&&!f.core);
}
const catalogMeta={}, extraKinds=[], extendedCatalog={};
const V1_MISSING_BTNS=[['not_checked','未查'],['refused','拒答'],['na','不适用'],['unable','不能完成'],['interrupted','中断']];
function validV1(spec,v){
 if(v===undefined||v===null)return false;
 const kind=spec.value_type;
 const opts=(spec.options||[]).filter(o=>o[2]===null).map(o=>o[0]);
 if(kind==='choice')return typeof v==='string'&&opts.includes(v);
 if(kind==='number'||kind==='duration'){
  if(typeof v!=='number'||!Number.isFinite(v))return false;
  if(kind==='duration'&&(!Number.isInteger(v)||v<0||v>4294967295))return false;
  if(spec.minimum!==''&&v<Number(spec.minimum))return false;
  if(spec.maximum!==''&&v>Number(spec.maximum))return false;
  if(spec.decimals!==''&&spec.decimals!==undefined){
   const dec=Number(spec.decimals),scaled=v*(10**dec);
   if(Math.abs(scaled-Math.round(scaled))>1e-7)return false;
  }
  if(spec.levels&&spec.levels.length)return spec.levels.some(([lv])=>Math.abs(Number(lv)-v)<1e-9);
  return true;
 }
 if(kind==='choices'){
  if(!Array.isArray(v)||(!v.length&&!spec.allow_empty))return false;
  if(!v.every(x=>typeof x==='string'&&x.trim()))return false;
  if(v.length>1&&(spec.exclusive||[]).some(ex=>v.includes(ex)))return false;
  const ordered=opts.filter(c=>v.includes(c));
  return ordered.length===v.length&&ordered.every((c,i)=>c===v[i]);
 }
 if(kind==='texts')return Array.isArray(v)&&(v.length>0||spec.allow_empty)&&v.every(x=>typeof x==='string'&&x.trim());
 if(typeof v!=='string'||!v.trim())return false;
 if(kind==='date'){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
  const [y,m,d]=v.split('-').map(Number);const dt=new Date(Date.UTC(y,m-1,d));
  return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d;
 }
 if(kind==='time')return /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?$/.test(v);
 return kind==='text';
}
function groupV1Steps(def){
 const buckets=new Map();
 for(const f of def.fields){
  const pg=f.source_page||def.title||def.scale_code;
  if(!buckets.has(pg))buckets.set(pg,[]);
  buckets.get(pg).push({id:f.field_code,label:f.label,v1:f,core:!!f.core,text:f.value_type==='text'||f.value_type==='texts',number:f.value_type==='number'||f.value_type==='duration'});
 }
 const out=[];
 for(const [pg,list] of buckets.entries()){
  for(let i=0;i<list.length;i+=12){
   const chunk=list.slice(i,i+12),part=list.length>12?'（'+Math.floor(i/12+1)+'/'+Math.ceil(list.length/12)+'）':'';
   out.push(step(pg+part,pg,'v1.0.0 标准量表字段；按原卷逐项录入，原始作答直接投影至统一结果库。',chunk));
  }
 }
 return out;
}
function registerCatalog(catalog){
 if(!catalog||!catalog.scales)return;
 const coreSheets=new Set(['scd_q9','structured_interview','mocab','cdr','adas_cog']);
 extraKinds.length=0;
 for(const code of (catalog.order||Object.keys(catalog.scales))){
  const def=catalog.scales[code];
  if(!def)continue;
  if(coreSheets.has(code)){
   if(code==='cdr'){
    const covered=new Set(['memory_level','orientation_level','judgment_level','community_level','home_level','care_level','cdr_sb']);
    extendedCatalog.CDR=groupV1Steps({...def,fields:def.fields.filter(f=>!covered.has(f.field_code))});
   }else if(code==='adas_cog'){
    extendedCatalog.ADAS=groupV1Steps({...def,fields:def.fields.filter(f=>!/^q[17]_r[1-3]\[/.test(f.field_code)&&!/^q[17]_r[1-3]_(?:missed|target_errors)$/.test(f.field_code)&&!['q1_score','q7_score','q8_score','total_score'].includes(f.field_code))});
   }
   continue;
  }
  catalogMeta[code]={code,title:def.title||code,totalFields:def.fields.length,coreFields:def.fields.filter(f=>f.core).map(f=>f.field_code)};
  stages[code]=groupV1Steps(def);
  extraKinds.push(code);
 }
}
function kindTitle(kind){return catalogMeta[kind]?kind+' · '+catalogMeta[kind].title:kind;}
function answerCounts(kind,raw){
 const values=valuesOf(raw),counts={unanswered:0,refused:0,interrupted:0,unchecked:0,unknown:0,otherMissing:0};
 for(const f of (stages[kind]||[]).flatMap(s=>s.fields)){
  if(!visible(f,values))continue;
  const {state,value:original}=answerParts(raw[f.id]);
  const value=evidenceLabel(f,original)||original;
  if(['refused','informant_refused'].includes(state)||['受访者不希望知情者提供信息','知情者拒答','拒答','refused'].includes(value))counts.refused++;
  else if(state==='interrupted'||['中断','interrupted'].includes(value))counts.interrupted++;
  else if(state==='not_checked'||value==='待核对')counts.unchecked++;
  else if(state==='unknown'||value==='未知')counts.unknown++;
  else if((state!=='answered'&&state!=='blank')||evidenceLabel(f,original))counts.otherMissing++;
  else if(!valid(f,value)&&!optionalField(kind,f,values))counts.unanswered++;
 }
 return counts;
}
function valid(f,v){
 if(f.v1)return validV1(f.v1,v);
 if(v===undefined||v===null||v==='')return false;
 if(f.opts)return f.opts.includes(v);
 if(/^inter[0-4]\.e$/.test(f.id))return typeof v==='string'&&/^(?:[0-9]+|NA)$/.test(v)&&v.length<=4300;
 if(f.number)return Number.isSafeInteger(v)&&v>=0&&(f.max===undefined||v<=f.max);
 return typeof v==='string'&&v.trim().length>0&&!evidenceLabel(f,v);
}
const answered=(f,a)=>valid(f,a[f.id]);
const at=(a,p,n,v)=>range(n).filter(i=>a[p+i]===v).length;
function scdScore(a){
 const complete=stages.SCD.slice(0,9).every(s=>answered(s.fields[0],a));
 const unclear=Object.values(Object.fromEntries(range(9).map(i=>[i,a['s'+i]]))).includes('从未');
 const score=complete&&!unclear?range(9).reduce((t,i)=>t+({'是':1,'否':0,'经常':1,'偶尔':.5}[a['s'+i]]),0):null;
 return {complete,score,detail:!complete?'SCD-Q9 尚未答齐；访谈另存':unclear?'SCD-Q9 已答齐；题面“从未”与脚注“否”不一致，待核对':'SCD-Q9 参考总分 '+score+' / 9；访谈另存'};
}
function mocaScore(a){
 const done=stages['MoCA-B'].every(s=>s.fields.filter(f=>!f.text).every(f=>answered(f,a)));
 if(!done)return {complete:false,score:null,detail:'MoCA-B 未齐：两轮即刻回忆及九类任务均须记录'};
 if(at(a,'ori.',6,'待核对'))return {complete:true,score:null,detail:'定向判读待核对，暂缓原始总分'};
 const v=at(a,'visual.',10,'命中');
 const parts=[+(a.exec==='完全按顺序'),a.fluency>=13?2:a.fluency>=8?1:0,at(a,'ori.',6,'正确'),a.pay,at(a,'abstract.',3,'命中'),at(a,'delay.',5,'自由找回'),v>=9?3:v>=6?2:v>=4?1:0,at(a,'name.',4,'命中'),+(a['att.white']<=1),a['att.black']<=2?2:a['att.black']===3?1:0];
 const score=parts.reduce((s,v)=>s+v,0);
 return {complete:true,score,parts,detail:'MoCA-B 原始总分 '+score+' / 30；不作教育加分'};
}
function cdrScore(a){
 const vals=range(6).map(i=>a['cdr.'+i]);
 if(vals.some(v=>![0,.5,1,2,3].includes(v)))return {complete:false,score:null,detail:'待录齐六个域分'};
 const [m,...d]=vals, n=x=>d.filter(v=>v===x).length,lt=d.filter(v=>v<m),gt=d.filter(v=>v>m),matches=[];
 const add=(c,rule,value)=>{if(c)matches.push({rule,value})};
 add(n(m)>=3,'3.1',m);add([1,2].includes(n(m))&&lt.length<=2&&gt.length<=2,'3.2',m);
 add((lt.length===3&&gt.length===2)||(gt.length===3&&lt.length===2),'3.3',m);
 add(m===.5&&n(0)>=3,'3.4',.5);add(m===0&&d.filter(v=>v>=.5).length===1,'3.5',0);
 const side=gt.length>=3?gt:lt.length>=3?lt:[];
 const consensus=[...new Set(side)].filter(v=>n(v)>=3);
 if(side.length){if(consensus.length===1)add(true,'4.1',consensus[0]);else add(true,'4.1（多数值未唯一确定）',null);}
 add(m===.5&&d.filter(v=>v>=1).length>=3,'4.2',1);add(m===0&&d.filter(v=>v>=.5).length>=2,'4.3',.5);
 add(m>=1&&n(0)>=3,'4.4',.5);
 const candidates=[...new Set(matches.map(x=>x.value))];const unique=candidates.length===1&&candidates[0]!==null?candidates[0]:null;
 const global=unique!==null&&!(m===.5&&![.5,1].includes(unique))&&!(m>=1&&unique===0)?unique:null;
 const score=vals.reduce((s,x)=>s+x,0);
 const complete=stages.CDR.every(s=>s.fields.every(f=>answered(f,a)));
 return {complete,score,matches,global,detail:'CDR-SB '+score+' / 18；Global '+(global===null?'待裁决':'课程规则候选 '+global)+(matches.length?'（'+matches.map(x=>x.rule+'→'+(x.value??'待定')).join('、')+'）':'：就近联合需复核')+(complete?'':'；访谈或域评分依据待录')};
}
function adasScore(a){
 const counts=(rows,prefix,error,filterFn)=>rows.map((row,r)=>row.every((_,i)=>stages.ADAS[(prefix==='q1'?0:3)+r].fields[i].opts.includes(a[prefix+'.'+r+'.'+i]))?row.reduce((n,x,i)=>n+Number((!filterFn||filterFn(x))&&a[prefix+'.'+r+'.'+i]===error),0):null);
 const q1counts=counts(q1,'q1','未回忆',null),q7counts=counts(q7,'q7','回答错误',x=>targets.has(x)),q7DistractorCounts=counts(q7,'q7','回答错误',x=>!targets.has(x));
 const fraction=arr=>arr.includes(null)?null:{numerator:arr.reduce((s,n)=>s+n,0),denominator:3};
 const f1=fraction(q1counts),f7=fraction(q7counts);
 const reminders=range(3).map(i=>a['remind.'+i]);const n=reminders.every(x=>Number.isSafeInteger(x)&&x>=0)&&f7?reminders.reduce((x,y)=>x+y,0):null;
 const q8=n===null?null:n<3?n:n<=4?3:n<=6?4:5;
 const fmt=f=>f?f.numerator+'/3':'未齐';
 return {complete:!!(f1&&f7&&q8!==null),score:null,q1:f1,q7:f7,q8,q1counts,q7counts,q7DistractorCounts,reminders:n,detail:'片段 Q1 '+fmt(f1)+'，Q7 '+fmt(f7)+'，Q8 '+(q8??'未齐')+'；不输出整表总分'};
}
function catalogScore(kind,raw){
 const meta=catalogMeta[kind];
 if(!meta)return {complete:false,score:null,detail:'未知量表'};
 const values=valuesOf(raw);
 const list=(stages[kind]||[]).flatMap(s=>s.fields);
 let recorded=0, coreRecorded=0;
 for(const f of list){
  const entry=raw[f.id];
  if(entry===undefined)continue;
  const {state,value}=answerParts(entry);
  const ok=state==='answered'?validV1(f.v1,value):state!=='interrupted';
  if(ok){recorded++;if(f.core)coreRecorded++;}
 }
 const complete=coreRecorded>0;
 return {complete,score:null,recorded,coreRecorded,totalFields:meta.totalFields,title:meta.title,
  detail:meta.title+' · 已录 '+recorded+' / '+meta.totalFields+' 项（核心项已录 '+coreRecorded+' 项）；原始作答已对接 v1.0.0 统一结果库，未签核自动总分暂缓'};
}
function summary(kind,a={}){
 const core={SCD:scdScore,'MoCA-B':mocaScore,CDR:cdrScore,ADAS:adasScore}[kind];
 if(core)return core(valuesOf(a));
 if(catalogMeta[kind])return catalogScore(kind,a);
 return {complete:false,score:null,detail:'未知量表'};
}
const active=new Map(), mounted=new WeakMap(), drafts=new Map();
let draftScope='';
function printable(kind,raw){
 const a=valuesOf(raw);
 const result=summary(kind,raw),missing=[],checks=[],observations=[],sourceRefs=[];
 for(const stage of (stages[kind]||[])){
  for(const f of stage.fields){
   if(!visible(f,a))continue;
   const label=stage.title+' · '+f.label,v=a[f.id];
   if(!answered(f,a)){
    const reason=missingLabel(f,raw[f.id]);
    if(reason)checks.push(label+' · '+reason);
    else if(!optionalField(kind,f,a))missing.push(label);
    continue;
   }
   if(['待核对','从未','受访者不希望知情者提供信息','拒答','中断'].includes(v))checks.push(label+' · '+v);
   if(!f.text||kind==='SCD'||f.v1)observations.push({label,value:Array.isArray(v)?v.join('、'):v});
   sourceRefs.push(stage.source);
  }
 }
 const bars=[];
 if(kind==='MoCA-B'&&result.parts){
  const names=words('执行功能 词语流畅性 定向 计算 抽象 延迟回忆 视知觉 命名 注意白底 注意黑底');
  const maxima=[1,2,6,3,3,5,3,4,1,2];
  result.parts.forEach((value,i)=>bars.push({label:names[i],value,max:maxima[i]}));
 }
 if(kind==='CDR')domains.forEach((label,i)=>{
  const value=a['cdr.'+i];
  if(Number.isFinite(value))bars.push({label,value,max:3});
 });
 return {summary:result.detail,bars,observations,sourceRefs,missing,checks};
}
function el(tag,txt,parent){const n=document.createElement(tag);if(txt!==null&&txt!==undefined)n.textContent=txt;if(parent)parent.append(n);return n;}
function btn(label,fn,parent){let b=el('button',label,parent);b.type='button';b.onclick=fn;b.style.minHeight='48px';return b;}
function render(root,ctx){
 const {kind,id,site,generation}=ctx.assessment,raw=ctx.answers||{},a=valuesOf(raw),all=stages[kind];
 if(!all){root.textContent='未知量表版本';return;}
 const token={};mounted.set(root,token);
 const scopeKey=JSON.stringify([ctx.site??site,id,generation??null]);
 if(draftScope&&draftScope!==scopeKey)drafts.clear();
 draftScope=scopeKey;
 if(ctx.readOnly)drafts.clear();
 const cacheKey=JSON.stringify([ctx.site??site,id,kind,generation]);
 let index=active.get(cacheKey);
 if(!Number.isInteger(index)||index<0||index>=all.length){
  index=all.findIndex(s=>s.fields.some(f=>visible(f,a)&&!answered(f,a)));
  if(index<0)index=0;
  active.delete(cacheKey);
 }
 const go=i=>{active.set(cacheKey,i);render(root,ctx)};
 root.replaceChildren();
 const nav=el('div',null,root);nav.className='clinical-nav';
 const lab=el('label','评估步骤　',nav);let sel=el('select',null,lab);
 all.forEach((s,i)=>{let o=el('option',(i+1)+' · '+s.title,sel);o.value=i;o.selected=i===index;});
 sel.onchange=()=>go(Number(sel.value));
 const s=all[index];const section=el('section',null,root);section.className='clinical-step';
 el('p',s.source+'　·　课程版 '+clinicalVersion,section).className='eyebrow';
 el('h3',s.title,section);el('p',s.help,section);
 if(s.asset)btn('在受试屏展示本题图版',()=>ctx.stimulus('assets/'+s.asset+'.png'),section);
 const status=el('p','',section);status.setAttribute('aria-live','polite');
 let busy=false,restoredDraft=false;
 async function save(k,v,advance,dKey){
 if(ctx.readOnly||busy||mounted.get(root)!==token)return;busy=true;
 try{await ctx.save(k,v);raw[k]=v;if(dKey)drafts.delete(dKey);if(mounted.get(root)===token&&root.isConnected){go(advance&&index<all.length-1?index+1:index);}}
 catch(e){status.textContent='本次未保存：'+(e.message||e);}
 finally{busy=false;}
 }
 const fields=s.fields.filter(f=>visible(f,a));
 const multi=fields.length>1;
 let focused=0;
 if(multi){let missing=fields.findIndex(f=>!answered(f,a));focused=missing<0?0:missing;}
 function renderV1Control(set,f,saveFn,statusEl,allowAdvance){
  const spec=f.v1,vt=spec.value_type,curRaw=raw[f.id],{state:curState,value:curVal}=answerParts(curRaw);
  const metaNote=[spec.source_no?'原题 '+spec.source_no:'',spec.core?'核心项':'',spec.unit?'单位：'+spec.unit:''].filter(Boolean).join(' · ');
  if(metaNote)el('small',metaNote,set).className='muted';
  if(vt==='choice'){
   (spec.options||[]).forEach(([code,text,missState])=>{
    const isSel=missState?curState===missState&&curRaw?.option_code===code:curState==='answered'&&curVal===code;
    const label=(isSel?'✓ ':'')+code+' · '+text+(missState?'（缺失项）':'');
    const b=btn(label,()=>saveFn(f.id,missState?{answer_state:missState,value:null,option_code:code}:code,allowAdvance),set);
    b.setAttribute('aria-pressed',String(isSel));b.style.margin='3px';
   });
  }else if(vt==='choices'){
   const selected=new Set(Array.isArray(curVal)?curVal:[]);
   const exclusive=new Set(spec.exclusive||[]);
   const boxes=[];
   (spec.options||[]).filter(o=>o[2]===null).forEach(([code,text])=>{
    const lb=el('label',null,set);lb.style.cssText='display:inline-flex;align-items:center;gap:6px;margin:4px 10px 4px 0';
    const cb=el('input',null,lb);cb.type='checkbox';cb.value=code;cb.checked=selected.has(code);
    cb.onchange=()=>{if(cb.checked){if(exclusive.has(code))boxes.forEach(x=>{if(x!==cb)x.checked=false;});else boxes.forEach(x=>{if(exclusive.has(x.value))x.checked=false;});}};
    lb.append(document.createTextNode(code+' · '+text));boxes.push(cb);
   });
   btn('保存多选项',()=>{const vals=boxes.filter(x=>x.checked).map(x=>x.value);if(!validV1(spec,vals)){statusEl.textContent='请至少选择一项有效选项（注意互斥项）。';return;}saveFn(f.id,vals,false);},set);
  }else if((vt==='number'||vt==='duration')&&spec.levels&&spec.levels.length){
   spec.levels.forEach(([lv,text])=>{
    const num=Number(lv),isSel=curState==='answered'&&curVal===num;
    const b=btn((isSel?'✓ ':'')+lv+(text?' · '+text:''),()=>saveFn(f.id,num,allowAdvance),set);
    b.setAttribute('aria-pressed',String(isSel));b.style.margin='3px';
   });
  }else{
   const savedValue=curVal===undefined||curVal===null?'':Array.isArray(curVal)?curVal.join('\n'):String(curVal);
   const dKey=JSON.stringify([ctx.site??site,id,generation??null,f.id]);
   if(ctx.readOnly||drafts.get(dKey)===savedValue)drafts.delete(dKey);
   const hasDraft=drafts.has(dKey);if(hasDraft)restoredDraft=true;
   const tag=(vt==='text'||vt==='texts')?'textarea':'input';
   const input=el(tag,null,set);input.setAttribute('aria-label',f.label);input.value=hasDraft?drafts.get(dKey):savedValue;
   if(vt==='number'||vt==='duration'){input.type='number';if(spec.minimum!=='')input.min=spec.minimum;if(spec.maximum!=='')input.max=spec.maximum;input.step=spec.decimals&&Number(spec.decimals)>0?String(10**-Number(spec.decimals)):'1';}
   else if(vt==='date'){input.type='date';}
   else if(vt==='time'){input.type='time';input.step='1';}
   else if(vt==='texts'){input.placeholder='每行输入一项内容';}
   const draftNote=el('small',hasDraft?'当前输入尚未保存':'',set);
   draftNote.hidden=!hasDraft;draftNote.dataset.unsaved='';draftNote.style.cssText='display:block;color:#9a4d00;margin:4px 0';
   input.oninput=()=>{if(input.value===savedValue){drafts.delete(dKey);draftNote.textContent='';draftNote.hidden=true;}else{drafts.set(dKey,input.value);draftNote.textContent='当前输入尚未保存';draftNote.hidden=false;}};
   input.style.maxWidth='100%';
   btn('保存此项',()=>{
    let val;
    if(vt==='number'||vt==='duration'){val=input.value===''?NaN:Number(input.value);}
    else if(vt==='time'){val=input.value.trim();if(/^\d{2}:\d{2}$/.test(val))val+=':00';}
    else if(vt==='texts'){val=input.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);}
    else{val=input.value.trim();}
    if(!validV1(spec,val)){statusEl.textContent='输入不符合 v1.0.0 字典类型或范围要求，请核对。';input.focus();return;}
    saveFn(f.id,val,false,dKey);
   },set);
  }
  const miss=el('details',null,set);miss.className='ux-missing-bar';el('summary','标记缺失 / 中断状态',miss);
  V1_MISSING_BTNS.forEach(([st,lbl])=>{
   const isSel=curState===st&&!curRaw?.option_code;
   const mb=btn((isSel?'✓ ':'')+lbl,()=>saveFn(f.id,{answer_state:st,value:null},false),miss);
   mb.setAttribute('aria-pressed',String(isSel));mb.style.margin='3px';
  });
 }
 fields.forEach((f,fi)=>{
 let set=el('fieldset',null,section);set.style.cssText='border:1px solid #c6d5d1;border-radius:10px;padding:10px 14px;margin:12px 0;min-width:0';el('legend',f.label,set);
 const reason=missingLabel(f,raw[f.id]);if(reason)el('p',reason,set);
 if(f.v1){
  renderV1Control(set,f,save,status,!multi);
 }else if(f.opts){
 const buttons=[];
 f.opts.forEach((v,i)=>{
 const b=btn((a[f.id]===v?'✓ ':'')+(f.captions?String(v)+' · '+f.captions[i]:String(v)),()=>save(f.id,v,!multi&&!s.fields.some(k=>k.when)),set);
 b.setAttribute('aria-pressed',String(a[f.id]===v));b.style.margin='3px';buttons.push(b);b.dataset.localKey=i;
 if(fi===focused)b.dataset.scoreKey=i;
 });
 const focus=()=>{for(const b of section.querySelectorAll('[data-score-key]'))delete b.dataset.scoreKey;buttons.forEach((b,i)=>b.dataset.scoreKey=i)};
 set.onfocusin=focus;
 }else{
 const savedValue=a[f.id]===undefined||a[f.id]===null?'':String(a[f.id]);
 const dKey=JSON.stringify([ctx.site??site,id,generation??null,f.id]);
 if(ctx.readOnly||drafts.get(dKey)===savedValue)drafts.delete(dKey);
 const hasDraft=drafts.has(dKey);
 if(hasDraft)restoredDraft=true;
 const input=el(f.number?'input':'textarea',null,set);input.setAttribute('aria-label',f.label);input.value=hasDraft?drafts.get(dKey):savedValue;
 const draftNote=el('small',hasDraft?'当前输入尚未保存':'',set);
 draftNote.hidden=!hasDraft;draftNote.dataset.unsaved='';draftNote.style.cssText='display:block;color:#9a4d00;margin:4px 0';
 input.oninput=()=>{
  if(input.value===savedValue){drafts.delete(dKey);draftNote.textContent='';draftNote.hidden=true;}
  else{drafts.set(dKey,input.value);draftNote.textContent='当前输入尚未保存';draftNote.hidden=false;}
 };
 if(f.number){input.type='number';input.min='0';input.step='1';if(f.max!==undefined)input.max=f.max;}
 input.style.maxWidth='100%';btn('保存此项',()=>{const v=f.number?input.valueAsNumber:input.value.trim();if(!valid(f,v)&&!evidenceLabel(f,v)){status.textContent=f.number?'请输入范围内的非负整数。':f.id.endsWith('.e')?'请输入非负整数或 NA。':'请输入内容后保存。';input.focus();return;}save(f.id,v,!multi,dKey)},set);
 }
 });
 if(restoredDraft&&!ctx.readOnly)status.textContent='同组另有尚未保存的输入，请核对后单独保存';
 if(ctx.readOnly){
 for(const control of section.querySelectorAll('fieldset button, fieldset input, fieldset textarea'))control.disabled=true;
 for(const control of section.querySelectorAll('[data-score-key]'))delete control.dataset.scoreKey;
 status.textContent='已锁定 · 可按步骤查阅当时记录';
 }
 const foot=el('div',null,root);const prev=btn('上一步',()=>go(index-1),foot);prev.disabled=index===0;const next=btn('下一步',()=>go(index+1),foot);next.disabled=index===all.length-1;
 if(extendedCatalog[kind]&&extendedCatalog[kind].length){
  const ext=el('details',null,root);ext.className='ux-v1-ext';
  el('summary','展开完整原表扩展题项（v1.0.0：'+(kind==='CDR'?'CDR 知情者/受试者逐问访谈 117 项':'ADAS-Cog Q2–Q6、Q9–Q12 扩展题项')+'）',ext);
  const extPages=extendedCatalog[kind];
  const extBody=el('div',null,ext);
  let extIdx=0;
  function drawExt(){
   extBody.replaceChildren();
   const pnav=el('div',null,extBody);const plab=el('label','扩展分组　',pnav);const psel=el('select',null,plab);
   extPages.forEach((pg,i)=>{const o=el('option',(i+1)+' · '+pg.title,psel);o.value=i;o.selected=i===extIdx;});
   psel.onchange=()=>{extIdx=Number(psel.value);drawExt();};
   const extStatus=el('p','',extBody);extStatus.setAttribute('aria-live','polite');
   const saveExt=async(k,v,adv,dKey)=>{
    if(ctx.readOnly||busy||mounted.get(root)!==token)return;busy=true;
    try{await ctx.save(k,v);raw[k]=v;if(dKey)drafts.delete(dKey);extStatus.textContent='扩展题项已存本机。';drawExt();}
    catch(e){extStatus.textContent='扩展题项未保存：'+(e.message||e);}
    finally{busy=false;}
   };
   extPages[extIdx].fields.forEach(ef=>{
    const fset=el('fieldset',null,extBody);fset.style.cssText='border:1px solid #c6d5d1;border-radius:10px;padding:10px 14px;margin:10px 0;min-width:0';
    el('legend',ef.label,fset);
    const rsn=missingLabel(ef,raw[ef.id]);if(rsn)el('p',rsn,fset);
    renderV1Control(fset,ef,saveExt,extStatus,false);
   });
   if(ctx.readOnly){for(const ctrl of extBody.querySelectorAll('fieldset button, fieldset input, fieldset textarea'))ctrl.disabled=true;}
  }
  ext.ontoggle=()=>{if(ext.open&&!extBody.childElementCount)drawExt();};
 }
 const result=summary(kind,raw);
 el('p',result.detail,root).setAttribute('aria-live','polite');
 if(kind==='MoCA-B'&&result.score!==null){
 const level=ctx.assessment.education,threshold={'文盲/小学':19,'中学':22,'大学':24}[level];
 el('p',threshold===undefined?'教育层别未确认；仅显示原始分，不解释节点。':'F4 p12 · '+level+'节点 '+threshold+' 分。本次原始分'+(result.score<=threshold?'小于或等于':'高于')+'该节点；供医护复核。',root);
 }
}
const api={render,summary,stages,clinicalVersion,printable,valid,answerParts,valuesOf,answerCounts,optionalField,registerCatalog,extraKinds,catalogMeta,kindTitle};global.Clinical=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);

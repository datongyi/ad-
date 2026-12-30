(()=>{
'use strict';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const el=(tag,text,parent)=>{const node=document.createElement(tag);if(text!==undefined&&text!==null)node.textContent=text;if(parent)parent.append(node);return node;};
const button=(label,fn,parent,cls='')=>{const b=el('button',label,parent);b.type='button';if(cls)b.className=cls;b.onclick=fn;return b;};
const apiUrl=(base,path)=>String(base||'').replace(/\/$/,'')+'/'+path.replace(/^\//,'');
const request=async(url,options)=>{const res=await ADSession.request(url,options);let data;try{data=await res.json();}catch{data={error:res.statusText};}if(!res.ok)throw Error(data.error||('服务返回 '+res.status));return data;};
const jsonPost=(url,data)=>request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
const status=(parent,message,role='status')=>{let node=parent.querySelector('[data-ux-status]');if(!node){node=el('p',null,parent);node.dataset.uxStatus='';node.setAttribute('role',role);node.setAttribute('aria-live','polite');}node.textContent=message;return node;};
const shortDate=value=>{if(!value)return '—';const d=new Date(value);return Number.isNaN(d.getTime())?String(value).slice(0,10):d.toLocaleDateString('zh-CN');};
const fullDate=value=>{if(!value)return '—';const d=new Date(value);return Number.isNaN(d.getTime())?String(value):d.toLocaleString('zh-CN',{hour12:false});};

function mountTopStatusBar(container,getState,actions={}){
 const root=typeof container==='string'?document.querySelector(container):container;if(!root)throw Error('未找到状态条容器');root.classList.add('ux-topbar');root.replaceChildren();
 const led=el('span','',root);led.className='ux-led';const online=el('strong','',root);const cache=el('span','',root);const pending=el('span','',root);const conflicts=el('span','',root);const sync=button('立即同步',()=>actions.sync?.(),root);const guide=button('3分钟快速验收',()=>{actions.openSandboxGuide?.();root.dispatchEvent(new CustomEvent('ux:open-sandbox-guide',{bubbles:true}));},root,'ux-primary');
 guide.hidden=!!ADSession.user.site;
 let alive=true;
 async function refresh(){try{const s=await getState?.()||{};if(!alive)return;const on=navigator.onLine;led.classList.toggle('is-online',on);led.classList.toggle('is-offline',!on);online.textContent=on?'在线':'离线';const ready=Boolean(s.offlineReady??s.cacheReady??s.localReady);cache.textContent=ready?'本地缓存：就绪':'本地缓存：未就绪';pending.textContent='待同步事件：'+Number(s.pending??0);const count=s.pendingConflicts??s.conflicts?.filter?.(x=>!x.resolved)?.length??0;conflicts.textContent='待裁决冲突：'+Number(count);sync.disabled=!on||!actions.sync;sync.title=on?'同步本院记录':'联网后可同步';}catch(error){status(root,'状态暂不可用：'+error.message);}}
 const onlineEvent=()=>refresh();window.addEventListener('online',onlineEvent);window.addEventListener('offline',onlineEvent);refresh();
 return {refresh,destroy(){alive=false;window.removeEventListener('online',onlineEvent);window.removeEventListener('offline',onlineEvent);root.replaceChildren();}};
}

function mountSandboxGuide(container,actions={}){
 const root=typeof container==='string'?document.querySelector(container):container;if(!root)throw Error('未找到快速验收容器');root.classList.add('ux-guide');root.replaceChildren();
 const head=el('div',null,root);head.className='ux-guide-head';el('strong','老师 3 分钟快速验收引导条',head);const toggle=button('收起',()=>{body.hidden=!body.hidden;toggle.textContent=body.hidden?'展开':'收起';},head);button('重置进度',()=>{checks.forEach(x=>x.checked=false);renderProgress();},head,'');
 const body=el('div',null,root),intro=el('p','依次完成五步；可随时收起本引导。',body);intro.className='ux-muted';const progress=el('p','已完成 0 / 5',body);progress.className='ux-progress-text';const list=el('ol',null,body);list.className='ux-checklist';const checks=[];
 const steps=[['打开典型病例施测','openTypicalCase'],['打开适老受试双屏并试用计时 / 指导语','openPatientScreen'],['查看分值解释、溯源审计与原卷页码','showScoreExplain'],['模拟断网与人可读冲突裁决','showConflict'],['体验共享数据集导入导出与临床报告打印','showDatasetAndReport']];
 function renderProgress(){const n=checks.filter(c=>c.checked).length;progress.textContent='已完成 '+n+' / 5';}
 steps.forEach(([label,key],i)=>{const li=el('li',null,list),wrap=el('label',null,li),input=el('input',null,wrap);input.type='checkbox';input.onchange=renderProgress;checks.push(input);const text=el('span','',wrap);text.append(document.createTextNode('0'+(i+1)+'　'+label));button('开始',async()=>{try{if(typeof actions[key]!=='function')throw Error('此步骤尚未连接工作台操作');if(await actions[key]()===false)throw Error('请先完成前置准备');input.checked=true;renderProgress();}catch(error){status(root,'这一步暂未完成：'+error.message,'alert');}} ,li);});
 const seed=button('一键载入演示病例',async()=>{seed.disabled=true;try{if(actions.beforeSeed&&!await actions.beforeSeed())return;const data=await jsonPost(apiUrl(actions.apiBase||'/api','sandbox/seed'),{});status(root,data.message||'演示病例已准备好。');await actions.onSeed?.(data);}catch(error){status(root,'演示病例服务暂不可用：'+error.message,'alert');}finally{seed.disabled=false;}},body,'ux-primary');
 button('隐藏引导条',()=>{root.hidden=true;actions.onHide?.();},body);
 return {reset(){checks.forEach(c=>c.checked=false);renderProgress();},show(){root.hidden=false;},hide(){root.hidden=true;},destroy(){root.replaceChildren();}};
}

function mountAssessmentAssist(container,context={}){
 const root=typeof container==='string'?document.querySelector(container):container;if(!root)throw Error('未找到施测辅助容器');root.classList.add('ux-assist');root.replaceChildren();
 let current={...context};
 const progress=el('div',null,root);progress.className='ux-assist-progress';const bar=el('progress',null,progress);const summary=el('span','',progress);const missing=el('ul',null,root);missing.className='ux-missing-list';
 const timerBox=el('section',null,root);timerBox.className='ux-timer';el('h3','限时任务计时器',timerBox);const presets=el('div',null,timerBox);presets.className='ux-actions';let seconds=60,remaining=60,interval=null;const display=el('strong','01:00',timerBox);display.className='ux-timer-display';const live=el('p','选择时长后开始。',timerBox);live.setAttribute('role','status');const draw=()=>{display.textContent=String(Math.floor(Math.max(0,remaining)/60)).padStart(2,'0')+':'+String(Math.max(0,remaining)%60).padStart(2,'0');};[60,90,180].forEach(n=>button(n+' 秒',()=>{clearInterval(interval);interval=null;seconds=n;remaining=n;draw();live.textContent='已设定 '+n+' 秒。';},presets));button('开始',()=>{if(interval)return;if(remaining<=0){remaining=seconds;draw();}live.textContent='计时开始，请按规范完成本项。';interval=setInterval(()=>{remaining--;draw();if(remaining<=0){clearInterval(interval);interval=null;live.textContent='时间到了，请从容结束当前操作。';current.onTimerComplete?.();}},1000);},timerBox);button('暂停',()=>{clearInterval(interval);interval=null;live.textContent='计时已暂停。';},timerBox);button('重置',()=>{clearInterval(interval);interval=null;remaining=seconds;draw();live.textContent='计时已重置。';},timerBox);
 const instructions=el('details',null,root);instructions.className='ux-instructions';const summaryNode=el('summary','规范施测指导语与原卷页码',instructions);summaryNode.tabIndex=0;const instructionBody=el('div',null,instructions);
 function renderState(next){
  if(next)current={...current,...next};
  const assessment=current.assessment||{},answers=current.answers||{},stages=current.stages||globalThis.Clinical?.stages?.[assessment.kind]||[];
  bar.max=stages.length||1;
  const visible=f=>(!f.when||f.when(answers))&&!globalThis.Clinical?.optionalField?.(assessment.kind,f,answers);
  const hasValue=f=>Clinical.valid(f,answers[f.id]);
  const missingItems=[];stages.forEach((step,index)=>step.fields.filter(visible).forEach(field=>{if(!hasValue(field))missingItems.push({index,title:step.title,label:field.label,id:field.id});}));
  const done=Math.max(0,stages.length-new Set(missingItems.map(x=>x.index)).size);
  bar.value=done;summary.textContent='已完成 '+done+' / '+stages.length+' 步';
  missing.replaceChildren();
  if(!missingItems.length)el('li','当前步骤范围内没有缺项。',missing);
  else missingItems.forEach(item=>{const li=el('li',null,missing);button(item.title+' · '+item.label,()=>{current.onNavigate?.(item.index,item.id);const target=current.root?.querySelector?.('#clinical-step-'+item.index)||document.querySelector('#clinical');target?.scrollIntoView({behavior:'smooth',block:'start'});target?.focus?.();},li);});
  instructionBody.replaceChildren();
  const activeIndex=Number.isInteger(current.stepIndex)?current.stepIndex:0;const step=stages[activeIndex];
  if(step){el('p','原卷位置：'+(step.source||'未提供'),instructionBody);el('p',step.help||'当前题目暂无指导语。',instructionBody);el('p','当前步骤：'+step.title,instructionBody);}
  else el('p','传入 Clinical.stages 与 stepIndex 后显示对应原卷指导语。',instructionBody);
 }
 renderState();
 return {update:renderState,refresh(){clearInterval(interval);return mountAssessmentAssist(root,current);},destroy(){clearInterval(interval);root.replaceChildren();}};
}

function renderScoreExplainCard(assessmentResult={},sourceRefs=[]){
 const kind=assessmentResult.kind||'MoCA-B';
 const refs=[...new Set((Array.isArray(sourceRefs)?sourceRefs:[sourceRefs]).filter(Boolean).map(r=>typeof r==='string'?r:[r.label||r.title||r.source||'原卷',r.page?'p'+r.page:''].filter(Boolean).join(' ')))];
 const pending=['未作答 '+Number(assessmentResult.unanswered??0)+' 项','拒答 '+Number(assessmentResult.refused??0)+' 项','中断 '+Number(assessmentResult.interrupted??0)+' 项'];
 for(const [key,label] of [['unchecked','待核对'],['unknown','未知'],['otherMissing','其他缺失']]){
  if(assessmentResult[key])pending.push(label+' '+assessmentResult[key]+' 项');
 }
 const answers=assessmentResult.answers||{};
 let scoreLabel='原始分', scoreDisplay=assessmentResult.score??'待补齐', bodyHtml='';
 if(kind==='CDR'){
  scoreLabel='CDR-SB（六域合计）';
  scoreDisplay=assessmentResult.score!=null?(assessmentResult.score+' / 18'):'待录齐';
  const domainNames=['记忆力','定向力','判断与解决问题','社会事务','家务与业余爱好','个人自理能力'];
  const items=domainNames.map((name,i)=>{const val=answers['cdr.'+i];return {name,val:typeof val==='number'?val:null};});
  const hasAny=items.some(x=>x.val!==null);
  const matches=assessmentResult.matches||[];
  const globalVal=assessmentResult.global;
  bodyHtml+=(hasAny?'<ul class="ux-score-parts">'+items.map(x=>'<li><span>'+esc(x.name)+'</span><span>'+esc(x.val!==null?x.val+' / 3':'未录')+'</span><meter min="0" max="3" value="'+esc(x.val??0)+'"></meter></li>').join('')+'</ul>':'');
  bodyHtml+='<p><strong>Global CDR 规则匹配：</strong>'+(globalVal!=null?'课程规则候选 '+esc(globalVal):'暂缓 / 待临床裁决')+(matches.length?'（'+matches.map(m=>esc(m.rule)+' → '+esc(m.value??'待定')).join('；')+'）':'')+'</p>';
  bodyHtml+='<p><strong>保守策略：</strong>当规则 3.1–4.4 命中多个冲突候选或就近联合未明时，系统不按代码顺序覆盖，保留六域原值交由医护复核。</p>';
 }else if(kind==='ADAS'){
  scoreLabel='ADAS 片段计分';
  scoreDisplay='不输出整表总分';
  const fmtFrac=f=>f?(f.numerator+' / '+f.denominator+'（约 '+(f.numerator/f.denominator).toFixed(2)+'）'):'待录齐';
  const dCounts=assessmentResult.q7DistractorCounts||[];
  const dText=dCounts.length&&!dCounts.includes(null)?dCounts.map((n,i)=>'第'+(i+1)+'试 '+n).join('，'):'待录齐';
  bodyHtml+='<ul class="ux-score-parts">'
   +'<li><span>Q1 单词回忆（三轮未回忆均值）</span><strong>'+esc(fmtFrac(assessmentResult.q1))+'</strong></li>'
   +'<li><span>Q7 目标词错误（三轮均值）</span><strong>'+esc(fmtFrac(assessmentResult.q7))+'</strong></li>'
   +'<li><span>Q7 干扰词错误（单列不混入目标）</span><strong>'+esc(dText)+'</strong></li>'
   +'<li><span>Q8 记住测验指令</span><strong>'+esc(assessmentResult.q8!=null?(assessmentResult.q8+' 分（提醒 '+assessmentResult.reminders+' 次）'):'待录齐')+'</strong></li>'
   +'</ul>'
   +'<p><strong>精确分数口径：</strong>Q1 与 Q7 保留分子/分母精确分数，避免提前四舍五入；仅覆盖已实现片段，不汇总整表总分。</p>';
 }else if(kind==='SCD'){
  scoreLabel='SCD-Q9 参考总分';
  scoreDisplay=assessmentResult.score!=null?(assessmentResult.score+' / 9'):'待核对 / 待补齐';
  const hasNever=Object.keys(answers).filter(k=>/^s[0-8]$/.test(k)).some(k=>answers[k]==='从未');
  const informant=answers.informant||'尚未记录';
  bodyHtml+='<p><strong>知情者信息状态：</strong>'+esc(informant)+'（“无知情者”与“拒绝提供信息”分开留痕）。</p>';
  if(hasNever)bodyHtml+='<p class="ux-inline-alert"><strong>歧义提示：</strong>检测到“从未”作答。原卷题面“从未”与脚注“否”措辞不一致，系统暂缓总分待临床签核。</p>';
  else bodyHtml+='<p><strong>计分说明：</strong>自评 9 题中“经常/是”计 1 分、“偶尔”计 0.5 分、“否”计 0 分；条件追问 A–E 与知情者访谈另存不混入总分。</p>';
 }else if(kind!=='MoCA-B'&&globalThis.Clinical?.catalogMeta?.[kind]){
  const meta=globalThis.Clinical.catalogMeta[kind];
  scoreLabel='v1.0.0 标准量表记录';
  scoreDisplay=Number(assessmentResult.recorded??0)+' / '+meta.totalFields+' 项';
  bodyHtml+='<p><strong>量表全称：</strong>'+esc(meta.title)+'（编码 <code>'+esc(kind)+'</code>）</p>'
   +'<p><strong>核心字段完成：</strong>已录 '+esc(assessmentResult.coreRecorded??0)+' 项核心字段（至少录入 1 项核心字段即可提交复核并同步至统一结果库 v1.0.0）。</p>'
   +'<p><strong>保守策略：</strong>扩展表以原始作答与标准缺失状态入库，未获临床签核的派生总分不自动计算。</p>';
 }else{
  const parts=assessmentResult.parts||[];const names=['执行功能','词语流畅性','定向','计算','抽象','延迟回忆','视知觉','命名','注意 · 白底','注意 · 黑底'];const earned=parts.map((score,i)=>({name:names[i]||('分项 '+(i+1)),score:Number(score)||0,max:[1,2,6,3,3,5,3,4,1,2][i]||1}));
  const edu=assessmentResult.education||'';
  const eduCut={'文盲/小学':19,'中学':22,'大学':24}[edu];
  const eduText=eduCut!==undefined?('本次评估教育层别“'+edu+'”，F4 p12 参考节点为 '+eduCut+' 分（本次'+((assessmentResult.score!=null)?(assessmentResult.score<=eduCut?' ≤ ':' > ')+eduCut+' 分':'待补齐')+'）；课程实现不加教育分。'):'教育层别未确认；仅显示原始分，不解释节点。';
  bodyHtml+=(earned.length?'<ul class="ux-score-parts">'+earned.map(x=>'<li><span>'+esc(x.name)+'</span><span>'+esc(x.score)+' / '+esc(x.max)+'</span><meter min="0" max="'+esc(x.max)+'" value="'+esc(Math.min(x.score,x.max))+'"></meter></li>').join('')+'</ul>':'')
   +'<p><strong>低学历说明：</strong>'+esc(eduText)+'</p>'
   +'<p><strong>提示找回：</strong>延迟回忆仅“自由找回”计分，分类或多选提示后找回不计分。</p>';
 }
 return '<section class="ux-score-card" data-scale="'+esc(kind)+'"><h2>分值解释</h2><p class="ux-score-total">'+esc(scoreLabel)+'：<strong>'+esc(scoreDisplay)+'</strong></p><p>规则摘要：'+esc(assessmentResult.detail||'分值须结合完整记录与原量表规则复核。')+'</p>'+bodyHtml+'<p>'+pending.map(esc).join('　·　')+'</p>'+(refs.length?'<p class="ux-source-refs"><strong>原卷页码：</strong>'+refs.map(esc).join('；')+'</p>':'<p class="ux-source-refs">尚未提供原卷页码引用。</p>')+'<p class="ux-sign-warning">待临床签核：本卡片仅作施测辅助，不构成诊断或临床结论。</p></section>';
}

function conflictContext(r){
 return ['院区 '+(r.site||'待核对'),'模拟编号 '+(r.patient_code||'待核对'),'量表 '+(r.kind||'待核对'),
  '访视日期 '+(r.visit_date||'待核对'),'评估 ID '+(r.assessment||'待核对'),'候选设备 '+(r.candidate_device||'未提供')].join(' · ');
}

function renderReadableConflictCard(conflict={},onResolve=()=>{}){
 const labels=conflict.labels||conflict.questionNames||{};const key=String(conflict.key||conflict.field||'unknown');const title=labels[key]||conflict.question||key;const local=conflict.local??conflict.candidate_value??conflict.localValue;const remote=conflict.remote??conflict.head_value??conflict.remoteValue;const localAt=conflict.localAt||conflict.candidateAt||conflict.candidate_time||'时间未提供';const remoteAt=conflict.remoteAt||conflict.headAt||conflict.head_time||'时间未提供';const localDevice=conflict.candidate_device||conflict.localDevice||conflict.candidateDevice||'本机提交';const remoteDevice=conflict.remoteDevice||conflict.headDevice||'院内版本';const id=conflict.id||conflict.conflictId;
 const values=v=>typeof v==='string'?v:JSON.stringify(v??'未记录',null,2);
 const card=el('article');card.className='ux-conflict-card';const head=el('header',null,card);el('strong','待裁决：'+title,head);el('span','字段 '+key,head);el('p',conflictContext(conflict),card);const grid=el('div',null,card);grid.className='ux-conflict-grid';
 for(const [label,value,device,time] of [['本机提交值',local,localDevice,localAt],['院内版本值',remote,remoteDevice,remoteAt]]){const section=el('section',null,grid);el('h3',label,section);el('pre',values(value),section);el('p',device+' · '+time,section);}
 const unregistered=key==='@assessment'&&conflict.head===null;
 const impact=el('p',unregistered?'建档尚未生效，请核对患者资料，使用本院未占用的编号采纳候选。':'采纳版本会决定该题的当前临床记录。另一版保留在冲突记录中，裁决后请复核相关分值。',card);
 impact.className='ux-impact';const buttons=el('div',null,card);buttons.className='ux-actions';
 button('采纳本机提交值',()=>onResolve('candidate',id,conflict),buttons);
 if(!unregistered)button('保留院内版本',()=>onResolve('head',id,conflict),buttons);
 return card;
}

function openPrintableReportModal(reportData={}){
 const old=document.querySelector('#ux-report-dialog');old?.remove();const d=el('dialog');d.id='ux-report-dialog';d.className='ux-report-dialog';const body=el('article',null,d);body.className='ux-print-report';el('p','临床评估摘要',body).className='ux-report-kicker';el('h1',reportData.title||'认知评估记录摘要',body);el('p','档案编号：'+(reportData.patientCode||'已脱敏')+'　·　量表：'+(reportData.kind||'未提供')+'　·　日期：'+(reportData.date||'未提供'),body);
 if(reportData.profile){const p=el('section',null,body);el('h2','脱敏档案',p);el('p',reportData.profile,p);}
 if(reportData.summary)el('p',reportData.summary,body).className='ux-report-summary';
 if(reportData.bars?.length){
  const section=el('section',null,body);el('h2','量表分项',section);
  const graph=el('div',null,section);graph.className='ux-report-bars';
  for(const {label,value,max} of reportData.bars){
   const item=el('div',null,graph);item.className='ux-report-bar';el('span',label,item);
   const track=el('span',null,item);track.className='ux-bar-track';
   el('i',null,track).style.width=(value/max*100)+'%';
   el('strong',value+' / '+max,item);
  }
 }
 if(reportData.observations?.length){
  const section=el('section',null,body);el('h2','原答与观察',section);
  for(const {label,value} of reportData.observations)el('p',label+'　'+value,section);
 }
 const sources=reportData.sourceRefs||reportData.subscaleDetails?.map(x=>x.source).filter(Boolean)||[];if(sources.length){const section=el('section',null,body);el('h2','来源依据',section);[...new Set(sources)].forEach(source=>el('p',source,section));}
 const missing=reportData.missing||[],checks=reportData.checks||[];if(missing.length||checks.length){const section=el('section',null,body);el('h2','缺失与待核对提醒',section);[...missing,...checks].forEach(item=>el('p','• '+item,section));}
 el('p','本报告根据本机课程记录生成，供临床人员复核。不能替代完整病史、规范施测、临床判断或诊断。',body).className='ux-disclaimer';const actions=el('div',null,d);actions.className='ux-dialog-actions';button('打印 / 导出 PDF',()=>window.print(),actions,'ux-primary');button('关闭',()=>d.close(),actions);document.body.append(d);d.showModal();d.addEventListener('close',()=>d.remove(),{once:true});return d;
}

function openAuditTrailModal(auditData={},labels={}){
 const old=document.querySelector('#ux-audit-dialog');old?.remove();
 const d=el('dialog');d.id='ux-audit-dialog';d.className='ux-report-dialog ux-audit-dialog';
 const a=auditData.assessment||{},sum=auditData.summary||{},sigs=auditData.signatures||[],confs=auditData.conflicts||[],events=auditData.events||[];
 el('p','事件溯源与防篡改审计',d).className='ux-report-kicker';
 el('h2',(a.kind||'评估')+' · 审计时间线',d);
 el('p','院区 '+(a.site||'—')+'　·　评估编号 '+(a.id||'—')+'　·　状态 '+(({draft:'草稿',completed:'已完成',signed:'已复核'})[a.status]||a.status||'—'),d).className='ux-muted';
 if(auditData.offline){
  el('p','离线视图 · 仅显示本机保存的事件，院内冲突及签核快照联网后可核验。',d).className='ux-inline-alert';
 }else{
  const kpis=el('div',null,d);kpis.className='ux-kpi-row';
  [['事件总数',sum.event_count??events.length],['冲突记录',sum.conflict_count??confs.length],['待裁决冲突',sum.open_conflicts??0],['签核快照',sum.signature_count??sigs.length],['隔离异常重放',sum.rejected_count??0]].forEach(([k,v])=>{const box=el('div',null,kpis);box.className='ux-kpi';el('b',String(v),box);el('span',k,box);});
  const sigBox=el('section',null,d);sigBox.className='ux-sig-box';
  if(!sigs.length){
   el('p','尚无签核快照（当前评估处于未签署/草稿阶段；复核签署后将自动固化 SHA-256 不可篡改快照）。',sigBox);
  }else{
   const ok=sum.all_signatures_verified!==false&&sigs.every(s=>s.verified);
   const badge=el('p',ok?'✔ 签核快照 SHA-256 完整性校验通过':'⚠ 警告：签核快照哈希校验异常，请立即核查',sigBox);
   badge.className=ok?'ux-verify-ok':'ux-verify-bad';
   sigs.forEach((s,i)=>el('p','快照 #'+(i+1)+'：事件 '+String(s.event).slice(0,8)+' · 固化 '+s.item_count+' 项 · SHA-256 '+String(s.hash).slice(0,16)+'…',sigBox));
  }
 }
 const tabs=el('div',null,d);tabs.className='ux-actions';
 let mode='all';
 const listHost=el('div',null,d);listHost.className='ux-audit-list';
 const stateLabel={pending:'待同步',invalid:'未采纳',apply:'已应用',same:'同值幂等',conflict:'产生冲突',resolved:'人工裁决'};
 function renderEvents(){
  listHost.replaceChildren();
  const filtered=events.filter(ev=>{
   if(mode==='conflict')return ev.state==='conflict'||ev.state==='resolved';
   if(mode==='status')return ev.key==='__status'||ev.key==='__score'||ev.key==='__review'||ev.key==='__researchConsent';
   return true;
  });
  if(!filtered.length){el('p','当前筛选条件下没有事件记录。',listHost).className='ux-muted';return;}
  filtered.slice().reverse().forEach(ev=>{
   const item=el('article',null,listHost);item.className='ux-audit-item is-'+esc(ev.state||'apply');
   const head=el('div',null,item);head.className='ux-audit-head';
   el('strong',(ev.seq==null?'本机事件 '+ev.id:'#'+ev.seq)+'　'+(labels[ev.key]||ev.key),head);
   const pill=el('span',stateLabel[ev.state]||ev.state||'记录',head);pill.className='ux-pill is-'+(ev.state||'apply');
   const valStr=ev.key==='@assessment'?'建立评估元数据':(typeof ev.value==='string'?ev.value:JSON.stringify(ev.value));
   el('p','内容：'+(valStr.length>140?valStr.slice(0,140)+'…':valStr),item);
   const meta='设备：'+(ev.device||'—')+' · 时间：'+fullDate(ev.time)+(ev.hash?' · 摘要：'+String(ev.hash).slice(0,12):'')+(ev.reviewer?' · 复核人：'+ev.reviewer:'')+(ev.reason?' · 原因：'+ev.reason:'');
   el('small',meta,item).className='ux-muted';
  });
 }
 [['all',auditData.offline?'本机事件':'全部事件（'+events.length+'）'],['conflict','冲突与裁决'],['status','状态与签核']].forEach(([key,label])=>{
  const b=button(label,()=>{mode=key;tabs.querySelectorAll('button').forEach(x=>x.classList.toggle('ux-primary',x===b));renderEvents();},tabs,key==='all'?'ux-primary':'');
 });
 renderEvents();
 if(confs.length){
  const cSec=el('section',null,d);cSec.className='ux-audit-conflicts';
  el('h3','冲突裁决留痕（'+confs.length+'）',cSec);
  confs.forEach(cf=>el('p',(cf.open?'[待裁决] ':'[已裁决] ')+(labels[cf.key]||cf.key)+(cf.reviewer?' · 复核人 '+cf.reviewer:'')+(cf.reason?' · 原因：'+cf.reason:''),cSec));
 }
 const actions=el('div',null,d);actions.className='ux-dialog-actions';
 button('导出审计 JSON',()=>download(auditData,'audit-'+(a.id||'record')+'.json','application/json'),actions);
 button('关闭',()=>d.close(),actions,'ux-primary');
 document.body.append(d);d.showModal();d.addEventListener('close',()=>d.remove(),{once:true});return d;
}

function buildScaleTrendSvg(points,maxVal){
 const w=560,h=150,padL=38,padR=24,padT=20,padB=32,plotW=w-padL-padR,plotH=h-padT-padB;
 const safeMax=maxVal||Math.max(1,...points.map(p=>p.score));
 const yOf=v=>padT+plotH-(Math.max(0,Math.min(safeMax,v))/safeMax)*plotH;
 const xOf=i=>points.length===1?(padL+plotW/2):(padL+(plotW*i)/(points.length-1));
 const grid=[0,0.5,1].map(r=>{const val=Math.round(safeMax*r*10)/10,y=yOf(val);return '<line x1="'+padL+'" y1="'+y.toFixed(1)+'" x2="'+(w-padR)+'" y2="'+y.toFixed(1)+'" stroke="#d7e2da" stroke-dasharray="3 3"/><text x="'+(padL-6)+'" y="'+(y+4).toFixed(1)+'" text-anchor="end" font-size="11" fill="#50645b">'+esc(val)+'</text>';}).join('');
 const coords=points.map((p,i)=>({x:xOf(i),y:yOf(p.score),...p}));
 const poly=coords.length>1?'<polyline fill="none" stroke="#1b6b53" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="'+coords.map(c=>c.x.toFixed(1)+','+c.y.toFixed(1)).join(' ')+'"/>':'';
 const dots=coords.map(c=>'<circle cx="'+c.x.toFixed(1)+'" cy="'+c.y.toFixed(1)+'" r="5.5" fill="#164e3d" stroke="#fff" stroke-width="2"/><text x="'+c.x.toFixed(1)+'" y="'+(c.y-10).toFixed(1)+'" text-anchor="middle" font-size="12" font-weight="700" fill="#163e3b">'+esc(c.score)+'</text><text x="'+c.x.toFixed(1)+'" y="'+(h-10)+'" text-anchor="middle" font-size="11" fill="#50645b">'+esc(c.date)+'</text>').join('');
 return '<svg class="ux-trend-svg" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="纵向随访分值趋势图">'+grid+poly+dots+'</svg>';
}

function openPatientTimelineModal(patient={},assessments=[],answersMap={},onOpenAssessment=()=>{},reconcile={}){
 const old=document.querySelector('#ux-timeline-dialog');old?.remove();
 const d=el('dialog');d.id='ux-timeline-dialog';d.className='ux-report-dialog ux-timeline-dialog';
 el('p','受试者纵向随访轨迹（离线可用）',d).className='ux-report-kicker';
 el('h2',(patient.code||'受试者档案')+' · 跨访视趋势对比',d);
 el('p','教育层别：'+(patient.education||'未确认')+(patient.years?'（'+patient.years+' 年）':'')+'　·　累计评估：'+assessments.length+' 次',d).className='ux-muted';
 el('p','临床边界提示：不同量表的分值维度与方向不可直接换算，下方严格按量表独立分组展示趋势，供医护复核。',d).className='ux-impact';
 const sorted=assessments.slice().sort((a,b)=>String(a.created||'').localeCompare(String(b.created||'')));
 if(!sorted.length){
  el('p','该档案尚未建立评估记录。',d).className='ux-muted';
 }else{
  const groups=new Map();
  sorted.forEach(a=>{if(!groups.has(a.kind))groups.set(a.kind,[]);groups.get(a.kind).push(a);});
  const maxima={'MoCA-B':30,'CDR':18,'SCD':9};
  const direction={'MoCA-B':'分值越高提示认知表现越好','CDR':'CDR-SB 分值越高提示功能受损越重','SCD':'分值越高提示主观记忆主诉越多','ADAS':'片段错误/提醒指标，不汇总整表总分'};
  for(const [kind,list] of groups.entries()){
   const sec=el('section',null,d);sec.className='ux-timeline-group';
   const head=el('div',null,sec);head.className='ux-guide-head';
   el('h3',kind+'（'+list.length+' 次访视）',head);
   el('small',direction[kind]||'',head).className='ux-muted';
   const rows=list.map(a=>{
    const ans=answersMap[a.id]||{};
    const res=globalThis.Clinical?.summary?.(kind,ans)??{score:null,detail:''};
    const score=Number.isFinite(res.score)?res.score:null;
    return {a,ans,res,score,date:shortDate(a.created),status:reconcile[a.id]?'本机改动待核对':ans.__status||'draft'};
   });
   const numeric=rows.filter(r=>r.score!==null);
   if(numeric.length){
    const chartBox=el('div',null,sec);chartBox.innerHTML=buildScaleTrendSvg(numeric.map(r=>({score:r.score,date:r.date})),maxima[kind]);
    if(numeric.length>=2&&rows.at(-1).score!==null){
     const first=numeric[0].score,prev=numeric[numeric.length-2].score,latest=numeric[numeric.length-1].score;
     const fmtDelta=n=>(n>0?'+':'')+(Math.round(n*100)/100);
     el('p','最新分值 '+latest+' · 较上次 '+fmtDelta(latest-prev)+' · 较基线 '+fmtDelta(latest-first),sec).className='ux-delta-bar';
    }
   }
   const table=el('table',null,sec);
   table.innerHTML='<thead><tr><th>日期</th><th>状态</th><th>指标与摘要</th><th>记录员</th><th>操作</th></tr></thead><tbody></tbody>';
   const tbody=table.querySelector('tbody');
   rows.slice().reverse().forEach(r=>{
    const tr=el('tr',null,tbody);
    el('td',r.date,tr);
    el('td',({draft:'草稿',completed:'已完成',signed:'已复核'})[r.status]||r.status,tr);
    el('td',(r.score!==null?(r.score+' · '):'')+(r.res.detail||'—'),tr);
    el('td',r.a.staff||'—',tr);
    const td=el('td',null,tr);
    button('打开评估',()=>{d.close();onOpenAssessment(r.a.id);},td);
   });
  }
 }
 const actions=el('div',null,d);actions.className='ux-dialog-actions';
 button('关闭',()=>d.close(),actions,'ux-primary');
 document.body.append(d);d.showModal();d.addEventListener('close',()=>d.remove(),{once:true});return d;
}

function mountSharedDatasetPanel(container,apiBase='/api',options={}){
 const root=typeof container==='string'?document.querySelector(container):container;if(!root)throw Error('未找到共享数据集容器');root.classList.add('ux-dataset');root.replaceChildren();
 el('h2','共享数据集导入与导出',root);
 el('p','支持 CSV / JSON。导入前先预检字段映射、敏感字段拦截、警告和拒收行。',root);
 const drop=el('div','拖放文件到这里，或选择文件',root);drop.className='ux-dropzone';drop.tabIndex=0;
 const file=el('input',null,root);file.type='file';file.accept='.csv,.json,text/csv,application/json';
 const btnRow=el('div',null,root);btnRow.className='ux-actions';
 button('选择 CSV / JSON',()=>file.click(),btnRow);
 button('载入内置脏 CSV 示例',()=>{const csv='patient_code,visit_date,scale,score,status,姓名,details\nDEMO-001,2026-12-10,MoCA-B,21,completed,测试脱敏姓名,"{\"delay.桃花\":\"自由找回\"}"\n,2026-12-10,CDR,2,draft,匿名,{}\nDEMO-003,2026-12-10,ADAS,not-a-score,odd,,{}\n';stage(new File([csv],'demo-dataset.csv',{type:'text/csv'}),'demo-dirty');},btnRow);
 button('载入 G01–G10 黄金集',async()=>{try{const pack=await request(apiUrl(apiBase,'shared-dataset/golden'));stage(new File([JSON.stringify(pack,null,2)],'golden-g01-g10.json',{type:'application/json'}),'official-golden');}catch(error){status(output,'黄金集暂不可用：'+error.message,'alert');}},btnRow);
 const preview=button('预检导入',async()=>{if(!stagedFile){status(output,'请先选择文件或载入示例。','alert');return;}const version=selectionVersion,fileSnapshot=stagedFile,sourceSnapshot=stagedSource;preview.disabled=true;try{const text=await fileSnapshot.text();if(version!==selectionVersion)return;const format=fileSnapshot.name.toLowerCase().endsWith('.csv')?'csv':'json';const result=await jsonPost(apiUrl(apiBase,'shared-dataset/import'),{content:text,format,dry_run:true,source_group:sourceSnapshot||'workbench'});if(version!==selectionVersion)return;activeSnapshot={version,file:fileSnapshot,source:sourceSnapshot,text,format,result};drawPreview(activeSnapshot);}catch(error){if(version===selectionVersion)status(output,'预检失败：'+error.message,'alert');}finally{preview.disabled=false;}},btnRow,'ux-primary');
 button('下载标准 JSON 包',async()=>{try{const pack=await request(apiUrl(apiBase,'shared-dataset/export?format=json'));download(pack,'shared-dataset.json','application/json');}catch(error){status(output,'JSON 导出暂不可用：'+error.message,'alert');}},btnRow);
 button('下载 CSV 套件',async()=>{try{const pack=await request(apiUrl(apiBase,'shared-dataset/export?format=csv_bundle'));const files=pack.files||{};Object.entries(files).forEach(([name,content],i)=>setTimeout(()=>download(content,name,name.endsWith('.json')?'application/json':'text/csv;charset=utf-8'),i*250));status(output,'CSV 套件已生成：'+Object.keys(files).join('、'));}catch(error){status(output,'CSV 套件导出暂不可用：'+error.message,'alert');}},btnRow);
 const output=el('section',null,root);
 const qualityHost=el('section',null,root);qualityHost.className='ux-quality-box';
 let stagedFile=null,stagedSource='workbench',selectionVersion=0,activeSnapshot=null;
 function stage(f,src='workbench'){selectionVersion++;stagedFile=f;stagedSource=src;activeSnapshot=null;output.replaceChildren();status(output,'已选择 '+f.name+'（'+f.size+' 字节），请执行预检。');}
 file.onchange=()=>{if(file.files?.[0])stage(file.files[0],'workbench');};drop.ondragover=e=>{e.preventDefault();drop.classList.add('is-dragging');};drop.ondragleave=()=>drop.classList.remove('is-dragging');drop.ondrop=e=>{e.preventDefault();drop.classList.remove('is-dragging');if(e.dataTransfer.files[0])stage(e.dataTransfer.files[0],'workbench');};
 async function refreshQuality(){
  try{
   const q=await request(apiUrl(apiBase,'shared-dataset/summary'));
   qualityHost.replaceChildren();
   el('h3','共享数据质量体检汇总',qualityHost);
   if(!q.total_imports){el('p','尚未导入外部共享数据包；可点击“载入 G01–G10 黄金集”或上传 CSV/JSON 体验跨组互操作。',qualityHost).className='ux-muted';return;}
   const kpis=el('div',null,qualityHost);kpis.className='ux-kpi-row';
   [['导入批次',q.total_imports],['共享记录总数',q.total_records],['含有效分值',q.scored_records],['部分拒收批次',q.partial_imports]].forEach(([k,v])=>{const box=el('div',null,kpis);box.className='ux-kpi';el('b',String(v),box);el('span',k,box);});
   const tagRow=(label,obj)=>{const entries=Object.entries(obj||{});if(!entries.length)return;const p=el('p',label+'：',qualityHost);p.className='ux-tags';entries.forEach(([k,v])=>{const s=el('span',k+' × '+v,p);s.className='ux-tag';});};
   tagRow('量表分布',q.by_scale);
   tagRow('状态分布',q.by_status);
   tagRow('院区分布',q.by_site);
  }catch{qualityHost.replaceChildren();}
 }
 function drawPreview(snapshot){
  if(!snapshot||snapshot.version!==selectionVersion)return;
  const dryResult=snapshot.result;
  output.replaceChildren();
  const pii=dryResult.pii_stripped_fields||[];
  if(pii.length){const alertBox=el('p','隐私保护已自动拦截并剥离敏感/媒体字段（'+pii.length+' 类）：'+pii.join('、'),output);alertBox.className='ux-pii-banner';}
  const map=dryResult.column_mapping||{};
  el('h3','字段映射',output);
  const table=el('table',null,output);
  table.innerHTML='<thead><tr><th>来源字段</th><th>目标字段</th></tr></thead><tbody>'+(Object.entries(map).map(([a,b])=>'<tr><td>'+esc(a)+'</td><td>'+esc(b)+'</td></tr>').join('')||'<tr><td colspan="2">JSON 标准字段直通映射</td></tr>')+'</tbody>';
  const warnings=dryResult.warnings||[];el('h3','预检警告 · '+warnings.length,output);warnings.forEach(w=>el('p',typeof w==='string'?w:JSON.stringify(w),output));
  const rejected=dryResult.rejected_rows||[];el('h3','拒收行 · '+rejected.length,output);rejected.slice(0,30).forEach(row=>el('pre',JSON.stringify(row),output));
  el('p','可导入 '+Number(dryResult.valid_count||0)+' 行。',output);
  const confirm=button('确认导入',async()=>{if(confirm.disabled||activeSnapshot!==snapshot||snapshot.version!==selectionVersion)return;confirm.disabled=true;try{const result=await jsonPost(apiUrl(apiBase,'shared-dataset/import'),{content:snapshot.text,format:snapshot.format,source_group:snapshot.source||'workbench'});if(activeSnapshot!==snapshot||snapshot.version!==selectionVersion)return;status(output,'导入完成：'+Number(result.imported_count||0)+' 行；'+(result.status||'')+(result.duplicate?'（重复包）':''));activeSnapshot=null;await refreshQuality();await options.onImported?.(result);}catch(error){if(activeSnapshot===snapshot&&snapshot.version===selectionVersion){status(output,'导入失败：'+error.message,'alert');confirm.disabled=false;}}},output,'ux-primary');
 }
 refreshQuality();
 return {refreshQuality,destroy(){root.replaceChildren();}};
}

const SIGNOFF_ITEMS=[
 {id:'AMB-01',scale:'CDR',source:'CDR F5 p7 3.1/4.3 与 3.3/4.1',issue:'M=0 且其余域为 0、0、0、1、1 时 Global 同时命中 0 与 0.5',policy:'保留两条依据及六域分数；SB 可计算；Global 暂缓',status:'待签核'},
 {id:'AMB-02',scale:'ADAS',source:'ADAS-cog F6 p5 Q11/Q12',issue:'Q11 恰好 2 次理解错误无锚；Q12 二分档文字重复',policy:'保存原始次数和上下文；受影响分项及总分标为未就绪',status:'待签核'},
 {id:'AMB-03',scale:'ADAS',source:'ADAS-cog F6 p1 Q1、p4 Q7、p5 Q8',issue:'三轮平均精度/舍入、漏轮和 Q7 辨认目标与干扰误报语义未明；Q8 提醒口径需确认',policy:'保留逐轮逐词原始计数及分子分母；无规则时不舍入派生总分',status:'待签核'},
 {id:'AMB-04',scale:'基线扩展量表',source:'PSQI F1 p27–28 H12；F4 p8–9',issue:'恰 60 分钟同时命中两档；睡眠效率恰 85% 无档；6 小时和小数百分比边界未明',policy:'保留起卧时间/分钟与原始效率；阻断受影响分量及总分',status:'待签核'},
 {id:'AMB-05',scale:'MoCA-B',source:'MoCA-B F1 p30 H15；F4 p10/12；F2 p31；F3 p1',issue:'定向误差措辞、教育年数与教育层别映射、刺激与评分键一致性需确认',policy:'保存图版来源/版本及原始答案；教育层别未确认不推导教育补分',status:'待签核'},
 {id:'AMB-06',scale:'基线扩展量表',source:'Boston 命名 F1 p16–17 H5；F2 p27–28；F4 p3–4',issue:'图号跨页易与题目错配；提示后正确是否计入同一总分未定',policy:'逐图关联物理页、图号、原始回答和提示链；不推定总分',status:'待签核'},
 {id:'AMB-07',scale:'基线扩展量表',source:'逻辑记忆 F1 p21–22 末行',issue:'故事正文为看电视，评分锚点要求看老电影',policy:'不得自行改写故事或锚点；使用批准版本前保持待核对',status:'待签核'},
 {id:'AMB-08',scale:'基线扩展量表',source:'HAMA F1 p12',issue:'恰 7 分的阈值措辞存在差异',policy:'保留原始分数；边界结果标记待核对',status:'待签核'},
 {id:'AMB-09',scale:'基线扩展量表',source:'FAQ F1 p24',issue:'填表人和 NA 项合计规则不明',policy:'记录答题者与 NA 状态，不推算缺项或总分',status:'待签核'},
 {id:'AMB-10',scale:'基线扩展量表',source:'RBDSQ F1 p28–29',issue:'第 6 行父子选框语义与满分 13 的关系不明',policy:'保留父子项原值；规则未确认前不计算受影响分数',status:'待签核'},
 {id:'AMB-11',scale:'基线扩展量表',source:'H16 情景选择 F1 p31–32',issue:'情景认知题缺原号 2',policy:'保留原始编号及缺号事实，不补造题目',status:'待签核'},
 {id:'AMB-12',scale:'ADAS',source:'ADAS-cog F6 全册（纸面原册页码 13–17）',issue:'复核流程需确认临床解释、签名和适用版本',policy:'仅以课程模拟值演示；不宣称临床有效性',status:'待签核'},
];

function renderSignoffBoard(container){
 const root=typeof container==='string'?document.querySelector(container):container;if(!root)return;
 root.classList.add('ux-signoff-board');root.replaceChildren();
 const bar=el('div',null,root);bar.className='ux-actions';
 const host=el('div',null,root);host.className='scroll';
 let current='全部';
 function draw(){
  const list=current==='全部'?SIGNOFF_ITEMS:SIGNOFF_ITEMS.filter(x=>x.scale===current);
  host.innerHTML='<table><thead><tr><th>编号</th><th>范围</th><th>原件页码</th><th>歧义 / 边界说明</th><th>工作台保守策略</th><th>状态</th></tr></thead><tbody>'+list.map(x=>'<tr><td><strong>'+esc(x.id)+'</strong></td><td>'+esc(x.scale)+'</td><td>'+esc(x.source)+'</td><td>'+esc(x.issue)+'</td><td>'+esc(x.policy)+'</td><td><span class="ux-pill is-conflict">'+esc(x.status)+'</span></td></tr>').join('')+'</tbody></table>';
 }
 ['全部','CDR','ADAS','MoCA-B','基线扩展量表'].forEach(cat=>{
  const b=button(cat,()=>{current=cat;bar.querySelectorAll('button').forEach(x=>x.classList.toggle('ux-primary',x===b));draw();},bar,cat==='全部'?'ux-primary':'');
 });
 draw();
}

function download(data,name,type){const blob=data instanceof Blob?data:new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],{type:type||'application/json'});const url=URL.createObjectURL(blob);const a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

window.ADWorkbenchUX={mountTopStatusBar,mountSandboxGuide,mountAssessmentAssist,renderScoreExplainCard,renderReadableConflictCard,conflictContext,openPrintableReportModal,openAuditTrailModal,openPatientTimelineModal,mountSharedDatasetPanel,renderSignoffBoard};
})();

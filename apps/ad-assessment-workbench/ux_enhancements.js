(()=>{
'use strict';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const el=(tag,text,parent)=>{const node=document.createElement(tag);if(text!==undefined&&text!==null)node.textContent=text;if(parent)parent.append(node);return node;};
const button=(label,fn,parent,cls='')=>{const b=el('button',label,parent);b.type='button';if(cls)b.className=cls;b.onclick=fn;return b;};
const apiUrl=(base,path)=>String(base||'').replace(/\/$/,'')+'/'+path.replace(/^\//,'');
const request=async(url,options)=>{const res=await fetch(url,options);let data;try{data=await res.json();}catch{data={error:res.statusText};}if(!res.ok)throw Error(data.error||('服务返回 '+res.status));return data;};
const jsonPost=(url,data)=>request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
const status=(parent,message,role='status')=>{let node=parent.querySelector('[data-ux-status]');if(!node){node=el('p',null,parent);node.dataset.uxStatus='';node.setAttribute('role',role);node.setAttribute('aria-live','polite');}node.textContent=message;return node;};

function mountTopStatusBar(container,getState,actions={}){
 const root=typeof container==='string'?document.querySelector(container):container;if(!root)throw Error('未找到状态条容器');root.classList.add('ux-topbar');root.replaceChildren();
 const led=el('span','',root);led.className='ux-led';const online=el('strong','',root);const cache=el('span','',root);const pending=el('span','',root);const conflicts=el('span','',root);const sync=button('立即同步',()=>actions.sync?.(),root);const guide=button('3分钟快速验收',()=>{actions.openSandboxGuide?.();root.dispatchEvent(new CustomEvent('ux:open-sandbox-guide',{bubbles:true}));},root,'ux-primary');
 let alive=true;
 async function refresh(){try{const s=await getState?.()||{};if(!alive)return;const on=navigator.onLine;led.classList.toggle('is-online',on);led.classList.toggle('is-offline',!on);online.textContent=on?'在线':'离线';const ready=Boolean(s.offlineReady??s.cacheReady??s.localReady);cache.textContent=ready?'本地缓存：就绪':'本地缓存：未就绪';pending.textContent='待同步事件：'+Number(s.pending??0);const count=s.pendingConflicts??s.conflicts?.filter?.(x=>!x.resolved)?.length??0;conflicts.textContent='待裁决冲突：'+Number(count);sync.disabled=!on||!actions.sync;sync.title=on?'同步本院记录':'联网后可同步';}catch(error){status(root,'状态暂不可用：'+error.message);}}
 const onlineEvent=()=>refresh();window.addEventListener('online',onlineEvent);window.addEventListener('offline',onlineEvent);refresh();
 return {refresh,destroy(){alive=false;window.removeEventListener('online',onlineEvent);window.removeEventListener('offline',onlineEvent);root.replaceChildren();}};
}

function mountSandboxGuide(container,actions={}){
 const root=typeof container==='string'?document.querySelector(container):container;if(!root)throw Error('未找到快速验收容器');root.classList.add('ux-guide');root.replaceChildren();
 const head=el('div',null,root);head.className='ux-guide-head';el('strong','老师 3 分钟快速验收引导条',head);const toggle=button('收起',()=>{body.hidden=!body.hidden;toggle.textContent=body.hidden?'展开':'收起';},head);button('重置进度',()=>{checks.forEach(x=>x.checked=false);renderProgress();},head,'');
 const body=el('div',null,root),intro=el('p','依次完成五步；可随时收起本引导。',body);intro.className='ux-muted';const progress=el('p','已完成 0 / 5',body);progress.className='ux-progress-text';const list=el('ol',null,body);list.className='ux-checklist';const checks=[];
 const steps=[['打开典型病例施测','openTypicalCase'],['打开适老受试双屏并试用计时 / 指导语','openPatientScreen'],['查看分值解释与原卷页码溯源','showScoreExplain'],['模拟断网与人可读冲突裁决','showConflict'],['体验共享数据集导入导出与临床报告打印','showDatasetAndReport']];
 function renderProgress(){const n=checks.filter(c=>c.checked).length;progress.textContent='已完成 '+n+' / 5';}
 steps.forEach(([label,key],i)=>{const li=el('li',null,list),wrap=el('label',null,li),input=el('input',null,wrap);input.type='checkbox';input.onchange=renderProgress;checks.push(input);const text=el('span','',wrap);text.append(document.createTextNode('0'+(i+1)+'　'+label));button('开始',async()=>{try{if(typeof actions[key]!=='function')throw Error('此步骤尚未连接工作台操作');await actions[key]();input.checked=true;renderProgress();}catch(error){status(root,'这一步暂未完成：'+error.message,'alert');}} ,li);});
 const seed=button('一键载入演示病例',async()=>{seed.disabled=true;try{const data=await jsonPost(apiUrl(actions.apiBase||'/api','sandbox/seed'),{});status(root,data.message||'演示病例已准备好。');await actions.onSeed?.(data);}catch(error){status(root,'演示病例服务暂不可用：'+error.message,'alert');}finally{seed.disabled=false;}},body,'ux-primary');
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
  const visible=f=>!f.when||f.when(answers);const hasValue=f=>{const v=answers[f.id];return v!==undefined&&v!==null&&v!=='';};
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
 const parts=assessmentResult.parts||[];const names=['执行功能','词语流畅性','定向','计算','抽象','延迟回忆','视知觉','命名','注意 · 白底','注意 · 黑底'];const earned=parts.map((score,i)=>({name:names[i]||('分项 '+(i+1)),score:Number(score)||0,max:[1,2,6,3,3,5,3,4,1,2][i]||1}));const refs=[...(Array.isArray(sourceRefs)?sourceRefs:[sourceRefs])].filter(Boolean).map(r=>typeof r==='string'?r:[r.label||r.title||r.source||'原卷',r.page?'p'+r.page:''].filter(Boolean).join(' '));const pending=['未作答 '+Number(assessmentResult.unanswered??0)+' 项','拒答 '+Number(assessmentResult.refused??0)+' 项','中断 '+Number(assessmentResult.interrupted??0)+' 项'];
 return '<section class="ux-score-card"><h2>分值解释</h2><p class="ux-score-total">原始分：<strong>'+esc(assessmentResult.score??'待补齐')+'</strong></p><p>规则摘要：'+esc(assessmentResult.detail||'分值须结合完整记录与原量表规则复核。')+'</p>'+(earned.length?'<ul class="ux-score-parts">'+earned.map(x=>'<li><span>'+esc(x.name)+'</span><span>'+esc(x.score)+' / '+esc(x.max)+'</span><meter min="0" max="'+esc(x.max)+'" value="'+esc(Math.min(x.score,x.max))+'"></meter></li>').join('')+'</ul>':'')+'<p><strong>低学历说明：</strong>显示原始分。MoCA-B 课程实现不加教育分；教育节点仅供医护参考并核对原卷。</p><p><strong>提示找回：</strong>延迟回忆仅“自由找回”计分，分类或多选提示后找回不计分。</p><p>'+pending.map(esc).join('　·　')+'</p>'+(refs.length?'<p class="ux-source-refs"><strong>原卷页码：</strong>'+refs.map(esc).join('；')+'</p>':'<p class="ux-source-refs">尚未提供原卷页码引用。</p>')+'<p class="ux-sign-warning">待临床签核：本卡片仅作施测辅助，不构成诊断或临床结论。</p></section>';
}

function renderReadableConflictCard(conflict={},onResolve=()=>{}){
 const labels=conflict.labels||conflict.questionNames||{};const key=String(conflict.key||conflict.field||'unknown');const title=labels[key]||conflict.question||key;const local=conflict.local??conflict.candidate_value??conflict.localValue;const remote=conflict.remote??conflict.head_value??conflict.remoteValue;const localAt=conflict.localAt||conflict.candidateAt||conflict.candidate_time||'时间未提供';const remoteAt=conflict.remoteAt||conflict.headAt||conflict.head_time||'时间未提供';const localDevice=conflict.localDevice||conflict.candidateDevice||'本机提交';const remoteDevice=conflict.remoteDevice||conflict.headDevice||'院内版本';const id=conflict.id||conflict.conflictId;
 const values=v=>typeof v==='string'?v:JSON.stringify(v??'未记录',null,2);
 const card=el('article');card.className='ux-conflict-card';const head=el('header',null,card);el('strong','待裁决：'+title,head);el('span','字段 '+key,head);const grid=el('div',null,card);grid.className='ux-conflict-grid';
 for(const [label,value,device,time] of [['本机提交值',local,localDevice,localAt],['院内版本值',remote,remoteDevice,remoteAt]]){const section=el('section',null,grid);el('h3',label,section);el('pre',values(value),section);el('p',device+' · '+time,section);}
 const impact=el('p','采纳版本会决定该题的当前临床记录；另一版仍应按系统冲突留痕保存，裁决后请复核相关分值。',card);impact.className='ux-impact';const buttons=el('div',null,card);buttons.className='ux-actions';button('采纳本机提交值',()=>onResolve('candidate',id,conflict),buttons);button('保留院内版本',()=>onResolve('head',id,conflict),buttons);return card;
}

function openPrintableReportModal(reportData={}){
 const old=document.querySelector('#ux-report-dialog');old?.remove();const d=el('dialog');d.id='ux-report-dialog';d.className='ux-report-dialog';const body=el('article',null,d);body.className='ux-print-report';el('p','临床评估摘要',body).className='ux-report-kicker';el('h1',reportData.title||'认知评估记录摘要',body);el('p','档案编号：'+(reportData.patientCode||'已脱敏')+'　·　量表：'+(reportData.kind||'未提供')+'　·　日期：'+(reportData.date||'未提供'),body);
 if(reportData.profile){const p=el('section',null,body);el('h2','脱敏档案',p);el('p',reportData.profile,p);}
 const parts=reportData.parts||reportData.result?.parts||[];if(parts.length){const section=el('section',null,body);el('h2','量表分项',section);const graph=el('div',null,section);graph.className='ux-report-bars';parts.forEach((v,i)=>{const item=el('div',null,graph);item.className='ux-report-bar';const label=el('span',reportData.partNames?.[i]||('分项 '+(i+1)),item);const track=el('span',null,item);track.className='ux-bar-track';const fill=el('i',null,track);fill.style.width=Math.max(0,Math.min(100,Number(v)/(reportData.maxima?.[i]||Math.max(1,Number(v)))*100))+'%';el('strong',String(v),item);});}
 const sources=reportData.sourceRefs||reportData.subscaleDetails?.map(x=>x.source).filter(Boolean)||[];if(sources.length){const section=el('section',null,body);el('h2','来源依据',section);sources.forEach(source=>el('p',source,section));}
 const missing=reportData.missing||[],checks=reportData.checks||[];if(missing.length||checks.length){const section=el('section',null,body);el('h2','缺失与待核对提醒',section);[...missing,...checks].forEach(item=>el('p','• '+item,section));}
 if(reportData.summary)el('p',reportData.summary,body);el('p','本报告根据本机课程记录生成，供临床人员复核。不能替代完整病史、规范施测、临床判断或诊断。',body).className='ux-disclaimer';const actions=el('div',null,d);actions.className='ux-dialog-actions';button('打印 / 导出 PDF',()=>window.print(),actions,'ux-primary');button('关闭',()=>d.close(),actions);document.body.append(d);d.showModal();d.addEventListener('close',()=>d.remove(),{once:true});return d;
}

function mountSharedDatasetPanel(container,apiBase='/api',options={}){
 const root=typeof container==='string'?document.querySelector(container):container;if(!root)throw Error('未找到共享数据集容器');root.classList.add('ux-dataset');root.replaceChildren();el('h2','共享数据集导入与导出',root);el('p','支持 CSV / JSON。导入前先预检字段映射、警告和拒收行。',root);const drop=el('div','拖放文件到这里，或选择文件',root);drop.className='ux-dropzone';drop.tabIndex=0;const file=el('input',null,root);file.type='file';file.accept='.csv,.json,text/csv,application/json';const choose=button('选择 CSV / JSON',()=>file.click(),root);const sample=button('载入内置脏 CSV 示例',()=>{const csv='patient_code,visit_date,scale,score,status,details\nDEMO-001,2026-12-10,MoCA-B,21,completed,"{\"delay.桃花\":\"自由找回\"}"\n,2026-12-10,CDR,2,draft,{}\nDEMO-003,2026-12-10,ADAS,not-a-score,odd,{}\n';stage(new File([csv],'demo-dataset.csv',{type:'text/csv'}));},root);const output=el('section',null,root);let stagedFile=null,dryResult=null;
 function stage(f){stagedFile=f;dryResult=null;output.replaceChildren();status(output,'已选择 '+f.name+'（'+f.size+' 字节），请执行预检。');}
 file.onchange=()=>{if(file.files?.[0])stage(file.files[0]);};drop.ondragover=e=>{e.preventDefault();drop.classList.add('is-dragging');};drop.ondragleave=()=>drop.classList.remove('is-dragging');drop.ondrop=e=>{e.preventDefault();drop.classList.remove('is-dragging');if(e.dataTransfer.files[0])stage(e.dataTransfer.files[0]);};
 const preview=button('预检导入',async()=>{if(!stagedFile){status(output,'请先选择文件或载入示例。','alert');return;}preview.disabled=true;try{const isCsv=stagedFile.name.toLowerCase().endsWith('.csv');const payload={content:await stagedFile.text(),format:isCsv?'csv':'json',dry_run:true,source_group:'workbench'};dryResult=await jsonPost(apiUrl(apiBase,'shared-dataset/import'),payload);dryResult.format=payload.format;drawPreview();}catch(error){status(output,'预检失败：'+error.message,'alert');}finally{preview.disabled=false;}},root);
 function drawPreview(){output.replaceChildren();const map=dryResult.column_mapping||{};el('h3','字段映射',output);const table=el('table',null,output);table.innerHTML='<thead><tr><th>来源字段</th><th>目标字段</th></tr></thead><tbody>'+Object.entries(map).map(([a,b])=>'<tr><td>'+esc(a)+'</td><td>'+esc(b)+'</td></tr>').join('')+'</tbody>';const warnings=dryResult.warnings||[];el('h3','预检警告 · '+warnings.length,output);warnings.forEach(w=>el('p',typeof w==='string'?w:JSON.stringify(w),output));const rejected=dryResult.rejected_rows||[];el('h3','拒收行 · '+rejected.length,output);rejected.slice(0,30).forEach(row=>el('pre',JSON.stringify(row),output));el('p','可导入 '+Number(dryResult.valid_count||0)+' 行。',output);button('确认导入',async()=>{try{const result=await jsonPost(apiUrl(apiBase,'shared-dataset/import'),{content:await stagedFile.text(),format:dryResult.format,source_group:'workbench'});status(output,'导入完成：'+Number(result.imported_count||0)+' 行；'+(result.status||'')+(result.duplicate?'（重复包）':''));dryResult=null;await options.onImported?.(result);}catch(error){status(output,'导入失败：'+error.message,'alert');}},output,'ux-primary');}
 button('下载标准 JSON 包',async()=>{try{const pack=await request(apiUrl(apiBase,'shared-dataset/export?format=json'));download(pack,'shared-dataset.json','application/json');}catch(error){status(output,'JSON 导出暂不可用：'+error.message,'alert');}},root);
 button('下载 CSV 套件',async()=>{try{const pack=await request(apiUrl(apiBase,'shared-dataset/export?format=csv_bundle'));const files=pack.files||{};Object.entries(files).forEach(([name,content],i)=>setTimeout(()=>download(content,name,name.endsWith('.json')?'application/json':'text/csv;charset=utf-8'),i*250));status(output,'CSV 套件已生成：'+Object.keys(files).join('、'));}catch(error){status(output,'CSV 套件导出暂不可用：'+error.message,'alert');}},root);
 return {destroy(){root.replaceChildren();}};
}
function download(data,name,type){const blob=data instanceof Blob?data:new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],{type:type||'application/json'});const url=URL.createObjectURL(blob);const a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

window.ADWorkbenchUX={mountTopStatusBar,mountSandboxGuide,mountAssessmentAssist,renderScoreExplainCard,renderReadableConflictCard,openPrintableReportModal,mountSharedDatasetPanel};
})();

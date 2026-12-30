'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Store.uuid(), kinds=['SCD','MoCA-B','CDR','ADAS'];
let site=sessionStorage.getItem('site')||'A', view='home', active='', state, scoreMode=false, pressed='', writing=0, nt, epoch=0;
let uxStatus, uxGuide, assistObserver;
const patientNoticeChannel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('ad-patient-notice'):null;
function updatePauseButton(){
 const paused=JSON.parse(localStorage.getItem('patient-notice')||'null')?.type==='break';
 const button=$('#patient-break');
 if(button)button.textContent=paused?'恢复受试端界面':'向受试端发送休息提示';
 return paused;
}
window.addEventListener('storage',e=>{if(e.key==='patient-notice')updatePauseButton()});
const fmtDate=d=>d?new Date(d).toLocaleString('zh-CN',{hour12:false}):'—';
function fieldLabels(kind){const map={'@assessment':'建立评估档案','__status':'评估状态','__score':'评估总分','__review':'临床复核留痕','__researchConsent':'课程研究统计授权'};(Clinical.stages[kind]||[]).flatMap(st=>st.fields).forEach(f=>{map[f.id]=f.label;});return map;}
function openPatientTimeline(pid){const p=state?.patients?.find(x=>x.id===pid);if(!p||!window.ADWorkbenchUX?.openPatientTimelineModal){notice('暂无可查看的随访档案');return;}const list=(state.assessments||[]).filter(x=>x.patient===pid);ADWorkbenchUX.openPatientTimelineModal(p,list,state.answers||{},aid=>{active=aid;go('work');},state.reconcile);}
async function openAssessmentAudit(a,s){
 if(!window.ADWorkbenchUX?.openAuditTrailModal)return;
 let data;
 try{
  if(navigator.onLine){
   const params=new URLSearchParams({site:s,assessment:a.id});
   const res=await ADSession.request('/api/audit?'+params,{cache:'no-store'});
   if(res.ok)data=await res.json();
  }
 }catch{ /* The device log remains available when the service cannot be reached. */ }
 if(!data?.assessment){
  data=await Store.localAudit(s,a.id,a.generation);
 }else if(a.generation&&data.events.find(e=>e.key==='@assessment')?.value?.assessment?.generation!==a.generation){
  notice('病例已重置，请刷新后再查看审计。');return;
 }
 ADWorkbenchUX.openAuditTrailModal(data,fieldLabels(a.kind));
}
window.openAssessmentAudit=openAssessmentAudit;window.fieldLabels=fieldLabels;
function notice(t){$('#notice').textContent=t;clearTimeout(nt);nt=setTimeout(()=>$('#notice').textContent='',4300)}
function bad(e){notice('未完成：'+(e.message||e));console.error(e)}
function click(id,fn){document.getElementById(id)?.addEventListener('click',e=>Promise.resolve().then(()=>fn(e)).catch(bad))}
function download(obj,name){const u=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function dialog(title,html,submit,label='保存'){const d=document.createElement('dialog');d.innerHTML='<form><h2>'+esc(title)+'</h2>'+html+'<div class="actions"><button type="submit">'+esc(label)+'</button><button type="button" class="cancel">取消</button></div><div role="alert"></div></form>';document.body.append(d);d.querySelector('.cancel').onclick=()=>d.close();d.onclose=()=>d.remove();d.querySelector('form').onsubmit=async e=>{e.preventDefault();const btn=d.querySelector('[type=submit]');btn.disabled=true;try{await submit(new FormData(e.target));d.close()}catch(err){d.querySelector('[role=alert]').textContent=err.message}finally{btn.disabled=false}};d.showModal()}
function txt(name,label,attrs=''){return '<label>'+label+'<input name="'+name+'" '+attrs+'></label>'}
function sel(name,label,options){return '<label>'+label+'<select name="'+name+'">'+options.map(([v,l])=>'<option value="'+esc(v)+'">'+esc(l)+'</option>').join('')+'</select></label>'}
async function refresh(){const s=site,n=++epoch;const data=await Store.load(s);if(s!==site||n!==epoch)return;state=data;$('#site').value=site;document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-current',b.dataset.view===view?'page':'false'));if(view==='home')home();else if(view==='work')work();else if(view==='data')Exchange.render($('#main'),site,state);else guide();uxStatus?.refresh()}
function setScoreMode(on){
 scoreMode=on;pressed='';
 const button=$('#mode');
 if(button)button.textContent='评分热键：'+(on?'开（Esc 退出）':'关');
}
function go(v){if(writing){notice('正在写入本机，请稍候');return}setScoreMode(false);view=v;refresh().catch(bad)}
function patientLabel(p){return p?.duplicate?p.code+' · 同号待人工核对 · '+p.id:p?.code||'编号待补'}
function syncMessage(r){
 if(r.invalid.length)return '已隔离 '+r.invalid.length+' 条未接收记录，原文保留在本机备份，请核对';
 if(r.conflicts.length||state.issues.some(i=>!i.error))return '同步后仍有分歧待裁决，请到数据中心核对';
 return r.pending?'仍有 '+r.pending+' 条待同步':'本院同步完成';
}
async function beforeSeed(){
 const data=await Store.load('A');
 if(!data.dirty.some(id=>['sandbox-demo-moca','sandbox-demo-cdr','sandbox-demo-sync'].includes(id)))return true;
 if(!confirm('演示病例有未上传改动。确定先下载本机备份并重置？取消可保留现状。'))return false;
 await Store.backup('A');return true;
}
function newPatient(){dialog('建立模拟档案','<p class="muted">只填写课程编号，不录入姓名或证件号。</p><div class="formgrid">'+txt('code','院内模拟编号','required maxlength="40" placeholder="例如 DEMO-001"')+txt('years','教育年数','type="number" min="0" max="40"')+sel('education','已确认教育层别',[['','未确认'],['文盲/小学','文盲 / 小学'],['中学','中学'],['大学','大学']])+'</div>',async f=>{const code=f.get('code').trim();if(!code||state.patients.some(p=>p.code===code))throw Error('编号为空或已在本院使用');await Store.addPatient(site,{id:uid(),code,education:f.get('education'),years:f.get('years'),created:new Date().toISOString()});await refresh();notice('模拟档案已存本机')})}
function newAssessment(pid){if(!state.patients.length){newPatient();return}const pp=state.patients.slice().sort((a,b)=>(b.id===pid)-(a.id===pid));const coreOpts=['SCD','MoCA-B','CDR','ADAS'].map(k=>'<option value="'+esc(k)+'">'+esc(k)+'</option>').join('');const extOpts=(Clinical.extraKinds||[]).map(k=>'<option value="'+esc(k)+'">'+esc(Clinical.kindTitle(k))+'</option>').join('');const kindSel='<label>量表<select name="kind"><optgroup label="核心定制量表（含规则计分与双屏）">'+coreOpts+'</optgroup>'+(extOpts?'<optgroup label="基线与扩展量表（v1.0.0 全 26 表 943 字段）">'+extOpts+'</optgroup>':'')+'</select></label>';dialog('开始评估','<div class="formgrid">'+sel('patient','受试者',pp.map(p=>[p.id,patientLabel(p)]))+sel('visit','访视',[['reuse','沿用该患者最近访视（首次则新建）'],['new','新建一次访视']])+kindSel+txt('staff','模拟记录员','required value="评估员01" maxlength="32"')+txt('informant','本次知情者关系','placeholder="无 / 配偶 / 其他" maxlength="32"')+'</div><label><input type="checkbox" required> 已确认本次课程模拟施测</label><label><input name="research" type="checkbox"> 允许本次评估用于课程两院统计</label>',async f=>{const patient=f.get('patient'),prev=state.assessments.filter(a=>a.patient===patient).sort((a,b)=>String(b.created).localeCompare(String(a.created)))[0],person=state.patients.find(p=>p.id===patient),a={id:uid(),patient,visit:f.get('visit')==='reuse'&&prev?prev.visit:uid(),kind:f.get('kind'),created:new Date().toISOString(),version:Clinical.clinicalVersion,education:person.education,staff:f.get('staff').trim(),informant:f.get('informant').trim(),researchConsent:f.has('research')};if(!a.staff)throw Error('请填写记录员');await Store.addAssessment(site,a);active=a.id;go('work')},'进入施测')}
function initUx(){if(!window.ADWorkbenchUX)return;const hasAsset=x=>(Clinical.stages[x.kind]||[]).some(st=>st.asset);async function ensureGuideAssessment(requireStimulus=false){if(writing)throw Error('正在写入本机，请稍候');const cur=state?.assessments?.find(x=>x.id===active);if(cur&&(!requireStimulus||hasAsset(cur))){if(view!=='work'){setScoreMode(false);view='work';await refresh();}return state.assessments.find(x=>x.id===cur.id)||cur;}for(const targetSite of ['A',site]){const loaded=await Store.load(targetSite),list=loaded.assessments||[];const found=list.find(x=>x.id==='sandbox-demo-moca'&&(!requireStimulus||hasAsset(x)))||list.find(x=>x.id.startsWith('sandbox-')&&(!requireStimulus||hasAsset(x)))||list.find(x=>!requireStimulus||hasAsset(x));if(found){site=targetSite;sessionStorage.setItem('site',site);active=found.id;setScoreMode(false);view='work';await refresh();return state.assessments.find(x=>x.id===found.id)||found;}}const msg='请先一键载入演示病例';notice(msg);throw Error(msg);}uxStatus=ADWorkbenchUX.mountTopStatusBar('#ux-status',async()=>{const s=await Store.load(site);let pendingConflicts=0;try{pendingConflicts=(await (await ADSession.request('/api/conflicts?site='+encodeURIComponent(site),{cache:'no-store'})).json()).rows.length}catch{}return {...s,pendingConflicts,offlineReady:!!navigator.serviceWorker?.controller};},{sync:async()=>{const result=await Store.sync(site);await refresh();notice(syncMessage(result))},openSandboxGuide:()=>{const r=$('#ux-sandbox');r.hidden=false;r.scrollIntoView({behavior:'smooth'});}});uxGuide=ADWorkbenchUX.mountSandboxGuide('#ux-sandbox',{apiBase:'/api',beforeSeed,onSeed:async data=>{const r=$('#ux-sandbox');await Store.sync('A');site='A';sessionStorage.setItem('site',site);await refresh();const cases=data.cases||[];r.querySelector('.ux-case-links')?.remove();const list=document.createElement('div');list.className='ux-case-links';cases.forEach(c=>{const b=document.createElement('button');b.type='button';b.textContent=c.title+' · '+c.patient_code;b.onclick=async()=>{site=c.site_id||'A';sessionStorage.setItem('site',site);await Store.sync(site);await refresh();const a=state.assessments.find(x=>x.id===c.assessment_id),p=state.patients.find(x=>x.code===c.patient_code);if(a){active=a.id;go('work')}else if(p)newAssessment(p.id)};list.append(b)});r.append(list);},openTypicalCase:async()=>{if(writing)throw Error('正在写入本机，请稍候');const s=await Store.load('A'),a=s.assessments.find(x=>x.id==='sandbox-demo-moca')||s.assessments.find(x=>x.id.startsWith('sandbox-'));if(!a){const msg='请先一键载入演示病例';notice(msg);throw Error(msg);}site='A';sessionStorage.setItem('site',site);active=a.id;setScoreMode(false);view='work';await refresh();},openPatientScreen:async()=>{const a=await ensureGuideAssessment(true),stages=Clinical.stages[a.kind]||[],sel=$('#clinical select'),idx=sel?Number(sel.value):0,step=stages[idx]?.asset?stages[idx]:stages.find(st=>st.asset);if(!step?.asset)throw Error('当前量表无受试端图版');const stepIdx=stages.indexOf(step);if(sel&&stepIdx>=0&&Number(sel.value)!==stepIdx){sel.value=String(stepIdx);sel.dispatchEvent(new Event('change',{bubbles:true}));}showStimulus('assets/'+step.asset+'.png',a.id,site,a.generation);},showScoreExplain:async()=>{await ensureGuideAssessment(false);$('#ux-score-root')?.scrollIntoView({behavior:'smooth',block:'start'});},showConflict:async()=>{if(writing)throw Error('正在写入本机，请稍候');setScoreMode(false);view='data';await refresh();},showDatasetAndReport:async()=>{if(writing)throw Error('正在写入本机，请稍候');setScoreMode(false);view='data';await refresh();}});}
function home(){const rows=state.assessments.slice().sort((a,b)=>String(b.created).localeCompare(String(a.created)));$('#main').innerHTML='<div class="hero"><div><p class="eyebrow">中心 '+esc(site)+' / 访视管理</p><h1>访视工作台</h1><p class="lead">建档、开始施测，或接着上次保存的位置继续。</p></div><button class="primary" id="new-p">＋ 建立档案</button></div><div class="stats">'+[[state.patients.length,'本院模拟档案'],[rows.length,'本机评估'],[state.pending,'待同步事件']].map(([n,l])=>'<div class="stat"><b>'+n+'</b>'+l+'</div>').join('')+'</div><div class="panel"><div class="hero"><h2>本院档案</h2><button id="start" '+(!state.patients.length?'disabled':'')+'>开始评估</button></div><label>查找院内编号 <input id="search" type="search" placeholder="输入模拟编号"></label><div id="people"></div></div><section class="panel"><h2>最近评估</h2><div id="records"></div></section>';
function fill(){const q=$('#search').value.trim().toLowerCase(),ps=state.patients.filter(p=>patientLabel(p).toLowerCase().includes(q));$('#people').innerHTML=ps.map(p=>'<div class="item"><div><strong>'+esc(patientLabel(p))+'</strong><small>教育层别：'+esc(p.education||'未确认')+'</small></div><div class="actions"><button data-timeline="'+esc(p.id)+'">随访轨迹</button><button data-p="'+esc(p.id)+'">新建评估</button></div></div>').join('')||'<p class="muted">暂无匹配档案。</p>';$('#records').innerHTML=rows.filter(a=>ps.some(p=>p.id===a.patient)).map(a=>'<div class="item"><div><strong>'+esc(a.kind)+' · '+esc(patientLabel(ps.find(p=>p.id===a.patient)))+'</strong><small>'+esc(fmtDate(a.created))+'　'+esc(a.staff||'')+esc(state.reconcile[a.id]?' · 本机改动待核对':state.corrections[a.id]?' · 退回补正':state.submitting[a.id]?' · 待同步':state.issues.find(i=>i.assessment===a.id)?.error|| (state.issues.some(i=>i.assessment===a.id)?' · 待裁决':''))+'</small></div><button data-a="'+esc(a.id)+'">'+(state.reconcile[a.id]?'查看待核对记录':state.answers[a.id]?.__status==='signed'?'查看复核':'继续评估')+'</button></div>').join('')||'<p class="muted">暂无评估记录。</p>'}
fill();$('#search').oninput=fill;$('#people').onclick=e=>{if(e.target.dataset.p)newAssessment(e.target.dataset.p);else if(e.target.dataset.timeline)openPatientTimeline(e.target.dataset.timeline)};$('#records').onclick=e=>{if(e.target.dataset.a){active=e.target.dataset.a;go('work')}};click('new-p',newPatient);click('start',()=>newAssessment())}
function work(){assistObserver?.disconnect();assistObserver=null;const a=state.assessments.find(x=>x.id===active);if(!a){go('home');return}const p=state.patients.find(x=>x.id===a.patient),ans=state.answers[a.id]??=Object.create(null),s=site,versions=state.versions[a.id]||{},pending=state.submitting[a.id],closed=ans.__status==='signed';
const issues=state.issues.filter(i=>i.assessment===a.id);
const reconcile=state.reconcile[a.id],correction=state.corrections[a.id],completed=ans.__status==='completed';
const statusText=reconcile?'本机改动待核对 · 暂锁':pending?'待同步 · 本机暂锁':closed?'已复核 · 只读':completed?'已提交复核':correction?'退回补正 · 草稿':'本机草稿';
$('#main').innerHTML='<p class="eyebrow">'+esc(site)+' 院 / '+esc(a.kind)+' / '+esc(a.version||'课程版')+'</p><div class="hero"><div><h1>'+esc(a.kind)+' 施测记录</h1><div>'+esc(patientLabel(p)||a.patient)+'　·　访视 '+esc(a.visit.slice(0,8))+'　·　记录员 '+esc(a.staff||'未登记')+'</div></div><button id="back">返回访视</button></div><div class="actions"><button id="mode">评分热键：关</button><button id="media">本机材料</button><button id="patient-break">向受试端发送休息提示</button><button id="patient-timeline">随访轨迹</button><button id="audit-trail">溯源审计</button><button id="clinical-report">生成临床摘要 / 打印</button><button id="review">'+(closed?'查看复核记录':'复核本次记录')+'</button><span id="saved" class="badge">'+statusText+'</span></div><div id="ux-assist-root"></div><div id="clinical" class="panel"></div><div id="ux-score-root"></div>';
setScoreMode(false);
if(correction){
 const note=document.createElement('p');
 note.textContent='退回补正（'+correction.by+'） · '+correction.reason;
 $('#saved').after(note);
}
let issueAlert=null;
function renderIssueAlert(){
 const activeIssues=[...(reconcile?[{key:'__status',error:'本机有未上传的编辑，当前分值不代表院内提交或签核结果。请同步后核对。'}]:[]),...state.issues.filter(i=>i.assessment===a.id)];
 if(!activeIssues.length){issueAlert?.remove();issueAlert=null;return;}
 if(!issueAlert){issueAlert=document.createElement('p');issueAlert.setAttribute('role','alert');$('#saved').after(issueAlert);}
 issueAlert.textContent=activeIssues.map(i=>(fieldLabels(a.kind)[i.key]||i.key)+' · '+(i.error||'分歧待裁决，请到数据中心核对')).join('。');
}
renderIssueAlert();
if(pending||reconcile)$('#review').disabled=true;
if(reconcile)$('#review').textContent='待核对';
const clinical=$('#clinical');
const stageList=Clinical.stages[a.kind]||[];
const assist=document.createElement('div');$('#ux-assist-root').appendChild(assist);
const currentStepIndex=()=>{const sel=$('#clinical select');const n=sel?Number(sel.value):0;return Number.isInteger(n)&&n>=0?n:0;};
let assistCtrl=null;
function syncUxPanels(){
 if(active!==a.id||!clinical.isConnected)return;
 const score=Clinical.summary(a.kind,ans),values=Clinical.valuesOf(ans);
 assistCtrl?.update({assessment:a,answers:values,stages:stageList,stepIndex:currentStepIndex()});
 const scoreRoot=$('#ux-score-root');
 if(scoreRoot)scoreRoot.innerHTML=ADWorkbenchUX.renderScoreExplainCard({...score,kind:a.kind,education:a.education,answers:values,...Clinical.answerCounts(a.kind,ans)},stageList.map(st=>st.source));
}
async function save(key,value){if(closed||completed||pending||reconcile||submitting)throw Error('该评估已复核');writing++;try{const event=await Store.save(s,a,key,value,versions[key]??null);versions[key]=event.id;ans[key]=value;state.issues=state.issues.filter(i=>!(i.assessment===a.id&&i.key===key&&i.error));if(!state.dirty.includes(a.id))state.dirty.push(a.id);if(active===a.id){if($('#saved'))$('#saved').textContent='已存本机 · '+new Date().toLocaleTimeString('zh-CN');renderIssueAlert();}syncUxPanels();uxStatus?.refresh()}catch(e){bad(e);throw e}finally{writing--}}
const role=ADSession.user.role;
let submitting=false;
async function submitRecord(snapshot,result,review){
 if(writing||submitting)throw Error('正在写入本机，请稍候');
 if(!result.complete)throw Error('请先补齐演示范围内的必填记录');
 submitting=true;writing++;
 try{
  const event=await Store.submit(s,a.id,snapshot,result.score,review);
  setScoreMode(false);
  let receipt;
  if(navigator.onLine){
   try{receipt=await Store.sync(s)}catch{ /* The envelope stays queued until the pull succeeds. */ }
  }
  await refresh();
  if(state.submitting[a.id])notice('已存本机，待同步');
  else if(receipt?.conflicts.some(c=>c.candidate===event.id)||state.issues.some(i=>i.assessment===a.id&&!i.error))
   notice('此次提交有分歧待裁决，请核对最新作答后重新复核');
  else if(state.versions[a.id]?.__status===event.id)
   notice(review?'课程记录已复核':'已提交本院复核');
  else notice('未确认提交，请核对院内记录');
 }finally{writing--;submitting=false}
}
if(completed&&!pending&&!reconcile&&['reviewer','admin','demo'].includes(role)){
 const button=document.createElement('button');
 button.id='return-correction';button.textContent='退回补正';
 $('#review').after(button);
 button.onclick=()=>{
  const snapshot={...versions};
  dialog('退回补正',txt('reason','退回原因','required maxlength="500"'),async f=>{
   const reason=f.get('reason').trim();
   if(!reason)throw Error('请填写退回补正原因');
   await Store.returnForCorrection(s,a.id,snapshot,reason);
   try{await Store.sync(s);await refresh();notice('已退回补正，录入员同步后可更正并重提')}
   catch{notice('院内已退回补正，请重新同步本机记录')}
  },'确认退回');
 };
}
if(role==='clinician'&&!closed&&!reconcile){
 const submit=$('#review');
 submit.textContent=ans.__status==='completed'?'已提交复核':'提交复核';
 submit.disabled=!!pending||ans.__status==='completed';
 submit.onclick=async()=>{
  try{
   await submitRecord({...versions},Clinical.summary(a.kind,ans));
  }catch(e){bad(e)}
 };
}
Clinical.render(clinical,{assessment:a,site:s,answers:ans,readOnly:!!pending||!!reconcile||closed||role==='reviewer'||completed,save,stimulus:url=>showStimulus(url,a.id,s,a.generation),media:()=>MediaUI.open(a.id,s,a.generation)});
assistCtrl=ADWorkbenchUX.mountAssessmentAssist(assist,{assessment:a,answers:Clinical.valuesOf(ans),stages:stageList,root:$('#main'),stepIndex:currentStepIndex(),onNavigate:i=>{const select=$('#clinical select');if(select){select.value=String(i);select.dispatchEvent(new Event('change',{bubbles:true}))}}});
syncUxPanels();
assistObserver=new MutationObserver(()=>syncUxPanels());
assistObserver.observe(clinical,{childList:true});
updatePauseButton();
click('patient-break',()=>{
 const paused=!updatePauseButton();
 const payload={type:paused?'break':'resume',text:paused?'施测者提示：请休息或暂停，按需要告知医护人员。':'',at:Date.now()};
 localStorage.setItem('patient-notice',JSON.stringify(payload));patientNoticeChannel?.postMessage(payload);
 updatePauseButton();notice(paused?'已发送休息提示到本机受试端':'已通知本机受试端继续施测');
});
click('patient-timeline',()=>openPatientTimeline(a.patient));
click('audit-trail',()=>openAssessmentAudit(a,s));
click('clinical-report',async()=>{
 if(writing)throw Error('正在写入本机，请稍候');
 const local=await Store.load(s),record=local.assessments.find(row=>row.id===a.id);
 if(!record||record.generation!==a.generation){notice('病例已重置，请刷新后再打印。');return}
 const current=local.answers[record.id]||{};
 // Match json.dumps([site, patient], ensure_ascii=False), including the separator space.
 const identity='['+JSON.stringify(s)+', '+JSON.stringify(record.patient)+']';
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity));
 const code='院内-'+Array.from(new Uint8Array(bytes).slice(0,5),v=>v.toString(16).padStart(2,'0')).join('');
 const version=local.reconcile[a.id]?'本机改动待核对 · 非院内签核结果':local.dirty.includes(a.id)?'本机草稿 · 尚未同步':local.issues.some(i=>i.assessment===a.id)?'本机记录 · 待核对':current.__status==='signed'?'院内已签核':'本机记录';
 ADWorkbenchUX.openPrintableReportModal({title:'认知评估记录摘要',patientCode:code,kind:record.kind,date:fmtDate(record.created),
  profile:code+' · '+s+' · '+version,...Clinical.printable(record.kind,current)});
});
click('mode',()=>{if(closed||completed||pending||reconcile||role==='reviewer')return;setScoreMode(!scoreMode);if(scoreMode)$('#mode').focus()});click('back',()=>go('home'));click('media',()=>MediaUI.open(a.id,s,a.generation));if(!reconcile&&(role!=='clinician'||closed))click('review',()=>{if(closed){dialog('本次复核留痕','<p>记录员：'+esc(ans.__review?.by)+'<br>时间：'+esc(fmtDate(ans.__review?.at))+'<br>摘要：'+esc(ans.__review?.detail)+'</p>',async()=>{},'关闭');return}if(writing)throw Error('正在写入本机，请稍候');const r=Clinical.summary(a.kind,ans),snapshot={...versions};dialog('复核本次课程记录','<p>'+esc(r.detail)+'</p><p>院内确认签核后，当前课程记录将设为只读。CDR / ADAS 的复核范围仅为已实现的演示片段。</p>'+txt('by','复核人',ADSession.user.demo?'required maxlength="32"':'readonly value="'+esc(ADSession.user.account)+'"'),async f=>{if(!r.complete)throw Error('请先补齐演示范围内的必填记录');const by=f.get('by').trim();if(!by)throw Error('请填写复核人');await submitRecord(snapshot,r,{by,at:new Date().toISOString(),detail:r.detail,version:a.version})},'确认复核')})}
document.addEventListener('keydown',e=>{if(!state)return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!writing&&!document.querySelector('dialog[open]')){e.preventDefault();go('home');setTimeout(()=>$('#search')?.focus(),80);return}if(e.key==='Escape'){setScoreMode(false);return}if(view!=='work'||!scoreMode||e.repeat||e.isComposing||pressed||writing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!document.hasFocus()||document.querySelector('dialog[open]')||e.target.closest('input,textarea,select,[contenteditable=true]'))return;const m=/^(?:Numpad|Digit)([0-5])$/.exec(e.code);if(!m)return;e.preventDefault();const keys=[...document.querySelectorAll('#clinical [data-score-key="'+m[1]+'"]')].filter(b=>!b.disabled&&b.getClientRects().length);if(keys.length!==1){notice('请先选定一道可用按键评分的题');return}pressed=e.code;keys[0].click()});window.addEventListener('keyup',e=>{if(pressed===e.code)pressed=''});window.addEventListener('blur',()=>{setScoreMode(false)});
function guide(){$('#main').innerHTML='<p class="eyebrow">课程手册 / 现场操作</p><h1>操作与依据</h1><div class="panel"><h2>五分钟上手</h2><ol><li>选择院区并建立虚构编号，在同一访视中选择需要的量表。</li><li>点击题项录入；需要盲按时开启评分热键，按数字 0–5。输入文字或打开对话框时热键停用。</li><li>先联网打开应用并准备离线资源，再模拟断网。看到“已存本机”后可关页；恢复后回数据中心同步。</li><li>受试者只看刺激窗口。本机材料不进入研究交换包。</li><li>在数据中心复核冲突后导出授权包，重新导入核对分院计数；可随时通过“溯源审计”核验 SHA-256 签核快照。</li></ol></div><div class="panel"><h2>临床歧义与规则签核台账</h2><p class="muted">下列边界与仓库 <code>docs/requirements/歧义签核表.csv</code> 保持同步；未获临床负责人签核前一律采取保守策略，不通过默认代码顺序隐藏决策。</p><div id="ux-signoff-root"></div></div><div class="panel"><h2>快捷键与材料溯源</h2><ul><li><strong>Ctrl / Cmd + K</strong>：快速返回访视工作台并聚焦编号检索框。</li><li><strong>评分热键 + 数字 0–5</strong>：在单题/聚焦题块内快速盲按录入；<strong>Esc</strong> 立即退出热键模式。</li></ul><p>F1 为 33 页基线册，F2 和 F3 为刺激图版，F4 为操作说明，F5 为 CDR，F6 为 ADAS-cog。<a href="sources/index.html" target="_blank" rel="noopener">查看六份原件的逐页索引</a>。</p><p>本机演示未获得临床签核，不用于诊断。缺失、拒答、冲突及分值零须分别解释；不同量表的数值不能直接比较。</p></div>';window.ADWorkbenchUX?.renderSignoffBoard?.('#ux-signoff-root');}
$('#site').onchange=async e=>{if(!state||ADSession.user.site||writing){e.target.value=site;return}site=e.target.value;sessionStorage.setItem('site',site);active='';go('home')};$('#nav').onclick=e=>{if(state&&e.target.dataset.view)go(e.target.dataset.view)};
(async()=>{
 try{
  const res=await fetch('./assets/v1_catalog.json');
  if(res.ok){
   Clinical.registerCatalog(await res.json());
   for(const k of Clinical.extraKinds)if(!kinds.includes(k))kinds.push(k);
  }
 }catch{ /* Core 4 scales remain available even if extended catalog cannot be loaded. */ }
 const user=await ADSession.start();
 if(!user)return;
 if(user.site){site=user.site;$('#site').disabled=true}
 await Store.init();initUx();await refresh();backgroundSync()
})().catch(e=>{$('#main').textContent='工作台启动失败：'+e.message;bad(e)});
// Avoid replacing a form while someone is typing an observation.
function backgroundSync(){
 let busy=false,failures=0,timer;
 async function tick(){
  clearTimeout(timer);
  if(!busy && navigator.onLine && !document.hidden && !writing && view!=='work' && !document.querySelector('dialog[open]')){
   busy=true;const s=site;
   try{const before=await Store.load(s);await Store.sync(s);failures=0;
    if(s===site && view==='home' && !document.querySelector('dialog[open]') && !document.querySelector('#search')?.value){
     const after=await Store.load(s);
     if(before.pending!==after.pending || JSON.stringify(state?.assessments)!==JSON.stringify(after.assessments) || JSON.stringify(state?.answers)!==JSON.stringify(after.answers))await refresh();
    }
   }catch{failures=Math.min(failures+1,4)}finally{busy=false}
  }
  timer=setTimeout(tick,Math.min(90000,10000*2**failures)+Math.random()*1200)
 }
 window.addEventListener('online',tick);document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick()});tick()
}

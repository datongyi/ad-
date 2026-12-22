'use strict';
window.Exchange=(()=>{
async function api(path,body){const r=await ADSession.request('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});if(!r.ok)throw Error((await r.json()).error||'服务未响应');return r.json()}
function downloadText(text,name,mime='text/csv;charset=utf-8'){const body=mime.startsWith('text/csv')?'\ufeff'+text:text;const u=URL.createObjectURL(new Blob([body],{type:mime}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function render(root,site,state){const params=new URLSearchParams({site}),pname=id=>state.patients.find(p=>p.id===id)?.code||id;
root.innerHTML='<p class="eyebrow">中心 '+esc(site)+' / 同步与查询</p><h1>数据中心</h1><p class="lead">院内记录保留原始作答；跨院统计只接收获准发布的研究投影。</p><div class="panel"><h2>① 院内原始评估</h2><div class="actions"><button class="primary" id="sync">同步本院记录</button><button id="prepare">检查离线准备</button><button id="backup">备份本院到本机</button><button id="restore">恢复本地备份</button></div><p class="muted" id="sync-state">本院待传事件：'+state.pending+'</p></div><section class="panel"><h2>② 跨院加密研究包</h2><div class="actions"><button id="export">导出本院授权包</button><button id="import">导入研究包</button><button id="withdraw">撤回一份评估</button></div><div id="research" class="scroll"></div></section><section class="panel"><h2>③ 班级共享数据集标准导入导出</h2><p>与院内评估和跨院加密包分开存放；导入先预检并展示字段映射、警告和拒收行。</p><div id="ux-shared-dataset"></div><div id="dataset-imports" class="scroll"></div></section><section class="panel"><h2>④ 统一结果库 v1.0.0 导出与操作审计</h2><p>从本地事务投影表 <code>scale_response</code> / <code>scale_result</code> 导出符合课程 v1.0.0 规范的脱敏结果；患者编号已按院区做不可逆摘要。</p><p class="muted" id="unified-summary">正在统计已投影结果…</p><div class="actions"><button id="unified-json">导出统一结果 JSON (v1.0.0)</button><button id="unified-csv-resp">导出答卷表 CSV</button><button id="unified-csv-res">导出明细表 CSV</button><button id="unified-verify" hidden>运行 v1.0.0 SQL 验收</button><button id="refresh-access-audit" hidden>刷新访问审计</button></div><div id="unified-verify-result"></div><div id="access-audit" class="scroll"></div></section><section class="panel"><h2>查询院内评估</h2><form id="filters"><div class="formgrid">'+sel('patient','院内编号',[['','全部档案'],...state.patients.map(p=>[p.id,p.code])])+sel('kind','量表',[['','全部量表'],...kinds.map(k=>[k,k])])+sel('status','状态',[['','全部状态'],['draft','草稿'],['signed','已复核'],['completed','已完成']])+txt('from','开始日期','type="date"')+txt('to','结束日期','type="date"')+txt('min','最低分','type="number" step="any"')+txt('max','最高分','type="number" step="any"')+'</div><button type="submit">查询</button></form><div id="result" class="scroll"></div><button id="more" hidden>下一页</button></section><section class="panel"><h2>同题冲突</h2><p>保留两份原始答案。裁决时需说明采用哪一版以及原因。</p><div id="conflicts"></div></section>';
const local=id=>root.querySelector('#'+id);
const same=()=>document.getElementById('filters')===form,form=local('filters');let cursor=null;
async function refreshImports(){const d=await api('shared-dataset/imports');if(!same())return;local('dataset-imports').innerHTML='<h3>导入历史 · '+d.rows.length+'</h3>'+(d.rows.map(r=>'<p>'+esc(r.source_group||'未命名来源')+' · '+esc(r.format)+' · '+esc(r.record_count)+' 行 · '+esc(r.status)+' · '+esc(fmtDate(r.created))+'</p>').join('')||'<p>暂无共享数据集导入。</p>')}
async function refreshUnified(){const d=await api('unified-results/export?site='+encodeURIComponent(site));if(!same())return;const s=d.summary||{};const parts=Object.entries(s.scales||{}).map(([k,v])=>k+' '+v).join(' · ');local('unified-summary').textContent='本院已投影：'+(s.response_count||0)+' 份公共答卷 · '+(s.result_count||0)+' 条字段明细'+(parts?'（'+parts+'）':'');}
async function refreshAccessAudit(){const d=await api('access-audit?limit=30');if(!same())return;const s=d.summary||{};const rows=(d.rows||[]).map(r=>'<tr><td>'+esc(r.at)+'</td><td>'+esc(r.actor||'匿名')+'</td><td>'+esc(r.role||'—')+'</td><td>'+esc(r.site||'—')+'</td><td>'+esc(r.action)+'</td><td>'+esc(r.status)+'</td></tr>').join('');local('access-audit').innerHTML='<h3>最近访问审计（累计 '+esc(s.total||0)+' 条 · 401 拒绝 '+esc(s.denied_401||0)+' · 403 拒绝 '+esc(s.denied_403||0)+'）</h3>'+(rows?'<table><thead><tr><th>时间 (UTC)</th><th>账号</th><th>角色</th><th>院区</th><th>操作</th><th>状态码</th></tr></thead><tbody>'+rows+'</tbody></table>':'<p class="muted">暂无审计记录。</p>');}
const restricted=!!ADSession.user.site;
if(restricted){
 local('ux-shared-dataset').closest('section').remove();
 local('import').hidden=true;
 if(ADSession.user.role==='reviewer')local('research').closest('section').remove();
}else{ADWorkbenchUX.mountSharedDatasetPanel(local('ux-shared-dataset'),'/api',{onImported:refreshImports});local('unified-verify').hidden=false;local('refresh-access-audit').hidden=false;}
async function query(append=false){if(!append){params.delete('cursor');for(const [k,v] of new FormData(form))v?params.set(k,v):params.delete(k)}else params.set('cursor',cursor);const d=await api('query?'+params);if(!same())return;cursor=d.next;const rows=d.rows.map(r=>'<tr><td>'+esc(pname(r.patient))+'</td><td>'+esc(r.kind)+'</td><td>'+esc(fmtDate(r.at))+'</td><td>'+esc(({draft:'草稿',completed:'完成',signed:'已复核'})[r.status]||r.status)+'</td><td>'+esc(r.score??'—')+'</td><td><button type="button" data-audit="'+esc(r.id)+'" data-kind="'+esc(r.kind)+'">审计</button></td></tr>').join('');if(append)local('result').querySelector('tbody').insertAdjacentHTML('beforeend',rows);else local('result').innerHTML=rows?'<table><thead><tr><th>院内编号</th><th>量表</th><th>日期</th><th>状态</th><th>指标值</th><th>溯源</th></tr></thead><tbody>'+rows+'</tbody></table>':'<p class="muted">没有符合条件的已同步评估。</p>';local('more').hidden=!cursor}
local('result').onclick=e=>{const id=e.target.dataset?.audit;if(!id)return;const kind=e.target.dataset.kind||'';api('audit?site='+encodeURIComponent(site)+'&assessment='+encodeURIComponent(id)).then(data=>ADWorkbenchUX.openAuditTrailModal(data,window.fieldLabels?window.fieldLabels(kind):{})).catch(bad);};
async function conflicts(){
 const {rows}=await api('conflicts?site='+site);if(!same())return;
 const host=local('conflicts');host.replaceChildren();
 if(!rows.length){host.textContent='本院目前没有待裁决记录。';return;}
 const reviewerAttr=ADSession.user.demo?'required':'readonly value="'+esc(ADSession.user.account)+'"';
 for(const r of rows){
  const assess=state.assessments.find(a=>a.id===r.assessment);
  const labels=fieldLabels(assess?.kind);
  const unregistered=r.key==='@assessment'&&r.head===null;
  host.append(ADWorkbenchUX.renderReadableConflictCard({...r,labels,localAt:r.candidate_device,remoteAt:'院内当前版本'},choice=>{
   const options=[['candidate','采纳本机提交值']];
   if(!unregistered)options.push(['head','保留院内版本']);
   if(choice==='head')options.reverse();
   const current=unregistered?'<p>建档尚未生效，请核对候选资料并填写本院未使用的编号。</p>':
     '<p>当前版：</p><pre>'+esc(JSON.stringify(r.head_value))+'</pre>';
   const code=r.key==='@assessment'?txt('patientCode','核对后的院内编号','maxlength="40"'+(unregistered?' required':'')):'';
   dialog(unregistered?'核对候选档案':'裁决两份作答',current+'<p>候选版：</p><pre>'+esc(JSON.stringify(r.candidate_value))+'</pre>'+
     sel('choice','采纳版本',options)+code+txt('reviewer','复核人',reviewerAttr)+txt('reason','裁决原因','required'),async f=>{
      await api('resolve',{site,id:r.id,expectedHead:r.head,...Object.fromEntries(f)});
      await Store.sync(site);await refresh();notice('裁决已记录');
     });
  }));
 }
}
async function stats(){const {rows}=await api('stats?project=course');if(!same())return;local('research').innerHTML=rows.length?'<table><thead><tr><th>院区</th><th>量表</th><th>院内人数</th><th>评估数</th><th>已完成</th></tr></thead><tbody>'+rows.map(r=>'<tr>'+[r.site,r.kind,r.patients,r.assessments,r.completed].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table><small>按院、按量表计数；同一人可参与多个量表，不应跨行相加为独立人数。</small>':'暂无研究投影。先导出已授权记录，再导入交换包。'}
async function initial(id,fn){try{await fn()}catch(e){if(same())local(id).textContent='暂不可用：'+e.message}}
function file(accept,cb){const i=document.createElement('input');i.type='file';i.accept=accept;i.onchange=()=>{if(i.files[0]&&same())cb(i.files[0]).catch(bad)};i.click()}
form.onsubmit=e=>{e.preventDefault();query().catch(bad)};click('more',()=>query(true));click('sync',async()=>{const r=await Store.sync(site);if(!same())return;local('sync-state').textContent='待传 '+r.pending+' 条。'+(r.invalid.length?'已隔离 '+r.invalid.length+' 条，请核对本机备份。':r.conflicts.length?'有分歧待裁决。':'同步完毕。');await Promise.all([query(),conflicts(),refreshUnified()]);notice(local('sync-state').textContent)});click('prepare',async()=>{await Store.offlineReady();notice('离线应用与课程刺激已就绪')});click('backup',()=>Store.backup(site));click('restore',()=>file('.json',async f=>{await Store.restore(site,f);await refresh();notice('已恢复本机备份')}));
click('export',()=>dialog('导出已授权的评估','<p>用途：课程两院统计。仅含项目假名、量表、复核状态和结构化分值；仅处理本院已同步且获准的评估。撤回记录也随包传递。</p><label><input type="checkbox" required> 我确认本次导出用途</label>',async()=>{const pack=await api('export',{site,project:'course',authorized:true});download(pack,'课程研究包-'+site+'-'+Date.now()+'.json');notice('研究包已生成')},'生成研究包'));
click('import',()=>file('.json',async f=>{const r=await api('import',{package:JSON.parse(await f.text())});await stats();notice(r.duplicate?'同一研究包已导入，未重复计数':'研究投影更新 '+r.applied+' 条')}));
click('withdraw',()=>{if(!state.assessments.length)throw Error('本机没有可选择的评估');dialog('撤回研究用途',sel('assessment','评估',state.assessments.map(a=>[a.id,pname(a.patient)+' · '+a.kind+' · '+a.id.slice(0,8)]))+'<p>院内原记录保留。撤回后请重新导出并导入研究包，以更新接收方统计。</p>',async f=>{await api('withdraw',{site,assessment:f.get('assessment'),project:'course'});notice('已记录撤回，需交换新包')},'确认撤回')});
click('unified-json',async()=>{const data=await api('unified-results/export?site='+encodeURIComponent(site)+'&format=json');download(data,'AD统一结果-v1.0.0-'+site+'-'+Date.now()+'.json');notice('已导出统一结果 JSON（'+data.summary.response_count+' 份答卷）')});
click('unified-csv-resp',async()=>{const data=await api('unified-results/export?site='+encodeURIComponent(site)+'&format=csv');downloadText(data.files['scale_response.csv'],'scale_response-'+site+'.csv');notice('已导出 scale_response.csv')});
click('unified-csv-res',async()=>{const data=await api('unified-results/export?site='+encodeURIComponent(site)+'&format=csv');downloadText(data.files['scale_result.csv'],'scale_result-'+site+'.csv');notice('已导出 scale_result.csv')});
click('unified-verify',async()=>{const data=await api('unified-results/verify');if(!same())return;const box=local('unified-verify-result');if(data.ok){box.innerHTML='<p class="ux-verify-ok">✔ v1.0.0 原版 SQL 验收通过：'+esc(data.response_count)+' 份公共答卷、'+esc(data.result_count)+' 条字段明细，9 类异常检查均为 0 行。</p>';notice('v1.0.0 SQL 验收通过');}else{box.innerHTML='<p class="ux-verify-bad">⚠ '+(data.empty?esc(data.message):'v1.0.0 验收发现异常：'+esc(JSON.stringify(data.checks)))+'</p>';notice('v1.0.0 SQL 验收未通过或当前库为空');}await refreshAccessAudit();});
click('refresh-access-audit',async()=>{await refreshAccessAudit();notice('访问审计已刷新')});
initial('result',query);initial('conflicts',conflicts);initial('unified-summary',refreshUnified);
if(!restricted){initial('research',stats);initial('dataset-imports',refreshImports);initial('access-audit',refreshAccessAudit)}}
return {render}})();

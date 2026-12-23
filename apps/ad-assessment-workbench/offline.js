/* Local course data. No raw media or strokes are placed in the sync queue. */
(() => {
'use strict';
const names=['patients','assessments','heads','events','queue','media','meta'];
let db, opening, swReady, currentSite;
const syncing=new Map();
const rq=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result); r.onerror=()=>no(r.error);});
const uuid=()=>{const b=crypto.getRandomValues(new Uint8Array(16));let t=Date.now();for(let i=5;i>=0;i--){b[i]=t%256;t=Math.floor(t/256);} b[6]=(b[6]&15)|112;b[8]=(b[8]&63)|128;const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');};
const allAt=(s,site)=>rq(s.index('site').getAll(site));
const hasCode=p=>typeof p.code==='string'&&!!p.code.trim();
const locked=h=>[h?.value,h?.remoteValue].some(v=>v==='signed'||v==='completed');
async function writeLocked(s,site,id){
  const key=[site,id,'__status'];
  return locked(await rq(s.heads.get(key)))||await rq(s.queue.index('item').count(key))>0;
}
async function trans(ns,mode,fn){
  await init();
  const t=db.transaction(ns,mode), done=new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=()=>no(t.error||Error('本机事务未提交'));t.onerror=()=>{};});
  const st=Object.fromEntries(ns.map(n=>[n,t.objectStore(n)]));
  try{const result=await fn(st);await done;return result;}catch(err){try{t.abort();}catch{} await done.catch(()=>{});throw err;}
}
function init(){
  if(!opening)opening=new Promise((ok,no)=>{
    const user=window.ADSession?.user;
    const scope=user && !user.demo ? '-'+user.account : '';
    const r=indexedDB.open('ad-course-terminal-v1'+scope,2);
    r.onupgradeneeded=()=>{const d=r.result;
      if(d.objectStoreNames.contains('patients')){
        const patients=r.transaction.objectStore('patients');
        patients.deleteIndex('code');
        patients.createIndex('code',['site','code']);
        return;
      }
      for(const n of names){
        const opts=n==='queue'?{keyPath:'seq',autoIncrement:true}:n==='meta'?{keyPath:'id'}:n==='heads'?{keyPath:['site','assessment','key']}:{keyPath:['site','id']};
        const s=d.createObjectStore(n,opts);
        if(n!=='meta')s.createIndex('site','site');
        if(n==='patients')s.createIndex('code',['site','code']);
        if(n==='queue'){s.createIndex('event',['site','id'],{unique:true});s.createIndex('item',['site','assessment','key']);}
        if(n==='media')s.createIndex('assessment',['site','assessment']);
      }
    };
    r.onsuccess=()=>{db=r.result;db.onversionchange=()=>{db.close();opening=null;};ok();};
    r.onerror=()=>{opening=null;no(r.error);};
  });
  if(!swReady&&'serviceWorker' in navigator){swReady=navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready);swReady.catch(()=>{});}
  return opening;
}
async function offlineReady(){
  await init();
  if(!swReady)throw Error('浏览器不支持离线应用缓存。');
  let timer;
  try{return await Promise.race([swReady.then(()=>true),new Promise((_,no)=>timer=setTimeout(()=>no(Error('离线包尚未就绪，请联网重试。')),15000))]);}finally{clearTimeout(timer);}
}
const rangeOf=n=>Array.from({length:n},(_,i)=>i);
const missingEvidenceWords=new Set(['blank','unknown','not_tested','not_checked','not_obtained','not_applicable','na','skipped','refused','informant_refused','unable','no_informant','interrupted','not_asked','skipped_by_rule','unanswered','unable_to_complete','规则跳过','拒答','知情者拒答','受访者不希望知情者提供信息','中断','未问','未作答','待核对','未知','未施测','未获取','不适用','跳过','依规则跳过','不能完成','无法完成','无知情者']);
function requiredKeys(kind){
  if(kind==='SCD')return rangeOf(9).map(i=>'s'+i);
  if(kind==='MoCA-B')return ['exec','fluency','pay','att.white','att.black',...[['imm0',5],['imm1',5],['ori',6],['abstract',3],['delay',5],['visual',10],['name',4]].flatMap(([p,n])=>rangeOf(n).map(i=>p+'.'+i))];
  if(kind==='CDR')return ['cdr.family','cdr.self',...rangeOf(6).flatMap(i=>['cdr.'+i,'cdr.basis'+i])];
  if(kind==='ADAS')return [...[[1,10],[7,24]].flatMap(([q,n])=>rangeOf(3).flatMap(r=>rangeOf(n).map(i=>'q'+q+'.'+r+'.'+i))),...rangeOf(3).map(r=>'remind.'+r)];
  return [];
}
function validRequired(kind,key,raw){
  let v=raw;
  if(raw&&typeof raw==='object'&&!Array.isArray(raw)){
    if(raw.answer_state!=='answered')return false;
    v=raw.value;
  }
  if(v===undefined||v===null||(typeof v==='string'&&!v.trim()))return false;
  if(kind==='CDR'&&/^cdr\.(?:family|self|basis[0-5])$/.test(key)){
    const s=typeof v==='string'?v.trim().toLowerCase():'';
    return !!s&&!missingEvidenceWords.has(s);
  }
  if(globalThis.Clinical?.stages?.[kind]){
    const f=globalThis.Clinical.stages[kind].flatMap(s=>s.fields).find(x=>x.id===key);
    if(f)return globalThis.Clinical.valid(f,v);
  }
  return typeof v==='number'?Number.isFinite(v)&&v>=0:typeof v==='string';
}
async function rebuildWiped(site,ids){
  return trans(['patients','assessments','heads','events','queue'],'readwrite',async s=>{
    const allEvents=await allAt(s.events,site);
    for(const id of ids){
      const a=await rq(s.assessments.get([site,id]));
      if(!a?.generation)continue;
      const range=assessmentRange(site,id),curHeads=await rq(s.heads.getAll(range));
      if(curHeads.some(h=>h.key!=='@assessment'&&h.remoteId))continue;
      const genEvents=allEvents.filter(e=>e.assessment===id&&e.generation===a.generation&&Number.isInteger(e.cursor)).sort((x,y)=>x.cursor-y.cursor);
      if(!genEvents.some(e=>e.key!=='@assessment'))continue;
      const prevByKey=new Map(curHeads.map(h=>[h.key,h]));
      const pendingAll=(await rq(s.queue.index('item').getAll(range))).filter(x=>!x.generation||x.generation===a.generation);
      const rebuilt=new Map();
      for(const e of genEvents){
        const prev=prevByKey.get(e.key);
        const h=rebuilt.get(e.key)||{site,assessment:id,key:e.key,...(prev?.error?{error:prev.error,errorGeneration:prev.errorGeneration}:{})};
        if(e.status==='conflict'&&!h.open?.includes(e.id))(h.open??=[]).push(e.id);
        if(e.candidate&&h.open)h.open=h.open.filter(cid=>cid!==e.candidate);
        if(e.status==='apply'||e.status==='resolved'){
          h.remoteId=e.id;h.remoteValue=e.value;
          if(e.key==='__status'){
            if(e.value==='draft'&&e.reason&&!e.candidate)h.correction={by:e.reviewer,reason:e.reason};
            else delete h.correction;
          }
          if(e.key==='__status'&&['completed','signed'].includes(e.value)&&(h.errorGeneration??null)===(e.generation??null)){
            delete h.error;delete h.errorGeneration;
          }
        }
        if(e.key==='@assessment'&&(h.remoteId===e.id||(!h.remoteId&&e.status==='conflict'))){
          const {patient:p,assessment:ar}=e.value;
          if(p?.id===e.patient&&ar?.id===e.assessment&&ar?.patient===p.id){
            await rq(s.patients.put({...p,site}));await rq(s.assessments.put({...ar,site}));
          }
        }
        rebuilt.set(e.key,h);
      }
      for(const [k,prev] of prevByKey)if(!rebuilt.has(k))rebuilt.set(k,{...prev});
      for(const x of pendingAll)if(!rebuilt.has(x.key))rebuilt.set(x.key,{site,assessment:id,key:x.key});
      for(const [key,h] of rebuilt){
        const keyPending=pendingAll.filter(x=>x.key===key),last=keyPending.filter(x=>!x.submission).at(-1);
        h.localId=last?.id??h.remoteId??null;h.value=last?last.value:h.remoteValue;
        await rq(s.heads.put(h));
      }
    }
  });
}
async function repairIfWiped(site){
  const ids=await trans(['assessments','heads'],'readonly',async s=>{
    const [assessments,heads]=await Promise.all([allAt(s.assessments,site),allAt(s.heads,site)]);
    const ok=new Set(heads.filter(h=>h.key!=='@assessment'&&h.remoteId).map(h=>h.assessment));
    return assessments.filter(a=>a.generation&&!ok.has(a.id)).map(a=>a.id);
  });
  if(ids.length)await rebuildWiped(site,ids);
}
async function load(site){
  currentSite=site;
  await repairIfWiped(site);
  return trans(['patients','assessments','heads','queue'],'readonly',async s=>{
    const [patients,assessments,heads,queue]=await Promise.all([allAt(s.patients,site),allAt(s.assessments,site),allAt(s.heads,site),allAt(s.queue,site)]);
    const answers=Object.create(null),versions=Object.create(null),issues=[],codes=new Map();
    for(const p of patients)if(hasCode(p))codes.set(p.code,(codes.get(p.code)||0)+1);
    for(const p of patients){
      if(!hasCode(p))p.code='编号待补';
      else if(codes.get(p.code)>1)p.duplicate=true;
    }
    const edits=new Set(queue.filter(e=>e.key!=='__status').map(e=>e.assessment));
    const corrections=Object.create(null),reconcile=Object.create(null);
    for(const h of heads){
      if(h.key==='__status'){
        if(locked(h)&&edits.has(h.assessment))reconcile[h.assessment]=true;
        if(h.value==='draft'&&h.correction)corrections[h.assessment]=h.correction;
      }
      if(h.error||h.open?.length)issues.push({assessment:h.assessment,key:h.key,error:h.error});
      if(!h.localId)continue;
      (versions[h.assessment]??=Object.create(null))[h.key]=h.localId;
      if(h.key!=='@assessment')(answers[h.assessment]??=Object.create(null))[h.key]=h.value;
    }
    const submitting=Object.fromEntries(queue.filter(e=>e.key==='__status').map(e=>[e.assessment,e.value]));
    return {patients,assessments,answers,versions,issues,submitting,corrections,reconcile,pending:queue.length,dirty:[...new Set(queue.map(e=>e.assessment))]};
  });
}
async function addPatient(site,p){if(!p.id||!hasCode(p))throw Error('缺少患者标识或院内编号。'); return trans(['patients'],'readwrite',async s=>{
  if(await rq(s.patients.index('code').count([site,p.code])))throw Error('编号已在本院使用');
  return rq(s.patients.add({...p,site}));
});
}
async function enqueue(s,site,a,key,value,submission,displayed){
  const hk=[site,a.id,key],head=await rq(s.heads.get(hk))||{site,assessment:a.id,key};
  if(displayed!==undefined&&displayed!==(head.localId??null))
    throw Error('本题作答已改变，请刷新页面核对后再保存。');
  let dev=await rq(s.meta.get('device'));if(!dev){dev={id:'device',value:uuid()};await rq(s.meta.add(dev));}
  const event={id:uuid(),site,patient:a.patient,visit:a.visit,assessment:a.id,kind:a.kind,key,value,base:head.localId??null,device:dev.value,time:new Date().toISOString()};
  if(a.generation)event.generation=a.generation;
  if(submission)event.submission=submission;
  await Promise.all([rq(s.events.add(event)),rq(s.queue.add(event))]);
  if(!submission)await rq(s.heads.put({...head,localId:event.id,value,error:null}));
  return event;
}
const eventStores=['assessments','heads','events','queue','meta'];
async function addAssessment(site,a){
  if(!a.id||!a.patient||!a.visit||!a.kind)throw Error('评估缺少患者、访视或量表标识。');
  return trans([...eventStores,'patients'],'readwrite',async s=>{
    const p=await rq(s.patients.get([site,a.patient]));if(!p)throw Error('该院区没有对应的患者。');
    if(!hasCode(p))throw Error('该档案编号待补，暂不能新建评估。');
    await rq(s.assessments.add({...a,site})); return enqueue(s,site,a,'@assessment',{patient:p,assessment:{...a,site}});
  });
}
async function save(site,assessment,key,value,displayed){
  if(typeof key!=='string'||!key||['@assessment','__status','__review'].includes(key)||value===undefined)throw Error('无法保存未定义的题项。');
  return trans(eventStores,'readwrite',async s=>{
    const a=await rq(s.assessments.get([site,typeof assessment==='string'?assessment:assessment.id]));
    if(!a)throw Error('该院区没有对应的评估。');
    if(typeof assessment==='object'&&a.generation!==assessment.generation)throw Error('病例已重置，请刷新后再保存。');
    if(await writeLocked(s,site,a.id))throw Error('该评估已提交或已复核，请刷新页面核对。');
    return enqueue(s,site,a,key,value,undefined,displayed);
  });
}
async function submit(site,id,versions,score,review){
  await repairIfWiped(site);
  return trans(eventStores,'readwrite',async s=>{
    const a=await rq(s.assessments.get([site,id]));
    if(!a||await rq(s.queue.index('item').count([site,id,'__status'])))throw Error('请先同步本次记录');
    const all=await rq(s.heads.getAll(assessmentRange(site,id)));
    if(!all.some(h=>h.key==='@assessment'&&h.localId&&!h.open?.length))
      throw Error('建档尚未生效，请先到数据中心核对院内编号。');
    const heads=all.filter(h=>h.localId);
    if(heads.length!==Object.keys(versions).length||heads.some(h=>versions[h.key]!==h.localId))
      throw Error('本机作答已改变，请刷新后重新复核');
    const byKey=new Map(all.map(h=>[h.key,h]));
    for(const key of requiredKeys(a.kind)){
      const h=byKey.get(key);
      if(h?.error&&(h.errorGeneration??null)===(a.generation??null))
        throw Error('必答项存在未处理的同步错误（'+key+'），请重新核对并保存后再提交');
      if(!h?.localId||!validRequired(a.kind,key,h.value))
        throw Error('请先补齐必答项（'+key+'）后再提交');
    }
    // The envelope counts as one queue entry even at a page boundary.
    return enqueue(s,site,a,'__status',review?'signed':'completed',{versions,score,review});
  });
}
async function json(url,body){const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),10000);
  try{const res=await ADSession.request(url,{cache:'no-store',signal:controller.signal,...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    const data=await res.json();
    if(!res.ok)throw Object.assign(Error('院内同步失败：'+res.status+' '+data.error),{eventId:res.status===400?data.eventId:null});
    return data;
  }finally{clearTimeout(timeout);}
}
const assessmentRange=(site,id)=>IDBKeyRange.bound([site,id],[site,id,[]]);
async function quarantine(s,event,reason){
  const {site,assessment,key,id,base}=event,hk=[site,assessment,key];
  await rq(s.queue.delete(event.seq));
  await rq(s.events.put({...event,invalid:reason}));
  const pending=await rq(s.queue.index('item').getAll(hk));
  for(const next of pending)if(next.base===id){
    next.base=base;
    await rq(s.queue.put(next));
    const {seq,...body}=next;
    await rq(s.events.put(body));
  }
  const h=await rq(s.heads.get(hk))||{site,assessment,key};
  const last=pending.at(-1);
  h.localId=last?.id??h.remoteId;h.value=last?last.value:h.remoteValue;
  if(!last){h.error=reason;h.errorGeneration=event.generation??null;}
  await rq(s.heads.put(h));
}
async function absorb(site,packet){
  if(!Array.isArray(packet.events)||!Number.isInteger(packet.next))throw Error('服务器游标格式错误。');
  return trans(names.filter(n=>n!=='media'),'readwrite',async s=>{
    const old=(await rq(s.meta.get('cursor:'+site)))?.value||0;if(packet.next<old)return;
    for(const e of packet.events){
      if(e.site!==site)throw Error('院区不一致，已回滚本次拉取。');
      if(e.cursor<=old)continue;
      if(e.resetSize&&e.key==='@assessment'&&!e.candidate){
        const range=assessmentRange(site,e.assessment);
        const stale=await rq(s.queue.index('item').getAll(range));
        for(const row of stale)if(row.generation!==e.generation)await quarantine(s,row,'病例重置前未上传，已另存');
        const saved=(await rq(s.heads.getAll(range))).some(h=>h.error);
        await rq(s.heads.delete(range));
        if(saved)await rq(s.heads.put({site,assessment:e.assessment,key:e.key,error:'重置前未上传改动已另存于本机备份，请核对'}));
      }
      await rq(s.events.put(e));
      const idx=s.queue.index('event'),seq=await rq(idx.getKey([site,e.id]));if(seq!==undefined)await rq(s.queue.delete(seq));
      const hk=[site,e.assessment,e.key];let h=await rq(s.heads.get(hk))||{site,assessment:e.assessment,key:e.key};
      if(e.status==='conflict')(h.open??=[]).push(e.id);
      if(e.candidate&&h.open)h.open=h.open.filter(id=>id!==e.candidate);
      if(e.status==='apply'||e.status==='resolved'){
        h.remoteId=e.id;h.remoteValue=e.value;
        if(e.key==='__status'){
          if(e.value==='draft'&&e.reason&&!e.candidate)h.correction={by:e.reviewer,reason:e.reason};
          else delete h.correction;
        }
        if(e.key==='__status'&&['completed','signed'].includes(e.value)&&
           (h.errorGeneration??null)===(e.generation??null)){
          delete h.error;delete h.errorGeneration;
        }
      }
      if(e.key==='@assessment'&&(h.remoteId===e.id||(!h.remoteId&&e.status==='conflict'))){
          const {patient:p,assessment:a}=e.value;
          if(p.id!==e.patient||a.id!==e.assessment||a.patient!==p.id)throw Error('建档事件的身份不一致。');
          await rq(s.patients.put({...p,site}));await rq(s.assessments.put({...a,site}));
      }
      const pending=await rq(s.queue.index('item').getAll(hk)), last=pending.filter(x=>!x.submission).at(-1);
      h.localId=last?.id??h.remoteId??null;h.value=last?last.value:h.remoteValue;
      await rq(s.heads.put(h));
    }
    await rq(s.meta.put({id:'cursor:'+site,value:packet.next}));
  });
}
async function doSync(site){
  let queued=await trans(['queue'],'readonly',s=>allAt(s.queue,site));
  const acked=[],conflicts=[],invalid=[];
  while(queued.length){
    const page=queued.slice(0,100).map(({seq,...e})=>e);
    let r;
    try{r=await json('/api/sync',{site,events:page});}
    catch(err){
      if(!err.eventId||!page.some(e=>e.id===err.eventId))throw err;
      // The server rolled the whole page back. Keep the original, repair its successor and retry.
      queued=await trans(eventStores,'readwrite',async s=>{
        const bad=await rq(s.queue.index('event').get([site,err.eventId]));
        if(bad){
          await quarantine(s,bad,err.message);
          invalid.push({id:bad.id,assessment:bad.assessment,key:bad.key,reason:err.message});
        }
        const done=new Set(acked);
        return (await allAt(s.queue,site)).filter(e=>!done.has(e.id));
      });
      continue;
    }
    acked.push(...r.acked);conflicts.push(...(r.conflicts||[]));
    if(r.rejected?.length)throw Error('事件内容与既有编号冲突，已隔离；本机队列保留，请导出本机备份并复核。');
    queued=queued.slice(page.length);
  }
  let cursor=await trans(['meta'],'readonly',async s=>(await rq(s.meta.get('cursor:'+site)))?.value||0);
  for(;;){const packet=await json('/api/pull?site='+encodeURIComponent(site)+'&cursor='+cursor);await absorb(site,packet);if(!packet.more)break;if(packet.next<=cursor)throw Error('同步游标没有推进。');cursor=packet.next;}
  await repairIfWiped(site);
  const pending=await trans(['queue'],'readonly',s=>rq(s.queue.index('site').count(site)));
  return {acked,conflicts,pending,invalid};
}
function sync(site){if(!syncing.has(site))syncing.set(site,doSync(site).finally(()=>syncing.delete(site)));return syncing.get(site);}
const dataURL=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error);r.readAsDataURL(b);});
async function backup(site,download=true){
  const buckets=await trans(names,'readonly',async s=>Object.fromEntries(await Promise.all(names.filter(n=>n!=='meta').map(async n=>[n,await allAt(s[n],site)]).concat([rq(s.meta.get('cursor:'+site)).then(v=>['cursor',v?.value||0])]))));
  for(const m of buckets.media)if(m.blob){m.data=await dataURL(m.blob);delete m.blob;}
  const payload={format:'AD-local-backup/1',site,exported:new Date().toISOString(),...buckets}, blob=new Blob([JSON.stringify(payload)],{type:'application/json'});
  if(download){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='AD-本机备份-'+site+'-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);}
  return blob;
}
async function restore(site,file){
  const b=JSON.parse(await file.text());
  if(b.format!=='AD-local-backup/1'||b.site!==site||!Number.isInteger(b.cursor)||b.cursor<0)throw Error('请选取此院区导出的本机备份。');
  const data=names.filter(n=>n!=='meta');
  for(const n of data)if(!Array.isArray(b[n])||b[n].some(r=>r.site!==site))throw Error('备份中有院区错误或缺表。');
  for(const m of b.media)if(m.data){if(!/^data:(image\/(jpeg|png|webp)|audio\/(mpeg|wav|x-wav|webm|ogg|mp4))(;[^,]*)?;base64,/i.test(m.data))throw Error('不支持的附件格式。');m.blob=await (await fetch(m.data)).blob();delete m.data;}
  return trans(names,'readwrite',async s=>{
    const counts=await Promise.all(data.map(n=>rq(s[n].index('site').count(site))));
    if(counts.some(Boolean))throw Error('目标院区已有数据。请在空的浏览器配置中恢复，不覆盖现有记录。');
    for(const n of data)for(const row of b[n]){if(n==='queue')delete row.seq;await rq(s[n].add(row));}
    await rq(s.meta.put({id:'cursor:'+site,value:b.cursor}));return {patients:b.patients.length,assessments:b.assessments.length,pending:b.queue.length};
  });
}
async function currentAssessment(s,site,id,generation){
  const a=await rq(s.assessments.get([site,id]));
  if(!a||a.generation!==generation)throw Error('病例已重置，请刷新后再查看。');
  return a;
}
async function localAudit(site,id,generation){
  return trans(['assessments','heads','events'],'readonly',async s=>{
    const a=await currentAssessment(s,site,id,generation);
    const status=await rq(s.heads.get([site,id,'__status']));
    const events=(await allAt(s.events,site))
      .filter(e=>e.assessment===id&&e.generation===generation)
      .sort((x,y)=>(x.cursor??Infinity)-(y.cursor??Infinity)||x.time.localeCompare(y.time))
      .map(e=>({id:e.id,seq:e.cursor,key:e.key,value:e.value,time:e.time,device:e.device,
                state:e.invalid?'invalid':e.status||'pending',reviewer:e.reviewer,reason:e.reason||e.invalid}));
    return {offline:true,assessment:{site,id,kind:a.kind,status:status?.value||'draft'},events};
  });
}
async function listMedia(site,id,generation){
  return trans(['media','assessments'],'readonly',async s=>{
    const a=await currentAssessment(s,site,id,generation);
    const items=await rq(s.media.index('assessment').getAll([site,id]));
    return items.filter(m=>m.generation===a.generation);
  });
}
async function putMedia(site,id,record){
  return trans(['media','assessments','heads','queue'],'readwrite',async s=>{
    const a=await rq(s.assessments.get([site,id]));
    if(!a)throw Error('当前院区没有该评估。');
    if(a.generation!==record.generation)throw Error('病例已重置，请重新打开本机材料或受试屏。');
    if(await writeLocked(s,site,id))
      throw Error('该评估已复核，不能追加本机材料。');
    return rq(s.media.add({...record,site,assessment:id,id:uuid(),time:new Date().toISOString()}));
  });
}
const returnForCorrection=(site,assessment,versions,reason)=>json('/api/return-for-correction',{site,assessment,versions,reason});
window.Store={init,load,addPatient,addAssessment,save,submit,returnForCorrection,sync,backup,restore,offlineReady,localAudit,listMedia,putMedia,uuid,get currentSite(){return currentSite;}};
})();

/* Local course data. No raw media or strokes are placed in the sync queue. */
(() => {
'use strict';
const names=['patients','assessments','heads','events','queue','media','meta'];
let db, opening, swReady, currentSite;
const syncing=new Map();
const rq=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result); r.onerror=()=>no(r.error);});
const uuid=()=>{const b=crypto.getRandomValues(new Uint8Array(16));let t=Date.now();for(let i=5;i>=0;i--){b[i]=t%256;t=Math.floor(t/256);} b[6]=(b[6]&15)|112;b[8]=(b[8]&63)|128;const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');};
const allAt=(s,site)=>rq(s.index('site').getAll(site));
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
    const r=indexedDB.open('ad-course-terminal-v1'+scope,1);
    r.onupgradeneeded=()=>{const d=r.result;
      for(const n of names){
        const opts=n==='queue'?{keyPath:'seq',autoIncrement:true}:n==='meta'?{keyPath:'id'}:n==='heads'?{keyPath:['site','assessment','key']}:{keyPath:['site','id']};
        const s=d.createObjectStore(n,opts);
        if(n!=='meta')s.createIndex('site','site');
        if(n==='patients')s.createIndex('code',['site','code'],{unique:true});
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
async function load(site){
  currentSite=site;
  return trans(['patients','assessments','heads','queue'],'readonly',async s=>{
    const [patients,assessments,heads,pending]=await Promise.all([allAt(s.patients,site),allAt(s.assessments,site),allAt(s.heads,site),rq(s.queue.index('site').count(site))]);
    const answers=Object.create(null);
    for(const h of heads)if(h.key!=='@assessment'&&h.localId){(answers[h.assessment]??=Object.create(null))[h.key]=h.value;}
    return {patients,assessments,answers,pending};
  });
}
async function addPatient(site,p){if(!p.id||!p.code)throw Error('缺少患者标识或院内编号。'); return trans(['patients'],'readwrite',s=>rq(s.patients.add({...p,site})));
}
async function enqueue(s,site,a,key,value){
  const hk=[site,a.id,key],head=await rq(s.heads.get(hk))||{site,assessment:a.id,key};
  let dev=await rq(s.meta.get('device'));if(!dev){dev={id:'device',value:uuid()};await rq(s.meta.add(dev));}
  const event={id:uuid(),site,patient:a.patient,visit:a.visit,assessment:a.id,kind:a.kind,key,value,base:head.localId??null,device:dev.value,time:new Date().toISOString()};
  await Promise.all([rq(s.events.add(event)),rq(s.queue.add(event)),rq(s.heads.put({...head,localId:event.id,value}))]);return event;
}
const eventStores=['assessments','heads','events','queue','meta'];
async function addAssessment(site,a){
  if(!a.id||!a.patient||!a.visit||!a.kind)throw Error('评估缺少患者、访视或量表标识。');
  return trans([...eventStores,'patients'],'readwrite',async s=>{
    const p=await rq(s.patients.get([site,a.patient]));if(!p)throw Error('该院区没有对应的患者。');
    await rq(s.assessments.add({...a,site})); return enqueue(s,site,a,'@assessment',{patient:p,assessment:{...a,site}});
  });
}
async function save(site,assessment,key,value){
  if(typeof key!=='string'||!key||key==='@assessment'||value===undefined)throw Error('无法保存未定义的题项。');
  return trans(eventStores,'readwrite',async s=>{
    const a=await rq(s.assessments.get([site,typeof assessment==='string'?assessment:assessment.id]));
    if(!a)throw Error('该院区没有对应的评估。');
    return enqueue(s,site,a,key,value);
  });
}
async function json(url,body){const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),10000);
  try{const res=await ADSession.request(url,{cache:'no-store',signal:controller.signal,...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});if(!res.ok)throw Error('院内同步失败：'+res.status+' '+(await res.text()).slice(0,140));return await res.json();}finally{clearTimeout(timeout);}
}
async function absorb(site,packet){
  if(!Array.isArray(packet.events)||!Number.isInteger(packet.next))throw Error('服务器游标格式错误。');
  return trans(names.filter(n=>n!=='media'),'readwrite',async s=>{
    const old=(await rq(s.meta.get('cursor:'+site)))?.value||0;if(packet.next<old)return;
    for(const e of packet.events){
      if(e.site!==site)throw Error('院区不一致，已回滚本次拉取。');
      await rq(s.events.put(e));
      const idx=s.queue.index('event'),seq=await rq(idx.getKey([site,e.id]));if(seq!==undefined)await rq(s.queue.delete(seq));
      const hk=[site,e.assessment,e.key];let h=await rq(s.heads.get(hk))||{site,assessment:e.assessment,key:e.key};
      if(e.status==='apply'||e.status==='resolved'){
        h.remoteId=e.id;h.remoteValue=e.value;
        if(e.key==='@assessment'){
          const {patient:p,assessment:a}=e.value;
          if(p.id!==e.patient||a.id!==e.assessment||a.patient!==p.id)throw Error('建档事件的身份不一致。');
          await rq(s.patients.put({...p,site}));await rq(s.assessments.put({...a,site}));
        }
      }
      const pending=await rq(s.queue.index('item').getAll(hk)), last=pending.at(-1);
      h.localId=last?.id??h.remoteId??null;h.value=last?last.value:h.remoteValue;
      await rq(s.heads.put(h));
    }
    await rq(s.meta.put({id:'cursor:'+site,value:packet.next}));
  });
}
async function doSync(site){
  const queued=await trans(['queue'],'readonly',s=>allAt(s.queue,site)),acked=[],conflicts=[];
  for(let i=0;i<queued.length;i+=100){const page=queued.slice(i,i+100).map(({seq,...e})=>e);
    const r=await json('/api/sync',{site,events:page});acked.push(...r.acked);conflicts.push(...(r.conflicts||[]));
    if(r.rejected?.length)throw Error('事件内容与既有编号冲突，已隔离；本机队列保留，请导出本机备份并复核。');
  }
  let cursor=await trans(['meta'],'readonly',async s=>(await rq(s.meta.get('cursor:'+site)))?.value||0);
  for(;;){const packet=await json('/api/pull?site='+encodeURIComponent(site)+'&cursor='+cursor);await absorb(site,packet);if(!packet.more)break;if(packet.next<=cursor)throw Error('同步游标没有推进。');cursor=packet.next;}
  const pending=await trans(['queue'],'readonly',s=>rq(s.queue.index('site').count(site)));
  return {acked,conflicts,pending};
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
async function listMedia(site,id){return trans(['media'],'readonly',s=>rq(s.media.index('assessment').getAll([site,id])));}
async function putMedia(site,id,record){return trans(['media','assessments','heads'],'readwrite',async s=>{if(!await rq(s.assessments.get([site,id])))throw Error('当前院区没有该评估。');const status=await rq(s.heads.get([site,id,'__status']));if([status?.value,status?.remoteValue].some(v=>v==='signed'||v==='completed'))throw Error('该评估已复核，不能追加本机材料。');return rq(s.media.add({...record,site,assessment:id,id:uuid(),time:new Date().toISOString()}));});}
window.Store={init,load,addPatient,addAssessment,save,sync,backup,restore,offlineReady,listMedia,putMedia,uuid,get currentSite(){return currentSite;}};
})();

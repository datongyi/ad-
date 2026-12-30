(() => {
'use strict';
let stimulus;
window.showStimulus=(url,assessmentId,site,generation)=>{
  const parsed=new URL(url,location.href),p=parsed.pathname.replace(/^\//,'');
  if(parsed.origin!==location.origin||!/^assets\/[A-Za-z0-9_-]+\.(png|jpg|webp)$/i.test(p))throw Error('只能向受试屏展示本机图版。');
  const dst=new URL('./patient.html',location.href);dst.searchParams.set('s',p);
  if(stimulus&&!stimulus.window.closed){
    if(stimulus.source===p&&stimulus.id===assessmentId&&stimulus.site===site&&
       stimulus.generation===generation&&!stimulus.saved){
      stimulus.window.focus();
      return;
    }
    if(stimulus.saving){alert('正在保存笔迹，请收到回执后再切换图版。');return;}
    if(stimulus.dirty&&!confirm('受试端有未保存的笔迹，确认放弃并切换图版吗？'))return;
  }
  // Changing only the fragment leaves the previous canvas and channel alive.
  dst.searchParams.set('view',crypto.randomUUID());
  const next={source:p,id:assessmentId,site,generation};
  if(p==='assets/s01.png'&&assessmentId&&site){
    const token=crypto.randomUUID(),ch=new BroadcastChannel('ad-trace:'+token);next.channel=ch;dst.hash=token;
    ch.onmessage=async({data})=>{
      if(data?.type==='stroke_submitted')next.dirty=!next.saved&&data.strokes>0;
      if(data?.type!=='save'||next.saving||next.saved)return;
      next.saving=true;
      try{
        await Store.putMedia(site,assessmentId,{generation,type:'trace',label:'MoCA-B 执行连线笔迹',source:p,version:1,unit:'normalized, ms',size:data.size,paths:data.paths});
        next.saved=true;next.dirty=false;ch.postMessage({type:'saved'});
      }catch(e){ch.postMessage({type:'error',message:e.message});}
      finally{next.saving=false;}
    };
  }
  next.window=window.open(dst,'ADCourseStimulus','popup,width=900,height=700');
  if(!next.window){next.channel?.close();throw Error('请允许此站点打开受试屏。');}
  stimulus?.channel?.close();stimulus=next;
};
let active;
const el=(tag,txt)=>{const e=document.createElement(tag);if(txt!=null)e.textContent=txt;return e;};
function btn(txt,fn){const b=el('button',txt);b.type='button';b.onclick=fn;return b;}
function setupCanvas(c,paths,source){
  const grid=source==='assets/s01.png';
  c.width=grid?643:720;c.height=grid?369:400;c.setAttribute('aria-label','轨迹作答区');c.style='width:100%;height:auto;touch-action:none;background:white;border:1px solid #67786b';
  if(grid){c.style.backgroundImage='url("./assets/s01.png")';c.style.backgroundSize='100% 100%';}
  const g=c.getContext('2d');g.lineWidth=3;g.lineCap='round';g.strokeStyle='#182f28';
  function line(path){const pts=path.points;if(!pts.length)return;g.beginPath();g.moveTo(pts[0][0]*c.width,pts[0][1]*c.height);
    if(pts.length===1)g.lineTo(pts[0][0]*c.width+.1,pts[0][1]*c.height+.1);
    for(const [x,y] of pts.slice(1))g.lineTo(x*c.width,y*c.height);g.stroke();
  }
  function redraw(){g.clearRect(0,0,c.width,c.height);paths.forEach(line);}redraw();return redraw;
}
async function open(assessmentId,site=Store.currentSite,generation){
  if(!site||!assessmentId)throw Error('请先选择院区和评估。');
  if(active)active.close();
  const d=el('dialog');active=d;d.setAttribute('aria-label','本机证据');d.style='border:1px solid #9db0a5;border-radius:14px;padding:24px;max-width:min(640px,90vw);max-height:85dvh;overflow:auto;color:#192d25';
  const heading=el('h2','本机证据'),intro=el('p','仅使用模拟材料。录音、照片、笔迹只保存在当前设备；可随本机备份恢复。');
  const tabs=el('div'),content=el('section'),gallery=el('section'),info=el('p');
  info.setAttribute('role','status');d.append(heading,intro,tabs,content,info,gallery,btn('关闭',()=>d.close()));document.body.append(d);d.showModal();
  const urls=[];let rec,stream,speechRec,alive=true;function halt(){if(rec&&rec.state!=='inactive')rec.stop();if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}if(speechRec){try{speechRec.stop();}catch{}speechRec=null;}}
  d.addEventListener('close',()=>{alive=false;halt();urls.forEach(URL.revokeObjectURL);d.remove();if(active===d)active=null;},{once:true});
  const run=fn=>async()=>{try{await fn();}catch(err){info.textContent='操作未完成：'+err.message;}};
  async function refresh(){const items=await Store.listMedia(site,assessmentId,generation);if(!alive)return;urls.splice(0).forEach(URL.revokeObjectURL);gallery.replaceChildren(el('h3','已保存的本机证据（'+items.length+'）'));
    for(const m of items){const entry=el('article');entry.append(el('strong',m.label),el('small',' · '+new Date(m.time).toLocaleString()));let preview;
      if(m.type==='trace'){
        preview=el('div');const canvas=el('canvas'),paths=m.paths,redraw=setupCanvas(canvas,paths,m.source);
        const replay=btn('按采集时间回放',()=>{if(!paths.length)return;replay.disabled=true;
          const start=performance.now(),last=Math.max(0,...paths.map(s=>s.points.at(-1)?.[2]||0)),origin=paths[0].points[0]?.[2]||0;
          function frame(now){if(!alive||!canvas.isConnected)return;
            const cutoff=origin+(now-start);if(cutoff>=last){redraw();replay.disabled=false;return;}
            setupCanvas(canvas,paths.map(s=>({...s,points:s.points.filter(p=>p[2]<=cutoff)})),m.source);requestAnimationFrame(frame);
          }requestAnimationFrame(frame);
        });preview.append(canvas,replay);
      }
      else if(m.blob){preview=el(m.type==='photo'?'img':'audio');const u=URL.createObjectURL(m.blob);urls.push(u);preview.src=u;if(m.type==='photo'){preview.alt='本机保存的模拟照片';preview.style='display:block;max-width:100%;max-height:260px';}else{preview.controls=true;preview.style.display='block';}}
      if(preview)entry.append(preview);if(m.text)entry.append(el('p','医护确认原话：'+m.text));gallery.append(entry);
    }
  }
  async function put(record){await Store.putMedia(site,assessmentId,{...record,generation});if(alive){info.textContent='证据已存本机。';await refresh();}}
  function panel(){halt();content.replaceChildren();info.textContent='';}
  function chooseFile(accept,label,fn){const l=el('label',label+' '),f=el('input');f.type='file';f.accept=accept;
    f.onchange=run(async()=>{const file=f.files[0];if(file)await fn(file);});l.append(f);return l;}
  function audioPanel(){panel();const note=el('textarea');note.placeholder='输入并核对模拟原话';note.setAttribute('aria-label','已核对的原话');let staged,asrUsed='';
    const consent=el('input');consent.type='checkbox';const label=el('label');label.append(consent,' 已获本次模拟录音许可');
    const player=el('audio');player.controls=true;player.hidden=true;let previewURL;
    const asrBadge=el('p','');asrBadge.hidden=true;asrBadge.style.cssText='padding:6px 10px;background:#fff4d7;border-radius:6px;font-size:.9rem';
    function stage(b){staged=b;if(previewURL)URL.revokeObjectURL(previewURL);previewURL=URL.createObjectURL(b);urls.push(previewURL);player.src=previewURL;player.hidden=false;info.textContent='请试听、核对原话，然后保存。';}
    const SpeechApi=window.SpeechRecognition||window.webkitSpeechRecognition;
    const asrBtn=btn('语音辅助转写（zh-CN）',run(async()=>{
      if(speechRec){try{speechRec.stop();}catch{}speechRec=null;asrBtn.textContent='语音辅助转写（zh-CN）';info.textContent='已停止语音辅助转写，请逐词核对原话。';return;}
      if(!consent.checked)throw Error('请先确认本次录音许可。');
      if(!SpeechApi)throw Error('当前浏览器不支持原生语音识别接口，请直接录音并人工核对原话。');
      const r=new SpeechApi();r.lang='zh-CN';r.continuous=true;r.interimResults=true;
      const prefix=note.value.trim()?note.value.trim()+' ':'';
      let finalized='';
      r.onresult=e=>{let interim='';for(let i=e.resultIndex;i<e.results.length;i++){const txt=e.results[i][0]?.transcript||'';if(e.results[i].isFinal)finalized+=txt;else interim+=txt;}note.value=(prefix+finalized+interim).trim();asrUsed='browser-web-speech-zh-CN';asrBadge.textContent='机器转写初稿（浏览器原生语音识别）· 须医护逐词核对后再保存';asrBadge.hidden=false;};
      r.onerror=e=>{info.textContent='语音识别暂不可用（'+(e.error||'离线或未授权')+'），可继续手动核对原话。';speechRec=null;asrBtn.textContent='语音辅助转写（zh-CN）';};
      r.onend=()=>{speechRec=null;asrBtn.textContent='语音辅助转写（zh-CN）';};
      speechRec=r;r.start();asrBtn.textContent='停止语音转写';info.textContent='正在监听中文语音转写（仅作辅助初稿，需人工核对）。';
    }));
    content.append(el('h3','模拟语音'),label,el('br'),btn('载入合成语音',run(async()=>{const r=await fetch('./assets/demo.wav');if(!r.ok)throw Error('本机示例不可用');stage(await r.blob());note.value='这是课程演示的模拟录音。今天的天气很好。';})),
      btn('开始录音',run(async()=>{if(!consent.checked)throw Error('请先确认本次录音许可。');if(rec?.state==='recording')return;if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('此浏览器不能录音，可选本机模拟音频。');
      stream=await navigator.mediaDevices.getUserMedia({audio:true});if(!alive||!content.contains(note)){halt();return;}const trackStream=stream;rec=new MediaRecorder(trackStream);const recorder=rec,parts=[];recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};recorder.onstop=()=>{trackStream.getTracks().forEach(t=>t.stop());if(alive&&content.contains(note)&&parts.length)stage(new Blob(parts,{type:recorder.mimeType||'audio/webm'}));};recorder.start();info.textContent='正在录音。';})),
      btn('停止录音',halt),asrBtn,el('br'),chooseFile('audio/wav,audio/x-wav,audio/mpeg,audio/ogg,audio/webm,audio/mp4','或选择音频',async f=>{if(!/^audio\/(wav|x-wav|mpeg|ogg|webm|mp4)(;|$)/.test(f.type))throw Error('音频格式不支持');stage(f);}),player,asrBadge,el('br'),note,el('br'),btn('确认并保存',run(async()=>{if(!staged)throw Error('请先加载或录制音频。');await put({type:'audio',label:'模拟语音',blob:staged,text:note.value.trim(),...(asrUsed?{asrEngine:asrUsed}:{})});staged=null;asrUsed='';asrBadge.hidden=true;player.hidden=true;note.value='';})));
  }
  function photoPanel(){panel();content.append(el('h3','纸笔照片'),chooseFile('image/jpeg,image/png,image/webp','保存模拟照片',async f=>{if(!['image/jpeg','image/png','image/webp'].includes(f.type))throw Error('请选择 PNG、JPEG 或 WebP 图片。');await put({type:'photo',label:'纸笔照片',blob:f});}),btn('保存示例纸笔照片',run(async()=>{const c=el('canvas');c.width=640;c.height=380;const g=c.getContext('2d');g.fillStyle='#faf8f1';g.fillRect(0,0,640,380);g.fillStyle='#273c32';g.font='22px sans-serif';g.fillText('课程模拟 · 纸笔作答',35,48);g.beginPath();g.moveTo(170,260);g.lineTo(300,104);g.lineTo(430,260);g.closePath();g.lineWidth=4;g.stroke();const blob=await new Promise(ok=>c.toBlob(ok,'image/png'));await put({type:'photo',label:'示例纸笔照片（合成）',blob});}))); }
  function tracePanel(source){panel();const grid=source==='assets/s01.png',paths=[],c=el('canvas'),redraw=setupCanvas(c,paths,source),began=performance.now();let path=null,id;
    function capture(e){const b=c.getBoundingClientRect(),point=[Math.min(1,Math.max(0,(e.clientX-b.left)/b.width)),Math.min(1,Math.max(0,(e.clientY-b.top)/b.height)),Math.round(performance.now()-began)];if(e.pointerType==='pen'&&e.pressure>0)point.push(e.pressure);path.points.push(point);redraw();}
    c.onpointerdown=e=>{if(path||e.button!==0)return;id=e.pointerId;path={pointer:e.pointerType,points:[]};paths.push(path);c.setPointerCapture(id);capture(e);};
    c.onpointermove=e=>{if(path&&e.pointerId===id)capture(e);};c.onpointerup=e=>{if(path&&e.pointerId===id){capture(e);path=null;}};c.onpointercancel=e=>{if(path&&e.pointerId===id){path.interrupted=true;path=null;}};
    const choose=btn(grid?'使用空白纸':'使用 MoCA-B 连线底图',()=>{if(paths.length){info.textContent='当前已有笔迹，请先保存再更换材料。';return;}tracePanel(grid?null:'assets/s01.png');});
    content.append(el('h3','触屏或鼠标笔迹'),choose,el('p','请在下方模拟作答。保存的轨迹可以本机回看，不发送到服务器。'),c,btn('保存本次笔迹',run(async()=>{if(!paths.length)throw Error('请先留下笔迹。');if(path)throw Error('请先抬笔。');const b=c.getBoundingClientRect();await put({type:'trace',label:grid?'MoCA-B 执行连线笔迹':'模拟笔迹',source:grid?source:null,version:1,unit:'normalized, ms',size:[b.width,b.height],paths:structuredClone(paths)});paths.length=0;redraw();})));
  }
  tabs.append(btn('语音',audioPanel),btn('照片',photoPanel),btn('笔迹',tracePanel));audioPanel();
  try{await refresh()}catch(err){tabs.replaceChildren();content.replaceChildren();info.textContent=err.message;}
}
window.MediaUI={open};
})();

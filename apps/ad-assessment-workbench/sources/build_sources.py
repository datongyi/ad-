"""Rebuild local evidence from the six originals. Requires pypdfium2, Pillow and pdftotext."""
from pathlib import Path
import json, hashlib, subprocess, html
import pypdfium2 as pdf
from PIL import Image
S=Path(__file__).resolve().parent
A=S.parent/'assets'
P=S.parent.parent/'AD量表'
A.mkdir(exist_ok=True)
(S/'pages').mkdir(exist_ok=True)
def digest(path): return hashlib.sha256(path.read_bytes()).hexdigest()
def write(path,x): path.write_text(json.dumps(x,ensure_ascii=False,indent=2),encoding='utf8')
manifest=[]; crops=[]
def crop(im,tag,coords,ref,rotate=False):
    w,h=im.size; r=[round(n*(w/1240 if i%2==0 else h/1754)) for i,n in enumerate(coords)]
    c=im.crop(r)
    if rotate: c=c.rotate(180)
    dest=A/f'{tag}.png'; c.save(dest,optimize=True)
    crops.append({'url':'assets/'+dest.name,'source':ref,'crop1240x1754':coords,'rotation':180 if rotate else 0,'sha256':digest(dest)})
for i,path in enumerate(sorted(P.glob('*.pdf')),1):
    doc=pdf.PdfDocument(path)
    tx=subprocess.run(['pdftotext','-enc','UTF-8','-layout',str(path),'-'],capture_output=True,check=True).stdout.decode('utf8').split('\f')
    rec={'file':'F'+str(i),'original':path.name,'sha256':digest(path),'pages':[]}
    for j,page in enumerate(doc,1):
        im=page.render(scale=2.1).to_pil().convert('RGB')
        if (i,j)==(1,30):
            # White out the heading band outside the task; preserve all twelve targets and start/end arrows.
            from PIL import ImageDraw
            cp=im.copy()
            ImageDraw.Draw(cp).rectangle((0,0,round(cp.width*412/1240),round(cp.height*151/1754)),fill='white')
            crop(cp,'s01',(257,116,900,485),'F1 p30',True)
        if (i,j)==(3,1):
            for tag,coords in [('s02',(389,300,950,686)),('s03',(425,700,966,1092)),('s04',(268,1101,975,1168)),('s05',(268,1176,975,1283))]: crop(im,tag,coords,'F3 p1')
        stem=f'F{i}-{j:02}'
        im.thumbnail((960,1320))
        im.save(S/'pages'/f'{stem}.webp',quality=78)
        body=tx[j-1].strip() if j<=len(tx) else ''
        rec['pages'].append({'page':j,'preview':f'pages/{stem}.webp','text':body,'text_status':'原生文字；图形和底纹以图版为准' if body else '无原生正文；请看图版'})
    manifest.append(rec)
write(S/'pages.json',manifest); write(S/'assets.json',crops)
write(A/'stimuli.json',[c['url'] for c in crops])
out=['<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>六份原件 · 逐页证据</title><style>body{max-width:1000px;margin:2rem auto;padding:0 1rem;font:17px/1.7 system-ui;color:#172e37}a{color:#15625b}summary{cursor:pointer;padding:.5rem}img{max-width:100%;height:auto}pre{white-space:pre-wrap;background:#f2f5f2;padding:1rem}code{overflow-wrap:anywhere}</style><h1>六份原件 · 逐页证据</h1><p>页码为从 1 开始的物理页。展开任一页对照原表；原生文本无法保留底纹、栏位关系及转曲中文。以下页面供评估者审阅，不能投到受试屏。</p>']
for r in manifest:
    out+=['<h2>'+html.escape(r['original'])+'</h2><p>SHA-256：<code>'+r['sha256']+'</code></p>']
    for pg in r['pages']:
        out+=['<details><summary>'+r['file']+' · 第 '+str(pg['page'])+' 页</summary><img loading="lazy" src="'+pg['preview']+'" alt="原件物理页 '+str(pg['page'])+'"><p>'+pg['text_status']+'</p><pre>'+html.escape(pg['text'])+'</pre></details>']
(S/'index.html').write_text('\n'.join(out)+'</html>',encoding='utf8')
print('sources:',[(m['file'],len(m['pages'])) for m in manifest],'patient stimuli:',len(crops))

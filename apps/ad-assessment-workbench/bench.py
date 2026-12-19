"""Real HTTP/read-projection benchmark. Run python -B bench.py, no external packages."""
from server import Server,ROOT,db,init,query_sql,pack
from local_client import LocalClient
import csv,os,platform,sys,sqlite3,threading,time,tempfile,json,http.client,ctypes,math
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime,timedelta,timezone
from pathlib import Path
from urllib.parse import urlencode
def hardware():
    h=dict(os=platform.platform(),cpu=platform.processor(),cores=os.cpu_count(),python=platform.python_version(),sqlite=sqlite3.sqlite_version)
    if os.name=='nt':
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,r'HARDWARE\DESCRIPTION\System\CentralProcessor\0') as k:h['cpu']=winreg.QueryValueEx(k,'ProcessorNameString')[0].strip()
        class Mem(ctypes.Structure):_fields_=[('length',ctypes.c_ulong),('load',ctypes.c_ulong)]+[(n,ctypes.c_ulonglong) for n in 'total avlife page avpage virt avvirt ext'.split()]
        m=Mem();m.length=ctypes.sizeof(m)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)):h['ram_gib']=round(m.total/1024**3,2)
    return h
def run():
    names={'site':{},'narrow':{'from':'2025-07-01','to':'2025-07-02'},'wide':{'from':'2025-01-01','to':'2025-10-30'},'patient':{'patient':'patient-000035'},'kind_score':{'kind':'MoCA-B','min':10,'max':22},'completed':{'status':'signed'},'pagination':{}}
    plans={};samples=[];h=hardware();start=datetime(2025,1,1,tzinfo=timezone.utc);out=ROOT/'基准结果';out.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        path=Path(d)/'test.sqlite';init(path)
        with closing(db(path)) as c:
            data=(('A' if i%10<7 else 'B',f'a-{i:08}',f'patient-{i%5107:06}',f'visit-{i//2:07}',('SCD','MoCA-B','CDR','ADAS')[(i//7)%4],(start+timedelta(minutes=5*i)).isoformat().replace('+00:00','Z'),'draft' if i%7==0 else 'signed',None if i%7==0 else i%31,1) for i in range(100000))
            c.executemany('insert into assessments values(?,?,?,?,?,?,?,?,?)',data)
            c.execute("insert into research select site,'course',id,patient,kind,status,score,1,0 from assessments");c.execute('analyze');c.commit()
            width=c.execute('select avg(length(id||patient||visit||kind||at||status)) from assessments').fetchone()[0]
            for k,x in names.items():
                sql,p=query_sql(dict(site='A',**x));plans[k]=[r[3] for r in c.execute('explain query plan '+sql,p)]
        with Server(('127.0.0.1',0),path) as srv:
            t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
            headers=LocalClient(srv,'admin').headers
            def record(name,i,route='query',params=None,body=None):
                client=http.client.HTTPConnection('127.0.0.1',srv.server_port,timeout=20);b=pack(body).encode() if body else None;n=time.perf_counter_ns();code=0;res={}
                try:
                    client.request('POST' if b else 'GET','/api/'+route+'?'+urlencode(params or {}),body=b,headers=headers)
                    r=client.getresponse();code=r.status;res=json.loads(r.read())
                except OSError:pass
                finally:ms=round((time.perf_counter_ns()-n)/1e6,3);client.close()
                samples.append((name,i,code,ms,len(res.get('rows',res.get('acked',[])))));return res
            def group(fn):
                barrier=threading.Barrier(10)
                def work(i):barrier.wait();fn(i)
                with ThreadPoolExecutor(10) as pool:list(pool.map(work,range(10)))
            try:
                group(lambda i:record('first_wave',i,params={'site':'A'}))
                def normal(i):
                    site='A' if i<7 else 'B';cursor=None
                    for _ in range(6):
                        for k,x in names.items():
                            if k=='pagination':
                                if not cursor:cursor=record('page_start',i,params={'site':site}).get('next')
                                cursor=record(k,i,params=dict(site=site,cursor=cursor)).get('next')
                            else:record(k,i,params=dict(site=site,**x))
                group(normal)
                def mixed(i):
                    for j in range(6):
                        if i==9:
                            e=dict(id=str(j),site='A',patient='p',visit='v',assessment='mixed-a',kind='SCD',key='s'+str(j),value='经常' if j in (3,4) else '是',base=None,time='2026-11-24T00:00:00Z',device='test')
                            record('mixed_sync',i,'sync',body=dict(site='A',events=[e]))
                        elif i==8:record('mixed_stats',i,'stats')
                        else:record('mixed_read',i,params=dict(site='A',kind='CDR'))
                group(mixed)
            finally:srv.shutdown();t.join()
    summary={}
    for k in sorted({r[0] for r in samples}):
        rs=[r for r in samples if r[0]==k];ds=sorted(r[3] for r in rs if r[2]==200)
        q=lambda p:ds[math.ceil(p*len(ds))-1] if ds else None
        summary[k]=dict(n=len(rs),errors=len(rs)-len(ds),error_rate=1-len(ds)/len(rs),p50_ms=q(.5),p95_ms=q(.95),p99_ms=q(.99),min_rows=min(r[4] for r in rs),max_rows=max(r[4] for r in rs))
    passed=all(summary[k]['errors']==0 and summary[k]['min_rows']>0 and summary[k]['p95_ms']<=200 for k in names)
    metadata=dict(measured=datetime.now(timezone.utc).isoformat(),hardware=h,rows=100000,sites={'A':70000,'B':30000},clients=10,page_size=50,avg_projection_text_chars=width,plans=plans,scenarios=summary,passed=passed)
    (out/'results.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2),encoding='utf-8')
    with (out/'requests.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f);w.writerow(['scenario','client','status','ms','records']);w.writerows(samples)
    labels=dict(site='院区首屏',narrow='窄时间窗',wide='宽时间窗',patient='患者历次',kind_score='量表与分数区间',completed='完成状态',pagination='连续分页',first_wave='服务首次并发请求',page_start='分页起点',mixed_read='混合·读取',mixed_sync='混合·写入',mixed_stats='混合·即时跨院统计')
    lines=['# 查询 API 实测','',f"10 万份模拟评估、10 个并发客户，七种院内查询要求分别达到 p95 ≤200 ms、零请求错误、有匹配行。本次：**{'通过' if passed else '未通过'}**。",'',f"机器：{h['cpu']}；{h['cores']} 个逻辑核，{h.get('ram_gib','未采集')} GiB；{h['os']}；Python {h['python']}，SQLite {h['sqlite']}。测量时间 {metadata['measured']}（UTC）。",'','|场景|样本数|p50 ms|p95 ms|p99 ms|错误|结果行范围|','|---|---:|---:|---:|---:|---:|---:|']
    for k,r in summary.items():lines.append(f"|{labels[k]}|{r['n']}|{r['p50_ms']}|{r['p95_ms']}|{r['p99_ms']}|{r['errors']}|{r['min_rows']}–{r['max_rows']}|")
    lines+=['','复现：在工作台目录执行 python -B bench.py。脚本在临时库预置 10 万份检索投影及 10 万行研究投影，不写日常演示库；未预置每份的完整临床事件。A/B 院 7:3，各院可重用同号，患者标识每 5107 条重复，评估日期间隔 5 分钟。每次请求新建到回环地址的 TCP 连接，最多返回 50 行；包含 JSON 解码，不含浏览器绘制。','','首次请求时操作系统可能已经缓存了造数过程写入的数据库，因此不声称测到了断电后的物理冷缓存。混合阶段并行 8 路读、1 路同步写、1 路即时聚合，不用物化统计任务。无实际院区网络，不将回环时延外推到 PostgreSQL 或正式部署。原始逐请求样本见 requests.csv；索引执行计划、错误率与平均投影文本长度在 results.json。']
    (out/'实测.md').write_text('\n'.join(lines)+'\n',encoding='utf-8')
    print(json.dumps(summary));return passed
if __name__=='__main__':sys.exit(0 if run() else 1)


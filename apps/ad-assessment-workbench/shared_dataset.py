"""Portable, privacy-conscious shared datasets for the teaching workbench.

This module deliberately uses only the Python standard library. Imported data is
stored in its own tables and never projected into the clinical event ledger.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import math
import uuid
from datetime import datetime, timezone

SCHEMA = 'ad-shared-dataset/1.0.0'
ALIASES = {
    'patient_code': ('patient_code','patient','code','患者编号','病人编号','受试者编号','档案编号'),
    'visit_date': ('visit_date','visit','date','assessment_date','访视日期','就诊日期','评估日期','日期'),
    'scale': ('scale','kind','form','instrument','量表','量表名称'),
    'score': ('score','total_score','总分','评分','计分'),
    'status': ('status','状态','答案状态'),
    'site_id': ('site_id','site','院区','中心'),
    'assessment_id': ('assessment_id','assessment','评估编号'),
    'version': ('version','量表版本','版本'),
    'details': ('details','answers','分项','明细'),
}
PII = {'name','姓名','patient_name','phone','telephone','mobile','身份证','身份证号','id_number','address','email','birthdate','出生日期','media','photo','audio','video','recording','个人媒体'}

def _json(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)

def _hash(value):
    return hashlib.sha256(_json(value).encode('utf-8')).hexdigest()

def _now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')

def _clean(value):
    """Drop PII and media recursively, including unknown nested fields."""
    if isinstance(value, dict):
        return {k: _clean(v) for k, v in value.items() if str(k).strip().lower() not in PII and not any(t in str(k).strip().lower() for t in ('media','photo','audio','video','recording','姓名','身份证','电话'))}
    if isinstance(value, list): return [_clean(v) for v in value]
    return value

def _record(raw, index, warnings):
    if not isinstance(raw, dict): return None, {'row': index, 'reason': '记录必须为对象'}
    lookup = {str(k).strip().lower(): v for k,v in raw.items()}
    record = {}
    for key, names in ALIASES.items():
        for name in names:
            if name.lower() in lookup and lookup[name.lower()] not in (None, ''):
                record[key] = lookup[name.lower()]; break
    code = record.get('patient_code')
    if not isinstance(code, str) or not code.strip(): return None, {'row': index, 'reason': '缺少患者编号主键'}
    if not record.get('visit_date'): return None, {'row': index, 'reason': '缺少访视日期主键'}
    if not record.get('scale'): return None, {'row': index, 'reason': '缺少量表主键'}
    status = str(record.get('status','unknown')).strip().lower()
    states = {
        'draft':'draft','草稿':'draft',
        'completed':'completed','complete':'completed','已完成':'completed',
        'signed':'signed','已签核':'signed','已签字':'signed',
        'pending':'pending','待处理':'pending',
        'withdrawn':'withdrawn','撤回':'withdrawn',
        'answered':'answered','已答':'answered',
        'refused':'refused','拒答':'refused',
        'not_asked':'not_asked','未问':'not_asked',
        'skipped_by_rule':'skipped_by_rule','规则跳过':'skipped_by_rule',
        'interrupted':'interrupted','中断':'interrupted',
        'unable':'unable','不能完成':'unable',
        'not_applicable':'not_applicable','不适用':'not_applicable',
        'unknown':'unknown','待核对':'unknown',
    }
    record['status'] = states.get(status, 'unknown')
    if record['status'] == 'unknown' and status not in ('unknown', '待核对'): warnings.append(f'第 {index} 行状态“{status}”无法识别，归为 unknown')
    record['patient_code'] = code.strip()
    for k in ('visit_date','scale','assessment_id','version','site_id'):
        if k in record: record[k] = str(record[k]).strip()
    raw_score = record.get('score')
    if raw_score is None or raw_score == '':
        record['score'] = None
    elif isinstance(raw_score, bool):
        warnings.append(f'第 {index} 行分数为布尔值，保留为空'); record['score'] = None
    else:
        try:
            parsed_score = float(raw_score)
            if not math.isfinite(parsed_score):
                warnings.append(f'第 {index} 行分数非有限数值，保留为空'); record['score'] = None
            else:
                record['score'] = parsed_score
        except (ValueError, TypeError):
            warnings.append(f'第 {index} 行分数无法解析，保留为空'); record['score'] = None
    if isinstance(record.get('details'), str):
        try: record['details'] = json.loads(record['details'])
        except ValueError: record['details'] = {'raw': record['details']}
    record.setdefault('details', {})
    return _clean(record), None

def parse(content, fmt=None, source_group=None):
    """Parse JSON or CSV and return a dry-run compatible preview structure."""
    if isinstance(content, (dict,list)): obj=content
    else:
        if isinstance(content, bytes): content=content.decode('utf-8-sig')
        if not isinstance(content, str): raise ValueError('content 必须为 JSON/CSV 文本或对象')
        text=content.lstrip('\ufeff').strip()
        selected=(fmt or '').lower()
        if selected in ('csv','text/csv') or (not selected and not text.startswith(('{','['))):
            reader=csv.reader(io.StringIO(text))
            raw_headers=next(reader, None)
            if not raw_headers or not any(h.strip() for h in raw_headers): raise ValueError('CSV 缺少表头')
            headers=[h.strip() for h in raw_headers]
            rows=[]
            for raw_row in reader:
                if not any(cell.strip() for cell in raw_row): continue
                row_obj={}
                for i, h in enumerate(headers):
                    if not h: continue
                    val=raw_row[i] if i < len(raw_row) else ''
                    if h not in row_obj or row_obj[h] == '':
                        row_obj[h]=val
                rows.append(row_obj)
            obj=rows; detected='csv'
        else:
            try: obj=json.loads(text)
            except json.JSONDecodeError as e: raise ValueError(f'共享数据 JSON 无法解析：{e.msg}')
    detected = locals().get('detected', 'standard_json' if isinstance(obj,dict) and obj.get('schema')==SCHEMA else 'compact_json')
    if isinstance(obj,dict):
        if 'records' in obj: rows=obj['records']
        elif 'data' in obj: rows=obj['data']
        elif 'assessments' in obj: rows=obj['assessments']
        elif isinstance(obj.get('visits'), list):
            patient_sites={str(p.get('id') or p.get('patient_id') or '').strip(): p.get('site') or p.get('site_id') for p in (obj.get('patients') or []) if isinstance(p, dict)}
            rows=[{**v, **({'site_id': patient_sites[str(v.get('patient') or v.get('patient_id') or '').strip()]} if not v.get('site') and not v.get('site_id') and patient_sites.get(str(v.get('patient') or v.get('patient_id') or '').strip()) else {})} if isinstance(v, dict) else v for v in obj['visits']]
        else: rows=[]
    else: rows=obj
    if not isinstance(rows,list): raise ValueError('共享数据必须包含记录数组')
    warnings=[]; rejected=[]; valid=[]
    aliases={alias:key for key,names in ALIASES.items() for alias in names}
    columns=list(rows[0].keys()) if detected=='csv' and rows and isinstance(rows[0],dict) else []
    mapping={c:aliases.get(str(c).strip().lower()) for c in columns if aliases.get(str(c).strip().lower())}
    unknown=sorted({str(k) for row in rows if isinstance(row,dict) for k in row if str(k).strip().lower() not in aliases and str(k).strip().lower() not in PII})
    for i,row in enumerate(rows,1):
        record,bad=_record(row,i,warnings)
        if bad: rejected.append(bad)
        else: valid.append(record)
    if unknown: warnings.append('发现未识别列，已忽略：'+', '.join(unknown))
    return {'detected_format':detected,'column_mapping':mapping,'valid_count':len(valid),'rejected_rows':rejected,'warnings':warnings,'unknown_columns':unknown,'preview_records':valid[:20],'records':valid,'source_group':source_group}

def ensure_tables(c):
    c.execute('CREATE TABLE IF NOT EXISTS shared_dataset_imports(id TEXT PRIMARY KEY, package_id TEXT NOT NULL, payload_hash TEXT NOT NULL, source_group TEXT, format TEXT, record_count INTEGER NOT NULL, status TEXT NOT NULL, created TEXT NOT NULL, UNIQUE(package_id,payload_hash))')
    c.execute('CREATE TABLE IF NOT EXISTS shared_dataset_records(id INTEGER PRIMARY KEY, import_id TEXT NOT NULL, record_json TEXT NOT NULL, FOREIGN KEY(import_id) REFERENCES shared_dataset_imports(id))')
    c.execute('CREATE INDEX IF NOT EXISTS idx_shared_records_import ON shared_dataset_records(import_id)')

def import_data(c, content, fmt=None, dry_run=False, source_group=None):
    parsed=parse(content,fmt,source_group)
    out={k:parsed[k] for k in ('detected_format','column_mapping','valid_count','rejected_rows','warnings','unknown_columns','preview_records')}
    if dry_run: return out
    ensure_tables(c)
    canonical={'records':parsed['records'],'format':parsed['detected_format']}
    payload_hash=_hash(canonical)
    package_id=''
    if isinstance(content,dict): package_id=str(content.get('package_id') or content.get('id') or '')
    if not package_id: package_id=_hash(canonical)[:24]
    old=c.execute('select id,record_count,status from shared_dataset_imports where package_id=? and payload_hash=?',(package_id,payload_hash)).fetchone()
    if old:
        out.update(import_id=old['id'],duplicate=True,imported_count=0,status=old['status']);return out
    iid=str(uuid.uuid4());status='partial' if parsed['rejected_rows'] else 'imported'
    c.execute('insert into shared_dataset_imports values(?,?,?,?,?,?,?,?)',(iid,package_id,payload_hash,source_group,parsed['detected_format'],len(parsed['records']),status,_now()))
    c.executemany('insert into shared_dataset_records(import_id,record_json) values(?,?)',[(iid,_json(r)) for r in parsed['records']])
    out.update(import_id=iid,duplicate=False,imported_count=len(parsed['records']),status=status)
    return out

def _clinical_records(c, site_id=None):
    out=[]
    for a in c.execute('select * from assessments'+(' where site=?' if site_id else '')+' order by at,id',((site_id,) if site_id else ())):
        patient=a['patient'];code='院内-'+hashlib.sha256(patient.encode()).hexdigest()[:10]
        heads={r['k']:json.loads(r['v']) for r in c.execute('select k,v from heads where site=? and assessment=?',(a['site'],a['id']))}
        # Free-text narratives can contain identifying details; keep coded answers only.
        details={k:v for k,v in heads.items() if not k.startswith('__') and not any(t in k.lower() for t in ('.note','.basis','.family','.self'))}
        out.append(_clean({'patient_code':code,'visit_date':a['visit'],'scale':a['kind'],'score':a['score'],'status':a['status'],'site_id':a['site'],'assessment_id':a['id'],'version':details.pop('version',None),'details':details}))
    try:
        for r in c.execute('select record_json from shared_dataset_records order by id'):
            rec=_clean(json.loads(r[0]))
            if site_id and rec.get('site_id')!=site_id: continue
            out.append(rec)
    except Exception: pass
    return out

def export_data(c, fmt='json', site_id=None):
    records=_clinical_records(c,site_id)
    if fmt=='json': return {'schema':SCHEMA,'package_id':str(uuid.uuid4()),'created':_now(),'records':records}
    if fmt!='csv_bundle': raise ValueError('format 仅支持 json 或 csv_bundle')
    def csv_text(headers,rows):
        s=io.StringIO(newline='');w=csv.DictWriter(s,fieldnames=headers,extrasaction='ignore',lineterminator='\n');w.writeheader();w.writerows(rows);return s.getvalue()
    patients={r['patient_code'] for r in records}
    seen_visits=set(); visits=[]
    for r in records:
        vkey=(r['patient_code'], r.get('visit_date'), r.get('site_id'))
        if vkey in seen_visits: continue
        seen_visits.add(vkey)
        visits.append({'patient_code':r['patient_code'],'visit_date':r.get('visit_date'),'site_id':r.get('site_id')})
    assessments=[{k:r.get(k) for k in ('patient_code','visit_date','assessment_id','scale','version','status','score')} for r in records]
    answers=[{'assessment_id':r.get('assessment_id'),'key':k,'value':v} for r in records for k,v in (r.get('details') or {}).items()]
    sources=[{'assessment_id':r.get('assessment_id'),'source':'院内课程记录' if r.get('site_id') else '共享导入'} for r in records]
    files={'patients.csv':csv_text(['patient_code'],[{'patient_code':p} for p in sorted(patients)]),'visits.csv':csv_text(['patient_code','visit_date','site_id'],visits),'assessments.csv':csv_text(['patient_code','visit_date','assessment_id','scale','version','status','score'],assessments),'answers.csv':csv_text(['assessment_id','key','value'],answers),'sources.csv':csv_text(['assessment_id','source'],sources),'manifest.json':_json({'schema':SCHEMA,'created':_now(),'record_count':len(records),'files':['patients.csv','visits.csv','assessments.csv','answers.csv','sources.csv']})}
    return {'format':'csv_bundle','files':files}

def report(c, assessment_id=None, patient_code=None, site_id=None):
    if assessment_id:
        if site_id:
            a=c.execute('select * from assessments where site=? and id=? limit 1',(site_id,assessment_id)).fetchone()
        else:
            a=c.execute('select * from assessments where id=? order by site limit 1',(assessment_id,)).fetchone()
    elif patient_code:
        # Resolve only anonymized codes issued by export; local ids never leave this report.
        rows=c.execute('select * from assessments'+(' where site=?' if site_id else '')+' order by at desc,id desc',((site_id,) if site_id else ()))
        a=next((r for r in rows if '院内-'+hashlib.sha256(r['patient'].encode()).hexdigest()[:10]==patient_code),None)
    else: raise ValueError('需要 assessment_id 或 patient_code')
    if not a: raise ValueError('评估不存在')
    answers={r['k']:json.loads(r['v']) for r in c.execute('select k,v from heads where site=? and assessment=?',(a['site'],a['id']))}
    clean_answers=_clean({k:v for k,v in answers.items() if not k.startswith('__')})
    details=[{'key':k,'value':v,'explanation':_explain(a['kind'],k,v),'source':_source(a['kind'],k)} for k,v in clean_answers.items()]
    incomplete=[x['key'] for x in details if x['value'] in (None,'','待核对')]
    refused=[x['key'] for x in details if str(x['value']).strip().lower() in ('refused','拒答','受访者不希望知情者提供信息')]
    interrupted=[x['key'] for x in details if str(x['value']).strip().lower() in ('interrupted','中断')]
    status=answers.get('__status','draft');score=answers.get('__score',a['score'])
    return {'assessment_id':a['id'],'deidentified_profile':{'patient_code':'院内-'+hashlib.sha256(a['patient'].encode()).hexdigest()[:10],'site_id':a['site']},'scale':a['kind'],'scale_version':a['kind']+' / '+str(a['at'][:4]),'administered_at':a['at'],'visit_date':a['visit'],'status':status,'total_score':score,'subscale_details':details,'reminders':{'missing_items':incomplete,'refused_items':refused,'interrupted_items':interrupted},'clinical_signoff':{'required':True,'signed':status=='signed','boundary':'课程系统摘要仅整理已记录数据；由有资质临床人员核对原卷、计分规则及冲突后签核。'},'disclaimer':'不构成诊断或治疗建议；纸本来源页码仅供核验，需结合当前适用版本。'}

def _source(kind,key):
    if kind=='MoCA-B': return 'F1 p30；操作依据 F4 p10–12'
    if kind=='CDR': return 'F5 p8'
    if kind=='ADAS': return 'F6 p1 或 p4–5'
    return 'F1 p7–10'

def _explain(kind,key,value):
    if key=='__score': return '工作台保存的评估总分'
    if kind=='MoCA-B' and key.startswith('delay.'): return {'自由找回':'未经提示找回，计入延迟回忆','分类提示后找回':'提示后找回，不计入原始自由回忆分','多选提示后找回':'多选提示后找回，不计入原始自由回忆分','未找回':'未能找回'} .get(value,'延迟回忆记录')
    if kind=='CDR' and key.startswith('cdr.'): return '医护记录的 CDR 域分；应结合证据与六域裁决规则'
    return '原始作答/观察记录；请按量表版本计分说明核对'

def seed(c, sync_fn):
    """Reset and insert three synthetic walkthrough cases using server.sync."""
    ensure_tables(c)
    cases=[('DEMO-MOCA','MoCA-B','完整低教育 MoCA-B 与提示找回',False),('DEMO-CDR','CDR','六域冲突待裁决',True),('DEMO-SYNC','MoCA-B','跨端同步与同题冲突',True)]
    for code,kind,title,conflict in cases:
        patient='sandbox-'+code; assessment='sandbox-'+code.lower(); visit='sandbox-visit-'+code.lower()
        c.execute('delete from conflicts where assessment=?',(assessment,));c.execute('delete from signatures where assessment=?',(assessment,));c.execute('delete from heads where assessment=?',(assessment,));c.execute('delete from events where assessment=?',(assessment,));c.execute('delete from assessments where id=?',(assessment,))
        base={'site':'A','patient':patient,'visit':visit,'assessment':assessment,'kind':kind,'device':'sandbox-tablet','time':_now()}
        patient_record={'id':patient,'code':code,'education':'文盲/小学','years':'6','created':_now()}
        assessment_record={'id':assessment,'patient':patient,'visit':visit,'kind':kind,'created':_now(),'version':kind+' / 课程演示','staff':'演示评估员','informant':'','researchConsent':False}
        es=[{**base,'id':assessment+'-meta','key':'@assessment','value':{'patient':patient_record,'assessment':assessment_record},'base':None}]
        if kind=='MoCA-B':
            values={'exec':'完全按顺序','fluency':9,'ori.0':'正确','ori.1':'正确','ori.2':'正确','ori.3':'正确','ori.4':'正确','ori.5':'正确','pay':2,'abstract.0':'命中','abstract.1':'命中','abstract.2':'命中'}
            values.update({'delay.'+x:('自由找回' if i==0 else '分类提示后找回') for i,x in enumerate(('桃花','萝卜','沙发','蓝色','筷子'))})
            values.update({'visual.'+str(i):'命中' for i in range(10)});values.update({'name.'+str(i):'命中' for i in range(4)});values.update({'att.white':1,'att.black':2})
            for r in range(2): values.update({'imm'+str(r)+'.'+str(i):'命中' for i in range(5)})
        elif kind=='CDR': values={'cdr.family':'近期账单管理出现变化','cdr.self':'认为日常安排正常'};values.update({'cdr.basis'+str(i):'近期功能变化证据' for i in range(6)});values.update({'cdr.'+str(i):v for i,v in enumerate((.5,1,0,1,.5,0))})
        else: values={'exec':'完全按顺序','fluency':8,'delay.桃花':'自由找回','delay.萝卜':'分类提示后找回','delay.沙发':'未找回'}
        for i,(key,value) in enumerate(values.items()): es.append({**base,'id':f'{assessment}-e{i}','key':key,'value':value,'base':None,'time':_now()})
        if conflict:
            k='cdr.1' if kind=='CDR' else 'fluency';head=values.get(k,1);es.append({**base,'id':assessment+'-fork','key':k,'value':(0 if head else 2) if isinstance(head,(int,float)) else 12,'base':None,'device':'sandbox-phone','time':_now()})
        # First establish the head, then create a competing value based on no prior event.
        sync_fn(c,{'site':'A','events':es})
    return {'cases':[{'site_id':'A','patient_code':code,'assessment_id':'sandbox-'+code.lower(),'title':title,'url':'/?case='+code} for code,_,title,_ in cases], 'steps':['打开病例1：检查 MoCA-B 自由回忆与提示找回分项','打开病例2：比较 CDR 六域和独立证据后处理冲突','打开病例3：检查跨设备同题冲突并完成同步裁决'],'reset':True}

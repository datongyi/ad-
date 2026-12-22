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
from pathlib import Path
from result_adapters import active, SCALE
from result_projection import write_sheet, fingerprint

SCHEMA = 'ad-shared-dataset/1.0.0'
ALIASES = {
    'patient_code': ('patient_code','patient','code','localno','localpatientno','subject_no','patient_id','patientid','患者编号','病人编号','受试者编号','档案编号'),
    'visit_date': ('visit_date','visit','date','assessment_date','assessmentdate','assessedat','createdat','访视日期','就诊日期','评估日期','日期'),
    'scale': ('scale','kind','form','instrument','scalecode','scale_code','量表','量表名称'),
    'score': ('score','total_score','总分','评分','计分'),
    'status': ('status','状态','答案状态'),
    'site_id': ('site_id','site','hospitalid','hospital_id','hospital_code','院区','中心'),
    'assessment_id': ('assessment_id','assessment','assessmentid','sourcerecordid','record_id','评估编号'),
    'version': ('version','scaleversion','scale_version','量表版本','版本'),
    'details': ('details','answers','分项','明细'),
}
PII = {'name','姓名','patient_name','phone','telephone','mobile','身份证','身份证号','id_number','id_card','id_card_no','address','email','birthdate','birth_date','出生日期','media','photo','audio','video','recording','个人媒体'}

def _json(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)

def _hash(value):
    return hashlib.sha256(_json(value).encode('utf-8')).hexdigest()

def _now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')

def _is_pii_key(key):
    low = str(key).strip().lower()
    return low in PII or any(t in low for t in ('media','photo','audio','video','recording','姓名','身份证','电话'))

def _clean(value, stripped=None):
    """Drop PII and media recursively, including unknown nested fields."""
    if isinstance(value, dict):
        out = {}
        for k, v in value.items():
            if _is_pii_key(k):
                if stripped is not None:
                    stripped.add(str(k).strip())
                continue
            out[k] = _clean(v, stripped)
        return out
    if isinstance(value, list): return [_clean(v, stripped) for v in value]
    return value

def _record(raw, index, warnings, stripped=None):
    if not isinstance(raw, dict): return None, {'row': index, 'reason': '记录必须为对象'}
    if stripped is not None:
        for k in raw:
            if _is_pii_key(k):
                stripped.add(str(k).strip())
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
        'draft':'draft','草稿':'draft','returned':'draft',
        'completed':'completed','complete':'completed','submitted':'completed','已完成':'completed',
        'signed':'signed','approved':'signed','已签核':'signed','已签字':'signed',
        'pending':'pending','pending_review':'pending','待处理':'pending',
        'withdrawn':'withdrawn','撤回':'withdrawn',
        'answered':'answered','已答':'answered',
        'refused':'refused','拒答':'refused',
        'not_asked':'not_asked','not_checked':'not_asked','未问':'not_asked',
        'skipped_by_rule':'skipped_by_rule','规则跳过':'skipped_by_rule',
        'interrupted':'interrupted','中断':'interrupted',
        'unable':'unable','unable_to_complete':'unable','不能完成':'unable',
        'not_applicable':'not_applicable','不适用':'not_applicable',
        'unknown':'unknown','unanswered':'unknown','待核对':'unknown',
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
    return _clean(record, stripped), None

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
    warnings=[]; rejected=[]; valid=[]; stripped_pii=set()
    if isinstance(obj,dict):
        if 'records' in obj and isinstance(obj['records'], list) and any(isinstance(r, dict) and 'recordType' in r for r in obj['records']):
            # Cross-group typed-records exchange envelope (patient / assessment / scaleRecord).
            detected = 'typed_records_json'
            hosp = obj.get('sourceHospital') if isinstance(obj.get('sourceHospital'), dict) else {}
            site_code = str(hosp.get('code') or hosp.get('hospitalId') or obj.get('site_id') or '').strip()
            pat_map, ass_map, rows = {}, {}, []
            for item in obj['records']:
                if not isinstance(item, dict): continue
                rtype = str(item.get('recordType') or '').strip()
                if rtype == 'patient':
                    p_obj = item.get('patient') if isinstance(item.get('patient'), dict) else item
                    _clean(p_obj, stripped_pii)
                    pid = str(item.get('sourcePatientId') or p_obj.get('patientId') or '').strip()
                    if pid:
                        pat_map[pid] = str(p_obj.get('localNo') or p_obj.get('localPatientNo') or pid).strip()
                elif rtype == 'assessment':
                    aid = str(item.get('sourceAssessmentId') or item.get('assessmentId') or '').strip()
                    if aid:
                        ass_map[aid] = item
            for item in obj['records']:
                if not isinstance(item, dict) or str(item.get('recordType') or '').strip() != 'scaleRecord': continue
                ass = ass_map.get(str(item.get('sourceAssessmentId') or '').strip(), {})
                pid = str(item.get('sourcePatientId') or ass.get('sourcePatientId') or '').strip()
                raw_date = str(ass.get('assessedAt') or item.get('assessedAt') or obj.get('exportedAt') or '').strip()
                details = {}
                if isinstance(item.get('answers'), list):
                    for ans in item['answers']:
                        if isinstance(ans, dict) and ans.get('fieldId'):
                            occ = ans.get('occurrenceKey')
                            fkey = f"{ans['fieldId']}#{occ}" if occ and occ != 'default' else str(ans['fieldId'])
                            details[fkey] = ans.get('value') if ans.get('answerState', 'ANSWERED') == 'ANSWERED' else {'state': ans.get('answerState'), 'value': ans.get('value')}
                elif isinstance(item.get('answers'), dict):
                    details = item['answers']
                rows.append({
                    'patient_code': pat_map.get(pid, pid),
                    'site_id': site_code,
                    'visit_date': raw_date[:10] if len(raw_date) >= 10 else raw_date,
                    'scale': item.get('scaleCode') or item.get('scale'),
                    'version': item.get('scaleVersion') or item.get('version'),
                    'assessment_id': item.get('sourceRecordId') or item.get('sourceAssessmentId'),
                    'status': item.get('status') or 'unknown',
                    'score': item.get('score'),
                    'details': details,
                })
        elif isinstance(obj.get('responses'), list) and isinstance(obj.get('results'), list):
            # Unified Result Database v1.0.0 envelope (scale_response + scale_result).
            detected = 'unified_results_json'
            scale_names = {'scd_q9': 'SCD', 'structured_interview': 'SCD', 'mocab': 'MoCA-B', 'cdr': 'CDR', 'adas_cog': 'ADAS'}
            grouped = {}
            for item in obj['results']:
                if not isinstance(item, dict): continue
                _clean(item, stripped_pii)
                rkey = (str(item.get('hospital_id') or '').strip(), str(item.get('response_id') or '').strip())
                grouped.setdefault(rkey, []).append(item)
            rows = []
            for resp in obj['responses']:
                if not isinstance(resp, dict): rows.append(resp); continue
                _clean(resp, stripped_pii)
                hid = str(resp.get('hospital_id') or '').strip()
                rid = str(resp.get('response_id') or '').strip()
                sc = str(resp.get('scale_code') or '').strip()
                details = {}
                score = None
                for res in grouped.get((hid, rid), []):
                    fc = str(res.get('field_code') or '').strip()
                    if not fc: continue
                    occ = str(res.get('occurrence_key') or 'default').strip()
                    fkey = f'{fc}#{occ}' if occ and occ != 'default' else fc
                    st = str(res.get('answer_state') or 'answered').strip()
                    raw_val = res.get('value')
                    if isinstance(raw_val, str) and st == 'answered':
                        try: parsed_val = json.loads(raw_val)
                        except ValueError: parsed_val = raw_val
                    else:
                        parsed_val = raw_val
                    details[fkey] = parsed_val if st == 'answered' else {'state': st, 'value': None, **({'option_code': res['option_code']} if res.get('option_code') else {})}
                    if st == 'answered' and fc in ('total_score', 'total', 'cdr_sb') and isinstance(parsed_val, (int, float)) and not isinstance(parsed_val, bool):
                        score = parsed_val
                rows.append({
                    'patient_code': str(resp.get('patient_id') or '').strip(),
                    'site_id': hid,
                    'visit_date': str(resp.get('assessment_date') or '').strip(),
                    'scale': scale_names.get(sc, sc),
                    'assessment_id': rid,
                    'version': f'v1.0.0/{sc}' if sc else 'v1.0.0',
                    'status': 'completed',
                    'score': score,
                    'details': details,
                })
        elif 'records' in obj: rows=obj['records']
        elif 'data' in obj: rows=obj['data']
        elif 'assessments' in obj:
            raw_assessments = obj['assessments']
            if isinstance(raw_assessments, list) and (isinstance(obj.get('patients'), list) or isinstance(obj.get('hospitals'), list)):
                detected = 'multi_entity_json'
                pat_info = {}
                for p in (obj.get('patients') or []):
                    if not isinstance(p, dict): continue
                    _clean(p, stripped_pii)
                    pid = str(p.get('patientId') or p.get('patient_id') or p.get('id') or '').strip()
                    if pid:
                        pat_info[pid] = {
                            'code': str(p.get('localPatientNo') or p.get('localNo') or p.get('patient_code') or p.get('code') or pid).strip(),
                            'site': str(p.get('hospitalId') or p.get('hospital_id') or p.get('site_id') or p.get('site') or '').strip(),
                        }
                rows = []
                for a in raw_assessments:
                    if not isinstance(a, dict): rows.append(a); continue
                    pid = str(a.get('patientId') or a.get('patient_id') or a.get('patient') or '').strip()
                    pmeta = pat_info.get(pid, {})
                    raw_date = str(a.get('assessmentDate') or a.get('visit_date') or a.get('date') or a.get('createdAt') or a.get('updatedAt') or '').strip()
                    merged = dict(a)
                    if not merged.get('patient_code') and pmeta.get('code'):
                        merged['patient_code'] = pmeta['code']
                    if not merged.get('site_id') and not merged.get('hospitalId') and pmeta.get('site'):
                        merged['site_id'] = pmeta['site']
                    if not merged.get('visit_date') and raw_date:
                        merged['visit_date'] = raw_date[:10] if len(raw_date) >= 10 else raw_date
                    rows.append(merged)
            else:
                rows = raw_assessments
        elif isinstance(obj.get('visits'), list):
            patient_sites={str(p.get('id') or p.get('patient_id') or '').strip(): p.get('site') or p.get('site_id') for p in (obj.get('patients') or []) if isinstance(p, dict)}
            rows=[{**v, **({'site_id': patient_sites[str(v.get('patient') or v.get('patient_id') or '').strip()]} if not v.get('site') and not v.get('site_id') and patient_sites.get(str(v.get('patient') or v.get('patient_id') or '').strip()) else {})} if isinstance(v, dict) else v for v in obj['visits']]
        else: rows=[]
    else: rows=obj
    if not isinstance(rows,list): raise ValueError('共享数据必须包含记录数组')
    aliases={alias:key for key,names in ALIASES.items() for alias in names}
    columns=list(rows[0].keys()) if detected=='csv' and rows and isinstance(rows[0],dict) else []
    mapping={c:aliases.get(str(c).strip().lower()) for c in columns if aliases.get(str(c).strip().lower())}
    unknown=sorted({str(k) for row in rows if isinstance(row,dict) for k in row if str(k).strip().lower() not in aliases and not _is_pii_key(k)})
    for i,row in enumerate(rows,1):
        record,bad=_record(row,i,warnings,stripped_pii)
        if bad: rejected.append(bad)
        else: valid.append(record)
    pii_fields=sorted(stripped_pii)
    if pii_fields: warnings.append(f'已自动拦截并脱敏敏感/媒体字段（{len(pii_fields)} 类）：'+'、'.join(pii_fields))
    if unknown: warnings.append('发现未识别列，已忽略：'+', '.join(unknown))
    return {'detected_format':detected,'column_mapping':mapping,'valid_count':len(valid),'rejected_rows':rejected,'warnings':warnings,'unknown_columns':unknown,'pii_stripped_fields':pii_fields,'pii_stripped_count':len(pii_fields),'preview_records':valid[:20],'records':valid,'source_group':source_group}

def ensure_tables(c):
    c.execute('CREATE TABLE IF NOT EXISTS shared_dataset_imports(id TEXT PRIMARY KEY, package_id TEXT NOT NULL, payload_hash TEXT NOT NULL, source_group TEXT, format TEXT, record_count INTEGER NOT NULL, status TEXT NOT NULL, created TEXT NOT NULL, UNIQUE(package_id,payload_hash))')
    c.execute('CREATE TABLE IF NOT EXISTS shared_dataset_records(id INTEGER PRIMARY KEY, import_id TEXT NOT NULL, record_json TEXT NOT NULL, FOREIGN KEY(import_id) REFERENCES shared_dataset_imports(id))')
    c.execute('CREATE INDEX IF NOT EXISTS idx_shared_records_import ON shared_dataset_records(import_id)')

def import_data(c, content, fmt=None, dry_run=False, source_group=None):
    parsed=parse(content,fmt,source_group)
    out={k:parsed[k] for k in ('detected_format','column_mapping','valid_count','rejected_rows','warnings','unknown_columns','pii_stripped_fields','pii_stripped_count','preview_records')}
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
        details={k:v for k,v in heads.items() if not k.startswith(('@','__')) and active(heads,k) and not any(t in k.lower() for t in ('.note','.basis','.family','.self'))}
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

def required_items(kind, answers):
    if kind == 'SCD':
        keys = [f's{i}' for i in range(9)]
        # The separate interview is optional until started.
        if any(k.startswith(('initial', 'inter', 'family', 'extra', 'informant')) for k in answers):
            keys += [f'initial{i}' for i in range(5)]
            keys += [f'inter{i}{suffix}' for i in range(5) for suffix in ('','.a','.b','.c','.d','.e')]
            keys += ['informant'] + [f'family{i}{suffix}' for i in range(6) for suffix in ('','.a')]
            keys += [f'extra{i}' for i in range(4)]
    elif kind == 'MoCA-B':
        keys = ['exec','fluency','pay','att.white','att.black']
        for prefix, count in [('imm0',5),('imm1',5),('ori',6),('abstract',3),('delay',5),('visual',10),('name',4)]:
            keys += [f'{prefix}.{i}' for i in range(count)]
    elif kind == 'CDR':
        keys = ['cdr.family','cdr.self'] + [f'cdr.{suffix}{i}' for i in range(6) for suffix in ('','basis')]
    else:
        keys = [f'q{q}.{r}.{i}' for q, count in [(1,10),(7,24)] for r in range(3) for i in range(count)]
        keys += [f'remind.{r}' for r in range(3)]
    return [key for key in keys if active(answers,key)]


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
    clean_answers=_clean({k:v for k,v in answers.items() if not k.startswith(('@','__')) and active(answers,k)})
    details=[{'key':k,'value':v,'explanation':_explain(a['kind'],k,v),'source':_source(a['kind'],k)} for k,v in clean_answers.items()]
    incomplete=[k for k in required_items(a['kind'],answers) if answers.get(k) in (None,'','待核对')]
    refused=[x['key'] for x in details if str(x['value']).strip().lower() in ('refused','拒答','受访者不希望知情者提供信息')]
    interrupted=[x['key'] for x in details if str(x['value']).strip().lower() in ('interrupted','中断')]
    status=answers.get('__status','draft');score=a['score']
    return {'assessment_id':a['id'],'deidentified_profile':{'patient_code':'院内-'+hashlib.sha256(a['patient'].encode()).hexdigest()[:10],'site_id':a['site']},'scale':a['kind'],'scale_version':a['kind']+' / '+str(a['at'][:4]),'administered_at':a['at'],'visit_date':a['visit'],'status':status,'total_score':score,'subscale_details':details,'reminders':{'missing_items':incomplete,'refused_items':refused,'interrupted_items':interrupted},'clinical_signoff':{'required':True,'signed':status=='signed','boundary':'课程系统摘要仅整理已记录数据；由有资质临床人员核对原卷、计分规则及冲突后签核。'},'disclaimer':'不构成诊断或治疗建议；纸本来源页码仅供核验，需结合当前适用版本。'}

def _source(kind,key):
    if kind=='MoCA-B': return 'F1 p30；操作依据 F4 p10–12'
    if kind=='CDR': return 'F5 p8'
    if kind=='ADAS': return 'F6 p1 或 p4–5'
    return 'F1 p7–10'

_RECALL_WORDS = ('桃花', '萝卜', '沙发', '蓝色', '筷子')
_CDR_DOMAINS = ('记忆力', '定向力', '判断与解决问题', '社会事务', '家务与业余爱好', '个人自理能力')

def _explain(kind,key,value):
    if key=='__score': return '工作台保存的评估总分'
    if kind=='MoCA-B' and key.startswith('delay.'):
        suffix=key.split('.',1)[1]
        word=_RECALL_WORDS[int(suffix)] if suffix.isdigit() and int(suffix)<len(_RECALL_WORDS) else suffix
        return f'延迟回忆（{word}）：'+{'自由找回':'未经提示找回，计入延迟回忆分','分类提示后找回':'分类提示后找回，不计入原始自由回忆分','多选提示后找回':'多选提示后找回，不计入原始自由回忆分','未找回':'未能找回'}.get(value,'延迟回忆记录')
    if kind=='MoCA-B' and key=='exec': return '执行功能交替连线观察；任一错误记 0 分'
    if kind=='MoCA-B' and key=='fluency': return '词语流畅性有效水果数；≥13 记 2 分、8–12 记 1 分、<8 记 0 分'
    if kind=='MoCA-B' and key.startswith('ori.'): return '定向判读项；如遇时间误差歧义保留待核对，暂缓总分'
    if kind=='MoCA-B' and key=='pay': return '计算正确付款方式数（0–3 分）'
    if kind=='CDR' and key.startswith('cdr.'):
        suffix=key.split('.',1)[1]
        if suffix.isdigit() and int(suffix)<len(_CDR_DOMAINS):
            return f'CDR 域分（{_CDR_DOMAINS[int(suffix)]}）；结合独立证据与六域规则 3.1–4.4 复核'
        return '医护记录的 CDR 域分或独立证据；应结合六域裁决规则'
    if kind=='ADAS' and key.startswith('q1.'): return 'ADAS Q1 单词回忆试次；按三轮未回忆均值以精确分数保留'
    if kind=='ADAS' and key.startswith('q7.'): return 'ADAS Q7 单词辨认试次；目标词与干扰词分别统计'
    if kind=='ADAS' and key.startswith('remind.'): return 'ADAS Q8 记住测验指令提醒次数（含 0 次）'
    return '原始作答/观察记录；请按量表版本计分说明核对'

def summary(c):
    """Aggregate quality metrics across imported shared datasets."""
    ensure_tables(c)
    imports = list(c.execute('select source_group, format, record_count, status from shared_dataset_imports'))
    by_group = {}
    partial_imports = 0
    for r in imports:
        grp = r['source_group'] or '未命名来源'
        item = by_group.setdefault(grp, {'imports': 0, 'records': 0})
        item['imports'] += 1
        item['records'] += int(r['record_count'] or 0)
        if r['status'] == 'partial':
            partial_imports += 1
    by_scale, by_status, by_site = {}, {}, {}
    total_records = 0
    scored_records = 0
    for r in c.execute('select record_json from shared_dataset_records'):
        rec = json.loads(r[0])
        total_records += 1
        sc = str(rec.get('scale') or 'unknown')
        st = str(rec.get('status') or 'unknown')
        si = str(rec.get('site_id') or '未标注院区')
        by_scale[sc] = by_scale.get(sc, 0) + 1
        by_status[st] = by_status.get(st, 0) + 1
        by_site[si] = by_site.get(si, 0) + 1
        if rec.get('score') is not None:
            scored_records += 1
    return {
        'total_imports': len(imports),
        'partial_imports': partial_imports,
        'total_records': total_records,
        'scored_records': scored_records,
        'by_group': by_group,
        'by_scale': by_scale,
        'by_status': by_status,
        'by_site': by_site,
    }

def golden_package():
    """Load the repository's official G01-G10 golden dataset as a standard JSON package."""
    golden_dir = Path(__file__).resolve().parents[2] / 'datasets' / 'golden'
    assessments_path = golden_dir / 'assessments.ndjson'
    patients_path = golden_dir / 'patients.json'
    visits_path = golden_dir / 'visits.json'
    if not assessments_path.is_file():
        raise ValueError('当前环境未找到官方 G01–G10 黄金病例集文件')
    raw_patients = json.loads(patients_path.read_text(encoding='utf-8')) if patients_path.is_file() else []
    patient_list = raw_patients.get('patients', []) if isinstance(raw_patients, dict) else raw_patients
    patients = {p['patient_id']: p for p in patient_list if isinstance(p, dict) and p.get('patient_id')}
    raw_visits = json.loads(visits_path.read_text(encoding='utf-8')) if visits_path.is_file() else []
    visit_list = raw_visits.get('visits', []) if isinstance(raw_visits, dict) else raw_visits
    visits = {v['visit_id']: v for v in visit_list if isinstance(v, dict) and v.get('visit_id')}
    records = []
    status_map = {
        'complete': 'completed',
        'complete_with_exceptions': 'interrupted',
        'needs_review': 'unknown',
    }
    for line in assessments_path.read_text(encoding='utf-8').splitlines():
        if not line.strip():
            continue
        item = json.loads(line)
        pat = patients.get(item.get('patient_id'), {})
        vis = visits.get(item.get('visit_id'), {})
        score = None
        for ans in item.get('answers') or []:
            val = ans.get('value')
            sc = ans.get('score')
            if isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val) and isinstance(sc, dict) and sc.get('counted') is True:
                if ans.get('item_id') in ('moca.raw', 'scd.q9', 'cdr.sb', 'moca.delayed.score'):
                    score = val
                    break
        pat_sites = pat.get('site_ids') if isinstance(pat.get('site_ids'), list) else []
        records.append({
            'patient_code': pat.get('local_identifier') or pat.get('local_code') or item.get('patient_id'),
            'site_id': vis.get('site_id') or pat.get('site_id') or (pat_sites[0] if pat_sites else 'SITE-A'),
            'visit_date': vis.get('date') or vis.get('visit_date') or '2026-12-01',
            'scale': item.get('instrument'),
            'assessment_id': item.get('assessment_id'),
            'version': item.get('instrument_version'),
            'status': status_map.get(item.get('completion_status'), 'unknown'),
            'score': score,
            'details': {
                'scenario': item.get('scenario'),
                'answer_count': len(item.get('answers') or []),
                'answer_statuses': sorted({a.get('status') for a in (item.get('answers') or []) if a.get('status')}),
            },
        })
    return {
        'schema': SCHEMA,
        'package_id': 'official-golden-g01-g10',
        'source_group': 'official-golden',
        'created': _now(),
        'records': records,
    }

def seed(c, sync_fn):
    """Reset and insert three synthetic walkthrough cases using server.sync."""
    ensure_tables(c)
    cases=[('DEMO-MOCA','MoCA-B','完整低教育 MoCA-B 与提示找回',False),('DEMO-CDR','CDR','六域冲突待裁决',True),('DEMO-SYNC','MoCA-B','跨端同步与同题冲突',True)]
    for code,kind,title,conflict in cases:
        patient='sandbox-'+code; assessment='sandbox-'+code.lower(); visit='sandbox-visit-'+code.lower()
        # SQLite may otherwise reuse the deleted tail, behind another device's cursor.
        first_seq=c.execute('select coalesce(max(seq),0)+1 from events').fetchone()[0]
        generation=uuid.uuid4().hex
        for table in ('conflicts','signatures','heads','events'):
            c.execute(f"delete from {table} where site='A' and assessment=?",(assessment,))
        c.execute("delete from assessments where site='A' and id=?",(assessment,))
        interview_id='interview-'+hashlib.sha256(json.dumps(assessment,ensure_ascii=False).encode()).hexdigest()
        for rid,scale in ((assessment,SCALE[kind]), (interview_id,'structured_interview')):
            write_sheet(c,'A',rid,fingerprint(['A',patient]),scale,None,[],True)
            c.execute("delete from result_projection where site='A' and response=?",(rid,))
        base={'site':'A','patient':patient,'visit':visit,'assessment':assessment,'kind':kind,'device':'sandbox-tablet','time':_now(),'generation':generation}
        patient_record={'id':patient,'code':code,'education':'文盲/小学','years':'6','created':_now()}
        assessment_record={'id':assessment,'patient':patient,'visit':visit,'kind':kind,'created':_now(),'version':kind+' / 课程演示','staff':'演示评估员','informant':'','researchConsent':False}
        assessment_record['generation']=generation
        es=[{**base,'id':generation+'-meta','key':'@assessment','value':{'patient':patient_record,'assessment':assessment_record},'base':None}]
        if kind=='MoCA-B':
            values={'exec':'完全按顺序','fluency':9,'ori.0':'正确','ori.1':'正确','ori.2':'正确','ori.3':'正确','ori.4':'正确','ori.5':'正确','pay':2,'abstract.0':'命中','abstract.1':'命中','abstract.2':'命中'}
            values.update({'delay.'+str(i):('自由找回' if i==0 else '分类提示后找回') for i in range(5)})
            values.update({'visual.'+str(i):'命中' for i in range(10)});values.update({'name.'+str(i):'命中' for i in range(4)});values.update({'att.white':1,'att.black':2,'__score':24})
            for r in range(2): values.update({'imm'+str(r)+'.'+str(i):'命中' for i in range(5)})
        elif kind=='CDR': values={'cdr.family':'近期账单管理出现变化','cdr.self':'认为日常安排正常','__score':3};values.update({'cdr.basis'+str(i):'近期功能变化证据' for i in range(6)});values.update({'cdr.'+str(i):v for i,v in enumerate((.5,1,0,1,.5,0))})
        else: values={'exec':'完全按顺序','fluency':8,'delay.0':'自由找回','delay.1':'分类提示后找回','delay.2':'未找回'}
        if '__score' in values:values['__score']=values.pop('__score')
        for i,(key,value) in enumerate(values.items()): es.append({**base,'id':f'{generation}-e{i}','key':key,'value':value,'base':None,'time':_now()})
        if conflict:
            k='cdr.1' if kind=='CDR' else 'fluency';head=values.get(k,1);es.append({**base,'id':generation+'-fork','key':k,'value':(0 if head else 2) if isinstance(head,(int,float)) else 12,'base':None,'device':'sandbox-phone','time':_now()})
        # First establish the head, then create a competing value based on no prior event.
        es[0]['resetSize']=len(es)
        sync_fn(c,{'site':'A','events':es},first_seq=first_seq)
    return {'cases':[{'site_id':'A','patient_code':code,'assessment_id':'sandbox-'+code.lower(),'title':title,'url':'/?case='+code} for code,_,title,_ in cases], 'steps':['打开病例1：检查 MoCA-B 自由回忆与提示找回分项','打开病例2：比较 CDR 六域和独立证据后处理冲突','打开病例3：检查跨设备同题冲突并完成同步裁决'],'reset':True}

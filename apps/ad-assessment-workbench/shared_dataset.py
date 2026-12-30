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
import re
import uuid
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from result_adapters import active, answer_parts, control_value, SCALE
from result_dictionary import SCALES, STATES
from result_projection import write_sheet, fingerprint

SCHEMA = 'ad-shared-dataset/1.0.0'
ANSWER_STATUSES = frozenset(('answered','refused','not_asked','skipped_by_rule',
                             'interrupted','unable','not_applicable','unknown'))
ALIASES = {
    'patient_code': ('patient_code','patient','code','localno','localpatientno','subject_no','patient_id','patientid','患者编号','病人编号','受试者编号','档案编号'),
    'visit_date': ('visit_date','visit','date','assessment_date','assessmentdate','assessedat','createdat','访视日期','就诊日期','评估日期','日期'),
    'scale': ('scale','kind','form','instrument','scalecode','scale_code','量表','量表名称'),
    'score': ('score','total_score','总分','评分','计分'),
    'status': ('status','状态','答案状态'),
    'original_status': ('original_status',),
    'site_id': ('site_id','site','hospitalid','hospital_id','hospital_code','院区','中心'),
    'assessment_id': ('assessment_id','assessment','assessmentid','sourcerecordid','record_id','评估编号'),
    'version': ('version','scaleversion','scale_version','量表版本','版本'),
    'rules_version': ('rules_version',),
    'source_refs': ('source_refs',),
    'details': ('details','answers','分项','明细'),
    'patient_id': ('patient_id','patientid','source_patient_id'),
    'visit_id': ('visit_id','visitid'),
    'source': ('source','来源','source_group'),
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
    words = re.sub(r'(?<=[a-z0-9])(?=[A-Z])', '_', str(key)).lower().split('_')
    sensitive_words = {'media','photo','audio','video','recording','name','names','surname',
                       'phone','telephone','mobile','email','address','birthdate',
                       'birthday','idnumber','idcard'}
    return (low in PII or bool(sensitive_words.intersection(words))
            or 'id' in words and bool({'number','card','document'}.intersection(words))
            or any(token in low for token in ('姓名','身份证','电话')))

def _reference_scope(scope, key, value):
    """Follow only record.source_refs and details[.items].<answer>.source_refs."""
    if scope == 'record' and key == 'details':
        return 'details'
    if scope in ('details', 'items') and isinstance(value, dict) and 'value' in value and ('state' in value or 'status' in value):
        return 'answer'
    if scope == 'details' and key == 'items':
        return 'items'
    if scope in ('record', 'answer') and key == 'source_refs' and isinstance(value, list):
        return 'refs'
    return None

def _clean(value, stripped=None, *, scope=None):
    """Drop PII and media recursively, including unknown nested fields."""
    if isinstance(value, dict):
        out = {}
        for k, v in value.items():
            if (scope == 'ref' and k == 'document_id' and isinstance(v, str) and re.fullmatch(r'F[1-6]', v)
                    and isinstance(value.get('physical_pages'), str) and value['physical_pages'].strip()):
                out[k] = v
                continue
            if _is_pii_key(k):
                if stripped is not None:
                    stripped.add(str(k).strip())
                continue
            out[k] = _clean(v, stripped, scope=_reference_scope(scope, k, v))
        return out
    if isinstance(value, list):
        return [_clean(v, stripped, scope='ref' if scope == 'refs' else None) for v in value]
    return value

def _record(raw, index, warnings, stripped=None, *, csv_row=False):
    if not isinstance(raw, dict): return None, {'row': index, 'reason': '记录必须为对象'}
    if stripped is not None:
        for k in raw:
            if _is_pii_key(k):
                stripped.add(str(k).strip())
    lookup = {str(k).strip().lower(): v for k,v in raw.items()}
    record = {}
    for key, names in ALIASES.items():
        for name in names:
            if name.lower() not in lookup:
                continue
            value = lookup[name.lower()]
            if value not in (None, '') or (key == 'details' and not csv_row):
                record[key] = value
                break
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
        'not_asked':'not_asked','未问':'not_asked',
        'skipped_by_rule':'skipped_by_rule','规则跳过':'skipped_by_rule',
        'interrupted':'interrupted','中断':'interrupted',
        'unable':'unable','unable_to_complete':'unable','不能完成':'unable',
        'not_applicable':'not_applicable','不适用':'not_applicable',
        'unknown':'unknown','unanswered':'unknown','待核对':'unknown',
    }
    record['status'] = states.get(status, 'unknown')
    original = record.pop('original_status', None)
    if status in ('not_checked','待核对') or (status == 'unknown' and original == 'not_checked'):
        record['original_status'] = 'not_checked'
        warnings.append(f'第 {index} 行 not_checked 表示待核对，评估状态映射为 unknown，原状态保存在 original_status')
    elif record['status'] == 'unknown' and status != 'unknown':
        warnings.append(f'第 {index} 行状态“{status}”无法识别，归为 unknown')
    record['patient_code'] = code.strip()
    for k in ('visit_date','scale','assessment_id','version','rules_version','site_id','patient_id','visit_id','source'):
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
        except ValueError: return None, {'row': index, 'reason': '答案不是有效 JSON，已拒收整行'}
    details, detail_error = _normalize_details(record.get('details', {}))
    if detail_error:
        return None, {'row': index, 'reason': detail_error}
    record['details'] = details
    return _clean(record, stripped, scope='record'), None

def _normalize_details(raw):
    """Return a field-keyed representation for dictionaries or known answer arrays."""
    if isinstance(raw, dict):
        return raw, None
    if not isinstance(raw, list):
        return None, '答案结构无法识别，已拒收整行'
    details = {}
    for pos, answer in enumerate(raw):
        if not isinstance(answer, dict):
            return None, f'answers[{pos}] 必须为对象，已拒收整行'
        field = answer.get('fieldId') or answer.get('field_id') or answer.get('item_id') or answer.get('field_code')
        if not isinstance(field, str) or not field.strip():
            return None, f'answers[{pos}] 缺少项目/字段标识，已拒收整行'
        occurrence = answer.get('occurrenceKey', answer.get('occurrence_key', answer.get('round')))
        key = field.strip()
        if occurrence not in (None, '', 'default', 0, '0'):
            key += '#' + str(occurrence).strip()
        state = str(answer.get('answerState') or answer.get('answer_state') or answer.get('status') or 'answered').strip().lower()
        state = {'answer':'answered','answered_value':'answered','待核对':'not_checked','未问':'not_asked'}.get(state, state)
        if key in details:
            return None, f'answers[{pos}] 项目重复（{key}），已拒收整行'
        value = answer.get('value')
        if 'source_refs' in answer:
            details[key] = {'state': state, 'value': value, 'source_refs': answer['source_refs']}
        else:
            details[key] = value if state == 'answered' else {'state': state, 'value': value}
    return details, None

def _index_rows(rows, field):
    """Keep every source position until the foreign key is known to be unique."""
    index = {}
    for pos, row in enumerate(rows, 1):
        if not isinstance(row, dict):
            continue
        key = str(row.get(field) or '').strip()
        if key:
            index.setdefault(key, []).append((pos, row))
    return index

def _schema_details(answers):
    if not isinstance(answers, list):
        raise ValueError('answers 必须为数组')
    details = {}
    for pos, answer in enumerate(answers):
        if not isinstance(answer, dict):
            raise ValueError(f'answers[{pos}] 必须为对象')
        key = answer.get('item_id')
        if not isinstance(key, str) or not key.strip():
            raise ValueError(f'answers[{pos}] 缺少有效 item_id')
        key = key.strip()
        if key in details:
            raise ValueError(f'answers[{pos}] 的 item_id 重复（{key}）')
        status = answer.get('status')
        if not isinstance(status,str) or status not in ANSWER_STATUSES:
            raise ValueError(f'answers[{pos}].status 不是规范答案状态')
        details[key] = {'state':status, 'value':answer.get('value'),
                        'score':answer.get('score'), 'prompt_events':answer.get('prompt_events',[]),
                        'source_refs':answer.get('source_refs',[]), 'note':answer.get('note','')}
    return details

def _primary_score(instrument, details):
    key = {'MoCA-B':'moca.raw','SCD':'scd.q9','CDR':'cdr.sb'}.get(instrument)
    answer = details.get(key, {})
    score, value = answer.get('score'), answer.get('value')
    if (answer.get('state') == 'answered' and isinstance(score, dict) and score.get('counted') is True
            and type(value) in (int, float) and math.isfinite(value)):
        return value
    return None

def _schema_rows(package, rejected, *, golden=False):
    patients = _index_rows(package['patients'], 'patient_id')
    visits = _index_rows(package['visits'], 'visit_id')
    assessments = package['assessments']
    assessment_index = _index_rows(assessments, 'assessment_id')
    statuses = {'complete':'completed','complete_with_exceptions':'unknown','needs_review':'unknown'}
    for pos, assessment in enumerate(assessments, 1):
        if not isinstance(assessment, dict):
            rejected.append({'row':pos, 'reason':'规范评估必须为对象'})
            continue
        aid = assessment.get('assessment_id')
        if not isinstance(aid,str) or not aid.strip():
            rejected.append({'row':pos, 'reason':'缺少有效 assessment_id'})
            continue
        duplicates = assessment_index[aid.strip()]
        if len(duplicates)>1:
            positions = ', '.join(str(i) for i,_ in duplicates)
            rejected.append({'row':pos, 'assessment_id':aid, 'reason':f'assessment_id 重复（第 {positions} 行）'})
            continue
        pid = str(assessment.get('patient_id') or '').strip()
        vid = str(assessment.get('visit_id') or '').strip()
        patient_rows, visit_rows = patients.get(pid, []), visits.get(vid, [])
        problems = []
        for field, matches in (('patients.patient_id', patient_rows), ('visits.visit_id', visit_rows)):
            if not matches:
                problems.append(f'{field} 关联不存在')
            elif len(matches) > 1:
                positions = ', '.join(str(i) for i, _ in matches)
                problems.append(f'{field} 重复（第 {positions} 行）')
        if problems:
            rejected.append({'row':pos, 'assessment_id':aid, 'reason':'；'.join(problems)})
            continue
        patient, visit = patient_rows[0][1], visit_rows[0][1]
        day = visit.get('date', visit.get('visit_date'))
        try:
            valid_day = isinstance(day, str) and date.fromisoformat(day).isoformat() == day
        except ValueError:
            valid_day = False
        if not valid_day:
            rejected.append({'row':pos, 'assessment_id':aid, 'reason':'访视日期无效，须为 YYYY-MM-DD 日历日期'})
            continue
        if str(visit.get('patient_id') or '').strip() != pid:
            rejected.append({'row':pos, 'assessment_id':aid, 'reason':'规范评估的访视不属于该患者'})
            continue
        sites = patient.get('site_ids')
        if not isinstance(sites, list) or not visit.get('site_id') or visit['site_id'] not in sites:
            rejected.append({'row':pos, 'assessment_id':aid, 'reason':'访视院区不在患者声明的 site_ids 中'})
            continue
        try:
            details = _schema_details(assessment.get('answers', []))
        except ValueError as exc:
            rejected.append({'row':pos, 'assessment_id':aid, 'reason':f'assessments[{pos-1}].{exc}，已拒收整行'})
            continue
        instrument = assessment.get('instrument')
        row = {'patient_code':patient.get('local_identifier') or pid, 'patient_id':pid,
               'site_id':visit.get('site_id') or '', 'visit_id':vid,
               'visit_date':day,
               'scale':instrument, 'assessment_id':aid, 'version':assessment.get('instrument_version'),
               'rules_version':assessment.get('rules_version'), 'source_refs':assessment.get('source_refs', []),
               'status':statuses.get(assessment.get('completion_status'), 'unknown'),
               'score':_primary_score(instrument, details), 'details':details}
        if golden:
            # Keep the online package's established items/status layout.
            statuses_present = sorted({a['state'] for a in details.values()})
            for answer in details.values():
                answer['status'] = answer.pop('state')
            row['details'] = {'scenario':assessment.get('scenario'), 'answer_count':len(details),
                              'answer_statuses':statuses_present, 'items':details}
        else:
            row['source'] = '规范共享数据包'
        yield pos, row

def _first_text(record, *keys):
    for key in keys:
        value = record.get(key)
        if value is not None and str(value).strip():
            return str(value).strip()
    return ''


def parse(content, fmt=None, source_group=None):
    """Parse JSON or CSV and return a dry-run compatible preview structure."""
    detected = 'compact_json'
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
    warnings=[]; rejected=[]; valid=[]; stripped_pii=set()
    source_rows = []
    package_id = ''
    if isinstance(obj,dict):
        for key in ('schema_version', 'schemaVersion', 'schema'):
            declared = obj.get(key)
            if declared is None: continue
            version = str(declared).strip()
            match = re.search(r'(?:/|^)(\d+)(?:\.|$)', version)
            if match and match.group(1) != '1':
                raise ValueError(f'不支持共享数据主版本：{version}')
            if isinstance(declared, (int, float)) and not isinstance(declared, bool) and int(declared) != 1:
                raise ValueError(f'不支持共享数据主版本：{version}')
        if obj.get('schema') == SCHEMA: detected = 'standard_json'
        package_id = str(obj.get('package_id') or obj.get('packageId') or obj.get('dataset_id') or obj.get('id') or '').strip()
        if all(k in obj for k in ('schema_version','dataset_id','patients','visits','assessments')):
            detected = 'ad_dataset_schema_json'
            if not all(isinstance(obj[key], list) for key in ('patients','visits','assessments')):
                raise ValueError('规范包的 patients、visits、assessments 必须为数组')
            rows = []
            for pos, row in _schema_rows(obj, rejected):
                source_rows.append(pos)
                rows.append(row)
        elif 'records' in obj and isinstance(obj['records'], list) and any(isinstance(r, dict) and 'recordType' in r for r in obj['records']):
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
                        code = str(p_obj.get('localNo') or p_obj.get('localPatientNo') or pid).strip()
                        pat_map.setdefault(pid, []).append(code)
                elif rtype == 'assessment':
                    aid = str(item.get('sourceAssessmentId') or item.get('assessmentId') or '').strip()
                    if aid:
                        ass_map.setdefault(aid, []).append(item)
            for pos, item in enumerate(obj['records'], 1):
                if not isinstance(item, dict) or str(item.get('recordType') or '').strip() != 'scaleRecord': continue
                parent_id = str(item.get('sourceAssessmentId') or '').strip()
                parents = ass_map.get(parent_id, [])
                aid = item.get('sourceRecordId') or item.get('sourceAssessmentId')
                if parent_id and len(parents) != 1:
                    rejected.append({'row':pos,'assessment_id':aid,'reason':'量表记录的父评估不存在或编号重复'})
                    continue
                ass = parents[0] if parents else {}
                parent_pid = str(ass.get('sourcePatientId') or ass.get('patientId') or '').strip()
                pid = str(item.get('sourcePatientId') or item.get('patientId') or '').strip() or parent_pid
                if ass and (not parent_pid or pid != parent_pid):
                    rejected.append({'row':pos,'assessment_id':aid,'reason':'量表记录与父评估的患者编号不一致或缺失'})
                    continue
                codes = pat_map.get(pid, [pid])
                if len(codes) != 1:
                    rejected.append({'row':pos,'assessment_id':aid,'reason':'量表记录的患者编号重复'})
                    continue
                raw_date = str(ass.get('assessedAt') or item.get('assessedAt') or obj.get('exportedAt') or '').strip()
                source_rows.append(pos)
                rows.append({
                    'patient_code': codes[0],
                    'site_id': site_code,
                    'visit_date': raw_date[:10] if len(raw_date) >= 10 else raw_date,
                    'scale': item.get('scaleCode') or item.get('scale'),
                    'version': item.get('scaleVersion') or item.get('version'),
                    'assessment_id': aid,
                    'status': item.get('status') or 'unknown',
                    'score': item.get('score'),
                    'details': item.get('answers', {}),
                })
        elif isinstance(obj.get('responses'), list) and isinstance(obj.get('results'), list):
            # Unified Result Database v1.0.0 envelope (scale_response + scale_result).
            detected = 'unified_results_json'
            scale_names = {'scd_q9': 'SCD', 'structured_interview': 'SCD', 'mocab': 'MoCA-B', 'cdr': 'CDR', 'adas_cog': 'ADAS'}
            grouped = {}
            parents = {}
            duplicate_parents = set()
            seen_parent_keys = set()
            for resp in obj['responses']:
                if isinstance(resp, dict):
                    key = (str(resp.get('hospital_id') or '').strip(), str(resp.get('response_id') or '').strip())
                    if not all(key) or key in seen_parent_keys:
                        rejected.append({'response_id': key[1], 'reason': '答卷院区/编号缺失或重复'})
                        if all(key): duplicate_parents.add(key); parents.pop(key, None)
                    else:
                        parents[key] = resp; seen_parent_keys.add(key)
            seen_detail_keys = set()
            for item in obj['results']:
                if not isinstance(item, dict):
                    rejected.append({'result': repr(item), 'reason': '统一结果明细必须为对象'}); continue
                _clean(item, stripped_pii)
                rkey = (str(item.get('hospital_id') or '').strip(), str(item.get('response_id') or '').strip())
                field = str(item.get('field_code') or '').strip()
                occurrence = str(item.get('occurrence_key') or 'default').strip()
                unique = (*rkey, field, occurrence)
                if rkey not in parents or rkey in duplicate_parents:
                    rejected.append({'hospital_id': rkey[0], 'response_id': rkey[1], 'field_code': field, 'occurrence_key': occurrence, 'reason': '孤儿统一结果明细'})
                    continue
                if not field or unique in seen_detail_keys:
                    rejected.append({'hospital_id': rkey[0], 'response_id': rkey[1], 'field_code': field, 'occurrence_key': occurrence, 'reason': '字段缺失或复合明细键重复'})
                    continue
                seen_detail_keys.add(unique)
                grouped.setdefault(rkey, []).append(item)
            rows = []
            for resp in obj['responses']:
                if not isinstance(resp, dict): continue
                _clean(resp, stripped_pii)
                hid = str(resp.get('hospital_id') or '').strip()
                rid = str(resp.get('response_id') or '').strip()
                if (hid,rid) in duplicate_parents or (hid,rid) not in parents: continue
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
                    details[fkey] = parsed_val if st == 'answered' else {'state': st, 'value': parsed_val, **({'option_code': res['option_code']} if res.get('option_code') else {})}
                    if st == 'answered' and fc in ('total_score', 'total', 'cdr_sb') and isinstance(parsed_val, (int, float)) and not isinstance(parsed_val, bool):
                        score = parsed_val
                rows.append({
                    'patient_code': str(resp.get('patient_id') or '').strip(),
                    'patient_id': str(resp.get('patient_id') or '').strip(),
                    'site_id': hid,
                    'visit_date': str(resp.get('assessment_date') or '').strip(),
                    'scale': scale_names.get(sc, sc),
                    'assessment_id': rid,
                    'version': f'v1.0.0/{sc}' if sc else 'v1.0.0',
                    'status': 'unknown',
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
                    site = str(p.get('hospitalId') or p.get('hospital_id') or p.get('site_id') or p.get('site') or '').strip()
                    if pid:
                        pat_info.setdefault((site, pid), []).append({
                            'code': _first_text(p, 'localPatientNo','localNo','patient_code','patientCode','code'),
                            'site': site, 'patient_id': pid,
                        })
                visit_info = {}
                for v in obj.get('visits') or []:
                    if not isinstance(v, dict): continue
                    vid = str(v.get('visitId') or v.get('visit_id') or v.get('id') or '').strip()
                    if vid: visit_info.setdefault(vid, []).append(v)
                rows = []
                for pos, a in enumerate(raw_assessments, 1):
                    if not isinstance(a, dict):
                        rejected.append({'row':pos, 'reason':'记录必须为对象'})
                        continue
                    aid = a.get('assessmentId') or a.get('assessment_id')
                    pid = str(a.get('patientId') or a.get('patient_id') or a.get('patient') or '').strip()
                    asite = str(a.get('hospitalId') or a.get('hospital_id') or a.get('site_id') or a.get('site') or '').strip()
                    vid = str(a.get('visitId') or a.get('visit_id') or '').strip()
                    visit_candidates = visit_info.get(vid, []) if vid else []
                    if vid:
                        owners = [v for v in visit_candidates
                                  if str(v.get('patientId') or v.get('patient_id') or v.get('patient') or '').strip() == pid]
                        if not owners:
                            rejected.append({'row': pos, 'assessment_id': aid, 'reason': '访视不存在或不属于该患者，已拒收'})
                            continue
                        if asite:
                            owners = [v for v in owners if not str(v.get('hospitalId') or v.get('hospital_id') or v.get('site_id') or v.get('site') or '').strip()
                                      or str(v.get('hospitalId') or v.get('hospital_id') or v.get('site_id') or v.get('site') or '').strip() == asite]
                        else:
                            visit_sites = {str(v.get('hospitalId') or v.get('hospital_id') or v.get('site_id') or v.get('site') or '').strip()
                                           for v in owners}
                            visit_sites.discard('')
                            if len(visit_sites) > 1:
                                rejected.append({'row': pos, 'assessment_id': aid, 'reason': '未声明院区且访视归属不唯一，已拒收'})
                                continue
                            if visit_sites: asite = next(iter(visit_sites))
                        if len(owners) != 1:
                            rejected.append({'row': pos, 'assessment_id': aid, 'reason': '访视复合关联不唯一或院区不符，已拒收'})
                            continue
                        visit = owners[0]
                    else:
                        visit = {}
                    candidates = (pat_info.get((asite, pid), []) if asite else [p for (site, p_id), vals in pat_info.items() if p_id == pid for p in vals])
                    if len(candidates) != 1:
                        rejected.append({'row': pos, 'assessment_id': aid, 'reason': '患者院区/编号关联不唯一或不存在，已拒收'})
                        continue
                    pmeta = candidates[0]
                    code = _first_text(a,'patient_code','patientCode','localPatientNo','localNo','code')
                    day = _first_text(visit,'visit_date','visitDate','date')[:10]
                    stated_day = _first_text(a,'visit_date','visitDate','date','assessment_date','assessmentDate')[:10]
                    conflicts = []
                    if code and pmeta['code'] and code != pmeta['code']:
                        conflicts.append('patient_code 与患者主档不符')
                    if stated_day and day and stated_day != day:
                        conflicts.append('visit_date 与访视主档不符')
                    if conflicts:
                        rejected.append({'row':pos, 'assessment_id':aid, 'reason':'；'.join(conflicts)})
                        continue
                    merged = dict(a, patient_id=pid, patient_code=pmeta['code'] or code or pid,
                                  site_id=pmeta['site'], visit_id=vid,
                                  visit_date=day or stated_day or _first_text(a,'createdAt','updatedAt')[:10])
                    rows.append(merged)
                    source_rows.append(pos)
            else:
                rows = raw_assessments
        elif isinstance(obj.get('visits'), list):
            rows, patient_sites = [], {}
            for patient in obj.get('patients') or []:
                if isinstance(patient, dict):
                    pid = str(patient.get('id') or patient.get('patient_id') or '').strip()
                    site = str(patient.get('site_id') or patient.get('site') or '').strip()
                    if pid:
                        patient_sites.setdefault(pid, []).append(site)
            for pos, visit in enumerate(obj['visits'], 1):
                if isinstance(visit, dict) and 'patients' in obj:
                    pid = str(visit.get('patient') or visit.get('patient_id') or '').strip()
                    site = str(visit.get('site_id') or visit.get('site') or '').strip()
                    candidates = [s for s in patient_sites.get(pid, []) if not site or s == site]
                    if len(candidates) != 1:
                        rejected.append({'row':pos, 'reason':'患者院区/编号关联不唯一或不存在，已拒收'})
                        continue
                    if candidates[0]:
                        visit = {**visit, 'site_id':candidates[0]}
                rows.append(visit)
                source_rows.append(pos)
        else: rows=[]
    else: rows=obj
    if not isinstance(rows,list): raise ValueError('共享数据必须包含记录数组')
    aliases={alias:key for key,names in ALIASES.items() for alias in names}
    columns=list(rows[0].keys()) if detected=='csv' and rows and isinstance(rows[0],dict) else []
    mapping={c:aliases.get(str(c).strip().lower()) for c in columns if aliases.get(str(c).strip().lower())}
    unknown=sorted({str(k) for row in rows if isinstance(row,dict) for k in row if str(k).strip().lower() not in aliases and not _is_pii_key(k)})
    for pos,row in enumerate(rows):
        i = source_rows[pos] if source_rows else pos+1
        record,bad=_record(row,i,warnings,stripped_pii,csv_row=detected=='csv')
        if bad:
            if isinstance(row, dict) and row.get('assessment_id'):
                bad['assessment_id'] = row['assessment_id']
            rejected.append(bad)
        else: valid.append(record)
    pii_fields=sorted(stripped_pii)
    if pii_fields: warnings.append(f'已自动拦截并脱敏敏感/媒体字段（{len(pii_fields)} 类）：'+'、'.join(pii_fields))
    if unknown: warnings.append('发现未识别列，已忽略：'+', '.join(unknown))
    if rejected:
        if source_rows:
            rejected.sort(key=lambda error:error['row'])
        warnings.append(f'有 {len(rejected)} 行/明细因结构或关联错误被拒收')
    return {'detected_format':detected,'package_id':package_id,'column_mapping':mapping,'valid_count':len(valid),'rejected_rows':rejected,'warnings':warnings,'unknown_columns':unknown,'pii_stripped_fields':pii_fields,'pii_stripped_count':len(pii_fields),'preview_records':valid[:20],'records':valid,'source_group':source_group}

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
    package_id=parsed.get('package_id') or ''
    if not package_id: package_id=_hash(canonical)[:24]
    old=c.execute('select id,record_count,status from shared_dataset_imports where package_id=? and payload_hash=?',(package_id,payload_hash)).fetchone()
    if old:
        out.update(import_id=old['id'],duplicate=True,imported_count=0,status=old['status']);return out
    iid=str(uuid.uuid4());status='partial' if parsed['rejected_rows'] else 'imported'
    c.execute('insert into shared_dataset_imports values(?,?,?,?,?,?,?,?)',(iid,package_id,payload_hash,source_group,parsed['detected_format'],len(parsed['records']),status,_now()))
    c.executemany('insert into shared_dataset_records(import_id,record_json) values(?,?)',[(iid,_json(r)) for r in parsed['records']])
    out.update(import_id=iid,duplicate=False,imported_count=len(parsed['records']),status=status)
    return out

def _clinical_records(c, site_id=None, *, for_csv=False):
    out=[]
    for a in c.execute('select * from assessments'+(' where site=?' if site_id else '')+' order by at,id',((site_id,) if site_id else ())):
        patient=a['patient'];code='院内-'+fingerprint([a['site'],patient])[:10]
        heads={r['k']:json.loads(r['v']) for r in c.execute('select k,v from heads where site=? and assessment=?',(a['site'],a['id']))}
        meta=heads.get('@assessment',{})
        assessment_meta=meta.get('assessment',{}) if isinstance(meta,dict) else {}
        created=assessment_meta.get('created') or a['at']
        try:
            created_at=datetime.fromisoformat(str(created).replace('Z','+00:00'))
            if created_at.tzinfo is None: created_at=created_at.replace(tzinfo=timezone.utc)
            visit_date=created_at.astimezone(timezone(timedelta(hours=8))).date().isoformat()
        except (ValueError, TypeError):
            visit_date=''
        # Free-text narratives can contain identifying details; keep coded answers only.
        details={k:v for k,v in heads.items() if not k.startswith(('@','__')) and active(heads,k) and not any(t in k.lower() for t in ('.note','.basis','.family','.self'))}
        out.append(_clean({'patient_code':code,'patient_id':patient,'visit_id':a['visit'],'visit_date':visit_date,'scale':a['kind'],'score':a['score'],'status':a['status'],'site_id':a['site'],'assessment_id':a['id'],'version':assessment_meta.get('version') or details.pop('version',None),'source':'院内课程记录','details':details}))
    if c.execute("select 1 from sqlite_master where type='table' and name='shared_dataset_records'").fetchone():
        positions = Counter()
        for payload, batch, group, package, digest in c.execute("""
                SELECT r.record_json,r.import_id,i.source_group,i.package_id,i.payload_hash
                FROM shared_dataset_records r JOIN shared_dataset_imports i ON i.id=r.import_id ORDER BY r.id"""):
            positions[batch] += 1
            rec = _clean(json.loads(payload), scope='record')
            rec.setdefault('source',group if for_csv and group else '共享导入')
            if site_id and rec.get('site_id') != site_id: continue
            if for_csv:
                rec['_source_key'] = (group or rec['source'], package)
                rec['_import_key'] = (rec['_source_key'], digest, positions[batch])
            out.append(rec)
    return out

def _split_csv_keys(records, field, attributes):
    # Compute ownership on the original keys, before replacing the patient IDs.
    groups = {}
    reserved = {r.get(field) for r in records}
    for r in records:
        key = (r['hospital_id'], r['patient_id'])
        if field == 'visit_id':
            key += (r.get('visit_id') or '',)
        groups.setdefault(key, []).append(r)
    for key, rows in groups.items():
        if len({tuple(r.get(k) for k in attributes) for r in rows}) == 1:
            continue
        replacements = {}
        for r in rows:
            identity = (r.get('_source_key'), *(r.get(k) for k in attributes))
            if identity not in replacements:
                candidate = 'export-' + field[:-3] + '-' + _hash([key, identity])[:24]
                while candidate in reserved:
                    candidate += '-1'
                reserved.add(candidate)
                replacements[identity] = candidate
            r['original_'+field] = r.get(field) or ''
            r[field] = replacements[identity]


def export_data(c, fmt='json', site_id=None):
    records=_clinical_records(c,site_id,for_csv=fmt=='csv_bundle')
    if fmt=='json': return {'schema':SCHEMA,'package_id':str(uuid.uuid4()),'created':_now(),'records':records}
    if fmt!='csv_bundle': raise ValueError('format 仅支持 json 或 csv_bundle')
    def csv_text(headers,rows):
        s=io.StringIO(newline='');w=csv.DictWriter(s,fieldnames=headers,extrasaction='ignore',lineterminator='\n');w.writeheader()
        for row in rows:
            w.writerow({k:(_json(v) if isinstance(v,(dict,list)) else v) for k,v in row.items()})
        return s.getvalue()
    # Reserve existing IDs before assigning stable IDs to colliding imports.
    counts = Counter((r.get('site_id') or '', r.get('assessment_id')) for r in records)
    reserved = {r.get('assessment_id') for r in records}
    for r in records:
        details, detail_error = _normalize_details(r.get('details', {}))
        if detail_error:
            details = {'unparsed_answers':r.get('details')}
        if isinstance(details.get('items'), dict) and {'scenario','answer_count','answer_statuses'} <= details.keys():
            r['scenario'] = details['scenario']
            details = details['items']
        r['details'] = details
        r['hospital_id']=r.get('site_id') or ''
        r['patient_id']=r.get('patient_id') or ((r['hospital_id']+'::') if r['hospital_id'] else 'unscoped::')+str(r['patient_code'])
        original = r.get('assessment_id')
        if '_import_key' in r and (not original or counts[r['hospital_id'],original] > 1):
            candidate = 'export-' + _hash(r['_import_key'])[:24]
            while candidate in reserved:
                candidate += '-1'
            reserved.add(candidate)
            r['original_assessment_id'] = original
            r['assessment_id'] = candidate
    _split_csv_keys(records, 'visit_id', ('visit_date',))
    _split_csv_keys(records, 'patient_id', ('patient_code',))
    patients, visits = {}, {}
    for r in records:
        key = (r['hospital_id'],r['patient_id'])
        patients.setdefault(key,r)
        visits.setdefault((*key,r.get('visit_id') or ''),r)
    parent = ['hospital_id','patient_id','visit_id','assessment_id']
    original = ['original_patient_id','original_visit_id','original_assessment_id']
    answers = [{**{k:r.get(k) for k in parent+original}, 'key':key, 'value':value}
               for r in records for key,value in r['details'].items()]
    files = {
        'patients.csv':csv_text(['hospital_id','patient_id','patient_code','original_patient_id'],patients.values()),
        'visits.csv':csv_text(['hospital_id','patient_id','visit_id','visit_date','original_patient_id','original_visit_id'],visits.values()),
        'assessments.csv':csv_text(['hospital_id','patient_id','patient_code','visit_id','visit_date','assessment_id',
                                    'scale','version','status','score','rules_version','scenario']+original+['original_status'],records),
        'answers.csv':csv_text(parent+['key','value']+original,answers),
        'sources.csv':csv_text(parent+['source','source_refs']+original,records),
    }
    files['manifest.json'] = _json({'schema':SCHEMA,'created':_now(),'record_count':len(records),'files':list(files)})
    return {'format':'csv_bundle','files':files}

MISSING_EVIDENCE = (STATES - {'answered'}) | set(
    'interrupted not_asked skipped_by_rule unanswered unable_to_complete 规则跳过 拒答 知情者拒答 受访者不希望知情者提供信息 中断 未问 未作答 '
    '待核对 未知 未施测 未获取 不适用 跳过 依规则跳过 不能完成 无法完成 无知情者'.split())


def missing_evidence(kind, key, value):
    return (kind == 'CDR' and key.startswith(('cdr.family','cdr.self','cdr.basis'))
            and (not isinstance(value,str) or not value.strip() or value.strip().lower() in MISSING_EVIDENCE))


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
    elif kind == 'ADAS':
        keys = [f'q{q}.{r}.{i}' for q, count in [(1,10),(7,24)] for r in range(3) for i in range(count)]
        keys += [f'remind.{r}' for r in range(3)]
    else:
        keys = []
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
        a=next((r for r in rows if '院内-'+fingerprint([r['site'],r['patient']])[:10]==patient_code),None)
    else: raise ValueError('需要 assessment_id 或 patient_code')
    if not a: raise ValueError('评估不存在')
    answers={r['k']:json.loads(r['v']) for r in c.execute('select k,v from heads where site=? and assessment=?',(a['site'],a['id']))}
    registration=answers.get('@assessment',{})
    assessment_meta=registration.get('assessment',{}) if isinstance(registration,dict) else {}
    created=assessment_meta.get('created') or a['at']
    try:
        created_at=datetime.fromisoformat(str(created).replace('Z','+00:00'))
        if created_at.tzinfo is None: created_at=created_at.replace(tzinfo=timezone.utc)
        visit_date=created_at.astimezone(timezone(timedelta(hours=8))).date().isoformat()
    except (ValueError,TypeError):
        visit_date=''
    clean_answers=_clean({k:v for k,v in answers.items() if not k.startswith(('@','__')) and active(answers,k)})
    details=[]
    for key, raw in clean_answers.items():
        value = control_value(a['kind'], key, raw) if answer_parts(raw)[0] == 'answered' else raw
        details.append({'key':key,'value':value,'explanation':_explain(a['kind'],key,answer_parts(value)[1]),
                        'source':_source(a['kind'],key)})
    states = {}
    for key, answer in clean_answers.items():
        state, value = answer_parts(answer)
        states[key] = str(value).strip().lower() if state == 'answered' and value is not None else state
    incomplete = []
    for key in required_items(a['kind'], answers):
        _, value = answer_parts(answers.get(key))
        if value is None or str(value).strip() in ('', '待核对') or missing_evidence(a['kind'],key,value):
            incomplete.append(key)
    refused=[k for k,state in states.items() if state in ('refused','informant_refused','拒答','知情者拒答','受访者不希望知情者提供信息')]
    interrupted=[k for k,state in states.items() if state in ('interrupted','中断')]
    status=answers.get('__status','draft');score=a['score']
    return {'assessment_id':a['id'],'deidentified_profile':{'patient_code':'院内-'+fingerprint([a['site'],a['patient']])[:10],'site_id':a['site']},'scale':a['kind'],'scale_version':assessment_meta.get('version') or clean_answers.get('version'),'administered_at':created,'visit_id':a['visit'],'visit_date':visit_date,'status':status,'total_score':score,'subscale_details':details,'reminders':{'missing_items':incomplete,'refused_items':refused,'interrupted_items':interrupted},'clinical_signoff':{'required':True,'signed':status=='signed','boundary':'课程系统摘要仅整理已记录数据；由有资质临床人员核对原卷、计分规则及冲突后签核。'},'disclaimer':'不构成诊断或治疗建议；纸本来源页码仅供核验，需结合当前适用版本。'}

def _source(kind,key):
    scale = SCALE.get(kind, kind)
    field = SCALES.get(scale, {}).get(key)
    if field and field.get('source_page'):
        return field['source_page']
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
    scale = SCALE.get(kind, kind)
    field = SCALES.get(scale, {}).get(key)
    if field:
        return f"{field['label']}（{field['source_page']}，v1.0.0 原始记录）"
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
    raw_visits = json.loads(visits_path.read_text(encoding='utf-8')) if visits_path.is_file() else []
    visit_list = raw_visits.get('visits', []) if isinstance(raw_visits, dict) else raw_visits
    assessments = [json.loads(line) for line in assessments_path.read_text(encoding='utf-8').splitlines() if line.strip()]
    package = {'patients':patient_list, 'visits':visit_list, 'assessments':assessments}
    rejected = []
    records = [row for _, row in _schema_rows(package, rejected, golden=True)]
    if rejected:
        raise ValueError(f"黄金病例第 {rejected[0]['row']} 行无效：{rejected[0]['reason']}")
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
        assessment_record['education']=patient_record['education']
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

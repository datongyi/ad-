"""Local teaching deployment. Run python server.py; see 服务说明.md."""
from __future__ import annotations
import argparse, base64, csv, hashlib, io, json, math, mimetypes, os, re, secrets, shutil, sqlite3, subprocess, uuid
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit
import shared_dataset as shared
import access
from result_adapters import DuplicateSource, EXTRA_SCALES, answer_parts, control_value, validate_answer
from result_checks import inspect_database
from result_dictionary import SCALES
from result_projection import LOCAL, project, rebuild, utc_stamp

ROOT = Path(__file__).resolve().parent
UNIFIED_SCHEMA = ROOT.parent.parent / 'docs' / 'database' / 'sql' / 'schema.sql'
KINDS = ('SCD','MoCA-B','CDR','ADAS') + EXTRA_SCALES
STATES = ('draft','completed','signed')
WEB = {'index.html','style.css','app.js','session.js','exchange.js','clinical.js','offline.js','media.js','patient.html','sw.js','ux_enhancements.js','ux_enhancements.css'}
def now(): return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
def pack(o): return json.dumps(o, ensure_ascii=False, sort_keys=True, separators=(',',':'),allow_nan=False)
def digest(o): return hashlib.sha256(pack(o).encode()).hexdigest()
def uid(): return str(uuid.uuid4())
def require(ok, message):
    if not ok: raise ValueError(message)
def string(v): return isinstance(v,str) and bool(v.strip())
def siteof(x):
    s=x.get('site');require(s in ('A','B'),'请选择 A 院或 B 院');return s
def projectof(x):
    p=x.get('project','course');require(p=='course','仅支持 course 课程项目');return p
def db(path):
    c=sqlite3.connect(path,timeout=15);c.row_factory=sqlite3.Row
    c.execute('PRAGMA foreign_keys=ON')
    return c
def init(path):
    Path(path).parent.mkdir(parents=True,exist_ok=True)
    with closing(db(path)) as c:
        # Retain existing tables and data. Fresh databases use the public DDL.
        c.executescript(UNIFIED_SCHEMA.read_text(encoding='utf-8'))
        # Older versions indexed the input offset verbatim. Never rewrite signed event bodies.
        with c:
            legacy = c.execute("SELECT at,site,id FROM assessments WHERE at NOT GLOB '????-??-??T??:??:??.???Z'").fetchall()
            c.executemany('UPDATE assessments SET at=? WHERE site=? AND id=?',
                          ((utc_stamp(at), site, aid) for at, site, aid in legacy))
def gethead(c,s,a,k):
    return c.execute('select * from heads where site=? and assessment=? and k=?',(s,a,k)).fetchone()
def validate_registration(e, value):
    require(isinstance(value, dict) and isinstance(value.get('patient'), dict)
            and isinstance(value.get('assessment'), dict), '建档信息无效')
    person, record = value['patient'], value['assessment']
    require(person.get('id') == e['patient'] and record.get('id') == e['assessment']
            and all(record.get(f) == e[f] for f in ('patient', 'visit', 'kind'))
            and all(item.get('site', e['site']) == e['site'] for item in (person, record)), '建档信息与事件不符')
    require(record.get('created') is None or string(record['created']), '评估时间无效')
    if record.get('created'):
        utc_stamp(record['created'])


def validate(e,s):
    require(isinstance(e,dict) and all(string(e.get(k)) for k in ('id','assessment','visit','patient','key','device','time')),'无效事件或缺少标识')
    require(e.get('site')==s and e.get('kind') in KINDS,'院区或量表类型不匹配')
    require('value' in e and 'base' in e and (e['base'] is None or string(e['base'])),'缺少作答或基线版本')
    k,v=e['key'],e['value']
    require(len(e['assessment'])<=128 and e['assessment']==e['assessment'].strip()
            and not e['assessment'].startswith('interview-') and e['assessment'].isprintable(),'无效答卷标识')
    if k=='@assessment':
        validate_registration(e, v)
    if k=='__score':require(v is None or type(v) in (int,float) and math.isfinite(v),'分数必须为有限数值或空值')
    if k=='__status':require(v in STATES,'状态无效')
    if k=='__researchConsent':require(isinstance(v,bool),'研究授权必须为布尔值')
    return utc_stamp(e['time'])
def persist(c,e,state,canonical,seq=None):
    return c.execute('insert into events(seq,site,id,assessment,k,body,hash,state,canonical) values(?,?,?,?,?,?,?,?,?)',(seq,e['site'],e['id'],e['assessment'],e['key'],pack(e),digest(e),state,canonical)).lastrowid
def apply(c,e):
    s,a,k,v=e['site'],e['assessment'],e['key'],e['value']
    c.execute('insert into heads values(?,?,?,?,?) on conflict(site,assessment,k) do update set id=excluded.id,v=excluded.v',(s,a,k,e['id'],pack(v)))
    if k=='__status':
        c.execute('update assessments set status=? where site=? and id=?',(v,s,a))
        if v=='signed':
            snapshot=[dict(r) for r in c.execute('select k,id,v from heads where site=? and assessment=? order by k',(s,a))]
            c.execute('insert into signatures values(?,?,?,?,?)',(s,a,e['id'],digest(snapshot),pack(snapshot)))
    if k=='__score':c.execute('update assessments set score=? where site=? and id=?',(v,s,a))
    if k=='__researchConsent' or k=='@assessment' and isinstance(v,dict) and isinstance(v.get('assessment'),dict) and isinstance(v['assessment'].get('researchConsent'),bool):
        consent=v if k=='__researchConsent' else v['assessment']['researchConsent']
        old_consent=c.execute('select consent from assessments where site=? and id=?',(s,a)).fetchone()[0]
        c.execute('update assessments set consent=? where site=? and id=?',(int(consent),s,a))
        if not consent and (old_consent or k=='__researchConsent'):c.execute('insert or ignore into withdrawn values(?,?,?)',(s,'course',a))
class InvalidEvent(ValueError):
    def __init__(self, event, message):
        super().__init__(message)
        self.event_id = event.get('id') if isinstance(event, dict) else None


def duplicate_code(c, e):
    code = e['value']['patient'].get('code')
    require(string(code) and code == code.strip(), '院内编号无效')
    return c.execute("""SELECT 1 FROM heads WHERE site=? AND k='@assessment' AND json_valid(v)
                        AND json_extract(v,'$.patient.code')=? AND json_extract(v,'$.patient.id')<>?""",
                     (e['site'], code, e['patient'])).fetchone() is not None


def matches_submission(c, e):
    # Bind the displayed version of every field, including the registration and previous review.
    site, assessment = e['site'], e['assessment']
    versions = e.get('submission', {}).get('versions')
    if versions is None:
        return False
    heads = dict(c.execute('SELECT k,id FROM heads WHERE site=? AND assessment=?', (site, assessment)))
    if heads.keys() != versions.keys():
        return False
    for key, version in versions.items():
        if heads[key] != version and not c.execute(
                """SELECT 1 FROM events WHERE site=? AND assessment=? AND k=? AND id=?
                   AND state='same' AND canonical=?""", (site, assessment, key, version, heads[key])).fetchone():
            return False
    return True


def validate_submission_snapshot(c, e):
    """Completion and signoff both require a complete workbench response."""
    data = e['submission']
    kind = e['kind']
    # matches_submission has already checked each version (including same-value aliases).
    registration = c.execute("""SELECT h.v FROM heads h JOIN events ev
        ON ev.site=h.site AND ev.assessment=h.assessment AND ev.k=h.k AND ev.id=h.id
        WHERE h.site=? AND h.assessment=? AND h.k='@assessment' AND ev.state IN ('apply','resolved')""",
        (e['site'], e['assessment'])).fetchone()
    require('@assessment' in data['versions'] and registration, '建档尚未生效，请核对院内编号')
    validate_registration(e, json.loads(registration['v']))
    answers = {}
    raw_answers = {}
    for key, version in data['versions'].items():
        row = c.execute('SELECT v FROM heads WHERE site=? AND assessment=? AND k=? AND id=?',
                        (e['site'], e['assessment'], key, version)).fetchone()
        if row is None:
            row = c.execute("""SELECT h.v FROM events alias JOIN heads h
                               ON h.site=alias.site AND h.assessment=alias.assessment AND h.k=alias.k
                               WHERE alias.site=? AND alias.assessment=? AND alias.k=? AND alias.id=?
                                 AND alias.state='same' AND h.id=alias.canonical""",
                            (e['site'], e['assessment'], key, version)).fetchone()
        if row is not None:
            raw = json.loads(row['v'])
            raw_answers[key] = raw
            answers[key] = control_value(kind, key, raw)

    # SCD-Q9 is scored independently from the optional structured interview.
    if kind in EXTRA_SCALES:
        require(data['score'] is None and answers.get('__score') is None,
                f'{kind} 暂不接收自动整表总分，请保持总分为空提交')
        has_core = any(k in SCALES[kind] and SCALES[kind][k]['core'] == '1'
                       and answer_parts(v)[0] != 'interrupted' for k, v in raw_answers.items())
        require(has_core, f'{kind} 至少需录入 1 项核心字段后才能提交或复核')
        return
    required = shared.required_items(kind, {})
    for key in required:
        value = answers.get(key)
        require((type(value) in (int, float) or string(value)) and not shared.missing_evidence(kind,key,value),
                f'{kind} 必答项未答齐（{key}）')

    if kind == 'SCD':
        if '从未' in [answers[k] for k in required]:
            require(e['value'] == 'completed' and data['score'] is None,
                    'SCD 含“从未”，总分暂缓核对，只能无分提交复核')
            return
        expected = sum({'是': 1, '否': 0, '经常': 1, '偶尔': .5}[answers[k]] for k in required)
    elif kind == 'MoCA-B':
        if any(answers[f'ori.{i}'] == '待核对' for i in range(6)):
            require(e['value'] == 'completed' and data['score'] is None,
                    'MoCA-B 含“待核对”，总分暂缓核对，只能无分提交复核')
            return
        expected = (int(answers['exec'] == '完全按顺序')
                    + (2 if answers['fluency'] >= 13 else 1 if answers['fluency'] >= 8 else 0)
                    + sum(answers[f'ori.{i}'] == '正确' for i in range(6))
                    + answers['pay']
                    + sum(answers[f'abstract.{i}'] == '命中' for i in range(3))
                    + sum(answers[f'delay.{i}'] == '自由找回' for i in range(5)))
        visual = sum(answers[f'visual.{i}'] == '命中' for i in range(10))
        expected += (3 if visual >= 9 else 2 if visual >= 6 else 1 if visual >= 4 else 0)
        expected += sum(answers[f'name.{i}'] == '命中' for i in range(4))
        expected += int(answers['att.white'] <= 1)
        expected += 2 if answers['att.black'] <= 2 else 1 if answers['att.black'] == 3 else 0
    elif kind == 'CDR':
        expected = sum(answers[f'cdr.{i}'] for i in range(6))
    else:
        require(data['score'] is None and 'total_score' not in answers and answers.get('__score') is None,
                'ADAS 片段不接收整表总分')
        return
    require(type(data['score']) in (int, float) and data['score'] == expected,
            f'{kind} 提交分值与完整原答重算结果不符（应为 {expected}）')


def submission_parts(c, e):
    # One queue item and receipt. Only an accepted submission generates score/review heads.
    data = e['submission']
    values = [('__score', data['score'])]
    if e['value'] == 'signed':
        values.append(('__review', data['review']))
    for key, value in values:
        apply_part(c, e, key, value)


def apply_part(c, e, key, value):
    head = gethead(c, e['site'], e['assessment'], key)
    part = {k: v for k, v in e.items() if k != 'submission'}
    part.update(id=uid(), key=key, value=value, base=head['id'] if head else None, parent=e['id'])
    persist(c, part, 'apply', part['id'])
    apply(c, part)


def return_for_correction(c, x):
    site, aid = siteof(x), x.get('assessment')
    require(string(aid) and string(x.get('reason')) and string(x.get('reviewer')), '请填写退回补正原因')
    meta = c.execute('SELECT * FROM assessments WHERE site=? AND id=?', (site, aid)).fetchone()
    status = gethead(c, site, aid, '__status')
    require(meta and meta['status'] == 'completed' and status and json.loads(status['v']) == 'completed',
            '只能退回本院已提交复核的评估，请刷新')
    heads = dict(c.execute('SELECT k,id FROM heads WHERE site=? AND assessment=?', (site, aid)))
    require(heads == x.get('versions'), '作答版本已改变，请刷新后再退回')
    event = dict(id=uid(), site=site, assessment=aid, patient=meta['patient'], visit=meta['visit'],
                 kind=meta['kind'], key='__status', value='draft', base=status['id'], time=now(),
                 device='review:'+x['reviewer'], reviewer=x['reviewer'], reason=x['reason'].strip())
    registration = gethead(c, site, aid, '@assessment')
    if registration:
        generation = json.loads(registration['v'])['assessment'].get('generation')
        if generation:
            event['generation'] = generation
    if meta['score'] is not None:
        apply_part(c, event, '__score', None)
    persist(c, event, 'apply', event['id'])
    apply(c, event)
    project(c, site, aid)
    return event


def validate_new(c, e):
    k = e['key']
    validate_answer(e['kind'], k, e['value'])
    if k == '@assessment':
        duplicate_code(c, e)
    elif e['assessment'].startswith('sandbox-'):
        head = gethead(c, e['site'], e['assessment'], '@assessment')
        if head:
            generation = json.loads(head['v'])['assessment'].get('generation')
            require(not generation or e.get('generation') == generation, '病例已重置，旧改动已另存，请核对')
    if 'submission' in e:
        data = e['submission']
        require(k == '__status' and e['value'] in ('completed','signed') and isinstance(data, dict)
                and isinstance(data.get('versions'), dict) and all(map(string, data['versions'].values()))
                and 'score' in data, '提交缺少作答版本或分值')
        require(data['score'] is None or type(data['score']) in (int, float), '提交分值无效')
        validate_answer(e['kind'], '__score', data['score'])
        if e['value'] == 'signed':
            require(isinstance(data.get('review'), dict) and string(data['review'].get('by')), '缺少复核人')


def same_value(head, event):
    """Only validated workbench answers can have a scalar/wrapped alias."""
    value = event['value']
    if head['v'] == pack(value):
        return True
    previous = json.loads(head['v'])
    if isinstance(previous, dict) == isinstance(value, dict):
        return False
    kind, key = event['kind'], event['key']
    left = control_value(kind, key, previous)
    right = control_value(kind, key, value)
    return type(left) in (str, int, float) and type(left) is type(right) and left == right


def sync(c,x,*,first_seq=None):
    s=siteof(x);es=x.get('events');require(isinstance(es,list) and len(es)<=1000,'每批最多 1000 条')
    out={'acked':[],'conflicts':[],'rejected':[]}
    changed={}
    for e in es:
        try:
            at=validate(e,s)
            a,k=e['assessment'],e['key'];h=digest(e)
        except (ValueError, TypeError, OverflowError) as err:
            raise InvalidEvent(e, str(err)) from err
        prior=c.execute('select * from events where site=? and id=?',(s,e['id'])).fetchone()
        if prior and prior['hash']!=h:
            reason='同一事件编号的内容不一致，已隔离'
            c.execute('insert or ignore into rejected values(?,?,?,?,?)',(s,e['id'],h,pack(e),reason))
            out['rejected'].append({'id':e['id'],'reason':reason});continue
        if not prior:
            try:
                validate_new(c,e)
            except (ValueError, TypeError) as err:
                raise InvalidEvent(e, str(err)) from err
            c.execute('insert or ignore into assessments(site,id,patient,visit,kind,at) values(?,?,?,?,?,?)',(s,a,e['patient'],e['visit'],e['kind'],at))
            meta=c.execute('select * from assessments where site=? and id=?',(s,a)).fetchone()
            if not all(e[f]==meta[f] for f in ('kind','patient','visit')):
                raise InvalidEvent(e,'同一评估的患者、访视或量表不一致')
            head=gethead(c,s,a,k);hid=head['id'] if head else None;base=e['base']
            if base:
                alias=c.execute("select canonical from events where site=? and id=? and assessment=? and k=? and state='same'",(s,base,a,k)).fetchone()
                if alias:base=alias[0]
            closing_record = k=='__status' and e['value'] in ('signed','completed')
            editable = meta['status']=='draft' or (meta['status']=='completed' and
                       (k=='__researchConsent' or (closing_record and e['value']=='signed')))
            state='apply' if hid==base and editable else 'same' if head and same_value(head,e) else 'conflict'
            if k=='@assessment' and duplicate_code(c,e):
                state='conflict'
            if closing_record:
                if (state!='apply' or not matches_submission(c,e)
                        or c.execute('select 1 from conflicts where site=? and assessment=? and closed is null',(s,a)).fetchone()):
                    state='conflict'
                else:
                    try:
                        validate_submission_snapshot(c, e)
                    except (ValueError, TypeError) as err:
                        raise InvalidEvent(e, str(err)) from err
                    submission_parts(c,e)
            persist(c,e,state,hid if state=='same' else e['id'],first_seq)
            first_seq=None
            if state=='apply':
                apply(c,e)
                changed.setdefault(a, []).append(e)
            elif state=='conflict':
                c.execute('insert into conflicts(id,site,assessment,k,candidate) values(?,?,?,?,?)',(uid(),s,a,k,e['id']))
        out['acked'].append(e['id'])
        row=c.execute('select id from conflicts where site=? and candidate=? and closed is null',(s,e['id'])).fetchone()
        if row:
            reason = '同院编号重复，请人工核对' if k=='@assessment' and duplicate_code(c,e) else '版本或状态有分歧，请重新核对'
            out['conflicts'].append({'id':row[0],'candidate':e['id'],'assessment':a,'key':k,'reason':reason})
    for a in sorted(changed):
        try:
            project(c,s,a)
        except (ValueError, TypeError, KeyError) as err:
            batch = changed[a]
            if isinstance(err, DuplicateSource):
                source = next((e for e in reversed(batch) if e['key']==err.key), batch[-1])
            else:
                source = batch[-1]
            raise InvalidEvent(source, str(err)) from err
    return out
def conflicts(c,x):
    s=siteof(x);rows=[]
    for r in c.execute('select * from conflicts where site=? and closed is null order by rowid',(s,)):
        h=gethead(c,s,r['assessment'],r['k']);body=json.loads(c.execute('select body from events where site=? and id=?',(s,r['candidate'])).fetchone()[0])
        registration = gethead(c,s,r['assessment'],'@assessment')
        profile = json.loads(registration['v']) if registration else body['value'] if r['k']=='@assessment' else {}
        created = profile.get('assessment',{}).get('created')
        day = datetime.fromisoformat(created.replace('Z','+00:00')).astimezone(LOCAL).date() if created else None
        rows.append(dict(id=r['id'],site=s,assessment=r['assessment'],key=r['k'],kind=body['kind'],
                         patient_code=profile.get('patient',{}).get('code'),visit_date=day.isoformat() if day else None,
                         head=h['id'] if h else None,head_value=json.loads(h['v']) if h else None,
                         candidate=r['candidate'],candidate_value=body['value'],base=body['base'],
                         candidate_device=body['device'],candidate_time=body['time']))
    return {'rows':rows}
def resolve(c,x):
    s=siteof(x);require(x.get('choice') in ('head','candidate') and string(x.get('reviewer')) and string(x.get('reason')),'请选择版本并填写复核人与原因')
    row=c.execute('select * from conflicts where site=? and id=? and closed is null',(s,x.get('id'))).fetchone();require(row,'冲突不存在或已裁决')
    e=json.loads(c.execute('select body from events where site=? and id=?',(s,row['candidate'])).fetchone()[0]);head=gethead(c,s,row['assessment'],row['k'])
    old=head['id'] if head else None
    require('expectedHead' in x,'请明确提供所见版本 expectedHead，无当前版本时传 null')
    require(x['expectedHead']==old,'当前版本已改变，请刷新后裁决')
    require(e['key']!='@assessment' or head is not None or x['choice']!='head',
            '建档尚未生效，请核对后用未使用的院内编号采纳候选')
    e.update(id=uid(),base=old,device='review:'+x['reviewer'],time=now(),reviewer=x['reviewer'],reason=x['reason'],candidate=row['candidate'])
    e.pop('resetSize', None)
    if x['choice']=='head':e['value']=json.loads(head['v']) if head else None
    # Keeping a signed projection does not open a revision; accepting a change does.
    preserve=x['choice']=='head'
    if not preserve and e['key']=='__status' and e['value'] in ('signed','completed'):
        require(not c.execute('select 1 from conflicts where site=? and assessment=? and closed is null and id<>?',(s,e['assessment'],row['id'])).fetchone(),'请先处理该评估的其他分歧')
        require(matches_submission(c,e),'作答版本已改变，请保留院内版本并重新复核')
        validate_submission_snapshot(c, e)
        submission_parts(c,e)
    if not preserve and e['key']=='@assessment':
        if string(x.get('patientCode')):
            e['value']['patient']['code']=x['patientCode'].strip()
        require(not duplicate_code(c,e),'同院编号重复，请核对后填写未使用的编号')
    if x['choice']=='candidate' and e['key']!='__status':
        meta=c.execute('select status from assessments where site=? and id=?',(s,e['assessment'])).fetchone()
        if meta[0] in ('signed','completed'):
            oldstatus=gethead(c,s,e['assessment'],'__status')
            rev={**e,'id':uid(),'key':'__status','value':'draft','base':oldstatus['id'] if oldstatus else None,'parent':e['id']}
            persist(c,rev,'resolved',rev['id']);apply(c,rev)
    seq=persist(c,e,'same' if preserve else 'resolved',(old or e['id']) if preserve else e['id'])
    if not preserve:
        validate_answer(e['kind'],e['key'],e['value'])
        apply(c,e)
        project(c,s,e['assessment'])
    c.execute('update conflicts set closed=?,reviewer=?,reason=? where id=?',(e['id'],x['reviewer'],x['reason'],row['id']))
    return {**e,'status':'same' if preserve else 'resolved','cursor':seq}
def pull(c,x):
    s=siteof(x);cursor=int(x.get('cursor',0));r=list(c.execute('select seq,body,state from events where site=? and seq>? order by seq limit 1201',(s,cursor)))
    es=[{**json.loads(t[1]),'cursor':t[0],'status':t[2]} for t in r[:200]]
    # Extend a page when its limit would split a submission, resolution or reset.
    for i,event in enumerate(es):
        size=event.get('resetSize',0) if event['key']=='@assessment' and 'candidate' not in event else 0
        if size and i+size>len(es):
            es=[{**json.loads(t[1]),'cursor':t[0],'status':t[2]} for t in r[:i+size]]
            break
    while es and es[-1].get('parent') and not any(item['id']==es[-1]['parent'] for item in es):
        parent=es[-1]['parent']
        pos=next((i for i,t in enumerate(r[len(es):],len(es))
                  if json.loads(t[1]).get('id')==parent),None)
        if pos is None:raise ValueError('提交或裁决事件组不完整')
        es=[{**json.loads(t[1]),'cursor':t[0],'status':t[2]} for t in r[:pos+1]]
    return {'events':es,'next':es[-1]['cursor'] if es else cursor,'more':len(r)>len(es)}
def query_sql(x):
    s=siteof(x);w=['site=?'];p=[s]
    for k in ('patient','kind','status'):
        if x.get(k):w.append(k+'=?');p.append(x[k])
    for k,op in [('min','>='),('max','<=')]:
        if x.get(k) not in (None,''):w.append('score'+op+'?');p.append(float(x[k]))
    for key, op in [('from','>='),('to','<=')]:
        value=x.get(key)
        if not value:continue
        if len(value)==10:
            day=date.fromisoformat(value)
            if key=='to':
                day+=timedelta(days=1)
                op='<'
            value=day.isoformat()+'T00:00:00+08:00'
        w.append('at'+op+'?');p.append(utc_stamp(value))
    if x.get('cursor'):
        d,i=json.loads(base64.urlsafe_b64decode(x['cursor']));w.append('(at,id)<(?,?)');p.extend((utc_stamp(d),i))
    return 'select site,id,patient,visit,kind,at,status,score from assessments where '+' and '.join(w)+' order by at desc,id desc limit 51',p
def query(c,x):
    sql,p=query_sql(x);raw=list(c.execute(sql,p));rows=[dict(r) for r in raw[:50]]
    return {'rows':rows,'next':base64.urlsafe_b64encode(pack([rows[-1]['at'],rows[-1]['id']]).encode()).decode() if len(raw)>50 else None}
def alias(c,s,p,t,k):
    r=c.execute('select alias from aliases where site=? and project=? and typ=? and local=?',(s,p,t,k)).fetchone()
    if r:return r[0]
    v=secrets.token_hex(16);c.execute('insert into aliases values(?,?,?,?,?)',(s,p,t,k,v));return v
def crypt(directory,op,s,p,payload):
    # Platform PowerShell cryptography (Windows PowerShell or cross-platform pwsh); private keys never cross the process boundary.
    shell=shutil.which('powershell.exe') if os.name=='nt' else None
    shell=shell or shutil.which('pwsh') or 'powershell.exe'
    cmd=[shell,'-NoProfile','-NonInteractive']
    if os.name=='nt':cmd.extend(['-ExecutionPolicy','Bypass'])
    cmd.extend(['-File',str(ROOT/'exchange_crypto.ps1'),str(directory),op,s,p])
    v=subprocess.run(cmd,input=pack(payload).encode(),capture_output=True,timeout=60)
    require(v.returncode==0,'交换包密钥、签名或密文校验失败');return json.loads(v.stdout.decode('utf-8-sig'))
def export(c,x,keydir):
    s,p=siteof(x),projectof(x);require(x.get('authorized') is True,'请明确授权本次研究导出')
    selected=x.get('assessments');require(selected is None or isinstance(selected,list) and all(string(i) for i in selected),'授权清单格式错误')
    selected=set(selected or ());rows=[]
    for r in c.execute('select * from assessments where site=? order by id',(s,)):
        a=r['id'];withdrawn=c.execute('select 1 from withdrawn where site=? and project=? and assessment=?',(s,p,a)).fetchone()
        if withdrawn:
            prev=c.execute("select alias from aliases where site=? and project=? and typ='assessment' and local=?",(s,p,a)).fetchone()
            if prev:rows.append({'id':prev[0],'withdrawn':True})
        elif r['consent'] and (x.get('assessments') is None or a in selected):
            # Do not publish unreconciled numeric results.
            pending=c.execute('select 1 from conflicts where site=? and assessment=? and closed is null',(s,a)).fetchone()
            rows.append({'id':alias(c,s,p,'assessment',a),'patient':alias(c,s,p,'patient',r['patient']),'kind':r['kind'],'status':'draft' if pending else r['status'],'score':None if pending else r['score'],'withdrawn':False})
    seq=c.execute('insert into exports(site,project) values(?,?)',(s,p)).lastrowid
    nd=''.join(pack(r)+'\n' for r in rows)
    manifest={'id':uid(),'site':s,'project':p,'seq':seq,'count':len(rows),'schema':'course/1','sha256':hashlib.sha256(nd.encode()).hexdigest(),'created':now(),'recipient':'research-course','keyId':'site-'+s+'-1'}
    return {'format':'ad-exchange/1','site':s,'project':p,**crypt(keydir,'seal',s,p,{'manifest':manifest,'ndjson':nd})}
def ingest(c,x,keydir):
    obj=x.get('package');require(isinstance(obj,dict) and obj.get('format')=='ad-exchange/1','不支持的交换包')
    s,p=siteof(obj),projectof(obj);inner=crypt(keydir,'open',s,p,obj)
    m=inner['manifest'];nd=inner['ndjson'];require(m['site']==s and m['project']==p and m['schema']=='course/1' and m['keyId']=='site-'+s+'-1' and m['recipient']=='research-course' and hashlib.sha256(nd.encode()).hexdigest()==m['sha256'],'清单不匹配')
    rows=[json.loads(line) for line in nd.splitlines()];require(len(rows)==m['count'] and len({r['id'] for r in rows})==len(rows),'清单行数或标识错误')
    old=c.execute('select hash from packages where id=?',(m['id'],)).fetchone()
    if old:require(old[0]==digest(obj),'包编号冲突');return {'id':m['id'],'duplicate':True,'applied':0}
    applied=0
    for r in rows:
        w=r.get('withdrawn');require(type(w)==bool and set(r)==({'id','withdrawn'} if w else {'id','withdrawn','kind','status','score','patient'}),'投影不符合白名单')
        if not w:require(r['kind'] in KINDS and r['status'] in STATES and (r['score'] is None or type(r['score']) in (float,int)),'投影值无效')
        applied+=c.execute('insert into research values(?,?,?,?,?,?,?,?,?) on conflict(site,project,id) do update set patient=excluded.patient,kind=excluded.kind,status=excluded.status,score=excluded.score,seq=excluded.seq,withdrawn=excluded.withdrawn where excluded.seq>research.seq',(s,p,r['id'],r.get('patient'),r.get('kind'),r.get('status'),r.get('score'),m['seq'],int(w))).rowcount
    c.execute('insert into packages values(?,?,?,?,?)',(m['id'],s,p,m['seq'],digest(obj)))
    return {'id':m['id'],'duplicate':False,'applied':applied}
def withdraw(c,x):
    s,p=siteof(x),projectof(x);a=x.get('assessment');require(c.execute('select 1 from assessments where site=? and id=?',(s,a)).fetchone(),'本院没有该评估')
    c.execute('insert or ignore into withdrawn values(?,?,?)',(s,p,a));return {'withdrawn':True,'assessment':a}
def stats(c,x):
    p=projectof(x)
    return {'rows':[dict(r) for r in c.execute("select site,kind,count(*) assessments,count(distinct patient) patients,sum(status in ('signed','completed')) completed from research where project=? and not withdrawn group by site,kind order by site,kind",(p,))]}
def audit(c,x):
    s=siteof(x);a=x.get('assessment');require(string(a),'缺少评估编号')
    meta=c.execute('select site,id,patient,visit,kind,at,status,score,consent from assessments where site=? and id=?',(s,a)).fetchone()
    require(meta,'评估不存在')
    ev_rows=list(c.execute('select seq,id,k,body,hash,state,canonical from events where site=? and assessment=? order by seq',(s,a)))
    events=[]
    for r in ev_rows:
        body=json.loads(r['body'])
        events.append({'seq':r['seq'],'id':r['id'],'key':r['k'],'value':body.get('value'),'base':body.get('base'),'device':body.get('device'),'time':body.get('time'),'state':r['state'],'hash':r['hash'],'canonical':r['canonical'],'reviewer':body.get('reviewer'),'reason':body.get('reason')})
    sigs=[]
    for r in c.execute('select event,hash,snapshot from signatures where site=? and assessment=? order by rowid',(s,a)):
        snap=json.loads(r['snapshot'])
        sigs.append({'event':r['event'],'hash':r['hash'],'item_count':len(snap),'verified':digest(snap)==r['hash']})
    confs=[{'id':r['id'],'key':r['k'],'candidate':r['candidate'],'closed':r['closed'],'reviewer':r['reviewer'],'reason':r['reason'],'open':r['closed'] is None} for r in c.execute('select id,k,candidate,closed,reviewer,reason from conflicts where site=? and assessment=? order by rowid',(s,a))]
    ev_ids=[e['id'] for e in events]
    rejected_count=0
    if ev_ids:
        placeholders=','.join('?' for _ in ev_ids)
        rejected_count=c.execute(f'select count(*) from rejected where site=? and id in ({placeholders})',(s,*ev_ids)).fetchone()[0]
    return {
        'assessment':dict(meta),
        'events':events,
        'signatures':sigs,
        'conflicts':confs,
        'summary':{
            'event_count':len(events),
            'conflict_count':len(confs),
            'open_conflicts':sum(1 for item in confs if item['open']),
            'signature_count':len(sigs),
            'all_signatures_verified':all(item['verified'] for item in sigs) if sigs else None,
            'rejected_count':rejected_count,
        }
    }
def unified_export(c,x):
    s=x.get('site')
    if s not in (None,''):require(s in ('A','B'),'请选择 A 院或 B 院')
    else:s=None
    fmt=(x.get('format') or 'json').lower()
    require(fmt in ('json','csv'),'导出格式仅支持 json 或 csv')
    where,params=(' where hospital_id=?',(s,)) if s else ('',())
    resp_cols=['hospital_id','response_id','patient_id','scale_code','assessment_date','revision']
    res_cols=['hospital_id','response_id','field_code','occurrence_key','purpose','value_type','value','answer_state','option_code']
    responses=[dict(r) for r in c.execute('select '+','.join(resp_cols)+' from scale_response'+where+' order by hospital_id,assessment_date,response_id',params)]
    results=[dict(r) for r in c.execute('select '+','.join(res_cols)+' from scale_result'+where+' order by hospital_id,response_id,field_code,occurrence_key',params)]
    scales={}
    for r in responses:scales[r['scale_code']]=scales.get(r['scale_code'],0)+1
    summary={'response_count':len(responses),'result_count':len(results),'scales':scales}
    payload={'schema':'ad-unified-results/1.0.0','release':'v1.0.0','site':s or 'ALL','exported_at':now(),'summary':summary}
    if fmt=='json':
        return {**payload,'responses':responses,'results':results}
    def to_csv(cols,rows):
        buf=io.StringIO()
        writer=csv.DictWriter(buf,fieldnames=cols,lineterminator='\n')
        writer.writeheader()
        for row in rows:writer.writerow({k:'' if row[k] is None else row[k] for k in cols})
        return buf.getvalue()
    return {**payload,'files':{'scale_response.csv':to_csv(resp_cols,responses),'scale_result.csv':to_csv(res_cols,results)}}
def access_audit_list(c,x):
    try:limit=int(x.get('limit',50))
    except ValueError:raise ValueError('条数必须为整数')
    require(1<=limit<=200,'条数范围应为 1–200')
    rows=[dict(r) for r in c.execute('select seq,at,actor,role,site,action,status,target from access_audit order by seq desc limit ?',(limit,))]
    total,d401,d403=c.execute('select count(*),sum(status=401),sum(status=403) from access_audit').fetchone()
    return {'rows':rows,'summary':{'total':total,'denied_401':d401 or 0,'denied_403':d403 or 0}}
class Server(ThreadingHTTPServer):
    request_queue_size=64
    daemon_threads=True
    def __init__(self,addr,path,*,demo=False):
        self.sessions=access.Sessions(demo)
        self.path=Path(path).resolve();init(self.path);super().__init__(addr,Handler)
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def send(self,code,data,mime='application/json; charset=utf-8',session=None):
        if not isinstance(data,bytes):data=pack(data).encode()
        self.send_response(code)
        if session:
            self.send_header('Set-Cookie',f'ad_session_{self.server.server_port}={session.sid}; Path=/api/; HttpOnly; SameSite=Strict')
        self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(data)));self.send_header('X-Content-Type-Options','nosniff');self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(data)
    def handle_request(self,post):
        u=urlsplit(self.path);route=unquote(u.path)
        host=self.headers.get('Host','');allowed={f'{h}:{self.server.server_port}' for h in ('127.0.0.1','localhost')}
        require(host in allowed,'仅接受本机服务地址')
        if not route.startswith('/api/'):
            require(not post,'不支持此操作')
            name=route.lstrip('/') or 'index.html';p=ROOT/name
            asset=name.startswith('assets/') and (p.suffix.lower() in ('.png','.svg','.jpg','.webp','.jpeg') or name in ('assets/stimuli.json','assets/v1_catalog.json','assets/demo.wav'))
            source=name in ('sources/index.html','sources/pages.json','sources/assets.json') or re.fullmatch(r'sources/pages/F[1-6]-[0-9]{2}\.webp',name)
            if not ((name in WEB or asset or source) and p.resolve().is_relative_to(ROOT) and '..' not in p.parts and p.is_file()):return self.send(404,{'error':'文件不存在'})
            return self.send(200,p.read_bytes(),mimetypes.guess_type(name)[0] or 'application/octet-stream')
        sessions=self.server.sessions
        action=route[5:]
        if not post and action=='session':
            session=sessions.lookup(self.headers,self.server.server_port) or sessions.rotate()
            return self.send(200,sessions.describe(session),session=session)
        if not post and action=='health':
            return self.send(200,{'ok':True})
        if post:
            require(self.headers.get_content_type()=='application/json','需要 JSON 请求')
            n=int(self.headers.get('Content-Length',0));require(0<n<=32*1024*1024,'请求长度无效')
            x=json.loads(self.rfile.read(n));require(isinstance(x,dict),'需要对象')
            actions={'sync':sync,'resolve':resolve,'return-for-correction':return_for_correction,'withdraw':withdraw,'export':lambda c,x:export(c,x,self.server.path.parent/'keys'),'import':lambda c,x:ingest(c,x,self.server.path.parent/'keys')}
        else:
            x={k:v[-1] for k,v in parse_qs(u.query).items()};actions={'query':query,'pull':pull,'conflicts':conflicts,'stats':stats,'audit':audit}
        if route=='/api/shared-dataset/import' and post:
            fn=lambda c,x:shared.import_data(c,x.get('content'),x.get('format'),str(x.get('dry_run','false')).lower()=='true' or x.get('dry_run') is True,x.get('source_group'))
        elif route=='/api/shared-dataset/export' and not post:
            fn=lambda c,x:shared.export_data(c,x.get('format','json'),x.get('site_id'))
        elif route=='/api/shared-dataset/imports' and not post:
            def fn(c,x):
                shared.ensure_tables(c)
                return {'rows':[dict(r) for r in c.execute('select id,package_id,source_group,format,record_count,status,created from shared_dataset_imports order by created desc')]}
        elif route=='/api/shared-dataset/summary' and not post:
            fn=lambda c,x:shared.summary(c)
        elif route=='/api/shared-dataset/golden' and not post:
            fn=lambda c,x:shared.golden_package()
        elif route=='/api/reports/assessment' and not post:
            fn=lambda c,x:shared.report(c,x.get('assessment_id'),x.get('patient_code'),x.get('site_id'))
        elif route=='/api/unified-results/export' and not post:
            fn=unified_export
        elif route=='/api/unified-results/verify' and not post:
            fn=lambda c,x:{**inspect_database(self.server.path),'verified_at':now()}
        elif route=='/api/access-audit' and not post:
            fn=access_audit_list
        elif route=='/api/sandbox/seed' and post:
            fn=lambda c,x:shared.seed(c,sync)
        else:
            fn=actions.get(route[5:])
        if not fn and not (post and action in ('login','logout')):
            return self.send(404,{'error':'接口不存在'})
        status,cookie=200,None
        with closing(db(self.server.path)) as c, c:
            sensitive=post or action in access.SENSITIVE_READS
            if sensitive:c.execute('BEGIN IMMEDIATE')
            session=sessions.lookup(self.headers,self.server.server_port)
            try:
                access.authorize(session,action,x,self.headers,host,post)
                if action=='sync':
                    access.authorize_events(c,session.account,x)
                if action=='login':
                    session=cookie=sessions.login(session,x)
                    result=sessions.describe(session)
                elif action=='logout':
                    cookie=sessions.rotate(session)
                    result=sessions.describe(cookie)
                else:
                    result=fn(c,x)
            except access.Denied as e:
                status,result=e.status,{'error':str(e)}
            if sensitive or status!=200:
                access.log(c,session,action,status,x)
        self.send(status,result,session=cookie)
    def run_request(self,post):
        try:self.handle_request(post)
        except InvalidEvent as e:self.send(400,{'error':str(e),'eventId':e.event_id})
        except (ValueError,KeyError,TypeError,UnicodeError) as e:self.send(400,{'error':str(e)})
        except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass
        except (OSError,sqlite3.Error,subprocess.TimeoutExpired):self.send(503,{'error':'本机数据库或加密服务当前不可用'})
    def do_GET(self):self.run_request(False)
    def do_POST(self):self.run_request(True)
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=8765);parser.add_argument('--db')
    parser.add_argument('--demo',action='store_true',help='Allow one-click login for local synthetic cases')
    parser.add_argument('--rebuild-results',action='store_true',help='Rebuild unified results from accepted clinical heads and exit')
    args=parser.parse_args()
    args.db=args.db or str(ROOT/'data'/('demo.sqlite3' if args.demo else 'accounts/workbench.sqlite3'))
    if args.rebuild_results:
        if not Path(args.db).is_file():parser.error('Existing workbench database required')
        init(args.db)
        with closing(db(args.db)) as c, c:
            c.execute('BEGIN IMMEDIATE')
            count=rebuild(c)
        print(f'Rebuilt unified results for {count} assessments')
        return
    with Server(('127.0.0.1',args.port),args.db,demo=args.demo) as server:
        print(f'http://127.0.0.1:{server.server_port}/',flush=True)
        if not args.demo:
            print('Local course accounts and temporary login codes (valid until shutdown):')
            for name,(_,code) in server.sessions.accounts.items():
                print(name,code,flush=True)
        try:server.serve_forever()
        except KeyboardInterrupt:pass
if __name__=='__main__':main()


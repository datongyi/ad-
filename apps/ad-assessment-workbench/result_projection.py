"""Project accepted heads within the caller's SQLite transaction. No commits here."""
import hashlib
import json
from datetime import datetime, timedelta, timezone

from result_adapters import INTERVIEW, TOTAL, affects_total, answer_parts, sheets

LOCAL = timezone(timedelta(hours=8))


def utc_stamp(value):
    instant = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if instant.tzinfo is None:
        raise ValueError('时间必须带时区')
    return instant.astimezone(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False).encode()).hexdigest()


def write_sheet(c, site, response, patient, scale, day, rows, repair):
    key = site, response
    owner = c.execute('SELECT revision, content FROM result_projection WHERE site=? AND response=?',
                      key).fetchone()
    content = fingerprint([patient, scale, day, rows]) if rows else None
    previous = owner['revision'] if owner else 0
    if not owner and not rows:
        return
    unchanged = owner and content == owner['content']
    if unchanged and not repair:
        return
    revision = previous if unchanged else previous + 1
    current = c.execute('''SELECT patient_id, scale_code, assessment_date, revision
                           FROM scale_response WHERE hospital_id=? AND response_id=?''', key).fetchone()
    if current:
        if not owner or not owner['content'] or (current['patient_id'], current['scale_code'],
                                                  current['revision']) != (patient, scale, previous):
            raise ValueError('公共答卷归属或修订冲突，已保留原卷')
        existing = [tuple(r) for r in c.execute('''SELECT field_code, occurrence_key, purpose,
                    value_type, value, answer_state, option_code FROM scale_result
                    WHERE hospital_id=? AND response_id=? ORDER BY field_code, occurrence_key''', key)]
        if fingerprint([patient, scale, current['assessment_date'], existing]) != owner['content']:
            raise ValueError('公共答卷内容冲突，已保留原卷')
        if unchanged:
            return
        if rows:
            c.execute('UPDATE scale_response SET assessment_date=?, revision=? WHERE hospital_id=? AND response_id=?',
                      (day, revision, *key))
            c.execute('DELETE FROM scale_result WHERE hospital_id=? AND response_id=?', key)
        else:
            c.execute('DELETE FROM scale_response WHERE hospital_id=? AND response_id=?', key)
    elif owner and owner['content'] and not repair:
        raise ValueError('公共答卷缺失，请核对后重建投影')
    if rows:
        if not current:
            c.execute('INSERT INTO scale_response VALUES(?,?,?,?,?,?)',
                      (*key, patient, scale, day, revision))
        c.executemany('INSERT INTO scale_result VALUES(?,?,?,?,?,?,?,?,?)',
                      [(*key, *row) for row in rows])
    c.execute('''INSERT INTO result_projection VALUES(?,?,?,?)
                 ON CONFLICT(site,response) DO UPDATE SET
                 revision=excluded.revision, content=excluded.content''', (*key, revision, content))


def project(c, site, assessment, repair=False):
    meta = c.execute('SELECT * FROM assessments WHERE site=? AND id=?', (site, assessment)).fetchone()
    answers = {}
    total = TOTAL.get(meta['kind'])
    recorded_score = meta['kind'] == 'ADAS'
    for row in c.execute('''SELECT h.k, h.v FROM heads h JOIN events e ON e.site=h.site AND e.id=h.id
                            WHERE h.site=? AND h.assessment=? ORDER BY e.seq''', (site, assessment)):
        key = row['k']
        # Older workbench fragments could carry a whole-scale score. Keep the ledger intact.
        if meta['kind'] == 'ADAS' and key in ('total_score', '__score'):
            continue
        # A correction invalidates a previously recorded total, even after replay.
        if affects_total(meta['kind'], key):
            answers.pop('__score', None)
            answers.pop(total, None)
        if key in ('__score', total):
            recorded_score = True
        answers[key] = json.loads(row['v'])
    # The query index, report and research export must not retain invalidated scores.
    if recorded_score:
        _, score = answer_parts(answers.get('__score', answers.get(total)))
        if score != meta['score']:
            c.execute('UPDATE assessments SET score=? WHERE site=? AND id=?', (score, site, assessment))
    created = answers.get('@assessment', {}).get('assessment', {}).get('created')
    at = utc_stamp(created) if created else meta['at']
    if at != meta['at']:
        c.execute('UPDATE assessments SET at=? WHERE site=? AND id=?', (at, site, assessment))
    instant = datetime.fromisoformat(at.replace('Z', '+00:00'))
    if instant.tzinfo is None:
        raise ValueError('评估时间必须带时区')
    day = instant.astimezone(LOCAL).date().isoformat()
    patient = fingerprint([site, meta['patient']])
    for scale, rows in sheets(meta['kind'], answers):
        response = 'interview-' + fingerprint(assessment) if scale == INTERVIEW else assessment
        write_sheet(c, site, response, patient, scale, day, rows, repair)


def rebuild(c):
    count = 0
    for row in c.execute('SELECT site, id FROM assessments ORDER BY site, id'):
        project(c, *row, repair=True)
        count += 1
    return count

"""Translate workbench controls to v1.0.0 without inventing missing observations."""
import re

from result_dictionary import SCALES, STATES, result

CONTROL_STATES = STATES | {'interrupted'}
INTERVIEW = 'structured_interview'
CORE_SCALE = {'SCD': 'scd_q9', 'MoCA-B': 'mocab', 'CDR': 'cdr', 'ADAS': 'adas_cog'}
EXTRA_SCALES = tuple(sorted(s for s in SCALES if s not in set(CORE_SCALE.values()) | {INTERVIEW}))
SCALE = {**CORE_SCALE, **{s: s for s in EXTRA_SCALES}}
TOTAL = {'SCD': 'total', 'MoCA-B': 'total_score', 'CDR': 'cdr_sb'}
DOMAINS = 'memory orientation judgment community home care'.split()
TOPICS = 'memory language planning attention other behavior'.split()
PERIODS = ['近 6 个月内', '6 个月–2 年', '2–5 年', '超过 5 年', '不清楚']
GROUPS = {
    'imm0.': ('immediate[immediate_1].words', None),
    'imm1.': ('immediate[immediate_2].words', None),
    'ori.': ('orientation_correct', 'orientation_score'),
    'abstract.': ('abstraction_correct', 'abstraction_score'),
    'delay.': ('recall.free', 'delayed_score'),
    'visual.': ('visual_objects', 'visual_count'),
    'name.': ('naming_correct', 'naming_score'),
}
MOCA_NUMBERS = {'fluency': 'fruit_count', 'pay': 'calculation_score',
                'att.white': 'attention_white_errors', 'att.black': 'attention_black_errors'}


def option(scale, field, label):
    for code, text, _ in SCALES[scale][field]['options']:
        if text == label:
            return code
    raise ValueError(f'{scale}.{field} 未登记选项')


def interview(key, value, missing=False):
    if m := re.fullmatch(r'initial([0-4])', key):
        field = 'initial_' + TOPICS[int(m[1])]
    elif m := re.fullmatch(r'inter([0-4])(?:\.([a-e]))?', key):
        part = {None: 'decline', 'a': 'worry', 'b': 'onset', 'c': 'peers',
                'd': 'consulted', 'e': 'months'}[m[2]]
        field = f'patient_{TOPICS[int(m[1])]}.{part}'
    elif m := re.fullmatch(r'family([0-5])(\.a)?', key):
        field = 'informant_' + TOPICS[int(m[1])] + ('.onset' if m[2] else '.decline')
    elif key == 'informant':
        field = ('informant_status' if value in ('无知情者', '受访者不希望知情者提供信息')
                 else 'informant_relation')
    elif m := re.fullmatch(r'extra([0-3])', key):
        field = 'additional_' + ('cause', 'fluctuation', 'onset', 'progress')[int(m[1])]
    else:
        raise ValueError(f'SCD 未登记字段 {key}')
    if missing:
        return field, value
    if field.endswith('.months'):
        if value == 'NA':
            return field, {'answer_state': 'na', 'value': None}
        if isinstance(value, str) and re.fullmatch('[0-9]+', value):
            value = int(value)
        return field, value
    if field.endswith('.onset'):
        return field, str(PERIODS.index(value) + 1)
    return field, option(INTERVIEW, field, value)


def answer_parts(answer):
    """Keep the original state for reporting. Only answered values enter calculations."""
    if isinstance(answer, dict):
        state = answer.get('answer_state')
        return state, answer.get('value') if state == 'answered' else None
    return 'answered', answer


def control_value(kind, key, raw):
    """Unwrap workbench controls only. Public fields keep their own option validation."""
    if not isinstance(raw, dict) or key.startswith(('@','__')) or key in SCALES[SCALE[kind]]:
        return raw
    state, value = answer_parts(raw)
    if (set(raw) - {'answer_state','value','option_code'} or 'value' not in raw
            or not isinstance(state,str) or state not in CONTROL_STATES
            or (state == 'interrupted' and raw.get('option_code') is not None)
            or (state == 'answered' and (raw.get('option_code') is not None or type(value) not in (str,int,float)))
            or (state != 'answered' and raw['value'] is not None)):
        raise ValueError(f'{kind}.{key} 作答结构或状态无效')
    return value


def translate(kind, key, value):
    """Return (sheet, field, answer) or None for local evidence/group components."""
    scale = SCALE[kind]
    if key in ('@assessment', '__status', '__review', '__researchConsent'):
        return None
    if key == '__score':
        if value is None:
            return None
        if kind not in TOTAL:
            raise ValueError('ADAS 片段不接收整表总分' if kind == 'ADAS' else f'{kind} 暂不接收自动整表总分')
        return scale, TOTAL[kind], value
    if kind == 'ADAS' and key == 'total_score':
        raise ValueError('ADAS 片段不接收整表总分')
    if key in SCALES[scale]:
        if kind in EXTRA_SCALES and answer_parts(value)[0] == 'interrupted':
            if (not isinstance(value, dict) or set(value) - {'answer_state', 'value', 'option_code'}
                    or 'value' not in value or value['value'] is not None or value.get('option_code') is not None):
                raise ValueError(f'{kind}.{key} 中断作答结构无效')
            return None
        return scale, key, value
    mapped = translate_control(kind, key, value)
    # v1.0.0 has no interruption state. Validate the control first, then omit
    # its row from the replacement sheet. The original event stays in the ledger.
    if answer_parts(value)[0] == 'interrupted':
        return None
    return mapped


def translate_control(kind, key, raw):
    scale = SCALE[kind]
    value = control_value(kind, key, raw)
    missing = isinstance(raw, dict) and value is None
    if missing:
        value = raw  # preserve the state for fields with a public result row
    if kind == 'SCD':
        if m := re.fullmatch('s([0-8])', key):
            field = 'q' + str(int(m[1]) + 1)
            return scale, field, value if missing else option(scale, field, value)
        return (INTERVIEW, *interview(key, value, missing))
    if kind == 'MoCA-B':
        if key == 'exec' and (missing or value in ('完全按顺序', '未完全按顺序')):
            return scale, 'executive_score', value if missing else int(value == '完全按顺序')
        if key in MOCA_NUMBERS:
            return scale, MOCA_NUMBERS[key], value
        if key in ('fluency.note', 'pay.note') and (missing or isinstance(value, str)):
            return None
        for prefix, (field, _) in GROUPS.items():
            if not key.startswith(prefix):
                continue
            choices = {'ori.': ('正确', '不正确', '待核对'),
                       'delay.': ('自由找回', '分类提示后找回', '多选提示后找回', '未找回')}
            keys = [prefix + str(i) for i, _ in enumerate(SCALES[scale][field]['options'])]
            if key in keys and (missing or value in choices.get(prefix, ('命中', '未命中'))):
                return None
    if kind == 'CDR':
        if m := re.fullmatch(r'cdr\.([0-5])', key):
            return scale, DOMAINS[int(m[1])] + '_level', value
        if re.fullmatch(r'cdr\.(family|self|basis[0-5])', key) and (missing or isinstance(value, str)):
            return None
    if kind == 'ADAS':
        if m := re.fullmatch(r'q([17])\.([0-2])\.(0|[1-9]|1[0-9]|2[0-3])', key):
            recall = m[1] == '1'
            suffix = 'recalled' if recall else 'seen'
            field = f'q{m[1]}_r{int(m[2])+1}[w{int(m[3])+1:02}].{suffix}'
            labels = ('能回忆', '未回忆') if recall else ('回答正确', '回答错误')
            if field in SCALES[scale] and missing:
                return scale, field, value
            if field in SCALES[scale] and value in labels:
                # For distractors, the first (correct) option is "0" (not seen).
                return scale, field, SCALES[scale][field]['options'][labels.index(value)][0]
        if re.fullmatch(r'remind\.[0-2]', key) and (missing or type(value) is int and value >= 0):
            return None
    raise ValueError(f'{kind} 未登记字段或作答无效 {key}')


def validate_answer(kind, key, value):
    mapped = translate(kind, key, value)
    if mapped:
        result(*mapped)
    elif isinstance(value, dict) and not key.startswith(('@','__')) and value.get('option_code') is not None:
        raise ValueError(f'{kind}.{key} 无对应缺失选项')


def affects_total(kind, key):
    if key.startswith(('@', '__')) or key == TOTAL.get(kind):
        return False
    if kind == 'SCD':
        return bool(re.fullmatch('s[0-8]|q[1-9]', key))
    if kind == 'CDR':
        return key.endswith('_level') or bool(re.fullmatch(r'cdr\.[0-5]', key))
    return kind == 'MoCA-B' and not key.endswith('.note')


def moca_groups(raw):
    answers = {k: control_value('MoCA-B', k, v) for k, v in raw.items()}
    for prefix, (field, subtotal) in GROUPS.items():
        options = [opt[0] for opt in SCALES['mocab'][field]['options']]
        values = [answers.get(prefix + str(i)) for i in range(len(options))]
        if any(v in (None, '待核对') for v in values):
            continue
        hits = [code for code, v in zip(options, values) if v in ('命中', '正确', '自由找回')]
        yield field, hits
        if subtotal:
            yield subtotal, len(hits)
        if prefix == 'delay.':
            for hint, label in [('category', '分类提示后找回'), ('multiple', '多选提示后找回')]:
                yield 'recall.' + hint, [code for code, v in zip(options, values) if v == label]
        if prefix == 'visual.':
            yield 'visual_score', sum(len(hits) >= threshold for threshold in (4, 6, 9))
    for key, field, limits in [('fluency', 'fluency_score', (8, 13)),
                               ('att.white', 'attention_white_score', (1,)),
                               ('att.black', 'attention_black_score', (2, 3))]:
        value = answers.get(key)
        if type(value) in (int, float):
            yield field, sum(value >= n if key == 'fluency' else value <= n for n in limits)


def adas_groups(raw):
    answers = {k: control_value('ADAS', k, v) for k, v in raw.items()}
    for question, count, suffix in [('q1', 10, 'missed'), ('q7', 24, 'target_errors')]:
        trials = []
        for r in range(3):
            values = [answers.get(f'{question}.{r}.{i}') for i in range(count)]
            if None in values:
                continue
            field = f'{question}_r{r+1}'
            if question == 'q1':
                errors = values.count('未回忆')
            else:
                errors = sum(v == '回答错误' and
                             SCALES['adas_cog'][f'{field}[w{i:02}].seen']['options'][0][0] == '1'
                             for i, v in enumerate(values, 1))
            yield field + '_' + suffix, errors
            trials.append(errors)
        # Never round the local thirds into an unapproved two-decimal score.
        if len(trials) == 3 and sum(trials) % 3 == 0:
            yield question + '_score', sum(trials) // 3
    reminders = [answers.get(f'remind.{i}') for i in range(3)]
    if len(trials) == 3 and None not in reminders:
        n = sum(reminders)
        yield 'q8_score', n if n < 3 else 3 if n <= 4 else 4 if n <= 6 else 5


def active(answers, key):
    if key.startswith('family') and control_value('SCD', 'informant', answers.get('informant')) not in ('配偶', '孩子', '兄弟姐妹', '朋友', '其他'):
        return False
    if key.startswith(('inter', 'family')) and '.' in key:
        parent = key.partition('.')[0]
        return control_value('SCD', parent, answers.get(parent)) == '是'
    return True


class DuplicateSource(ValueError):
    def __init__(self, sheet, field, key):
        super().__init__(f'{sheet}.{field} 同时存在多个来源')
        self.key = key


def sheets(kind, answers):
    scale = SCALE[kind]
    records = {scale: {}}
    if kind == 'SCD':
        records[INTERVIEW] = {}

    def put(sheet, field, value, source):
        if field in records[sheet]:
            raise DuplicateSource(sheet, field, source)
        records[sheet][field] = result(sheet, field, value)

    for key, value in answers.items():
        if active(answers, key):
            mapped = translate(kind, key, value)
            if mapped:
                put(*mapped, key)
    groups = {'MoCA-B': moca_groups, 'ADAS': adas_groups}
    if kind in groups:
        for field, value in groups[kind](answers):
            # A derived field can collide with an explicit public field of the same name.
            put(scale, field, value, field)
    for sheet, fields in records.items():
        core = any(SCALES[sheet][field]['core'] == '1' for field in fields)
        yield sheet, sorted(fields.values()) if core else []

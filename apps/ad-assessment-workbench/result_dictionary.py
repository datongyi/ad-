"""Validation of v1.0.0 answer instances. Only this module reads the release CSV."""
import csv
import json
import re
from datetime import date
from decimal import Decimal
from pathlib import Path

RELEASE = Path(__file__).resolve().parents[2] / 'docs' / 'database' / 'v1.0.0'
STATES = frozenset('answered blank unknown not_tested not_checked not_obtained '
                   'not_applicable na skipped refused unable no_informant informant_refused'.split())


def load_dictionary():
    scales = {}
    with (RELEASE / 'fields.csv').open(encoding='utf-8-sig', newline='') as source:
        for row in csv.DictReader(source):
            fields = scales.setdefault(row['scale_code'], {})
            code = row['field_code']
            if code in fields:
                raise ValueError(f'重复的公共字段 {code}')
            for name in ('options', 'exclusive', 'levels'):
                row[name] = json.loads(row[name] or '[]')
            fields[code] = row
    return scales


SCALES = load_dictionary()


def valid_value(field, value):
    kind = field['value_type']
    options = [code for code, _, state in field['options'] if state is None]
    if kind == 'choice':
        return value in options
    if kind in ('number', 'duration'):
        if type(value) not in (int, float):
            return False
        if kind == 'duration' and (type(value) != int or not 0 <= value <= 4294967295):
            return False
        number = Decimal(str(value))
        if not number.is_finite():
            return False
        if field['minimum'] and number < Decimal(field['minimum']):
            return False
        if field['maximum'] and number > Decimal(field['maximum']):
            return False
        if field['decimals'] and number.normalize().as_tuple().exponent < -int(field['decimals']):
            return False
        return not field['levels'] or any(number == Decimal(level) for level, _ in field['levels'])
    if kind in ('choices', 'texts'):
        if not isinstance(value, list) or (not value and field['allow_empty'] != '1'):
            return False
        if not all(isinstance(v, str) and v.strip() for v in value):
            return False
        if kind == 'texts':
            return True
        if len(value) > 1 and set(value).intersection(field['exclusive']):
            return False
        return value == [v for v in options if v in value]
    if not isinstance(value, str) or not value.strip():
        return False
    if kind == 'time':
        return re.fullmatch(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](?:\.[0-9]{1,9})?', value)
    if kind == 'date':
        try:
            return date.fromisoformat(value).isoformat() == value
        except ValueError:
            return False
    return kind == 'text'


def result(scale, code, answer):
    """Validate one head and return a parameterized scale_result row (without its FK)."""
    field = SCALES.get(scale, {}).get(code)
    if not field:
        raise ValueError(f'{scale} 未登记字段 {code}')
    state, option = 'answered', None
    if isinstance(answer, dict):
        if set(answer) - {'value', 'answer_state', 'option_code'} or 'value' not in answer:
            raise ValueError(f'{scale}.{code} 作答结构无效')
        state, option, answer = answer.get('answer_state'), answer.get('option_code'), answer['value']
    if not isinstance(state, str) or state not in STATES:
        raise ValueError(f'{scale}.{code} 作答状态无效')
    if state == 'answered':
        if option is not None or not valid_value(field, answer):
            raise ValueError(f'{scale}.{code} 作答类型、选项或范围无效')
        value = json.dumps(answer, allow_nan=False, ensure_ascii=False, separators=(',', ':'))
    else:
        if answer is not None or (option is not None and not any(
                option == key and state == missing for key, _, missing in field['options'])):
            raise ValueError(f'{scale}.{code} 缺失值或缺失选项无效')
        value = None
    return (code, 'default', field['purpose'], field['value_type'], value, state, option)

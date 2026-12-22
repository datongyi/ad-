"""Run every statement of the unmodified v1.0.0 release on a fresh connection."""
import hashlib
import re
import sqlite3
from contextlib import closing
from pathlib import Path

from result_dictionary import RELEASE

CHECKS = {'unknown_scale', 'missing_core', 'orphan_result', 'field_mismatch',
          'invalid_option', 'invalid_number', 'invalid_choices', 'invalid_texts', 'invalid_instances'}
HASHES = {
    'fields.csv': '0b1ed6b1f83af16912a03bdb1f9a90227f72597efaaeb355d8acffe7c0d05a50',
    'verify-sqlite.sql': '3f6087e4cf2da7db66615a3c2c16fae49e7c20b18b92906fcd7a4d06fa99b59e',
}


def inspect_database(path, release=RELEASE):
    for name, expected in HASHES.items():
        if hashlib.sha256((release / name).read_bytes()).hexdigest() != expected:
            raise ValueError(f'v1.0.0 校验和不符 {name}')
    checks = {}
    with closing(sqlite3.connect(Path(path).resolve().as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('BEGIN')
        counts = [db.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0]
                  for table in ('scale_response', 'scale_result')]
        if not all(counts):
            return {'ok': False, 'empty': True, 'release': 'v1.0.0', 'response_count': counts[0],
                    'result_count': counts[1], 'checks': {}, 'message': '工作台尚无公共答卷或明细，请先同步评估或载入演示病例'}
        statement = ''
        for line in (release / 'verify-sqlite.sql').read_text(encoding='utf-8').splitlines(True):
            statement += line
            if not sqlite3.complete_statement(statement):
                continue
            cursor = db.execute(statement)
            if cursor.description:
                name = re.search(r"SELECT '(\w+)' AS issue", statement)[1]
                checks[name] = sum(1 for _ in cursor)
            statement = ''
        ok = not statement.strip() and set(checks) == CHECKS and not any(checks.values())
    return {'ok': ok, 'empty': False, 'release': 'v1.0.0', 'response_count': counts[0],
            'result_count': counts[1], 'checks': checks}


def verify_database(path, release=RELEASE):
    report = inspect_database(path, release)
    if report['empty']:
        raise ValueError('工作台尚无公共答卷或明细，不能验收空库')
    if not report['ok']:
        raise ValueError(f"v1.0.0 验收失败 {report['checks']}")
    print(f"PASS: {report['response_count']} responses, {report['result_count']} results, verify-sqlite.sql {report['checks']}")
    return report['checks']

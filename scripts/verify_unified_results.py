"""Verify the v1.0.0 public result contract in an isolated SQLite database."""
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
SQL = ROOT / 'docs' / 'database' / 'sql'

def main():
    con = sqlite3.connect(':memory:')
    con.execute('PRAGMA foreign_keys = ON')
    con.executescript((SQL / 'unified_result_schema.sql').read_text(encoding='utf-8'))
    con.executescript((SQL / 'unified_result_seed.sql').read_text(encoding='utf-8'))
    tables = {row[0] for row in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {'scale_response', 'scale_result'} <= tables
    assert con.execute('SELECT COUNT(*) FROM scale_response').fetchone()[0] == 1
    assert con.execute('SELECT COUNT(*) FROM scale_result').fetchone()[0] == 3
    assert con.execute("SELECT COUNT(*) FROM scale_result WHERE answer_state <> 'answered' AND value IS NOT NULL").fetchone()[0] == 0
    con.execute("DELETE FROM scale_response WHERE hospital_id='DEMO-A' AND response_id='response-demo-1'")
    assert con.execute('SELECT COUNT(*) FROM scale_result').fetchone()[0] == 0
    print('PASS: unified result schema, seed, constraints, foreign-key cascade')

if __name__ == '__main__':
    main()

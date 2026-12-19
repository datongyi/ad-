"""Check the contract and a live workbench DB (default: temporary demo ledger)."""
import argparse
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory
from contextlib import closing

ROOT = Path(__file__).resolve().parents[1]
SQL = ROOT / 'docs' / 'database' / 'sql'
sys.path.insert(0, str(ROOT / 'apps' / 'ad-assessment-workbench'))
from result_checks import verify_database, RELEASE
import server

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
    con.close()
    print('PASS: unified result schema, seed, constraints, foreign-key cascade')
    parser = argparse.ArgumentParser()
    parser.add_argument('--db', type=Path, help='Existing workbench SQLite file (read-only)')
    parser.add_argument('--release', type=Path, default=RELEASE, help='Original v1.0.0 release directory')
    args = parser.parse_args()
    if args.db:
        verify_database(args.db, args.release)
    else:
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / 'workbench.db'
            server.init(path)
            with closing(server.db(path)) as c, c:
                c.execute('BEGIN IMMEDIATE')
                server.shared.seed(c, server.sync)
            verify_database(path, args.release)

if __name__ == '__main__':
    main()

-- AD 认知评估工作台 SQLite 建库脚本
-- 需要支持 STRICT、JSON 的 SQLite（WAL 模式）
-- 共 17 张表，含院内临床与溯源 6 张、跨院研究交换 5 张、共享数据集 2 张、公共统一结果 2 张、投影与审计 2 张。

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ============================================================================
-- 一、院内临床评估主投影与事件溯源表（6 张）
-- ============================================================================

-- 1. 院内评估投影表（按院区命名空间隔离，支持 10 万级毫秒检索）
CREATE TABLE IF NOT EXISTS assessments (
    site    TEXT NOT NULL,
    id      TEXT NOT NULL,
    patient TEXT NOT NULL,
    visit   TEXT NOT NULL,
    kind    TEXT NOT NULL,
    at      TEXT NOT NULL,
    status  TEXT DEFAULT 'draft',
    score   REAL,
    consent INTEGER DEFAULT 0,
    PRIMARY KEY (site, id)
);

CREATE INDEX IF NOT EXISTS idx_time    ON assessments (site, at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_patient ON assessments (site, patient, at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_kind    ON assessments (site, kind, at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_score   ON assessments (site, kind, score, at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_status  ON assessments (site, status, at DESC, id DESC);

-- 2. 追加式事件溯源账本（永不物理覆写历史）
CREATE TABLE IF NOT EXISTS events (
    seq        INTEGER PRIMARY KEY,
    site       TEXT NOT NULL,
    id         TEXT NOT NULL,
    assessment TEXT NOT NULL,
    k          TEXT NOT NULL,
    body       TEXT NOT NULL,
    hash       TEXT NOT NULL,
    state      TEXT NOT NULL,
    canonical  TEXT NOT NULL,
    UNIQUE (site, id)
);

CREATE INDEX IF NOT EXISTS idx_pull ON events (site, seq);

-- 3. 当前有效头版本投影（每院区、每评估、每题项键一条当前有效值）
CREATE TABLE IF NOT EXISTS heads (
    site       TEXT NOT NULL,
    assessment TEXT NOT NULL,
    k          TEXT NOT NULL,
    id         TEXT NOT NULL,
    v          TEXT NOT NULL,
    PRIMARY KEY (site, assessment, k)
);

-- 同院编号映射从生效建档头读取，旧库同号不强行合并。
CREATE INDEX IF NOT EXISTS idx_patient_code ON heads(site, json_extract(v,'$.patient.code'))
    WHERE k='@assessment' AND json_valid(v);

-- 4. 同题异值冲突队列（保留候选版本并记录人工裁决留痕）
CREATE TABLE IF NOT EXISTS conflicts (
    id         TEXT PRIMARY KEY,
    site       TEXT NOT NULL,
    assessment TEXT NOT NULL,
    k          TEXT NOT NULL,
    candidate  TEXT NOT NULL,
    closed     TEXT,
    reviewer   TEXT,
    reason     TEXT
);

-- 5. 复核签署不可篡改快照表（SHA-256 绑定签署时刻全部题项状态）
CREATE TABLE IF NOT EXISTS signatures (
    site       TEXT NOT NULL,
    assessment TEXT NOT NULL,
    event      TEXT NOT NULL,
    hash       TEXT NOT NULL,
    snapshot   TEXT NOT NULL,
    PRIMARY KEY (site, event)
);

-- 6. 异常重放隔离表（同 event.id 但内容哈希不符时隔离，阻断静默篡改）
CREATE TABLE IF NOT EXISTS rejected (
    site   TEXT NOT NULL,
    id     TEXT NOT NULL,
    hash   TEXT NOT NULL,
    body   TEXT NOT NULL,
    reason TEXT NOT NULL,
    PRIMARY KEY (site, id, hash)
);

-- ============================================================================
-- 二、跨院研究交换与假名隔离表（5 张）
-- ============================================================================

-- 7. 项目专属不可逆随机假名映射表（跨院同号默认隔离）
CREATE TABLE IF NOT EXISTS aliases (
    site    TEXT NOT NULL,
    project TEXT NOT NULL,
    typ     TEXT NOT NULL,
    local   TEXT NOT NULL,
    alias   TEXT UNIQUE NOT NULL,
    PRIMARY KEY (site, project, typ, local)
);

-- 8. 研究用途撤回记录表（院内原件保留，撤回指令随后续研究包同步）
CREATE TABLE IF NOT EXISTS withdrawn (
    site       TEXT NOT NULL,
    project    TEXT NOT NULL,
    assessment TEXT NOT NULL,
    PRIMARY KEY (site, project, assessment)
);

-- 9. 导出递增序号表（保证旧研究包重放无法复活已撤回记录）
CREATE TABLE IF NOT EXISTS exports (
    seq     INTEGER PRIMARY KEY,
    site    TEXT NOT NULL,
    project TEXT NOT NULL
);

-- 10. 已接收加密研究包回执表（按包 ID 与密文摘要实现导入幂等）
CREATE TABLE IF NOT EXISTS packages (
    id      TEXT PRIMARY KEY,
    site    TEXT NOT NULL,
    project TEXT NOT NULL,
    seq     INTEGER NOT NULL,
    hash    TEXT NOT NULL
);

-- 11. 跨院脱敏研究投影表（仅接收白名单结构化分值与假名）
CREATE TABLE IF NOT EXISTS research (
    site      TEXT NOT NULL,
    project   TEXT NOT NULL,
    id        TEXT NOT NULL,
    patient   TEXT,
    kind      TEXT,
    status    TEXT,
    score     REAL,
    seq       INTEGER NOT NULL,
    withdrawn INTEGER NOT NULL,
    PRIMARY KEY (site, project, id)
);

-- ============================================================================
-- 三、共享数据集独立表（2 张，与院内临床事件表分开存储）
-- ============================================================================

-- 12. 共享数据包导入批次审计表（按 package_id + payload_hash 去重幂等）
CREATE TABLE IF NOT EXISTS shared_dataset_imports (
    id           TEXT PRIMARY KEY,
    package_id   TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    source_group TEXT,
    format       TEXT,
    record_count INTEGER NOT NULL,
    status       TEXT NOT NULL,
    created      TEXT NOT NULL,
    UNIQUE (package_id, payload_hash)
);

-- 13. 共享数据集标准化脱敏记录表
CREATE TABLE IF NOT EXISTS shared_dataset_records (
    id          INTEGER PRIMARY KEY,
    import_id   TEXT NOT NULL,
    record_json TEXT NOT NULL,
    FOREIGN KEY (import_id) REFERENCES shared_dataset_imports (id)
);

CREATE INDEX IF NOT EXISTS idx_shared_records_import ON shared_dataset_records (import_id);

-- ============================================================================
-- 四、AD 量表统一结果公共契约（与参考包 v1.0.0 sqlite.sql 同构）
-- ============================================================================
CREATE TABLE IF NOT EXISTS scale_response (
    hospital_id TEXT NOT NULL,
    response_id TEXT NOT NULL,
    patient_id TEXT NOT NULL,
    scale_code TEXT NOT NULL,
    assessment_date TEXT CHECK (assessment_date BETWEEN '1000-01-01' AND '9999-12-31' AND date(assessment_date, '+0 days') IS assessment_date) NOT NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    PRIMARY KEY (hospital_id, response_id),
    CHECK (length(hospital_id) BETWEEN 1 AND 96 AND TRIM(hospital_id) = hospital_id),
    CHECK (length(response_id) BETWEEN 1 AND 128 AND TRIM(response_id) = response_id),
    CHECK (length(patient_id) BETWEEN 1 AND 128 AND TRIM(patient_id) = patient_id),
    CHECK (length(scale_code) BETWEEN 1 AND 64 AND TRIM(scale_code) = scale_code)
) STRICT;

CREATE TABLE IF NOT EXISTS scale_result (
    hospital_id TEXT NOT NULL,
    response_id TEXT NOT NULL,
    field_code TEXT NOT NULL,
    occurrence_key TEXT NOT NULL DEFAULT 'default',
    purpose TEXT NOT NULL,
    value_type TEXT NOT NULL,
    value TEXT CHECK (value IS NULL OR json_valid(value) = 1),
    answer_state TEXT NOT NULL,
    option_code TEXT,
    PRIMARY KEY (hospital_id, response_id, field_code, occurrence_key),
    FOREIGN KEY (hospital_id, response_id) REFERENCES scale_response (hospital_id, response_id) ON DELETE CASCADE,
    CHECK (length(field_code) BETWEEN 1 AND 160 AND TRIM(field_code) = field_code),
    CHECK (occurrence_key = 'default' OR (length(occurrence_key) BETWEEN 1 AND 9 AND occurrence_key GLOB '[1-9]*' AND occurrence_key NOT GLOB '*[^0-9]*')),
    CHECK (value_type <> 'texts' OR occurrence_key = 'default'),
    CHECK (purpose IN ('response', 'rating', 'derived', 'clinical', 'diagnosis', 'follow_up')),
    CHECK (value_type IN ('number', 'choice', 'choices', 'text', 'texts', 'date', 'time', 'duration')),
    CHECK (answer_state IN ('answered', 'blank', 'unknown', 'not_tested', 'not_checked', 'not_obtained', 'not_applicable', 'na', 'skipped', 'refused', 'unable', 'no_informant', 'informant_refused')),
    CHECK (option_code IS NULL OR (answer_state <> 'answered' AND value_type IN ('choice', 'choices') AND length(option_code) BETWEEN 1 AND 128 AND TRIM(option_code) = option_code)),
    CHECK ((answer_state = 'answered' AND value IS NOT NULL) OR (answer_state <> 'answered' AND value IS NULL)),
    CHECK (value IS NULL OR ((value_type = 'number' AND json_type(value) IN ('integer', 'real')) OR (value_type = 'duration' AND json_type(value) = 'integer' AND json_extract(value, '$') BETWEEN 0 AND 4294967295) OR (value_type IN ('choice', 'text', 'date', 'time') AND json_type(value) = 'text') OR (value_type IN ('choices', 'texts') AND json_type(value) = 'array')))
) STRICT;

CREATE INDEX IF NOT EXISTS scale_response_patient_idx ON scale_response (hospital_id, patient_id, assessment_date);
CREATE INDEX IF NOT EXISTS scale_response_scale_idx ON scale_response (scale_code, assessment_date);
CREATE INDEX IF NOT EXISTS scale_result_field_idx ON scale_result (field_code, answer_state);

-- Keep ownership and monotonic revisions even after the last core answer is cleared.
CREATE TABLE IF NOT EXISTS result_projection (
    site TEXT NOT NULL,
    response TEXT NOT NULL,
    revision INTEGER NOT NULL,
    content TEXT,
    PRIMARY KEY (site, response)
) STRICT;

CREATE TABLE IF NOT EXISTS access_audit (
    seq INTEGER PRIMARY KEY,
    at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actor TEXT,
    role TEXT,
    site TEXT,
    action TEXT NOT NULL,
    status INTEGER NOT NULL,
    target TEXT
) STRICT;

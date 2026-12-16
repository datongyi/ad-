-- 知衡 · AD 认知评估离线工作台 SQLite 建库脚本（与 server.py / shared_dataset.py 100% 同步）
-- 适用版本：SQLite 3.35+（WAL 日志模式）
-- 说明：仅包含表结构与检索索引，不含真实患者数据；共 13 张表（11 张临床与研究交换表 + 2 张共享数据集隔离表）。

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
-- 三、班级共享数据集独立隔离表（2 张，绝不污染院内临床事件账本）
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

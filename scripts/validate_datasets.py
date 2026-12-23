#!/usr/bin/env python3
"""Build and validate the synthetic AD shared dataset (standard library only)."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_VERSION = "ad-shared-dataset/1.0.0"
STATUSES = {
    "answered", "refused", "not_asked", "skipped_by_rule", "interrupted",
    "unable", "not_applicable", "unknown",
}
SOURCES = {
    "F1": "基线期量表册", "F4": "量表操作说明修订版", "F5": "CDR 原件",
    "F6": "ADAS-cog 原件",
}


def ref(doc: str, pages: str, item: str = "") -> dict:
    return {"document_id": doc, "physical_pages": pages, "item": item or None}


def ans(item: str, status: str, value=None, *, prompts=None, num=None, den=None,
        counted=None, source=None, note="") -> dict:
    score = None
    if num is not None or den is not None or counted is not None:
        score = {"numerator": num, "denominator": den, "counted": counted}
    return {
        "item_id": item, "status": status, "value": value,
        "score": score, "prompt_events": prompts or [], "source_refs": source or [],
        "note": note,
    }


def pe(kind: str, text: str, sequence: int = 1) -> dict:
    return {"sequence": sequence, "event": kind, "text": text}


def build_fixtures():
    patients, visits, assessments = [], [], []
    cases = [
        ("G01", "正常认知基线", "baseline", "MoCA-B", [
            ans("moca.raw", "answered", 27, num=27, den=30, counted=True, source=[ref("F1", "30", "MoCA-B")]),
            ans("moca.education_adjustment", "not_applicable", note="教育校正不适用；保留原始分。", source=[ref("F4", "12")]),
            ans("scd.q9", "answered", 0, num=0, den=9, counted=True, source=[ref("F1", "7-8", "D1-D9")]),
        ], ["cognitive_baseline"]),
        ("G02", "SCD 阳性与条件追问", "scd_positive", "SCD", [
            ans("scd.q9", "answered", 5, num=5, den=9, counted=True, source=[ref("F1", "7-8", "D1-D9")]),
            ans("scd.interview.memory", "answered", "是", source=[ref("F1", "8-9", "E1")]),
            ans("scd.interview.memory.A", "answered", "是", prompts=[pe("follow_up", "主问肯定，出现 A-E 追问")], source=[ref("F1", "8-9", "E1-A")]),
            ans("scd.interview.memory.B_frequency", "unknown", "待签核：频率标签", source=[ref("F1", "8-9", "E1-B")], note="频率映射为课程演示标签，临床负责人签核前不作诊断解释。"),
            ans("scd.interview.other_topic", "not_asked", note="本次未触发该认知主题主问。", source=[ref("F1", "8-9", "E1-E5")]),
            ans("scd.interview.memory.E", "answered", "3", note="模拟首次咨询在 3 个月前。", source=[ref("F1", "8-9", "E1-E")]),
            ans("scd.interview.language", "answered", "否", source=[ref("F1", "8-9", "E2")]),
            ans("scd.interview.language.E", "skipped_by_rule", note="找词困难主问回答否，跳过首次咨询追问。", prompts=[pe("skip", "主问回答否，跳过 A-E")], source=[ref("F1", "8-9", "E2-E")]),
            ans("scd.informant", "refused", note="本例拒绝提供知情者信息；不等同于没有知情者。", source=[ref("F1", "9-10", "知情者访谈")]),
        ], ["scd_positive", "conditional_follow_up", "frequency_label_pending_approval"]),
        ("G03", "MCI 典型边界", "mci_boundary", "MoCA-B", [
            ans("moca.raw", "answered", 23, num=23, den=30, counted=True, source=[ref("F1", "30", "MoCA-B")]),
            ans("function.independence", "answered", "日常独立；复杂任务略慢", source=[ref("F1", "3", "A8")]),
            ans("clinical.classification", "unknown", "MCI 边界演示；不自动诊断", source=[ref("F1", "33", "J")]),
        ], ["mci_boundary", "classification_requires_clinician"]),
        ("G04", "轻度 AD（CDR 六域 + SB）", "mild_ad", "CDR", [
            *[ans("cdr."+k, "answered", v, num=int(v*2), den=2, counted=True, source=[ref("F5", "8", k)]) for k,v in zip(("memory","orientation","judgment","community","home_hobbies","personal_care"), (1,.5,.5,.5,1,0))],
            ans("cdr.sb", "answered", 3.5, num=7, den=2, counted=True, source=[ref("F5", "7-8", "six-domain sum")]),
            ans("cdr.global", "answered", 1, counted=True, source=[ref("F5", "7-8", "Global CDR")],
                note="合成病例人工给定 Global 为 1。工作台按规则 4.1 得到候选 0.5，单独记录，待临床核对。"),
        ], ["cdr_six_domains", "mild_ad_demo", "manual_global"]),
        ("G05", "中度 AD（中断/不能完成与错答分离）", "moderate_ad", "MoCA-B", [
            ans("moca.naming.zebra", "answered", "错误", num=0, den=1, counted=True, source=[ref("F1", "30", "命名")]),
            ans("moca.attention.black", "unable", note="患者无法完成本题；不记作错答。", source=[ref("F1", "30", "注意")]),
            ans("moca.delayed_recall", "interrupted", note="中断时未完成；另有已完成错答保留。", source=[ref("F1", "30", "延迟回忆")]),
        ], ["moderate_ad_demo", "unable_separate_from_wrong", "interruption"]),
        ("G06", "低学历 MoCA-B 教育校正分层留痕", "low_education", "MoCA-B", [
            ans("education.years", "answered", 5, source=[ref("F1", "3", "A6")]),
            ans("education.band_le6", "answered", True, source=[ref("F4", "12", "教育节点")]),
            ans("education.band_le12", "answered", True, source=[ref("F4", "12", "待签核≤12年演示分层")], note="层别留痕；不据此自动加分。"),
            ans("moca.raw", "answered", 18, num=18, den=30, counted=True, source=[ref("F1", "30", "MoCA-B")]),
            ans("moca.adjusted", "unknown", note="教育校正规则存在来源差异，待签核；原始分不变。", source=[ref("F4", "12")]),
        ], ["education_le6", "education_le12", "adjustment_pending_approval"]),
        ("G07", "MoCA-B 延迟回忆提示找回不计分", "prompted_recall", "MoCA-B", [
            ans("moca.delayed.word_1", "answered", "分类提示后找回", num=1, den=1, counted=False, prompts=[pe("category_cue", "提示后找回；原始反应保留，不计分")], source=[ref("F1", "30", "延迟回忆"),ref("F4", "11")]),
            ans("moca.delayed.word_2", "answered", "自由找回", num=1, den=1, counted=True, source=[ref("F1", "30", "延迟回忆")]),
            ans("moca.delayed.score", "answered", 1, num=1, den=5, counted=True, source=[ref("F4", "11")]),
        ], ["prompted_recall_not_counted"]),
        ("G08", "CDR 六域冲突待裁决", "cdr_conflict", "CDR", [
            *[ans("cdr."+k, "answered", v, source=[ref("F5", "7-8", k)]) for k,v in zip(("memory","orientation","judgment","community","home_hobbies","personal_care"), (1,0,0,0,1,2))],
            ans("cdr.sb", "answered", 4, num=8, den=2, counted=True, source=[ref("F5", "7-8", "six-domain sum")]),
            ans("cdr.global.candidates", "answered", [0,0.5], source=[ref("F5", "7-8", "rules 4.1/4.4")], note="工作台规则 4.1 给出 0，规则 4.4 给出 0.5。"),
            ans("cdr.global", "unknown", "needs_review", source=[ref("F5", "7-8", "rules 4.1/4.4")], note="候选值冲突，Global 暂缓，保留原六域和 SB。"),
        ], ["cdr_six_domains", "global_needs_review", "rule_conflict"]),
        ("G09", "施测中途中断与续测恢复", "interruption_resume", "ADAS", [
            ans("adas.q1.trial1", "answered", 2, num=2, den=10, counted=True, source=[ref("F6", "1", "Q1 round 1")]),
            ans("adas.q1.trial2", "interrupted", note="断点事件保留；本轮未完成。", prompts=[pe("interruption", "离线中断，保留旧事件", 1), pe("resume", "续测恢复，新事件追加", 2)], source=[ref("F6", "1", "Q1 round 2")]),
            ans("adas.q1.trial3", "answered", 3, num=3, den=10, counted=True, source=[ref("F6", "1", "Q1 round 3")]),
        ], ["interruption", "resume", "event_history_retained"]),
        ("G10", "跨院同号去重边界", "cross_site_duplicate_boundary", "SCD", [
            ans("identity.local_identifier", "answered", "SITE-A 与 SITE-B 的合成院内编号均为 007；命名空间各自独立", source=[ref("F1", "1")]),
            ans("identity.default_link", "not_applicable", "两院同号默认独立患者", source=[ref("F1", "1")]),
            ans("identity.authorized_alias", "answered", "仅项目授权别名 LINK-G10", source=[ref("F1", "1")], note="跨院关联具项目范围授权；不合并原院患者键。"),
        ], ["cross_site_duplicate_boundary", "authorized_project_alias"]),
    ]
    for i,(gid,label,scenario,instrument,answers,coverage) in enumerate(cases,1):
        site = "SITE-A"
        pid, vid, aid = "P-"+gid, "V-"+gid, "A-"+gid
        patients.append({"patient_id":pid,"synthetic":True,"site_ids":[site],"local_identifier":"007" if gid=="G10" else "SYN-"+gid,"demographics":{"age_band":"合成演示，不代表真实个体","education_years":5 if gid=="G06" else None},"cross_site_alias":"LINK-G10" if gid=="G10" else None})
        visits.append({"visit_id":vid,"patient_id":pid,"site_id":site.split("/")[0],"visit_label":"合成基线访视","date":"2026-01-%02d"%i,"source_refs":[ref("F1","1-3")]})
        if gid=="G10":
            patients.append({"patient_id":"P-G10-B","synthetic":True,"site_ids":["SITE-B"],"local_identifier":"007","demographics":{"age_band":"合成演示，不代表真实个体","education_years":None},"cross_site_alias":"LINK-G10"})
            visits.append({"visit_id":"V-G10-B","patient_id":"P-G10-B","site_id":"SITE-B","visit_label":"合成基线访视","date":"2026-01-%02d"%i,"source_refs":[ref("F1","1-3")]})
        assessments.append({"assessment_id":aid,"patient_id":pid,"visit_id":vid,"instrument":instrument,"instrument_version":"course-2026.11.24","rules_version":"clinical-rules-pending-approval/1.0","scenario":{"id":gid,"label":label,"code":scenario,"coverage":coverage},"completion_status":"needs_review" if gid=="G08" else "complete_with_exceptions" if gid in {"G05","G06","G09"} else "complete","answers":answers,"source_refs":list({(s["document_id"],s["physical_pages"],s.get("item")) : s for a in answers for s in a["source_refs"]}.values())})
    return patients, visits, assessments


def dump_json(path: Path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2)+"\n", encoding="utf-8", newline="\n")


def write_csv(path: Path, rows, columns):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        writer=csv.DictWriter(f, fieldnames=columns, extrasaction="ignore", lineterminator="\n")
        writer.writeheader()
        for row in rows: writer.writerow({k:json.dumps(row.get(k),ensure_ascii=False,separators=(",",":")) if isinstance(row.get(k),(dict,list)) else row.get(k) for k in columns})


def generate():
    patients, visits, assessments = build_fixtures()
    schema = {
      "$schema":"https://json-schema.org/draft/2020-12/schema", "$id":SCHEMA_VERSION,
      "title":"AD Shared Dataset", "type":"object", "required":["schema_version","dataset_id","patients","visits","assessments"],
      "properties":{"schema_version":{"const":SCHEMA_VERSION},"dataset_id":{"type":"string"},"patients":{"type":"array","items":{"$ref":"#/$defs/patient"}},"visits":{"type":"array","items":{"$ref":"#/$defs/visit"}},"assessments":{"type":"array","items":{"$ref":"#/$defs/assessment"}}},
      "additionalProperties":False,
      "$defs":{
        "sourceRef":{"type":"object","required":["document_id","physical_pages"],"properties":{"document_id":{"type":"string"},"physical_pages":{"type":"string"},"item":{"type":["string","null"]}},"additionalProperties":False},
        "answer":{"type":"object","required":["item_id","status","value","score","prompt_events","source_refs","note"],"properties":{"item_id":{"type":"string"},"status":{"enum":sorted(STATUSES)},"value":{},"score":{"type":["object","null"],"properties":{"numerator":{"type":["number","null"]},"denominator":{"type":["number","null"]},"counted":{"type":["boolean","null"]}},"required":["numerator","denominator","counted"],"additionalProperties":False},"prompt_events":{"type":"array","items":{"type":"object","required":["sequence","event","text"]}},"source_refs":{"type":"array","items":{"$ref":"#/$defs/sourceRef"}},"note":{"type":"string"}},"additionalProperties":False},
        "patient":{"type":"object","required":["patient_id","synthetic","site_ids","local_identifier","demographics","cross_site_alias"],"properties":{"patient_id":{"type":"string"},"synthetic":{"const":True},"site_ids":{"type":"array","items":{"type":"string"}},"local_identifier":{"type":"string"},"demographics":{"type":"object"},"cross_site_alias":{"type":["string","null"]}},"additionalProperties":False},
        "visit":{"type":"object","required":["visit_id","patient_id","site_id","visit_label","date","source_refs"],"properties":{"visit_id":{"type":"string"},"patient_id":{"type":"string"},"site_id":{"type":"string"},"visit_label":{"type":"string"},"date":{"type":"string","format":"date"},"source_refs":{"type":"array","items":{"$ref":"#/$defs/sourceRef"}}},"additionalProperties":False},
        "assessment":{"type":"object","required":["assessment_id","patient_id","visit_id","instrument","instrument_version","rules_version","scenario","completion_status","answers","source_refs"],"properties":{"assessment_id":{"type":"string"},"patient_id":{"type":"string"},"visit_id":{"type":"string"},"instrument":{"type":"string"},"instrument_version":{"type":"string"},"rules_version":{"type":"string"},"scenario":{"type":"object"},"completion_status":{"enum":["complete","complete_with_exceptions","needs_review"]},"answers":{"type":"array","items":{"$ref":"#/$defs/answer"}},"source_refs":{"type":"array","items":{"$ref":"#/$defs/sourceRef"}}},"additionalProperties":False}
      }
    }
    answer_schema={"$schema":schema["$schema"],"$id":SCHEMA_VERSION+"/answer","title":"AD Answer Event","$ref":"ad-dataset.schema.json#/$defs/answer"}
    dump_json(ROOT/"datasets/schema/ad-dataset.schema.json",schema)
    dump_json(ROOT/"datasets/schema/answer.schema.json",answer_schema)
    (ROOT/"datasets/schema/README.md").write_text("""# AD 共享数据 Schema\n\n版本：`ad-shared-dataset/1.0.0`（JSON Schema Draft 2020-12）。\n\n顶层分为患者、访视、评估；评估内保留原始答案事件、提示链、精确分子/分母、规则版本和原件物理页码。答案状态固定为 `answered`、`refused`、`not_asked`、`skipped_by_rule`、`interrupted`、`unable`、`not_applicable`、`unknown`。未知/待签核规则不得伪装成已批准计分。所有样例仅合成数据，不含真实 PII。\n\n导入端应以 `patient_id`、`visit_id`、`assessment_id` 建立外键；院内编号仅在 `site_id` 命名空间内唯一。跨院关联必须使用明确授权的项目别名，不能按同号自动合并。CSV 单元格中嵌套结构以 JSON 字符串表示。\n\n工作台直接支持本规范顶层 `schema_version`、`dataset_id`、`patients`、`visits`、`assessments` 结构，并用 `visit_id` 取得访视院区与实际日期。答案状态和提示/来源明细会保留在导入记录中。精简包另以 `ad-shared-dataset/1.0.0` `schema` 标识。没有显式完成含义的答卷状态归为 `unknown`；不支持的主版本拒收。CSV 套件各表以 `hospital_id` 与 `patient_id` 保留复合归属，缺少评估 ID 时由导出包分配唯一 ID。\n""",encoding="utf-8",newline="\n")
    dump_json(ROOT/"datasets/golden/patients.json",{"schema_version":SCHEMA_VERSION,"patients":patients})
    dump_json(ROOT/"datasets/golden/visits.json",{"schema_version":SCHEMA_VERSION,"visits":visits})
    with (ROOT/"datasets/golden/assessments.ndjson").open("w",encoding="utf-8",newline="\n") as f:
        for row in assessments: f.write(json.dumps(row,ensure_ascii=False,separators=(",",":"))+"\n")
    dump_json(ROOT/"datasets/golden/expected/clinical_expected.json",{"schema_version":SCHEMA_VERSION,"cases":[{"case_id":a["scenario"]["id"],"coverage":a["scenario"]["coverage"],"completion_status":a["completion_status"],"answer_count":len(a["answers"]),"counted_scores":[{"item_id":x["item_id"],"value":x["value"],"numerator":x["score"]["numerator"],"denominator":x["score"]["denominator"]} for x in a["answers"] if x["score"] and x["score"]["counted"] is True]} for a in assessments]})
    all_answers=[{"assessment_id":a["assessment_id"],**x} for a in assessments for x in a["answers"]]
    all_sources=[{"assessment_id":a["assessment_id"],**s} for a in assessments for s in a["source_refs"]]
    write_csv(ROOT/"datasets/golden/csv/patients.csv",patients,["patient_id","synthetic","site_ids","local_identifier","demographics","cross_site_alias"])
    write_csv(ROOT/"datasets/golden/csv/visits.csv",visits,["visit_id","patient_id","site_id","visit_label","date","source_refs"])
    write_csv(ROOT/"datasets/golden/csv/assessments.csv",assessments,["assessment_id","patient_id","visit_id","instrument","instrument_version","rules_version","scenario","completion_status","answers","source_refs"])
    write_csv(ROOT/"datasets/golden/csv/answers.csv",all_answers,["assessment_id","item_id","status","value","score","prompt_events","source_refs","note"])
    write_csv(ROOT/"datasets/golden/csv/sources.csv",all_sources,["assessment_id","document_id","physical_pages","item"])
    (ROOT/"datasets/golden/README.md").write_text("""# Golden Dataset（G01–G10）\n\n十例均为完全合成的科研互操作夹具，不得用于诊断或临床决策。患者没有姓名、证件号、电话、地址或可回溯身份的日期；日期为固定演示值。院内编号也仅为合成标识。\n\n`patients.json`、`visits.json`、`assessments.ndjson` 是规范化 JSON 数据；`csv/` 是同一记录集的 UTF-8 with BOM 表格导出，嵌套字段序列化为 JSON，便于 Excel、Python、SPSS 导入。`expected/clinical_expected.json` 列出每例覆盖标签和可计分精确分数。来源 `F1/F4/F5/F6` 的页码是需求审计文档中的原件物理页码。规则版本含 pending 标记；教育 ≤12 年校正、频率标签及 CDR 冲突处理均为需要签核的示例。G10 的授权别名只作项目链接示例，两院相同本地编号默认不合并。\n\n运行 `python scripts/validate_datasets.py` 校验结构、外键、枚举、覆盖、CSV 和清单摘要；首次或修改夹具后运行 `python scripts/validate_datasets.py --generate` 重建 CSV/manifest。\n""",encoding="utf-8",newline="\n")
    messy="\ufeff答案状态,患者编号,计分,评估日期,Site,量表\n已答,EX-M01,24,2026-02-01,院区甲,MoCA-B\nrefused,EX-M02,,2026-02-02,Site-B,CDR\nanswered,EX-M03,,2026-02-03,院区乙,\n"
    (ROOT/"datasets/examples/external_group_messy.csv").write_text(messy,encoding="utf-8",newline="\n")
    dump_json(ROOT/"datasets/examples/external_group_compact.json",{"patients":[{"id":"EXT-01","site":"OTHER-X","age_band":"60-69"}],"visits":[{"patient":"EXT-01","date":"2026-02-01","form":"MoCA-B","score":24}],"format_note":"精简外部组格式；字段需映射后导入"})
    (ROOT/"datasets/README.md").write_text("""# 数据集\n\n本目录定义 `ad-shared-dataset/1.0.0` 班级共享格式，并提供 G01–G10 合成黄金病例及两种外部组导入演示。先看 [Schema 说明](schema/README.md)；黄金数据的字段和限制见 [Golden Dataset](golden/README.md)。\n\n校验与重建：`python scripts/validate_datasets.py`；`python scripts/validate_datasets.py --generate`。外部 CSV 示例带 UTF-8 BOM、中文/英文别名列、乱序和一条评估量表缺失行，用于演示宽容映射后报告错误行；不得静默丢弃错误。精简 JSON 示例展示映射前的形状。\n""",encoding="utf-8",newline="\n")
    manifest_paths=[p for p in (ROOT/"datasets").rglob("*") if p.is_file() and p.name!="manifest.json"]
    hashes={p.relative_to(ROOT).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(manifest_paths)}
    dump_json(ROOT/"datasets/golden/manifest.json",{"schema_version":SCHEMA_VERSION,"algorithm":"sha256","files":hashes})


def fail(errors, message): errors.append(message)


def check_counted_scores(assessments, expected_cases, issues):
    by_case = {}
    for assessment in assessments:
        case_id = assessment.get("scenario", {}).get("id")
        if case_id in by_case:
            fail(issues, f"{case_id}: duplicate assessment case id")
        by_case[case_id] = assessment
    if not isinstance(expected_cases, list):
        fail(issues, "expected counted score cases must be an array")
        expected_cases = []
    expected_by_case = {}
    for case in expected_cases:
        if not isinstance(case, dict) or not isinstance(case.get("case_id"), str):
            fail(issues, "invalid expected counted score case")
            continue
        if case["case_id"] in expected_by_case:
            fail(issues, f"{case['case_id']}: duplicate expected score case id")
        expected_by_case[case["case_id"]] = case
    for case_id in sorted(set(by_case) | set(expected_by_case)):
        assessment = by_case.get(case_id)
        expected = expected_by_case.get(case_id)
        if assessment is None or expected is None:
            fail(issues, f"{case_id}: expected score case / assessment is missing")
            continue
        actual = {}
        for answer in assessment.get("answers", []):
            score = answer.get("score")
            if not isinstance(score, dict) or score.get("counted") is not True:
                continue
            item_id = answer.get("item_id")
            values = (answer.get("value"), score.get("numerator"), score.get("denominator"))
            fraction = values[1:]
            if any(value is not None and (type(value) not in (int, float) or not math.isfinite(value)) for value in fraction):
                fail(issues, f"{case_id}/{item_id}: counted answer fraction must be finite numbers or null")
            if any(value is None for value in fraction) and any(value is not None for value in fraction):
                fail(issues, f"{case_id}/{item_id}: counted answer fraction must contain both numerator and denominator")
            if type(score.get("denominator")) in (int, float) and score["denominator"] <= 0:
                fail(issues, f"{case_id}/{item_id}: counted answer denominator must be positive")
            if item_id in actual:
                fail(issues, f"{case_id}: duplicate counted score item {item_id}")
            actual[item_id] = values
        declared = {}
        for score in expected.get("counted_scores", []):
            if not isinstance(score, dict) or not isinstance(score.get("item_id"), str):
                fail(issues, f"{case_id}: invalid expected counted score item")
                continue
            item_id = score["item_id"]
            values = (score.get("value"), score.get("numerator"), score.get("denominator"))
            fraction = values[1:]
            if any(value is not None and (type(value) not in (int, float) or not math.isfinite(value)) for value in fraction):
                fail(issues, f"{case_id}/{item_id}: expected counted fraction must be finite numbers or null")
            if any(value is None for value in fraction) and any(value is not None for value in fraction):
                fail(issues, f"{case_id}/{item_id}: expected counted fraction must contain both numerator and denominator")
            if type(score.get("denominator")) in (int, float) and score["denominator"] <= 0:
                fail(issues, f"{case_id}/{item_id}: expected counted denominator must be positive")
            if item_id in declared:
                fail(issues, f"{case_id}: duplicate expected counted score item {item_id}")
            declared[item_id] = values
        if actual != declared:
            fail(issues, f"{case_id}: counted scores differ from assessment answers "
                 f"(actual={actual!r}, expected={declared!r})")


def validate():
    errors=[]
    def load(path):
        try: return json.loads(path.read_text(encoding="utf-8-sig"))
        except Exception as e: fail(errors,f"{path.relative_to(ROOT)}: {e}"); return None
    schema=load(ROOT/"datasets/schema/ad-dataset.schema.json")
    if not schema or schema.get("$id")!=SCHEMA_VERSION: fail(errors,"Schema version/id mismatch")
    def structure(value, spec, loc, issues=None):
        issues = errors if issues is None else issues
        if not spec: return
        if "$ref" in spec:
            ref_path=spec["$ref"]
            if not ref_path.startswith("#/$defs/"):
                fail(issues,f"{loc}: unsupported local reference {ref_path}"); return
            target=schema
            try:
                for part in ref_path[2:].split("/"): target=target[part.replace("~1","/").replace("~0","~")]
            except (KeyError,TypeError):
                fail(issues,f"{loc}: unresolved local reference {ref_path}"); return
            structure(value,target,loc,issues); return
        if "const" in spec and value!=spec["const"]: fail(issues,f"{loc}: expected {spec['const']!r}")
        if "enum" in spec and value not in spec["enum"]: fail(issues,f"{loc}: invalid enum {value!r}")
        typ=spec.get("type")
        types=[typ] if isinstance(typ,str) else typ or []
        ok=not types or any((t=="object" and isinstance(value,dict)) or (t=="array" and isinstance(value,list)) or (t=="string" and isinstance(value,str)) or (t=="boolean" and isinstance(value,bool)) or (t=="number" and isinstance(value,(int,float)) and not isinstance(value,bool)) or (t=="null" and value is None) for t in types)
        if not ok: fail(issues,f"{loc}: wrong type"); return
        if isinstance(value,dict):
            for key in spec.get("required",[]):
                if key not in value: fail(issues,f"{loc}: missing {key}")
            props=spec.get("properties",{})
            if spec.get("additionalProperties") is False:
                for key in value.keys()-props.keys(): fail(issues,f"{loc}: unexpected property {key}")
            for key,val in value.items():
                if key in props: structure(val,props[key],loc+"."+key,issues)
        if isinstance(value,str) and spec.get("format")=="date":
            try:
                valid_date = date.fromisoformat(value).isoformat() == value
            except ValueError:
                valid_date = False
            if not valid_date: fail(issues,f"{loc}: invalid date {value!r}")
        if isinstance(value,list) and "items" in spec:
            for i,val in enumerate(value): structure(val,spec["items"],f"{loc}[{i}]",issues)
    patients=load(ROOT/"datasets/golden/patients.json") or {}
    visits=load(ROOT/"datasets/golden/visits.json") or {}
    assessments=[]
    try:
        assessments=[json.loads(line) for line in (ROOT/"datasets/golden/assessments.ndjson").read_text(encoding="utf-8-sig").splitlines() if line.strip()]
    except Exception as e: fail(errors,f"assessments.ndjson: {e}")
    root={"schema_version":patients.get("schema_version"),"dataset_id":"golden","patients":patients.get("patients",[]),"visits":visits.get("visits",[]),"assessments":assessments}
    if schema:
        package_spec={"type":"object","required":["schema_version","dataset_id","patients","visits","assessments"],"properties":{"schema_version":{"const":SCHEMA_VERSION},"dataset_id":{"type":"string"},"patients":{"type":"array","items":{"$ref":"#/$defs/patient"}},"visits":{"type":"array","items":{"$ref":"#/$defs/visit"}},"assessments":{"type":"array","items":{"$ref":"#/$defs/assessment"}}},"additionalProperties":False}
    else: package_spec={}
    ps=patients.get("patients",[]); vs=visits.get("visits",[])
    pids={p.get("patient_id") for p in ps}; vids={v.get("visit_id") for v in vs}
    def check_contract(document):
        found=[]
        structure(document,package_spec,"dataset",found)
        for label,rows,key in (("patients",document.get("patients",[]),"patient_id"),("visits",document.get("visits",[]),"visit_id"),("assessments",document.get("assessments",[]),"assessment_id")):
            values=[r.get(key) for r in rows if isinstance(r,dict)]
            canonical=[json.dumps(value,ensure_ascii=False,sort_keys=True) for value in values]
            if len(canonical)!=len(set(canonical)): fail(found,f"{label}: duplicate {key}")
        patient_by_id={p.get("patient_id"):p for p in document.get("patients",[]) if isinstance(p,dict)}
        visit_by_id={v.get("visit_id"):v for v in document.get("visits",[]) if isinstance(v,dict)}
        for visit in visit_by_id.values():
            patient=patient_by_id.get(visit.get("patient_id"))
            if not patient:
                fail(found,f"{visit.get('visit_id')}: missing patient FK")
            elif not isinstance(patient.get("site_ids"),list) or visit.get("site_id") not in patient["site_ids"]:
                fail(found,f"{visit.get('visit_id')}: visit site_id outside patient site_ids")
        for assessment in document.get("assessments",[]):
            if not isinstance(assessment,dict): continue
            visit=visit_by_id.get(assessment.get("visit_id"))
            if assessment.get("patient_id") not in patient_by_id or not visit: fail(found,f"{assessment.get('assessment_id')}: broken patient/visit FK")
            elif visit.get("patient_id")!=assessment.get("patient_id"): fail(found,f"{assessment.get('assessment_id')}: visit belongs to another patient")
            if assessment.get("scenario",{}).get("id")=="G02":
                items={x.get("item_id"):x for x in assessment.get("answers",[]) if isinstance(x,dict)}
                for topic,expected in (("memory","是"),("language","否")):
                    key="scd.interview."+topic
                    parent,child=items.get(key,{}),items.get(key+".E",{})
                    skip=child.get("status")=="skipped_by_rule"
                    reasons=[e.get("text","") for e in child.get("prompt_events",[]) if e.get("event")=="skip"]
                    if (parent.get("status")!="answered" or parent.get("value")!=expected
                            or skip!=(expected=="否") or bool(reasons)!=skip
                            or any("主问回答否" not in reason for reason in reasons)
                            or (skip and child.get("value") is not None)
                            or (not skip and (child.get("status")!="answered" or
                                not re.fullmatch(r"[0-9]+|NA",str(child.get("value")))))):
                        fail(found,f"G02 {topic}: follow-up inconsistent with parent")
        return found
    errors.extend(check_contract(root))
    expected_patient_ids={"P-G%02d"%i for i in range(1,11)}|{"P-G10-B"}
    if len(ps)!=11 or {p.get("patient_id") for p in ps}!=expected_patient_ids: fail(errors,"patients: expected G01-G10 plus independent SITE-B patient for G10")
    if len(vs)!=11: fail(errors,"visits: expected 10 case visits plus G10 SITE-B visit")
    if len(assessments)!=10: fail(errors,"assessments: expected 10 records")
    for p in ps:
        if p.get("synthetic") is not True: fail(errors,f"{p.get('patient_id')}: synthetic flag missing")
        # Dataset must never contain obvious direct identifiers.
        forbidden={"name","full_name","phone","telephone","address","national_id","身份证","姓名","电话","地址"}
        if forbidden.intersection(p): fail(errors,f"{p.get('patient_id')}: direct identifier field found")
    for v in vs:
        if v.get("patient_id") not in pids: fail(errors,f"{v.get('visit_id')}: missing patient FK")
    all_answers=[]; all_sources=[]
    for a in assessments:
        if a.get("patient_id") not in pids or a.get("visit_id") not in vids: fail(errors,f"{a.get('assessment_id')}: broken patient/visit FK")
        for x in a.get("answers",[]):
            all_answers.append({"assessment_id":a["assessment_id"],**x})
            if x.get("status") not in STATUSES: fail(errors,f"{a['assessment_id']}/{x.get('item_id')}: invalid status")
            sc=x.get("score")
            if sc and sc.get("denominator") is not None and sc["denominator"]<=0: fail(errors,f"{x['item_id']}: denominator must be positive")
        for s in a.get("source_refs",[]): all_sources.append({"assessment_id":a["assessment_id"],**s})
    # In-memory mutation examples guard the validator itself without editing fixtures.
    mutations=[
        ("answer item_id",lambda d:d["assessments"][0]["answers"][0].pop("item_id",None),"missing item_id"),
        ("source physical_pages",lambda d:d["assessments"][0]["answers"][0]["source_refs"][0].pop("physical_pages",None),"missing physical_pages"),
        ("visit ownership",lambda d:d["assessments"][0].update(patient_id="P-G10-B"),"visit belongs to another patient"),
        ("visit site",lambda d:d["visits"][0].update(site_id="SITE-B"),"visit site_id outside patient site_ids"),
        ("invalid visit date",lambda d:d["visits"][0].update(date="2026-02-31"),"visits[0].date: invalid date '2026-02-31'"),
        ("compact visit date",lambda d:d["visits"][0].update(date="20260228"),"visits[0].date: invalid date '20260228'"),
        ("patient primary key",lambda d:d["patients"].append(dict(d["patients"][0])),"duplicate patient_id"),
        ("visit primary key",lambda d:d["visits"].append(dict(d["visits"][0])),"duplicate visit_id"),
        ("assessment primary key",lambda d:d["assessments"].append(dict(d["assessments"][0])),"duplicate assessment_id"),
        ("G02 skip gate",lambda d:next(x for x in d["assessments"][1]["answers"] if x["item_id"]=="scd.interview.language").update(value="是"),"follow-up inconsistent with parent"),
    ]
    for label,mutate,expected_text in mutations:
        candidate=json.loads(json.dumps(root));mutate(candidate)
        if not any(expected_text in issue for issue in check_contract(candidate)):
            fail(errors,f"validator mutation test failed: {label}")
    expected=load(ROOT/"datasets/golden/expected/clinical_expected.json") or {}
    check_counted_scores(assessments, expected.get("cases", []), errors)
    coverage={x.get("case_id"):set(x.get("coverage",[])) for x in expected.get("cases",[])}
    must={"G01":"cognitive_baseline","G02":"conditional_follow_up","G03":"mci_boundary","G04":"cdr_six_domains","G05":"unable_separate_from_wrong","G06":"education_le6","G07":"prompted_recall_not_counted","G08":"global_needs_review","G09":"resume","G10":"authorized_project_alias"}
    for gid,tag in must.items():
        if tag not in coverage.get(gid,set()): fail(errors,f"expected coverage missing {gid}/{tag}")
    score_mutations = [
        ("numerator", lambda d: d["cases"][0]["counted_scores"][0].update(numerator=0)),
        ("denominator", lambda d: d["cases"][0]["counted_scores"][0].update(denominator=1)),
        ("item_id", lambda d: d["cases"][0]["counted_scores"][0].update(item_id="moca.unknown")),
        ("value", lambda d: d["cases"][0]["counted_scores"][0].update(value=0)),
    ]
    for label, mutate in score_mutations:
        candidate = json.loads(json.dumps(expected))
        mutate(candidate)
        mutation_errors = []
        check_counted_scores(assessments, candidate.get("cases", []), mutation_errors)
        if not mutation_errors:
            fail(errors, f"validator mutation test failed: counted score {label}")
    g07=next((x for a in assessments if a["scenario"]["id"]=="G07" for x in a["answers"] if x["item_id"]=="moca.delayed.word_1"),{})
    if not g07.get("score") or g07["score"].get("counted") is not False: fail(errors,"G07 prompted recall must have score.counted=false")
    g08=next((a for a in assessments if a["scenario"]["id"]=="G08"),{})
    if g08.get("completion_status")!="needs_review" or not any(x.get("value")=="needs_review" for x in g08.get("answers",[]) if x.get("item_id")=="cdr.global"): fail(errors,"G08 Global must be needs_review")
    # CSV content equality is checked against canonical source objects, including counts and key values.
    for name,expected_rows,keys in [
        ("patients.csv",ps,["patient_id","synthetic","site_ids","local_identifier","demographics","cross_site_alias"]),
        ("visits.csv",vs,["visit_id","patient_id","site_id","visit_label","date","source_refs"]),
        ("assessments.csv",assessments,["assessment_id","patient_id","visit_id","instrument","instrument_version","rules_version","scenario","completion_status","answers","source_refs"]),
        ("answers.csv",all_answers,["assessment_id","item_id","status","value","score","prompt_events","source_refs","note"]),
        ("sources.csv",all_sources,["assessment_id","document_id","physical_pages","item"]),
    ]:
        path=ROOT/"datasets/golden/csv"/name
        try:
            with path.open(encoding="utf-8-sig",newline="") as f: got=list(csv.DictReader(f))
            if len(got)!=len(expected_rows): fail(errors,f"{name}: row count {len(got)} != {len(expected_rows)}")
            for i,(row,src) in enumerate(zip(got,expected_rows)):
                for k in keys:
                    val=src.get(k)
                    expected_cell=json.dumps(val,ensure_ascii=False,separators=(",",":")) if isinstance(val,(dict,list)) else str(val if val is not None else "")
                    if expected_cell!=row.get(k,""): fail(errors,f"{name}[{i}].{k}: differs from JSON")
        except Exception as e: fail(errors,f"{name}: {e}")
    # Ensure all eight status values are represented by the golden examples.
    observed={x.get("status") for a in assessments for x in a.get("answers",[])}
    if observed!=STATUSES: fail(errors,f"answer statuses incomplete: missing {sorted(STATUSES-observed)}")
    manifest=load(ROOT/"datasets/golden/manifest.json") or {}
    if manifest.get("schema_version")!=SCHEMA_VERSION or manifest.get("algorithm")!="sha256": fail(errors,"manifest metadata mismatch")
    for rel,digest in manifest.get("files",{}).items():
        path=ROOT/rel
        if not path.is_file(): fail(errors,f"manifest file missing: {rel}")
        elif hashlib.sha256(path.read_bytes()).hexdigest()!=digest: fail(errors,f"manifest hash mismatch: {rel}")
    if not manifest.get("files"): fail(errors,"manifest has no hashes")
    expected_hash_paths={p.relative_to(ROOT).as_posix() for p in (ROOT/"datasets").rglob("*") if p.is_file() and p.name!="manifest.json"}
    if set(manifest.get("files",{}))!=expected_hash_paths: fail(errors,"manifest file list does not match dataset files")
    return errors,{"patients":len(ps),"visits":len(vs),"assessments":len(assessments),"answers":len(all_answers),"sources":len(all_sources),"hashes":len(manifest.get("files",{}))}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--generate",action="store_true",help="rebuild deterministic fixtures, CSV files, and manifest")
    args=parser.parse_args()
    if args.generate: generate()
    errors,stats=validate()
    if errors:
        for item in errors: print("ERROR:",item,file=sys.stderr)
        return 1
    print("Dataset validation passed: " + ", ".join(f"{k}={v}" for k,v in stats.items()))
    return 0


if __name__=="__main__":
    raise SystemExit(main())

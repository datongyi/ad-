# Golden Dataset（G01–G10）

十例均为完全合成的科研互操作夹具，不得用于诊断或临床决策。患者没有姓名、证件号、电话、地址或可回溯身份的日期；日期为固定演示值。院内编号也仅为合成标识。

`patients.json`、`visits.json`、`assessments.ndjson` 是规范化 JSON 数据；`csv/` 是同一记录集的 UTF-8 with BOM 表格导出，嵌套字段序列化为 JSON，便于 Excel、Python、SPSS 导入。`expected/clinical_expected.json` 列出每例覆盖标签和可计分精确分数。来源 `F1/F4/F5/F6` 的页码是需求审计文档中的原件物理页码。规则版本含 pending 标记；教育 ≤12 年校正、频率标签及 CDR 冲突处理均为需要签核的示例。G10 的授权别名只作项目链接示例，两院相同本地编号默认不合并。

运行 `python scripts/validate_datasets.py` 校验结构、外键、枚举、覆盖、CSV 和清单摘要；首次或修改夹具后运行 `python scripts/validate_datasets.py --generate` 重建 CSV/manifest。

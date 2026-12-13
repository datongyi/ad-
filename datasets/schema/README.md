# AD 共享数据 Schema

版本：`ad-shared-dataset/1.0.0`（JSON Schema Draft 2020-12）。

顶层分为患者、访视、评估；评估内保留原始答案事件、提示链、精确分子/分母、规则版本和原件物理页码。答案状态固定为 `answered`、`refused`、`not_asked`、`skipped_by_rule`、`interrupted`、`unable`、`not_applicable`、`unknown`。未知/待签核规则不得伪装成已批准计分。所有样例仅合成数据，不含真实 PII。

导入端应以 `patient_id`、`visit_id`、`assessment_id` 建立外键；院内编号仅在 `site_id` 命名空间内唯一。跨院关联必须使用明确授权的项目别名，不能按同号自动合并。CSV 单元格中嵌套结构以 JSON 字符串表示。

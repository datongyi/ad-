# 智衡 AD 认知评估平台 — 26 量表临床数据字典（自动生成）

> **引擎版本**：`@ad/scale-engine@2.0.0` ｜ **量表总数**：**26** 张 ｜ **标准字段总数**：**943** 个（其中只读自动派生字段 95 个）
> 本文档由 `packages/scale-engine/scripts/generate-data-dictionary.ts` 从声明式量表 Schema 自动生成，禁止手工修改。

## 一、端云唯一 10 态作答/缺失枚举（`AnswerStatus`）

| 枚举值 | 中文标签 | 临床与计分语义 |
|---|---|---|
| `answered` | 已作答 | 有效作答（包含患者答错所得的 0 分），参与计分与完卷统计 |
| `not_asked` | 未问 | 临床规范缺失态，严禁折算为 0 分；均值类量表自动从分子分母剔除 |
| `skipped_by_rule` | 条件跳题 | 临床规范缺失态，严禁折算为 0 分；均值类量表自动从分子分母剔除 |
| `refused` | 患者拒答 | 临床规范缺失态，严禁折算为 0 分；均值类量表自动从分子分母剔除 |
| `unable` | 无法作答 | 临床规范缺失态，严禁折算为 0 分；均值类量表自动从分子分母剔除 |
| `interrupted` | 施测中断 | 临床规范缺失态，严禁折算为 0 分；均值类量表自动从分子分母剔除 |
| `not_applicable` | 不适用 | 临床规范缺失态，严禁折算为 0 分；均值类量表自动从分子分母剔除 |
| `no_informant` | 无知情者 | 临床规范缺失态，严禁折算为 0 分；均值类量表自动从分子分母剔除 |
| `informant_refused` | 知情者拒答 | 临床规范缺失态，严禁折算为 0 分；均值类量表自动从分子分母剔除 |
| `unknown` | 不详 | 临床规范缺失态，严禁折算为 0 分；均值类量表自动从分子分母剔除 |

## 二、三套预设临床量表套餐（`ClinicalBundle`）

| 套餐编码 | 名称 | 预计耗时 | 包含量表数 | 量表列表 |
|---|---|---|---:|---|
| `screening_basic` | 门诊初筛包 | 15–20 分钟 | 6 | `baseline_profile`、`scd_q9`、`mmse`、`mocab`、`gds15`、`faq` |
| `memory_clinic_std` | 记忆门诊标准包 | 40–50 分钟 | 12 | `baseline_profile`、`scd_q9`、`mmse`、`mocab`、`gds15`、`faq`、`avlt`、`bnt`、`vft`、`stt`、`cdr`、`npi` |
| `research_full_26` | 科研基线全套 | 90–120 分钟 | 26 | `baseline_profile`、`present_illness`、`exam_diagnosis`、`scd_q9`、`structured_interview`、`mmse`、`mocab`、`cdr`、`adas_cog`、`avlt`、`bnt`、`vft`、`stt`、`logical_memory`、`mes`、`hamd17`、`hama14`、`gds15`、`npi`、`faq`、`ecog`、`psqi`、`rbdsq`、`ess`、`handedness`、`scenario` |

## 三、跨表延时回忆提醒配置（`DelayedTimerConfig`）

| 提醒 ID | 所属量表 | 名称 | 触发锚点题项 | 目标题项 | 延迟时长 | 提前预警 |
|---|---|---|---|---|---:|---:|
| `avlt_5min` | `avlt` | AVLT-H 5 分钟延迟自由回忆（N4） | `learning[n3].hits` | `delayed[n4].hits` | 5 分钟 (300s) | 60s |
| `avlt_20min` | `avlt` | AVLT-H 20 分钟延迟自由回忆（N5） | `learning[n3].hits` | `delayed[n5].hits` | 20 分钟 (1200s) | 60s |
| `logical_memory_30min` | `logical_memory` | 逻辑记忆 30 分钟延迟回忆 | `immediate_story` | `delayed_story` | 30 分钟 (1800s) | 60s |

## 四、26 张临床量表总览

| 序号 | 编码 | 量表名称 | 临床主题 | 计分策略 | 满分 | 字段数 | 必填项 | 派生项 | 原件页码 |
|---:|---|---|---|---|---:|---:|---:|---:|---|
| 1 | `baseline_profile` | 基线资料（封面、一般资料、既往史、个人史） | 建档病史与诊断 | `none` | — | 94 | 87 | 0 | F1 p1, F1 p3, F1 p4, F1 p5, F1 p6, F1 p7 |
| 2 | `present_illness` | 现病史 | 建档病史与诊断 | `none` | — | 3 | 3 | 0 | F1 p13 |
| 3 | `exam_diagnosis` | 检查、诊断与随访 | 建档病史与诊断 | `none` | — | 27 | 26 | 0 | F1 p13, F1 p33 |
| 4 | `scd_q9` | 主观认知下降自测表（SCD-Q9） | SCD 主观认知筛查 | `custom` | 9 | 10 | 9 | 1 | F1 p7 |
| 5 | `structured_interview` | 主观认知下降结构性问卷 | SCD 主观认知筛查 | `none` | — | 56 | 55 | 0 | F1 p8, F1 p9, F1 p10 |
| 6 | `mmse` | 简明精神状态检查（MMSE） | 核心认知筛查与分期 | `mmse_serial7` | 30 | 31 | 30 | 1 | F1 p14, F1 p15, F4 p2, F4 p3 |
| 7 | `mocab` | 蒙特利尔认知评估量表基础量表中文版（MoCA-B） | 核心认知筛查与分期 | `mocab_huashan` | 30 | 33 | 12 | 11 | F1 p29, F1 p30, F2 p31, F3 p1, F4 p9, F4 p10, F4 p11, F4 p12 |
| 8 | `cdr` | 临床痴呆评定量表（CDR） | 核心认知筛查与分期 | `cdr_global` | 18 | 124 | 6 | 2 | F5 p1, F5 p2, F5 p3, F5 p4, F5 p5, F5 p6, F5 p7, F5 p8 |
| 9 | `adas_cog` | 阿尔茨海默病评价量表—认知分表（ADAS-Cog）（第 1 套） | 核心认知筛查与分期 | `adas_cog` | 75 | 156 | 143 | 13 | F6 p1, F6 p2, F6 p3, F6 p4, F6 p5 |
| 10 | `avlt` | 听觉词汇学习测验（AVLT） | 专项神经心理测验 | `avlt_huashan` | 36 | 41 | 32 | 9 | F1 p16, F4 p3 |
| 11 | `bnt` | 波士顿命名测试（BNT） | 专项神经心理测验 | `custom` | 30 | 91 | 30 | 1 | F1 p16, F1 p17, F2 p1-30, F4 p3, F4 p4 |
| 12 | `vft` | 动物词语流畅性 | 专项神经心理测验 | `custom` | — | 5 | 5 | 0 | F1 p16, F4 p3 |
| 13 | `stt` | 形状连线测验 | 专项神经心理测验 | `custom` | — | 4 | 2 | 0 | F1 p17, F1 p18, F1 p19, F1 p20, F4 p4, F4 p5 |
| 14 | `logical_memory` | 逻辑记忆测试 | 专项神经心理测验 | `custom` | 25 | 8 | 4 | 4 | F1 p21, F1 p22 |
| 15 | `mes` | 记忆与执行功能量表（MES） | 专项神经心理测验 | `custom` | 100 | 28 | 18 | 9 | F1 p23, F1 p24, F4 p5, F4 p6 |
| 16 | `hamd17` | 汉密尔顿抑郁量表 17 项（HAMD） | 情绪与神经精神评估 | `sum` | 52 | 18 | 17 | 1 | F1 p10, F1 p11, F4 p1, F4 p2 |
| 17 | `hama14` | 汉密尔顿焦虑量表 14 项（HAMA） | 情绪与神经精神评估 | `sum` | 56 | 15 | 14 | 1 | F1 p11, F1 p12, F4 p2 |
| 18 | `gds15` | 老年抑郁量表 15 项 | 情绪与神经精神评估 | `gds15` | 15 | 31 | 15 | 16 | F1 p23, F4 p5 |
| 19 | `npi` | 神经精神量表（NPI） | 情绪与神经精神评估 | `npi_composite` | 144 | 64 | 48 | 14 | F1 p25, F1 p26, F4 p7 |
| 20 | `faq` | 功能活动问卷（FAQ） | 日常功能与睡眠评估 | `custom` | 30 | 14 | 10 | 1 | F1 p24, F4 p6, F4 p7 |
| 21 | `ecog` | 日常认知量表 | 日常功能与睡眠评估 | `ecog_mean` | 4 | 16 | 12 | 1 | F1 p26, F4 p7, F4 p8 |
| 22 | `psqi` | 匹茨堡睡眠质量指数量表（PSQI） | 日常功能与睡眠评估 | `psqi_global` | 21 | 34 | 19 | 8 | F1 p27, F1 p28, F4 p8, F4 p9 |
| 23 | `rbdsq` | 快速眼动睡眠期行为障碍量表（RBDSQ） | 日常功能与睡眠评估 | `custom` | 13 | 15 | 14 | 1 | F1 p28, F1 p29, F4 p9 |
| 24 | `ess` | 爱泼沃斯嗜睡量表 | 日常功能与睡眠评估 | `sum` | 24 | 8 | 8 | 0 | F1 p29, F4 p9 |
| 25 | `handedness` | 爱丁堡利手量表 | 利手与情景参照 | `custom` | 100 | 11 | 10 | 1 | F1 p14, F4 p2 |
| 26 | `scenario` | 情景选择题 | 利手与情景参照 | `none` | — | 6 | 6 | 0 | F1 p31, F1 p32 |

## 五、12 项原件临床歧义与引擎安全处置（AMB-01 至 AMB-12）

| 编号 | 量表 | 原件定位 | 歧义说明 | 引擎安全策略 |
|---|---|---|---|---|
| `AMB-01` | `cdr` | F5 p7 条款 3.1/4.3、3.3/4.1、4.1/4.4 | 部分六域组合同时命中多条 Global CDR 条款且给出不同候选值（如 M=0, 其余 0/0/0/1/1） | 保留六域与 CDR-SB 精确和，置 needsReview=true 并输出全部候选规则，交复核医师裁决 |
| `AMB-02` | `adas_cog` | F6 p5 Q11/Q12 | Q11 恰好 2 次理解错误无锚；Q12 二分档文字存在排印重复 | 保存原始评定与上下文，标记临床复核提醒 |
| `AMB-03` | `adas_cog` | F6 p1 Q1、p4 Q7、p5 Q8 | 三轮均值可产生三分之一循环小数，Q7 仅计目标词漏认、干扰词误报单列 | 全程使用 Decimal 与 exactFraction 精确保存分子分母（如 5/3），绝不中途舍入丢分 |
| `AMB-04` | `psqi` | F1 p27–28 H12；F4 p8–9 | 入睡恰 60 分钟、实睡恰 6 小时、效率恰 85% 或 84–85%/74–75% 小数存在区间重叠或空档 | 保留原始起卧与时长数据，命中边界时阻断受影响分量与总分并置 needsReview=true |
| `AMB-05` | `mocab` | F1 p30 H15；F4 p10/12；F2 p31；F3 p1 | 定向时间误差措辞与教育层别映射需独立留痕；华山版本不加教育补分 | 保留 0–30 原始总分，仅按独立教育层别套用 19/22/24 截断，绝不加教育分 |
| `AMB-06` | `bnt` | F1 p16–17 H5；F2 p1–30；F4 p3–4 | BNT 原图号非连续且语义提示后正确是否合并计分需留痕 | 独立统计自发正确、语义提示正确与辨认正确，保留原图号与页码映射 |
| `AMB-07` | `logical_memory` | F1 p21–22 末行 | 故事正文末句为“看电视”，评分锚点写“看老电影” | 保持故事单元与主题单元分列计数，命中 tv_end 时附带审校提醒 |
| `AMB-08` | `hama14` | F1 p12 与 F4 p2 | 恰 7 分在原表写“超过 7”而操作说明写“≥7” | 保留精确总分，当 total === 7 时输出双候选界值提示 |
| `AMB-09` | `faq` | F1 p24；F4 p6–7 | 含 NA（不适用）条目时合计口径需显式展示分母 | 仅对有效作答项求和，记录 valid_count 与 na_count；全 NA 时返回 null 防误判 |
| `AMB-10` | `rbdsq` | F1 p28–29；F4 p9 | 第 6 题总起行与 6.1–6.4 子项同列，卷末满分 13 仅计 1–5、6.1–6.4、7–10 | 第 6 题作为条件跳题门控不计入 13 分；若第 6 题选“是”但子项全“否”触发复核提示 |
| `AMB-11` | `scenario` | F1 p31–32 H16 | 认知情景题原件缺编号 2（依次为 1、3、4） | 严格保留原编号 1/3/4 及缺号事实，不补造题目、不生成虚假总分 |
| `AMB-12` | `adas_cog` | F6 全册（原册页码 13–17） | 完整 12 项（满分 75）需由受训研究者施测并经复核签核 | 保留逐试逐词原始记录及派生明细，高分代表认知损害更重 |

## 六、核心量表专属临床元数据与离线刺激图清单（Phase 1）

- **离线刺激图总计**：**40** 项（BNT 30 张 `bnt-01`..`bnt-30`、MMSE `mmse-pentagons`、MoCA-B `mocab-trail`/`mocab-vis`/`mocab-animals`/`mocab-att-white`/`mocab-att-black`、ADAS Q4 `adas-circle`/`adas-rectangles`/`adas-diamond`/`adas-cube`）
- **BNT-30 词卡与提示链**：共 30 题（自发 → 语义提示 → 音位提示 → 三选一辨认，每题限时 20s）
- **MoCA-B 5 词与华山截断**：桃花、萝卜、沙发、蓝色、筷子；截断 `<=6年:19` / `7-12年:22` / `>12年:24`（不加教育补分）
- **MMSE 减 7 链与画图**：100 连续减 7（5 步链式判分）+ `mmse-pentagons`（正式禁撤销）
- **AVLT-H 12 词（3 类）**：花朵类（腊梅、海棠、玉兰、百合）；职业类（律师、司机、士兵、木工）；服饰类（长裤、手套、头巾、大衣）
- **CDR 双路对照与六域锚点**：7 组家属/患者对照栏 + 6 域 × 5 档（0/0.5/1/2/3）通俗锚点 + AMB-01 冲突可读解释
- **ADAS-Cog 词阵与临摹**：Q1 三轮 × 10 词、Q4 四图（`adas-circle`/`adas-rectangles`/`adas-diamond`/`adas-cube`）、Q7 三轮 × 24 词（12 底纹目标 + 12 干扰）联动 Q8 提醒阶梯

## 七、全量 26 表逐字段字典（943 字段）

### baseline_profile — 基线资料（封面、一般资料、既往史、个人史）（94 字段）

- **分类**：建档病史与诊断 ｜ **计分策略**：`none` ｜ **作答角色**：`mixed` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `start_date` | 开始日期 | `date` | 否 | 否 | — | — | 基线 P1 |
| `cover_diagnosis` | 封面诊断 | `text` | 否 | 否 | — | — | 基线 P1 |
| `cover_note` | 备注 | `text` | 否 | 否 | — | — | 基线 P1 |
| `a1` | 性别 | `single_choice` | 是 | 否 | — | 1:男 / 2:女 | 基线 P3 · A1 |
| `a2` | 年龄 | `integer` | 是 | 否 | — | [0..] 岁 | 基线 P3 · A2 |
| `a3` | 出生日期 | `date` | 否 | 否 | — | — | 基线 P3 · A3 |
| `a4` | 身高 | `number` | 否 | 否 | — | [0..] cm | 基线 P3 · A4 |
| `a5` | 体重 | `number` | 否 | 否 | — | [0..] kg | 基线 P3 · A5 |
| `a6` | 受教育程度（包括职业教育及函授等） | `number` | 是 | 否 | — | [0..] 年 | 基线 P3 · A6 |
| `a7` | 职业 | `single_choice` | 是 | 否 | — | 1:干部 / 2:工人 / 3:农民 / 4:个体商业人员 / 5:其他（请填写） | 基线 P3 · A7 |
| `a7_other` | 其他职业 | `text` | 是 | 否 | a7 neq "5" | — | 基线 P3 |
| `a7_1` | 工作性质 | `single_choice` | 是 | 否 | — | 1:脑力劳动者 / 2:体力劳动者 / 3:脑力+体力 / 4:其他 | 基线 P3 · A7.1 |
| `a8` | 婚姻状况 | `single_choice` | 是 | 否 | — | 1:已婚（配偶健在） / 2:未婚 / 3:离异 / 4:丧偶 / 5:再婚 | 基线 P3 · A8 |
| `a9_1` | 近一年来您和谁住在一起 | `single_choice` | 是 | 否 | — | 1:一个人住 / 2:和家人一起住 | 基线 P3 · A9.1 |
| `a9_2` | 和您一起居住的有以下哪些人 | `multi_choice` | 是 | 否 | a9_1 neq "2" | 1:配偶 / 2:子女 / 3:孙子女 / 4:父母 / 5:其他 …(共6项) | 基线 P3 · A9.2 |
| `a9_3` | 您有健在的兄弟姐妹吗 | `single_choice` | 是 | 否 | — | 1:无 / 2:有 | 基线 P3 · A9.3 |
| `a9_4` | 您有多少关系密切，可以得到支持和帮助的朋友？ | `single_choice` | 是 | 否 | — | 1:一个也没有 / 2:1-2 个 / 3:3-5 个 / 4:6 个或 6 个以上 | 基线 P3 · A9.4 |
| `a9_5` | 您与邻居 | `single_choice` | 是 | 否 | — | 1:相互之间从不关心，只是点头之交 / 2:遇到困难可能稍微关心 / 3:有些邻居很关心您 / 4:大多数邻居都很关心 | 基线 P3 · A9.5 |
| `a10` | 病例来源 | `single_choice` | 是 | 否 | — | 1:社区 / 2:医院 | 基线 P3 · A10 |
| `b1` | 是否有脑血管病史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P4 · B1 |
| `b1_1` | 病程 | `integer` | 是 | 否 | b1 neq "1" | [0..] 年 | 基线 P4 · B1.1 |
| `b1_2` | 属于哪种类型 | `single_choice` | 是 | 否 | b1 neq "1" | 1:多发脑梗死 / 2:关键部位梗死 / 3:腔隙性脑梗死、白质变性 / 4:脑出血 / 5:其他 | 基线 P4 · B1.2 |
| `b1_3` | 脑血管病是否规律服药 | `single_choice` | 是 | 否 | b1 neq "1" | 1:是 / 2:否 | 基线 P4 · B1.3 |
| `b1_4` | 脑血管病病情是否稳定 | `single_choice` | 是 | 否 | b1 neq "1" | 1:是 / 2:否 | 基线 P4 · B1.4 |
| `b1_5` | 脑血管病是否导致急性认知障碍 | `single_choice` | 是 | 否 | b1 neq "1" | 1:是 / 2:否 | 基线 P4 · B1.5 |
| `b2` | 是否有高血压病史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P4 · B2 |
| `b2_1` | 患高血压 | `integer` | 是 | 否 | b2 neq "1" | [0..] 年 | 基线 P4 · B2.1 |
| `b2_2.systolic` | 最高血压 / 收缩压 | `integer` | 是 | 否 | b2 neq "1" | [0..] mmHg | 基线 P4 · B2.2 |
| `b2_2.diastolic` | 最高血压 / 舒张压 | `integer` | 是 | 否 | b2 neq "1" | [0..] mmHg | 基线 P4 · B2.2 |
| `b2_3` | 高血压是否规律服药 | `single_choice` | 是 | 否 | b2 neq "1" | 1:是 / 2:否 | 基线 P4 · B2.3 |
| `b2_4.systolic` | 平素血压水平 / 收缩压 | `integer` | 是 | 否 | b2 neq "1" | [0..] mmHg | 基线 P4 · B2.4 |
| `b2_4.diastolic` | 平素血压水平 / 舒张压 | `integer` | 是 | 否 | b2 neq "1" | [0..] mmHg | 基线 P4 · B2.4 |
| `b2_5` | 血压是否稳定 | `single_choice` | 是 | 否 | b2 neq "1" | 1:是 / 2:否 | 基线 P4 · B2.5 |
| `b3` | 是否有糖尿病病史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P4 · B3 |
| `b3_1` | 患糖尿病 | `integer` | 是 | 否 | b3 neq "1" | [0..] 年 | 基线 P4 · B3.1 |
| `b3_2` | 糖尿病是否规律服药 | `single_choice` | 是 | 否 | b3 neq "1" | 1:是 / 2:否 | 基线 P4 · B3.2 |
| `b3_3` | 血糖是否稳定 | `single_choice` | 是 | 否 | b3 neq "1" | 1:是 / 2:否 | 基线 P4 · B3.3 |
| `b4` | 是否有冠心病病史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P4 · B4 |
| `b4_1` | 患冠心病 | `integer` | 是 | 否 | b4 neq "1" | [0..] 年 | 基线 P4 · B4.1 |
| `b4_2` | 冠心病是否规律服药 | `single_choice` | 是 | 否 | b4 neq "1" | 1:是 / 2:否 | 基线 P4 · B4.2 |
| `b4_3` | 冠心病病情是否稳定 | `single_choice` | 是 | 否 | b4 neq "1" | 1:是 / 2:否 | 基线 P4 · B4.3 |
| `b4_4` | 是否有心功能不全 | `single_choice` | 是 | 否 | b4 neq "1" | 1:是 / 2:否 | 基线 P4 · B4.4 |
| `b5` | 是否有高脂血症史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P5 · B5 |
| `b5_1` | 患高脂血症 | `integer` | 是 | 否 | b5 neq "1" | [0..] 年 | 基线 P5 · B5.1 |
| `b5_2` | 高脂血症是否规律服药 | `single_choice` | 是 | 否 | b5 neq "1" | 1:是 / 2:否 | 基线 P5 · B5.2 |
| `b5_3` | 高脂血症病情是否稳定 | `single_choice` | 是 | 否 | b5 neq "1" | 1:是 / 2:否 | 基线 P5 · B5.3 |
| `b6` | 是否有贫血病史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P5 · B6 |
| `b6_1` | 患贫血 | `integer` | 是 | 否 | b6 neq "1" | [0..] 年 | 基线 P5 · CB.1 |
| `b6_2` | 贫血是否规律服药 | `single_choice` | 是 | 否 | b6 neq "1" | 1:是 / 2:否 | 基线 P5 · CB.2 |
| `b6_3` | 贫血病情是否稳定 | `single_choice` | 是 | 否 | b6 neq "1" | 1:是 / 2:否 | 基线 P5 · CB.3 |
| `b7` | 是否有CO中毒史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P5 · B7 |
| `b7_1` | 突发 CO 中毒（年） | `integer` | 是 | 否 | b7 neq "1" | [0..] 年 | 基线 P5 · B7.1 |
| `b7_2` | CO中毒是否导致急性认知障碍 | `single_choice` | 是 | 否 | b7 neq "1" | 1:是 / 2:否 | 基线 P5 · B7.2 |
| `b7_3` | CO中毒是否导致原有认知障碍加重 | `single_choice` | 是 | 否 | b7 neq "1" | 1:是 / 2:否 | 基线 P5 · B7.3 |
| `b8` | 是否有手术全身麻醉史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P5 · B8 |
| `b8_1` | 曾经有一次手术全麻（年） | `integer` | 是 | 否 | b8 neq "1" | [0..] 年 | 基线 P5 · B8.1 |
| `b8_2` | 手术全身麻醉是否导致急性认知障碍 | `single_choice` | 是 | 否 | b8 neq "1" | 1:是 / 2:否 | 基线 P5 · B8.2 |
| `b8_3` | 麻醉是否导致原有认知障碍加重 | `single_choice` | 是 | 否 | b8 neq "1" | 1:是 / 2:否 | 基线 P5 · B8.3 |
| `b9` | 是否有甲状腺功能异常史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P5 · B9 |
| `b9_1` | 诊断甲状腺功能异常 | `integer` | 是 | 否 | b9 neq "1" | [0..] 年 | 基线 P5 · B9.1 |
| `b9_2` | 甲状腺功能异常是否规律服药 | `single_choice` | 是 | 否 | b9 neq "1" | 1:是 / 2:否 | 基线 P5 · B9.2 |
| `b9_3` | 该病是否导致急性认知功能障碍 | `single_choice` | 是 | 否 | b9 neq "1" | 1:是 / 2:否 | 基线 P5 · B9.3 |
| `b9_4` | 该病是否导致原有认知障碍加重 | `single_choice` | 是 | 否 | b9 neq "1" | 1:是 / 2:否 | 基线 P5 · B9.4 |
| `b10` | 是否有脑外伤史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P5 · B10 |
| `b10_1` | 患脑外伤（年） | `integer` | 是 | 否 | b10 neq "1" | [0..] 年 | 基线 P5 · B10.1 |
| `b10_2` | 脑外伤是否导致急性认知障碍 | `single_choice` | 是 | 否 | b10 neq "1" | 1:是 / 2:否 | 基线 P6 · B10.2 |
| `b10_3` | 它是否导致原有认知障碍加重 | `single_choice` | 是 | 否 | b10 neq "1" | 1:是 / 2:否 | 基线 P6 · B10.3 |
| `b11` | 是否有痴呆家族史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P6 · B11 |
| `b11_1` | 一级亲属，几人患病 | `integer` | 是 | 否 | b11 neq "1" | [0..] 人 | 基线 P6 · B11.1 |
| `b11_2` | 二级亲属，几人患病 | `integer` | 是 | 否 | b11 neq "1" | [0..] 人 | 基线 P6 · B11.2 |
| `b12` | 有无支架/假牙等不能做MRI的情况 | `single_choice` | 是 | 否 | — | 1:无 / 2:有 | 基线 P6 · B12 |
| `b12_details` | 不能做 MRI 的情况说明 | `text` | 是 | 否 | b12 neq "2" | — | 基线 P6 |
| `b13` | 其他 | `text` | 否 | 否 | — | — | 基线 P6 · B13 |
| `c1` | 是否有吸烟史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P6 · C1 |
| `c1_1` | 吸烟年数 | `integer` | 是 | 否 | c1 neq "1" | [0..] 年 | 基线 P6 · C1.1 |
| `c1_2` | 每日吸烟支数 | `integer` | 是 | 否 | c1 neq "1" | [0..] 支/d | 基线 P6 · C1.2 |
| `c1_3` | 是否已经戒烟 | `single_choice` | 是 | 否 | c1 neq "1" | 1:是 / 2:否 | 基线 P6 · C1.3 |
| `c1_4` | 戒烟 | `integer` | 是 | 否 | c1 neq "1" OR c1_3 neq "1" | [0..] 年 | 基线 P6 · C1.4 |
| `c2` | 是否有饮酒史 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P6 · C2 |
| `c2_1_wine` | 每日饮酒量：红酒 | `number` | 是 | 否 | c2 neq "1" | [0..] 两/日 | 基线 P6 · C2.1 |
| `c2_1_spirit` | 每日饮酒量：白酒 | `number` | 是 | 否 | c2 neq "1" | [0..] 两/日 | 基线 P6 · C2.1 |
| `c2_1_beer` | 每日饮酒量：啤酒 | `number` | 是 | 否 | c2 neq "1" | [0..] 瓶/日 | 基线 P6 · C2.1 |
| `c2_2` | 饮酒 | `integer` | 是 | 否 | c2 neq "1" | [0..] 年 | 基线 P6 · C2.2 |
| `c2_3` | 是否已经戒酒 | `single_choice` | 是 | 否 | c2 neq "1" | 1:是 / 2:否 | 基线 P6 · C2.3 |
| `c2_3_1` | 戒酒 | `integer` | 是 | 否 | c2 neq "1" OR c2_3 neq "1" | [0..] 年 | 基线 P6 · C2.3.1 |
| `c3_1` | 平时的饮食偏向下列哪一种 | `single_choice` | 是 | 否 | — | 1:素食 / 2:肉食 / 3:普通饮食 | 基线 P6 · C3.1 |
| `c3_2` | 平时是否饮酒 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P6 · C3.2 |
| `c3_2_freq` | 平时饮酒频率 | `single_choice` | 是 | 否 | c3_2 neq "1" | 1:每天 / 2:每周多次 / 3:每周一次 / 4:很少 / 5:从不 | 基线 P6 · C3.2.1 |
| `c3_3` | 平时是否喝茶 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P6 · C3.3 |
| `c3_3_freq` | 平时喝茶频率 | `single_choice` | 是 | 否 | c3_3 neq "1" | 1:每天 / 2:每周多次 / 3:每周一次 / 4:很少 / 5:从不 | 基线 P6 · C3.3.1 |
| `c3_4` | 平时是否喝咖啡 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P7 · C3.4 |
| `c3_4_freq` | 平时喝咖啡频率 | `single_choice` | 是 | 否 | c3_4 neq "1" | 1:每天 / 2:每周多次 / 3:每周一次 / 4:很少 / 5:从不 | 基线 P7 · C3.4.1 |
| `c3_5` | 平时是否吃鱼 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P7 · C3.5 |
| `c3_5_freq` | 平时吃鱼频率 | `single_choice` | 是 | 否 | c3_5 neq "1" | 1:每天 / 2:每周多次 / 3:每周一次 / 4:很少 / 5:从不 | 基线 P7 · C3.5.1 |

### present_illness — 现病史（3 字段）

- **分类**：建档病史与诊断 ｜ **计分策略**：`none` ｜ **作答角色**：`clinician` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `chief_complaint` | 主诉 | `text` | 是 | 否 | — | — | 基线 P13 |
| `cognitive_manifestations` | 认知障碍的表现（请举例） | `text` | 是 | 否 | — | — | 基线 P13 · 1 |
| `bpsd` | 痴呆的精神行为症状（BPSD） | `text` | 是 | 否 | — | — | 基线 P13 · 2 |

### exam_diagnosis — 检查、诊断与随访（27 字段）

- **分类**：建档病史与诊断 ｜ **计分策略**：`none` ｜ **作答角色**：`clinician` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `g1` | 梅毒抗体是否阳性 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P13 · G1 |
| `g2` | 同型半胱氨酸是否异常 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P13 · G2 |
| `g3` | 是否有叶酸缺乏 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P13 · G3 |
| `g4` | 血清维生素 B12 降低 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P13 · G4 |
| `g5` | 甲状腺激素是否异常 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P13 · G5 |
| `g6` | 血红蛋白是否低下 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P13 · G6 |
| `i1` | 是否做了临床序列磁共振 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P33 · I1 |
| `i1_1` | 海马是否有萎缩 | `single_choice` | 是 | 否 | i1 neq "1" | 1:是 / 2:否 | 基线 P33 · I1.1 |
| `i1_1_2` | 海马萎缩程度 | `single_choice` | 是 | 否 | i1 neq "1" OR i1_1 neq "1" | 1:轻度 / 2:中度 / 3:重度 | 基线 P33 · I1.1.2 |
| `i1_1_3` | 海马萎缩是哪一侧严重 | `single_choice` | 是 | 否 | i1 neq "1" OR i1_1 neq "1" | 1:左 / 2:右 / 3:大致相同 | 基线 P33 · I1.1.3 |
| `i1_2_2` | 额颞叶是否有萎缩 | `single_choice` | 是 | 否 | i1 neq "1" | 1:是 / 2:否 | 基线 P33 · I1.2.2 |
| `i1_2_2_1` | 额颞叶萎缩是否为非对称性萎缩 | `single_choice` | 是 | 否 | i1 neq "1" OR i1_2_2 neq "1" | 1:是 / 2:否 | 基线 P33 · I1.2.2.1 |
| `i1_2_2_2` | 是否为阶梯性萎缩 | `single_choice` | 是 | 否 | i1 neq "1" OR i1_2_2 neq "1" | 1:是 / 2:否 | 基线 P33 · I1.2.2.2 |
| `i1_2_3` | 是否存在其他部位的萎缩 | `single_choice` | 是 | 否 | i1 neq "1" | 1:是 / 2:否 | 基线 P33 · I1.2.3 |
| `i1_2_3_location` | 请指出部位 | `text` | 是 | 否 | i1 neq "1" OR i1_2_3 neq "1" | — | 基线 P33 |
| `i2` | 是否行 Aβ-PET 检查 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P33 · I2 |
| `i2_result` | Aβ-PET 是否有异常 | `single_choice` | 是 | 否 | i2 neq "1" | 1:是 / 2:否 | 基线 P33 |
| `i3` | 是否行 tau-PET 检查 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P33 · I3 |
| `i3_result` | tau-PET 检查是否异常 | `single_choice` | 是 | 否 | i3 neq "1" | 1:是 / 2:否 | 基线 P33 |
| `i4` | 是否行脑脊液 Aβ 与 Tau 检查 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P33 · I4 |
| `i5` | 是否行 AD 相关的尿检查 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P33 · I5 |
| `i6` | 是否行 AD 的风险基因 APOE ε4 检查 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P33 · I6 |
| `i6_result` | APOE ε4 检查结果（照录两格数值） | `text` | 是 | 否 | i6 neq "1" | — | 基线 P33 |
| `plasma` | 是否做了血浆 AD 标记物检查 | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P33 · 17 |
| `plasma_result` | 血浆 AD 标记物检查结果（如已知） | `text` | 是 | 否 | plasma neq "1" | — | 基线 P33 |
| `j` | 诊断 | `single_choice` | 是 | 否 | — | 1:SCD / 2:aMCI / 3:AD / 4:NC / 5:svMCI …(共9项) | 基线 P33 · J |
| `k_date` | 预计随访时间 | `date` | 否 | 否 | — | — | 基线 P33 · K |

### scd_q9 — 主观认知下降自测表（SCD-Q9）（10 字段）

- **分类**：SCD 主观认知筛查 ｜ **计分策略**：`custom` ｜ **作答角色**：`patient` ｜ **双盲**：否 ｜ **患者屏**：是 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `q1` | 你认为自己有记忆问题吗？ | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P7 · 1 |
| `q2` | 你回忆 3-5 天前的对话有困难吗？ | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P7 · 2 |
| `q3` | 你觉得自己近两年有记忆问题吗？ | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P7 · 3 |
| `q4` | 下列问题经常发生吗：忘记对个人来说重要的日期（如生日等） | `single_choice` | 是 | 否 | — | 1:经常 / 2:偶尔 / 3:从未 | 基线 P7 · 4 |
| `q5` | 下列问题经常发生吗：忘记常用号码 | `single_choice` | 是 | 否 | — | 1:经常 / 2:偶尔 / 3:从未 | 基线 P7 · 5 |
| `q6` | 总的来说，你是否认为自己对要做的事或要说的话容易忘记？ | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P7 · 6 |
| `q7` | 下列问题经常发生吗：到了商店忘记要买什么 | `single_choice` | 是 | 否 | — | 1:经常 / 2:偶尔 / 3:从未 | 基线 P7 · 7 |
| `q8` | 你认为自己的记忆力比 5 年前要差吗？ | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P7 · 8 |
| `q9` | 你认为自己越来越记不住东西放哪儿了吗？ | `single_choice` | 是 | 否 | — | 1:是 / 2:否 | 基线 P7 · 9 |
| `total` | 总分（0–9 分） | `computed_readonly` | 否 | 是 | — | — | 基线 P7 |

### structured_interview — 主观认知下降结构性问卷（56 字段）

- **分类**：SCD 主观认知筛查 ｜ **计分策略**：`none` ｜ **作答角色**：`mixed` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：是

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `initial_memory` | 记忆力 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P8 |
| `initial_language` | 语言 / 找词困难 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P8 |
| `initial_planning` | 组织能力 / 计划能力 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P8 |
| `initial_attention` | 注意力 / 专心 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P8 |
| `initial_other` | 其他认知功能方面 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P8 |
| `patient_memory.decline` | 记忆力 / 你是否觉得你的记性变差了？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P8 · 1 |
| `patient_memory.worry` | 记忆力 / 如果是，你是否会担心？ | `single_choice` | 是 | 否 | patient_memory.decline neq "1" | 1:是 / 0:否 | 基线 P9 · A |
| `patient_memory.onset` | 记忆力 / 如果是，你觉得什么时候情况变差的？ | `single_choice` | 是 | 否 | patient_memory.decline neq "1" | 1:近 6 个月内 / 2:近 6 个月-2 年 / 3:2-5 年 / 4:超过 5 年 / 5:不清楚 | 基线 P9 · B |
| `patient_memory.peers` | 记忆力 / 如果是，你是否觉得你这方面表现的比同龄人差？ | `single_choice` | 是 | 否 | patient_memory.decline neq "1" | 1:是 / 0:否 | 基线 P9 · C |
| `patient_memory.consulted` | 记忆力 / 如果是，你是否因为这些问题去看过医生？或者你是否同你的医生谈过这个问题（在你来记忆门诊之前）？ | `single_choice` | 是 | 否 | patient_memory.decline neq "1" | 1:是 / 0:否 | 基线 P9 · D |
| `patient_memory.months` | 记忆力 / 如果是，你第一次跟你的医生谈这些问题是什么时候？（月前 / NA） | `integer` | 是 | 否 | patient_memory.decline neq "1" OR patient_memory.consulted neq "1" | [0..] 月前 | 基线 P9 · E |
| `patient_language.decline` | 语言与找词 / 你是否比以前更频繁得寻找合适的词？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P9 · 2 |
| `patient_language.worry` | 语言与找词 / 如果是，你是否会担心？ | `single_choice` | 是 | 否 | patient_language.decline neq "1" | 1:是 / 0:否 | 基线 P9 · A |
| `patient_language.onset` | 语言与找词 / 如果是，你觉得什么时候情况变差的？ | `single_choice` | 是 | 否 | patient_language.decline neq "1" | 1:近 6 个月内 / 2:近 6 个月-2 年 / 3:2-5 年 / 4:超过 5 年 / 5:不清楚 | 基线 P9 · B |
| `patient_language.peers` | 语言与找词 / 如果是，你是否觉得你这方面表现的比同龄人差？ | `single_choice` | 是 | 否 | patient_language.decline neq "1" | 1:是 / 0:否 | 基线 P9 · C |
| `patient_language.consulted` | 语言与找词 / 如果是，你是否因为这些问题去看过医生？或者你是否同你的医生谈过这个问题（在你来记忆门诊之前）？ | `single_choice` | 是 | 否 | patient_language.decline neq "1" | 1:是 / 0:否 | 基线 P9 · D |
| `patient_language.months` | 语言与找词 / 如果是，你第一次跟你的医生谈这些问题是什么时候？（月前 / NA） | `integer` | 是 | 否 | patient_language.decline neq "1" OR patient_language.consulted neq "1" | [0..] 月前 | 基线 P9 · E |
| `patient_planning.decline` | 组织与计划 / 你是否感觉在做计划或有序地安排事情时越来越困难？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P9 · 3 |
| `patient_planning.worry` | 组织与计划 / 如果是，你是否会担心？ | `single_choice` | 是 | 否 | patient_planning.decline neq "1" | 1:是 / 0:否 | 基线 P9 · A |
| `patient_planning.onset` | 组织与计划 / 如果是，你觉得什么时候情况变差的？ | `single_choice` | 是 | 否 | patient_planning.decline neq "1" | 1:近 6 个月内 / 2:近 6 个月-2 年 / 3:2-5 年 / 4:超过 5 年 / 5:不清楚 | 基线 P9 · B |
| `patient_planning.peers` | 组织与计划 / 如果是，你是否觉得你这方面表现的比同龄人差？ | `single_choice` | 是 | 否 | patient_planning.decline neq "1" | 1:是 / 0:否 | 基线 P9 · C |
| `patient_planning.consulted` | 组织与计划 / 如果是，你是否因为这些问题去看过医生？或者你是否同你的医生谈过这个问题（在你来记忆门诊之前）？ | `single_choice` | 是 | 否 | patient_planning.decline neq "1" | 1:是 / 0:否 | 基线 P9 · D |
| `patient_planning.months` | 组织与计划 / 如果是，你第一次跟你的医生谈这些问题是什么时候？（月前 / NA） | `integer` | 是 | 否 | patient_planning.decline neq "1" OR patient_planning.consulted neq "1" | [0..] 月前 | 基线 P9 · E |
| `patient_attention.decline` | 注意力 / 如果你不专心做一件事情是否比以前更容易犯错？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P9 · 4 |
| `patient_attention.worry` | 注意力 / 如果是，你是否会担心？ | `single_choice` | 是 | 否 | patient_attention.decline neq "1" | 1:是 / 0:否 | 基线 P9 · A |
| `patient_attention.onset` | 注意力 / 如果是，你觉得什么时候情况变差的？ | `single_choice` | 是 | 否 | patient_attention.decline neq "1" | 1:近 6 个月内 / 2:近 6 个月-2 年 / 3:2-5 年 / 4:超过 5 年 / 5:不清楚 | 基线 P9 · B |
| `patient_attention.peers` | 注意力 / 如果是，你是否觉得你这方面表现的比同龄人差？ | `single_choice` | 是 | 否 | patient_attention.decline neq "1" | 1:是 / 0:否 | 基线 P9 · C |
| `patient_attention.consulted` | 注意力 / 如果是，你是否因为这些问题去看过医生？或者你是否同你的医生谈过这个问题（在你来记忆门诊之前）？ | `single_choice` | 是 | 否 | patient_attention.decline neq "1" | 1:是 / 0:否 | 基线 P9 · D |
| `patient_attention.months` | 注意力 / 如果是，你第一次跟你的医生谈这些问题是什么时候？（月前 / NA） | `integer` | 是 | 否 | patient_attention.decline neq "1" OR patient_attention.consulted neq "1" | [0..] 月前 | 基线 P9 · E |
| `patient_other.decline` | 其他认知功能 / 你是否意识到其他认知方面的问题？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P9 · 5 |
| `patient_other.description` | 其他认知功能 / 它们是什么？ | `text` | 是 | 否 | patient_other.decline neq "1" | — | 基线 P9 · 5 |
| `patient_other.worry` | 其他认知功能 / 如果是，你是否会担心？ | `single_choice` | 是 | 否 | patient_other.decline neq "1" | 1:是 / 0:否 | 基线 P9 · A |
| `patient_other.onset` | 其他认知功能 / 如果是，你觉得什么时候情况变差的？ | `single_choice` | 是 | 否 | patient_other.decline neq "1" | 1:近 6 个月内 / 2:近 6 个月-2 年 / 3:2-5 年 / 4:超过 5 年 / 5:不清楚 | 基线 P9 · B |
| `patient_other.peers` | 其他认知功能 / 如果是，你是否觉得你这方面表现的比同龄人差？ | `single_choice` | 是 | 否 | patient_other.decline neq "1" | 1:是 / 0:否 | 基线 P9 · C |
| `patient_other.consulted` | 其他认知功能 / 如果是，你是否因为这些问题去看过医生？或者你是否同你的医生谈过这个问题（在你来记忆门诊之前）？ | `single_choice` | 是 | 否 | patient_other.decline neq "1" | 1:是 / 0:否 | 基线 P9 · D |
| `patient_other.months` | 其他认知功能 / 如果是，你第一次跟你的医生谈这些问题是什么时候？（月前 / NA） | `integer` | 是 | 否 | patient_other.decline neq "1" OR patient_other.consulted neq "1" | [0..] 月前 | 基线 P9 · E |
| `informant_status` | 知情者状态 | `single_choice` | 否 | 否 | — | no_informant:无知情者 / informant_refused:受访者不希望知情者提供信息 | 基线 P9 |
| `informant_relation` | 提供信息的知情者身份 | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] | spouse:配偶 / child:孩子 / sibling:兄弟姐妹 / friend:朋友 / other:其他 | 基线 P9 |
| `informant_relation_other` | 其他知情者身份 | `text` | 是 | 否 | informant_status in ["no_informant","informant_refused"] OR informant_relation neq "other" | — | 基线 P9 |
| `informant_memory.decline` | 记忆力 / 你是否觉得受访者的记性变差了？ | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] | 1:是 / 0:否 | 基线 P10 · 1 |
| `informant_memory.onset` | 记忆力 / 减退是从什么时候开始的？ | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] OR informant_memory.decline neq "1" | 1:近 6 个月内 / 2:6 个月-2 年前 / 3:2-5 年内 / 4:5 年前 / 5:不清楚 | 基线 P10 · A |
| `informant_language.decline` | 语言与找词 / 受访者是否比以前要找词困难？ | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] | 1:是 / 0:否 | 基线 P10 · 2 |
| `informant_language.onset` | 语言与找词 / 减退是从什么时候开始的？ | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] OR informant_language.decline neq "1" | 1:近 6 个月内 / 2:6 个月-2 年前 / 3:2-5 年内 / 4:5 年前 / 5:不清楚 | 基线 P10 · A |
| `informant_planning.decline` | 组织与计划 / 受访者是否越来越难做计划、有序安排事情？ | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] | 1:是 / 0:否 | 基线 P10 · 3 |
| `informant_planning.onset` | 组织与计划 / 减退是从什么时候开始的？ | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] OR informant_planning.decline neq "1" | 1:近 6 个月内 / 2:6 个月-2 年前 / 3:2-5 年内 / 4:5 年前 / 5:不清楚 | 基线 P10 · A |
| `informant_attention.decline` | 注意力 / 如果受访者不专心做一件事情时是否比以前更容易犯错？ | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] | 1:是 / 0:否 | 基线 P10 · 4 |
| `informant_attention.onset` | 注意力 / 减退是从什么时候开始的？ | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] OR informant_attention.decline neq "1" | 1:近 6 个月内 / 2:6 个月-2 年前 / 3:2-5 年内 / 4:5 年前 / 5:不清楚 | 基线 P10 · A |
| `informant_other.decline` | 其他认知功能 / 受访者在其他认知方面是否变差？ | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] | 1:是 / 0:否 | 基线 P10 · 5 |
| `informant_other.description` | 其他认知功能 / 是哪些方面？ | `text` | 是 | 否 | informant_status in ["no_informant","informant_refused"] OR informant_other.decline neq "1" | — | 基线 P10 · 5 |
| `informant_other.onset` | 其他认知功能 / 减退是从什么时候开始的？ | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] OR informant_other.decline neq "1" | 1:近 6 个月内 / 2:6 个月-2 年前 / 3:2-5 年内 / 4:5 年前 / 5:不清楚 | 基线 P10 · A |
| `informant_behavior.decline` | 行为与性格 / 受访者行为或性格是否有变化？ | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] | 1:是 / 0:否 | 基线 P10 · 6 |
| `informant_behavior.onset` | 行为与性格 / 减退是从什么时候开始的？ | `single_choice` | 是 | 否 | informant_status in ["no_informant","informant_refused"] OR informant_behavior.decline neq "1" | 1:近 6 个月内 / 2:6 个月-2 年前 / 3:2-5 年内 / 4:5 年前 / 5:不清楚 | 基线 P10 · A |
| `additional_cause` | 是否存在其他已知导致认知障碍的病因？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P10 · 1 |
| `additional_fluctuation` | 认知表现是否存在明显波动？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P10 · 2 |
| `additional_onset` | 认知主诉的出现形式 | `single_choice` | 是 | 否 | — | sudden:突然的 / unknown:不知道 / chronic:慢性的 | 基线 P10 · 3 |
| `additional_progress` | 认知损害的进展特点 | `single_choice` | 是 | 否 | — | rapid:迅速 / unknown:不知道 / slow:缓慢 / stepwise:阶梯式 | 基线 P10 · 4 |

### mmse — 简明精神状态检查（MMSE）（31 字段）

- **分类**：核心认知筛查与分期 ｜ **计分策略**：`mmse_serial7` ｜ **作答角色**：`clinician` ｜ **双盲**：否 ｜ **患者屏**：是 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `score_01` | 哪一年？ | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.1 |
| `score_02` | 什么季节？ | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.2 |
| `score_03` | 几月份？ | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.3 |
| `score_04` | 几号？ | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.4 |
| `score_05` | 星期几？ | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.5 |
| `score_06` | 什么城市？ | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.6 |
| `score_07` | 城区？ | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.7 |
| `score_08` | 街道？ | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.8 |
| `score_09` | 第几层楼？ | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.9 |
| `score_10` | 什么地方？ | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.10 |
| `score_11` | 学习（第一遍） · 皮球 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.11 |
| `score_12` | 学习（第一遍） · 国旗 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.12 |
| `score_13` | 学习（第一遍） · 树木 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.13 |
| `score_14` | 连续减 7 · 第 1 次得分 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P14 · 2.14 |
| `score_15` | 连续减 7 · 第 2 次得分 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.15 |
| `score_16` | 连续减 7 · 第 3 次得分 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.16 |
| `score_17` | 连续减 7 · 第 4 次得分 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.17 |
| `score_18` | 连续减 7 · 第 5 次得分 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.18 |
| `score_19` | 延迟回忆 · 皮球 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.19 |
| `score_20` | 延迟回忆 · 国旗 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.20 |
| `score_21` | 延迟回忆 · 树木 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.21 |
| `score_22` | （检查者出示手表）这叫什么？ | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.22 |
| `score_23` | （检查者出示铅笔）这叫什么？ | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.23 |
| `score_24` | 我说一句话，我说完以后您重复一遍，好吗？“大家齐心协力拉紧绳” | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.24 |
| `score_25` | 请您念一念这句话，并按这句话的意思去做。 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.25 |
| `score_26` | 右手拿纸 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.26 |
| `score_27` | 双手对折 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.27 |
| `score_28` | 放到左腿上 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.28 |
| `score_29` | （指着纸上空白处）请您写一个完整的句子，要表达一定意义 | `single_choice` | 是 | 否 | — | 1:1 · 正确 / 0:0 · 错误 | 基线 P15 · 2.29 |
| `score_30` | （出示临摹图）请您照着这个样子把它画下来 | `drawing_canvas` | 是 | 否 | — | 1:正确 / 0:错误 | 基线 P15 · 2.30 |
| `total` | 总分 | `computed_readonly` | 否 | 是 | — | — | 基线 P14 · H2 |

### mocab — 蒙特利尔认知评估量表基础量表中文版（MoCA-B）（33 字段）

- **分类**：核心认知筛查与分期 ｜ **计分策略**：`mocab_huashan` ｜ **作答角色**：`clinician` ｜ **双盲**：否 ｜ **患者屏**：是 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `timing.started_at` | 施测时间 / 开始时间 | `time` | 否 | 否 | — | — | 基线 P30 |
| `timing.ended_at` | 施测时间 / 结束时间 | `time` | 否 | 否 | — | — | 基线 P30 |
| `timing.elapsed` | 施测时间 / 总用时 | `integer` | 否 | 否 | — | 单位:秒 | 基线 P30 |
| `executive_score` | 连线 | `drawing_canvas` | 是 | 否 | — | 1:完全按序 / 0:未完全按序 | 基线 P30 |
| `immediate[immediate_1].words` | 即刻回忆（不计分） / 第一次 / 正确词 | `multi_choice` | 是 | 否 | — | 1:桃花 / 2:萝卜 / 3:沙发 / 4:蓝色 / 5:筷子 | 基线 P30 |
| `immediate[immediate_2].words` | 即刻回忆（不计分） / 第二次 / 正确词 | `multi_choice` | 是 | 否 | — | 1:桃花 / 2:萝卜 / 3:沙发 / 4:蓝色 / 5:筷子 | 基线 P30 |
| `fruits[fruit_1].words` | 水果名称 / 1–15 秒 / 原答 | `timed_list` | 否 | 否 | — | — | 基线 P30 |
| `fruits[fruit_2].words` | 水果名称 / 16–30 秒 / 原答 | `timed_list` | 否 | 否 | — | — | 基线 P30 |
| `fruits[fruit_3].words` | 水果名称 / 31–45 秒 / 原答 | `timed_list` | 否 | 否 | — | — | 基线 P30 |
| `fruits[fruit_4].words` | 水果名称 / 46–60 秒 / 原答 | `timed_list` | 否 | 否 | — | — | 基线 P30 |
| `fruit_count` | 有效水果数 | `integer` | 是 | 否 | — | [0..] | 基线 P30 |
| `fluency_score` | 流畅性得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P30 |
| `orientation_correct` | 定向答对的项目 | `multi_choice` | 是 | 否 | — | time:时间（±2 小时） / weekday:星期几 / month:月份 / year:年份 / place:地点 …(共6项) | 基线 P30 |
| `orientation_score` | 定向得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P30 |
| `payment_correct` | 正确付款方式编号 | `multi_choice` | 是 | 否 | — | 1:① / 2:② / 3:③ / 4:④ | 基线 P30 |
| `payment_errors` | 错误付款方式（如有） | `text` | 否 | 否 | — | — | 基线 P30 |
| `calculation_score` | 计算得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P30 |
| `abstraction_correct` | 抽象答对的组别 | `multi_choice` | 是 | 否 | — | transport:火车和轮船 / instruments:锣鼓和笛子 / direction:北方和南方 | 基线 P30 |
| `abstraction_score` | 抽象得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P30 |
| `recall.free` | 延迟回忆 / 自由回忆 | `multi_choice` | 是 | 否 | — | 1:桃花 / 2:萝卜 / 3:沙发 / 4:蓝色 / 5:筷子 | 基线 P30 |
| `recall.category` | 延迟回忆 / 分类提示 | `multi_choice` | 否 | 否 | — | 1:桃花 / 2:萝卜 / 3:沙发 / 4:蓝色 / 5:筷子 | 基线 P30 |
| `recall.multiple` | 延迟回忆 / 多选提示 | `multi_choice` | 否 | 否 | — | 1:桃花 / 2:萝卜 / 3:沙发 / 4:蓝色 / 5:筷子 | 基线 P30 |
| `delayed_score` | 延迟回忆得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P30 |
| `visual_objects` | 正确识别的物品 | `multi_choice` | 是 | 否 | — | 1:剪刀 / 2:T恤 / 3:香蕉 / 4:台灯 / 5:蜡烛 …(共10项) | 基线 P30 |
| `visual_count` | 正确识别数 | `computed_readonly` | 否 | 是 | — | — | 基线 P30 |
| `visual_score` | 视知觉得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P30 |
| `naming_correct` | 命名正确的动物 | `multi_choice` | 是 | 否 | — | zebra:斑马 / peacock:孔雀 / tiger:老虎 / butterfly:蝴蝶 | 基线 P30 |
| `naming_score` | 命名得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P30 |
| `attention_white_errors` | 白底错误数 | `integer` | 是 | 否 | — | [0..] | 基线 P30 |
| `attention_white_score` | 白底注意得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P30 |
| `attention_black_errors` | 黑底错误数 | `integer` | 是 | 否 | — | [0..] | 基线 P30 |
| `attention_black_score` | 黑底注意得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P30 |
| `total_score` | MoCA-B 总分（满分 30 分） | `computed_readonly` | 否 | 是 | — | — | 基线 P30 |

### cdr — 临床痴呆评定量表（CDR）（124 字段）

- **分类**：核心认知筛查与分期 ｜ **计分策略**：`cdr_global` ｜ **作答角色**：`mixed` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：是

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `im_1` | 他／她有记忆或思维的问题吗？ | `single_choice` | 否 | 否 | — | 1:否 / 2:是 | CDR P1 · 1 |
| `im_1a` | 假如是，这个问题是经常的吗（而不是偶尔出现）？ | `single_choice` | 否 | 否 | im_1 neq "2" | 1:否 / 2:是 | CDR P1 · 1a |
| `im_2` | 他／她能回忆起最近发生的事情吗？ | `single_choice` | 否 | 否 | — | 1:通常 / 2:有时 / 3:很少 | CDR P1 · 2 |
| `im_3` | 他／她能记住短的购物清单吗？ | `single_choice` | 否 | 否 | — | 1:通常 / 2:有时 / 3:很少 | CDR P1 · 3 |
| `im_4` | 在过去的一年中他／她记忆力有减退吗？ | `single_choice` | 否 | 否 | — | 1:否 / 2:是 | CDR P1 · 4 |
| `im_5` | 他／她的记忆状况是否几年前就严重到妨碍他／她的日常活动能力（或退休前的活动）了？（别人的看法） | `single_choice` | 否 | 否 | — | 1:否 / 2:是 | CDR P1 · 5 |
| `im_6` | 他／她会完全忘记几周内的大事吗（如来访、出行、聚会、婚礼等）？ | `single_choice` | 否 | 否 | — | 1:很少 / 2:有时 / 3:通常 | CDR P1 · 6 |
| `im_7` | 他／她经常忘记重要事情的确切细节吗？ | `single_choice` | 否 | 否 | — | 1:很少 / 2:有时 / 3:通常 | CDR P1 · 7 |
| `im_8` | 他／她经常完全忘记很早以前的重要事情吗（如生日、结婚日期、就业单位）？ | `single_choice` | 否 | 否 | — | 1:很少 / 2:有时 / 3:通常 | CDR P1 · 8 |
| `im_9_week` | 知情者陈述 · 一周以内的事件 | `text` | 否 | 否 | — | — | CDR P1 · 9 |
| `im_9_month` | 知情者陈述 · 一月以内的事件 | `text` | 否 | 否 | — | — | CDR P1 · 9 |
| `im_birth_date` | 他／她是什么时候出生的？ | `text` | 否 | 否 | — | — | CDR P1 · 10 |
| `im_birth_place` | 他／她在什么地方出生的？ | `text` | 否 | 否 | — | — | CDR P1 · 11 |
| `im_school_name` | 他／她最后就读的学校 · 名称 | `text` | 否 | 否 | — | — | CDR P1 · 12 |
| `im_school_place` | 他／她最后就读的学校 · 地点 | `text` | 否 | 否 | — | — | CDR P1 · 12 |
| `im_school_grade` | 他／她最后就读的学校 · 年级 | `text` | 否 | 否 | — | — | CDR P2 · 12 |
| `im_13` | 他／她主要的工作是什么？假如没有，配偶的主要工作是什么？ | `text` | 否 | 否 | — | — | CDR P2 · 13 |
| `im_14` | 他／她最后的主要工作是什么？假如没有，配偶最后的主要工作是什么？ | `text` | 否 | 否 | — | — | CDR P2 · 14 |
| `im_15` | 他／她（或配偶）何时退休的？为什么？ | `text` | 否 | 否 | — | — | CDR P2 · 15 |
| `io_1` | 他／她是否经常准确知道当月的日期？ | `single_choice` | 否 | 否 | — | 1:通常 / 2:有时 / 3:很少 | CDR P2 · 1 |
| `io_2` | 他／她是否经常准确知道月份？ | `single_choice` | 否 | 否 | — | 1:通常 / 2:有时 / 3:很少 | CDR P2 · 2 |
| `io_3` | 他／她是否经常准确知道年份？ | `single_choice` | 否 | 否 | — | 1:通常 / 2:有时 / 3:很少 | CDR P2 · 3 |
| `io_4` | 他／她是否经常准确知道星期几？ | `single_choice` | 否 | 否 | — | 1:通常 / 2:有时 / 3:很少 | CDR P2 · 4 |
| `io_5` | 他／她判断时间关系有困难吗（如发生在过去互相关联的事情）？ | `single_choice` | 否 | 否 | — | 1:很少 / 2:有时 / 3:通常 | CDR P2 · 5 |
| `io_6` | 在熟悉的街区，他／她是否能找到自己想去的地方？ | `single_choice` | 否 | 否 | — | 1:通常 / 2:有时 / 3:很少 | CDR P2 · 6 |
| `io_7` | 在居住区以外的地方，他／她是否能从一个地方到另一个地方？ | `single_choice` | 否 | 否 | — | 1:通常 / 2:有时 / 3:很少 | CDR P2 · 7 |
| `io_8` | 在室内，他／她是否能找到自己想去的地方？ | `single_choice` | 否 | 否 | — | 1:通常 / 2:有时 / 3:很少 | CDR P2 · 8 |
| `ij_1` | 总的来说，他／她现在解决问题的能力如何？ | `single_choice` | 否 | 否 | — | 1:和以前一样好 / 2:不如以前好 / 3:一般 / 4:差 / 5:根本没有能力 | CDR P2 · 1 |
| `ij_2` | 他／她处理少量钱财（如换零钱、找零钱）的能力如何？ | `single_choice` | 否 | 否 | — | 1:没有丧失 / 2:有些丧失 / 3:严重丧失 | CDR P2 · 2 |
| `ij_3` | 他／她处理复杂财务或生意交易（如收支平衡、付费）的能力如何？ | `single_choice` | 否 | 否 | — | 1:没有丧失 / 2:有些丧失 / 3:严重丧失 | CDR P2 · 3 |
| `ij_4` | 他／她是否能处理家庭中发生的紧急情况（如水管渗漏、着火）？ | `single_choice` | 否 | 否 | — | 1:和以前一样好 / 2:因为思维障碍不如以前好 / 3:严重丧失 / 9:由于其它原因不如以前好 | CDR P2 · 4 |
| `ij_4_reason` | 其它原因，请具体说明 | `text` | 否 | 否 | ij_4 neq "9" | — | CDR P2 · 4 |
| `ij_5` | 他／她能理解所处境况或别人对某一问题的解释吗？ | `single_choice` | 否 | 否 | — | 1:通常 / 2:有时 / 3:很少 | CDR P2 · 5 |
| `ij_6` | 在社交场合或与他人交往时，他／她的行为适当吗？ | `single_choice` | 否 | 否 | — | 1:通常 / 2:有时 / 3:很少 | CDR P2 · 6 |
| `ic_1` | 他／她仍在工作吗？ | `single_choice` | 否 | 否 | — | 1:是 / 2:否 | CDR P3 · 1 |
| `ic_2` | 记忆或思维障碍是他／她决定退休的原因吗？ | `single_choice` | 否 | 否 | ic_1 neq "2" | 1:否 / 2:是 | CDR P3 · 2 |
| `ic_3` | 因为记忆或思维障碍，他／她在工作中有明显的困难吗？ | `single_choice` | 否 | 否 | ic_1 neq "1" | 1:无或很少 / 2:有时 / 3:通常 | CDR P3 · 3 |
| `ic_4` | 他／她过去骑自行车吗？ | `single_choice` | 否 | 否 | — | 1:是 / 2:否 | CDR P3 · 4 |
| `ic_5` | 他／她现在骑自行车吗？ | `single_choice` | 否 | 否 | ic_4 neq "1" | 1:是 / 2:否 | CDR P3 · 5 |
| `ic_6` | 如果现在不骑，是否是因为记忆力或思维问题？ | `single_choice` | 否 | 否 | ic_4 neq "1" OR ic_5 neq "2" | 1:否 / 2:是 | CDR P3 · 6 |
| `ic_7` | 假如他／她仍坚持骑自行车，是否会因为思维能力不佳而出现问题或危险？ | `single_choice` | 否 | 否 | ic_4 neq "1" OR ic_5 neq "1" | 1:否 / 2:是 | CDR P3 · 7 |
| `ic_8` | 他／她能独立购买需要的东西吗？ | `single_choice` | 否 | 否 | — | 1:总是 / 2:有时（购买有限数量的物品，重复购买或忘记所需要的物品） / 3:很少或从来不（每次购物均需别人陪同） | CDR P3 · 8 |
| `ic_9` | 他／她在家庭以外能独立地进行活动吗？ | `single_choice` | 否 | 否 | — | 1:总是（有意义地参加活动，如发表意见、选举） / 2:有时（有限地或进行常规的活动，比如看上去能开会、能去理发） / 3:很少或从来不（没有帮助一般不能进行活动） | CDR P3 · 9 |
| `ic_10` | 他／她是否经常被带去参加家庭以外的社会活动？ | `single_choice` | 否 | 否 | — | 1:是 / 2:否 | CDR P3 · 10 |
| `ic_10_reason` | 假如否，为什么？ | `text` | 否 | 否 | ic_10 neq "2" | — | CDR P3 · 10 |
| `ic_11` | 不经意的观察会觉得他／她的行为异常吗？ | `single_choice` | 否 | 否 | — | 1:否 / 2:是 | CDR P3 · 11 |
| `ic_12` | 他／她能很好地参加社交活动吗？ | `single_choice` | 否 | 否 | — | 1:否 / 2:是 | CDR P3 · 12 |
| `ih_1a` | 他／她做家务的能力出现了什么变化？ | `text` | 否 | 否 | — | — | CDR P3 · 1a |
| `ih_1b` | 他／她还能把哪些事情做好？ | `text` | 否 | 否 | — | — | CDR P3 · 1b |
| `ih_2a` | 他／她从事业余爱好的能力有什么改变？ | `text` | 否 | 否 | — | — | CDR P3 · 2a |
| `ih_2b` | 他／她还能把哪些爱好的事情做好？ | `text` | 否 | 否 | — | — | CDR P3 · 2b |
| `ih_3` | 有哪些家务和爱好他／她再也无法做好了？ | `text` | 否 | 否 | — | — | CDR P4 · 3 |
| `ih_4` | 患者做家务的能力 | `single_choice` | 否 | 否 | — | 1:没有丧失（0） / 2:部分丧失（0.5） / 3:严重丧失（1） | CDR P4 · 4 |
| `ih_4_description` | 请描述患者做家务的能力 | `text` | 否 | 否 | — | — | CDR P4 · 4 |
| `care_dressing` | 穿衣 | `single_choice` | 否 | 否 | — | 0:独立完成 / 1:有时系错扣子等 / 2:顺序错误，常忘记某一件 / 3:不能穿衣 | CDR P4 |
| `care_grooming` | 清洁与修饰 | `single_choice` | 否 | 否 | — | 0:无需帮助 / 1:需要敦促 / 2:有时需要帮助 / 3:总是或几乎总是需要帮助 | CDR P4 |
| `care_eating` | 吃饭 | `single_choice` | 否 | 否 | — | 0:干净，餐具适当 / 1:零乱，只用汤勺 / 2:只能吃简单的固体食物 / 3:完全依赖他人喂食 | CDR P4 |
| `care_continence` | 括约肌控制 | `single_choice` | 否 | 否 | — | 0:控制正常 / 1:有时尿床 / 2:经常尿床 / 3:大小便失禁 | CDR P4 |
| `ic_sufficient` | 以上是否能够得到足够的信息来评定受试者的社会活动缺损程度？ | `single_choice` | 否 | 否 | — | 1:是 / 2:否 | CDR P3 |
| `ic_notes` | 功能水平澄清注释 | `text` | 否 | 否 | — | — | CDR P3 |
| `ih_5` | 家务能力判断 | `single_choice` | 否 | 否 | — | 1:在日常活动中功能正常 / 2:能进行日常活动，但达不到既往水平 / 3:能独立完成某些活动（操作家庭用具，如吸尘器，做简单的饭） / 4:仅能从事有限的活动（在一些指导下，洗盘子尚干净、能摆碗筷） / 5:缺乏有意义的功能（只有简单的活动，如在严密的指导下可铺床） | CDR P4 · 5 |
| `ih_sufficient` | 以上是否能够得到足够的信息来评定受试者的家务与爱好损害的程度？ | `single_choice` | 否 | 否 | — | 1:是 / 2:否 | CDR P4 |
| `pm_2_week` | 受试者陈述 · 一周以内的事件 | `text` | 否 | 否 | — | — | CDR P5 · 2 |
| `pm_2_week_judgment` | 一周以内的事件的人工判定 | `single_choice` | 否 | 否 | — | 0:大部分正确 / 0.5:部分正确 / 1:大部分不正确 | CDR P5 · 2 |
| `pm_2_month` | 受试者陈述 · 一月以内的事件 | `text` | 否 | 否 | — | — | CDR P5 · 2 |
| `pm_2_month_judgment` | 一月以内的事件的人工判定 | `single_choice` | 否 | 否 | — | 0:大部分正确 / 0.5:部分正确 / 1:大部分不正确 | CDR P5 · 2 |
| `po_1_judgment` | 定向 · 今天是几号？ · 判定 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 1 |
| `po_2_judgment` | 定向 · 今天是星期几？ · 判定 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 2 |
| `po_3_judgment` | 定向 · 现在是几月份？ · 判定 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `po_4_judgment` | 定向 · 今年是哪一年？ · 判定 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P6 · 4 |
| `po_5_judgment` | 定向 · 这个地方的名称是什么？ · 判定 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P6 · 5 |
| `po_6_judgment` | 定向 · 我们住在哪个城市或城镇？ · 判定 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P6 · 6 |
| `po_7_judgment` | 定向 · 现在几点了？ · 判定 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P6 · 7 |
| `po_8_judgment` | 定向 · 受试者知道陪他／她来的人是谁吗？ · 判定 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P6 · 8 |
| `pj_1` | 判断与解决问题 · 萝卜和菜花有什么相似之处？ · 判定 | `single_choice` | 否 | 否 | — | 0:蔬菜 / 1:吃的东西、生长的东西、能做饭的东西等 / 2:回答不切题；不一样；买来的 | CDR P6 · 1 |
| `pj_2` | 判断与解决问题 · 书桌和书架有什么相似之处？ · 判定 | `single_choice` | 否 | 否 | — | 0:家具，办公家具，都是放书用的 / 1:木头的，有腿 / 2:回答不切题；不一样 | CDR P6 · 2 |
| `pj_3` | 判断与解决问题 · 谎言和错误有什么不同之处？ · 判定 | `single_choice` | 否 | 否 | — | 0:一个故意，一个无意 / 1:一个不好，一个好；或只解释一个 / 2:其他答案，差不多 | CDR P6 · 3 |
| `pj_4` | 判断与解决问题 · 河流和运河有什么不同之处？ · 判定 | `single_choice` | 否 | 否 | — | 0:一个天然，一个人工 / 2:其它答案 | CDR P6 · 4 |
| `pj_5` | 判断与解决问题 · 1 元等于多少个 5 分？ · 判定 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P6 · 5 |
| `pj_6` | 判断与解决问题 · 六元七角五分等于多少个二角五分？ · 判定 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P6 · 6 |
| `pj_7` | 判断与解决问题 · 从 20 减去 3，再从每一个得数连续减 3，一直减下去。 · 判定 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P6 · 7 |
| `pj_8` | 判断与解决问题 · 当你到达一个陌生的城市，你如何找到你想到达的一个单位？ · 判定 | `single_choice` | 否 | 否 | — | 0:问路边的行人或警察，查地图，打 114 查询 / 1:其他不佳的答案 / 2:没有明确的反应 | CDR P6 · 8 |
| `pj_9` | 受试者对自身生活能力减退、处境及来检查原因的理解程度 | `single_choice` | 否 | 否 | — | 1:自知力好 / 2:有部分自知力 / 3:无自知力 | CDR P6 · 9 |
| `pm_1` | 你在记忆或思维方面有问题吗？ | `single_choice` | 否 | 否 | — | 1:否 / 2:是 | CDR P4 · 1 |
| `pm_learning1[name].correct` | 姓名和地址 · 第 1 遍 / 张丹 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `pm_learning1[city].correct` | 姓名和地址 · 第 1 遍 / 北京市 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `pm_learning1[street].correct` | 姓名和地址 · 第 1 遍 / 王府井街 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `pm_learning1[house].correct` | 姓名和地址 · 第 1 遍 / 42 号 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `pm_learning2[name].correct` | 姓名和地址 · 第 2 遍 / 张丹 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `pm_learning2[city].correct` | 姓名和地址 · 第 2 遍 / 北京市 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `pm_learning2[street].correct` | 姓名和地址 · 第 2 遍 / 王府井街 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `pm_learning2[house].correct` | 姓名和地址 · 第 2 遍 / 42 号 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `pm_learning3[name].correct` | 姓名和地址 · 第 3 遍 / 张丹 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `pm_learning3[city].correct` | 姓名和地址 · 第 3 遍 / 北京市 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `pm_learning3[street].correct` | 姓名和地址 · 第 3 遍 / 王府井街 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `pm_learning3[house].correct` | 姓名和地址 · 第 3 遍 / 42 号 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 3 |
| `patient_birth_date` | 你是什么时候出生的？ | `text` | 否 | 否 | — | — | CDR P5 · 4 |
| `patient_birth_place` | 你在什么地方出生的？ | `text` | 否 | 否 | — | — | CDR P5 · 5 |
| `pm_school_name` | 你最后就读的学校 · 名称 | `text` | 否 | 否 | — | — | CDR P5 · 6 |
| `pm_school_place` | 你最后就读的学校 · 地点 | `text` | 否 | 否 | — | — | CDR P5 · 6 |
| `pm_school_grade` | 你最后就读的学校 · 年级 | `text` | 否 | 否 | — | — | CDR P5 · 6 |
| `pm_7` | 你主要的工作是什么？假如没有工作，配偶的主要工作是什么？ | `text` | 否 | 否 | — | — | CDR P5 · 7 |
| `pm_8` | 你最后的主要工作是什么？假如没有工作，配偶最后的主要工作是什么？ | `text` | 否 | 否 | — | — | CDR P5 · 8 |
| `pm_9` | 你（或配偶）何时退休的？为什么？ | `text` | 否 | 否 | — | — | CDR P5 · 9 |
| `pm_recall[name].correct` | 姓名和地址 · 后续回忆 / 张丹 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 10 |
| `pm_recall[city].correct` | 姓名和地址 · 后续回忆 / 北京市 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 10 |
| `pm_recall[street].correct` | 姓名和地址 · 后续回忆 / 王府井街 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 10 |
| `pm_recall[house].correct` | 姓名和地址 · 后续回忆 / 42 号 / 是否正确复述 | `single_choice` | 否 | 否 | — | 1:正确 / 2:不正确 | CDR P5 · 10 |
| `po_1_answer` | 今天是几号？ | `text` | 否 | 否 | — | — | CDR P5 · 1 |
| `po_2_answer` | 今天是星期几？ | `text` | 否 | 否 | — | — | CDR P5 · 2 |
| `po_3_answer` | 现在是几月份？ | `text` | 否 | 否 | — | — | CDR P5 · 3 |
| `po_4_answer` | 今年是哪一年？ | `text` | 否 | 否 | — | — | CDR P6 · 4 |
| `po_5_answer` | 这个地方的名称是什么？ | `text` | 否 | 否 | — | — | CDR P6 · 5 |
| `po_6_answer` | 我们住在哪个城市或城镇？ | `text` | 否 | 否 | — | — | CDR P6 · 6 |
| `po_7_answer` | 现在几点了？ | `text` | 否 | 否 | — | — | CDR P6 · 7 |
| `po_8_answer` | 受试者知道陪他／她来的人是谁吗？ | `text` | 否 | 否 | — | — | CDR P6 · 8 |
| `memory_level` | 记忆力 | `single_choice` | 是 | 否 | — | 0:0 · 无记忆缺损或只有轻微的、偶尔的健忘 / 0.5:0.5 · 经常性的轻微健忘 / 1:1 · 中度记忆缺损 / 2:2 · 严重记忆缺损 / 3:3 · 严重记忆丧失 | CDR P8 · 1 |
| `orientation_level` | 定向力 | `single_choice` | 是 | 否 | — | 0:0 · 能完全正确定向 / 0.5:0.5 · 对时间关联性有轻微的困难 / 1:1 · 对时间关联性有中度困难 / 2:2 · 对时间关联性有严重困难 / 3:3 · 仅对病人自己有定向力 | CDR P8 · 2 |
| `judgment_level` | 判断与解决问题的能力 | `single_choice` | 是 | 否 | — | 0:0 · 能很好地解决日常问题、处理事务和财务 / 0.5:0.5 · 在解决问题、辨别事物间的异同点方面有轻微缺损 / 1:1 · 在解决问题、辨别事物间的异同点方面有中度困难 / 2:2 · 在解决问题、辨别事物间的异同点方面有严重损害 / 3:3 · 不能做判断 | CDR P8 · 3 |
| `community_level` | 社会事务 | `single_choice` | 是 | 否 | — | 0:0 · 和平常一样能独立处理工作、购物、义务劳动及社会群体活动 / 0.5:0.5 · 在这些活动方面仅有轻微损害 / 1:1 · 已不能独立进行这些活动 / 2:2 · 不能独立进行室外活动，但可被带到家庭以外的场所参加活动 / 3:3 · 不能独立进行室外活动，病重得不能被带到家庭以外的场所参加活动 | CDR P8 · 4 |
| `home_level` | 家务与业余爱好 | `single_choice` | 是 | 否 | — | 0:0 · 家庭生活、业余爱好和需用智力的兴趣均很好保持 / 0.5:0.5 · 家庭生活、业余爱好和需用智力的兴趣有轻微损害 / 1:1 · 家庭活动有肯定的轻度障碍 / 2:2 · 仅能做简单的家务 / 3:3 · 丧失有意义的家庭活动 | CDR P8 · 5 |
| `care_level` | 个人自理能力 | `single_choice` | 是 | 否 | — | 0:0 · 完全自理 / 0.5:0.5 · 完全自理 / 1:1 · 须旁人督促或提醒 / 2:2 · 穿衣、个人卫生及个人事务料理都需要帮助 / 3:3 · 个人自理方面依赖别人给予很大帮助 | CDR P8 · 6 |
| `global_cdr` | 整体 CDR | `computed_readonly` | 否 | 是 | — | — | CDR P8 |
| `cdr_sb` | CDR-SB | `computed_readonly` | 否 | 是 | — | — | CDR P8 |

### adas_cog — 阿尔茨海默病评价量表—认知分表（ADAS-Cog）（第 1 套）（156 字段）

- **分类**：核心认知筛查与分期 ｜ **计分策略**：`adas_cog` ｜ **作答角色**：`clinician` ｜ **双盲**：否 ｜ **患者屏**：是 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `q1_r1[w01].recalled` | 单词回忆 · 测试 1 / 家庭 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r1[w02].recalled` | 单词回忆 · 测试 1 / 硬币 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r1[w03].recalled` | 单词回忆 · 测试 1 / 铁路 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r1[w04].recalled` | 单词回忆 · 测试 1 / 儿童 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r1[w05].recalled` | 单词回忆 · 测试 1 / 军队 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r1[w06].recalled` | 单词回忆 · 测试 1 / 旗子 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r1[w07].recalled` | 单词回忆 · 测试 1 / 皮肤 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r1[w08].recalled` | 单词回忆 · 测试 1 / 图书馆 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r1[w09].recalled` | 单词回忆 · 测试 1 / 麦子 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r1[w10].recalled` | 单词回忆 · 测试 1 / 海洋 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r1_missed` | 测试 1 未能回忆单词数 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P1 · 1 |
| `q1_r2[w01].recalled` | 单词回忆 · 测试 2 / 皮肤 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r2[w02].recalled` | 单词回忆 · 测试 2 / 儿童 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r2[w03].recalled` | 单词回忆 · 测试 2 / 家庭 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r2[w04].recalled` | 单词回忆 · 测试 2 / 军队 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r2[w05].recalled` | 单词回忆 · 测试 2 / 硬币 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r2[w06].recalled` | 单词回忆 · 测试 2 / 铁路 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r2[w07].recalled` | 单词回忆 · 测试 2 / 麦子 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r2[w08].recalled` | 单词回忆 · 测试 2 / 旗子 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r2[w09].recalled` | 单词回忆 · 测试 2 / 图书馆 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r2[w10].recalled` | 单词回忆 · 测试 2 / 海洋 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r2_missed` | 测试 2 未能回忆单词数 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P1 · 1 |
| `q1_r3[w01].recalled` | 单词回忆 · 测试 3 / 铁路 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r3[w02].recalled` | 单词回忆 · 测试 3 / 儿童 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r3[w03].recalled` | 单词回忆 · 测试 3 / 硬币 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r3[w04].recalled` | 单词回忆 · 测试 3 / 旗子 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r3[w05].recalled` | 单词回忆 · 测试 3 / 皮肤 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r3[w06].recalled` | 单词回忆 · 测试 3 / 图书馆 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r3[w07].recalled` | 单词回忆 · 测试 3 / 海洋 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r3[w08].recalled` | 单词回忆 · 测试 3 / 麦子 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r3[w09].recalled` | 单词回忆 · 测试 3 / 家庭 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r3[w10].recalled` | 单词回忆 · 测试 3 / 军队 / 是否能回忆 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | ADAS-Cog P1 · 1 |
| `q1_r3_missed` | 测试 3 未能回忆单词数 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P1 · 1 |
| `q2_objects[n01].judgment` | 命名物体或手指 / 花（生长在花园里的） / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n02].judgment` | 命名物体或手指 / 椅子（用来坐的） / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n03].judgment` | 命名物体或手指 / 哨子（吹气时能发出声音的） / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n04].judgment` | 命名物体或手指 / 铅笔（用来写字的） / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n05].judgment` | 命名物体或手指 / 拨浪鼓（婴儿玩的） / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n06].judgment` | 命名物体或手指 / 假面具（隐藏你的脸的东西） / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n07].judgment` | 命名物体或手指 / 剪刀（裁纸用的） / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n08].judgment` | 命名物体或手指 / 梳子（用来整理头发的） / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n09].judgment` | 命名物体或手指 / 钱包（放钞票用的） / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n10].judgment` | 命名物体或手指 / 口琴（一种乐器） / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n11].judgment` | 命名物体或手指 / 听诊器（医生用来查你的心脏的） / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n12].judgment` | 命名物体或手指 / 夹具（夹食物用的） / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n13].judgment` | 命名物体或手指 / 拇指 / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n14].judgment` | 命名物体或手指 / 食指 / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n15].judgment` | 命名物体或手指 / 中指 / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n16].judgment` | 命名物体或手指 / 无名指 / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q2_objects[n17].judgment` | 命名物体或手指 / 小指 / 是否正确 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 2 |
| `q3_step1` | 握拳 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 3 |
| `q3_step2` | 指指屋顶，然后指指地板 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 3 |
| `q3_step3` | 将铅笔放在卡片上面，然后再拿回来 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 3 |
| `q3_step4` | 将手表放在铅笔的另一边并且将卡片翻过来 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 3 |
| `q3_step5` | 用一只手的两个手指拍每个肩膀两次，并且眨眨眼睛 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 3 |
| `q5_step1` | 叠信纸 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 5 |
| `q5_step2` | 将信纸装进信封 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 5 |
| `q5_step3` | 封好信封 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 5 |
| `q5_step4` | 写好信封的地址 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 5 |
| `q5_step5` | 说出贴邮票的地方 | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P2 · 5 |
| `q6_part1` | 你叫什么名字？ | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P3 · 6（1） |
| `q6_part2` | 现在是几月？ | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P3 · 6（2） |
| `q6_part3` | 今天是几号？ | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P3 · 6（3） |
| `q6_part4` | 现在是哪年？ | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P3 · 6（4） |
| `q6_part5` | 今天是星期几？ | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P3 · 6（5） |
| `q6_part6` | 现在是什么季节？ | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P3 · 6（6） |
| `q6_part7` | 这个地方叫什么名字？ | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P3 · 6（7） |
| `q6_part8` | 现在几点了？ | `single_choice` | 是 | 否 | — | 1:对 / 0:错 | ADAS-Cog P3 · 6（8） |
| `q7_r1[w01].seen` | 单词辨认 · 第 1 试 / 寂静（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w02].seen` | 单词辨认 · 第 1 试 / 肘 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w03].seen` | 单词辨认 · 第 1 试 / 女儿（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w04].seen` | 单词辨认 · 第 1 试 / 粉末 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w05].seen` | 单词辨认 · 第 1 试 / 运河 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w06].seen` | 单词辨认 · 第 1 试 / 前额（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w07].seen` | 单词辨认 · 第 1 试 / 老虎（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w08].seen` | 单词辨认 · 第 1 试 / 黎明（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w09].seen` | 单词辨认 · 第 1 试 / 龙 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w10].seen` | 单词辨认 · 第 1 试 / 卧室 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w11].seen` | 单词辨认 · 第 1 试 / 姐姐 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w12].seen` | 单词辨认 · 第 1 试 / 乞丐（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w13].seen` | 单词辨认 · 第 1 试 / 回声（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w14].seen` | 单词辨认 · 第 1 试 / 侄子 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w15].seen` | 单词辨认 · 第 1 试 / 义务 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w16].seen` | 单词辨认 · 第 1 试 / 村庄（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w17].seen` | 单词辨认 · 第 1 试 / 角落（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w18].seen` | 单词辨认 · 第 1 试 / 橄榄树 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w19].seen` | 单词辨认 · 第 1 试 / 音乐 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w20].seen` | 单词辨认 · 第 1 试 / 勇气（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w21].seen` | 单词辨认 · 第 1 试 / 容器（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w22].seen` | 单词辨认 · 第 1 试 / 丝带 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w23].seen` | 单词辨认 · 第 1 试 / 物体（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r1[w24].seen` | 单词辨认 · 第 1 试 / 项链 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r1_target_errors` | 第 1 试答错的目标词数 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P4 · 7 |
| `q7_r2[w01].seen` | 单词辨认 · 第 2 试 / 气泡 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w02].seen` | 单词辨认 · 第 2 试 / 角落（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w03].seen` | 单词辨认 · 第 2 试 / 珠宝 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w04].seen` | 单词辨认 · 第 2 试 / 淋浴器 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w05].seen` | 单词辨认 · 第 2 试 / 村庄（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w06].seen` | 单词辨认 · 第 2 试 / 前额（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w07].seen` | 单词辨认 · 第 2 试 / 寂静（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w08].seen` | 单词辨认 · 第 2 试 / 老虎（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w09].seen` | 单词辨认 · 第 2 试 / 会议 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w10].seen` | 单词辨认 · 第 2 试 / 容器（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w11].seen` | 单词辨认 · 第 2 试 / 汽车 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w12].seen` | 单词辨认 · 第 2 试 / 洋葱 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w13].seen` | 单词辨认 · 第 2 试 / 乞丐（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w14].seen` | 单词辨认 · 第 2 试 / 警报 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w15].seen` | 单词辨认 · 第 2 试 / 回声（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w16].seen` | 单词辨认 · 第 2 试 / 勇气（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w17].seen` | 单词辨认 · 第 2 试 / 女儿（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w18].seen` | 单词辨认 · 第 2 试 / 物体（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w19].seen` | 单词辨认 · 第 2 试 / 器官 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w20].seen` | 单词辨认 · 第 2 试 / 饮料 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w21].seen` | 单词辨认 · 第 2 试 / 水盆 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w22].seen` | 单词辨认 · 第 2 试 / 夹克 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w23].seen` | 单词辨认 · 第 2 试 / 黎明（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r2[w24].seen` | 单词辨认 · 第 2 试 / 市长 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r2_target_errors` | 第 2 试答错的目标词数 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P4 · 7 |
| `q7_r3[w01].seen` | 单词辨认 · 第 3 试 / 猴子 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w02].seen` | 单词辨认 · 第 3 试 / 寂静（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w03].seen` | 单词辨认 · 第 3 试 / 岛屿 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w04].seen` | 单词辨认 · 第 3 试 / 季节 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w05].seen` | 单词辨认 · 第 3 试 / 黎明（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w06].seen` | 单词辨认 · 第 3 试 / 针 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w07].seen` | 单词辨认 · 第 3 试 / 回声（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w08].seen` | 单词辨认 · 第 3 试 / 牛 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w09].seen` | 单词辨认 · 第 3 试 / 角落（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w10].seen` | 单词辨认 · 第 3 试 / 王国 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w11].seen` | 单词辨认 · 第 3 试 / 老虎（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w12].seen` | 单词辨认 · 第 3 试 / 物体（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w13].seen` | 单词辨认 · 第 3 试 / 乞丐（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w14].seen` | 单词辨认 · 第 3 试 / 喷泉 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w15].seen` | 单词辨认 · 第 3 试 / 村庄（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w16].seen` | 单词辨认 · 第 3 试 / 人民 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w17].seen` | 单词辨认 · 第 3 试 / 猎人 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w18].seen` | 单词辨认 · 第 3 试 / 前额（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w19].seen` | 单词辨认 · 第 3 试 / 投手 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w20].seen` | 单词辨认 · 第 3 试 / 容器（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w21].seen` | 单词辨认 · 第 3 试 / 女儿（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w22].seen` | 单词辨认 · 第 3 试 / 勇气（目标词） / 回答是否正确 | `single_choice` | 是 | 否 | — | 1:是（答见过） / 0:否（答没见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w23].seen` | 单词辨认 · 第 3 试 / 贝壳 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r3[w24].seen` | 单词辨认 · 第 3 试 / 百合 / 回答是否正确 | `single_choice` | 是 | 否 | — | 0:是（答没见过） / 1:否（答见过） | ADAS-Cog P4 · 7 |
| `q7_r3_target_errors` | 第 3 试答错的目标词数 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P4 · 7 |
| `q1_score` | 单词回忆 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P1 · 1 |
| `q2_score` | 命名物体或手指 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P1 · 2 |
| `q3_score` | 指令 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P1 · 3 |
| `q4_score` | 结构性练习 | `single_choice` | 是 | 否 | — | 0:0 · 四图均正确 / 1:1 · 错 1 幅 / 2:2 · 错 2 幅 / 3:3 · 错 3 幅 / 4:4 · 错 4 幅 …(共6项) | ADAS-Cog P1 · 4 |
| `q5_score` | 意向性练习 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P1 · 5 |
| `q6_score` | 定向力 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P1 · 6 |
| `q7_score` | 单词辨认 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P1 · 7 |
| `q8_score` | 回忆测验指令 | `single_choice` | 是 | 否 | — | 0:0 · 无需提醒 / 1:1 · 忘记 1 次 / 2:2 · 提醒 2 次 / 3:3 · 提醒 3–4 次 / 4:4 · 提醒 5–6 次 …(共6项) | ADAS-Cog P1 · 8 |
| `q9_score` | 口头语言表达能力 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 很轻 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 中重度 …(共6项) | ADAS-Cog P1 · 9 |
| `q10_score` | 找词困难 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 很轻 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 中重度 …(共6项) | ADAS-Cog P1 · 10 |
| `q11_score` | 语言理解能力 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 很轻 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 中重度 …(共6项) | ADAS-Cog P1 · 11 |
| `q12_score` | 注意力 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 很轻 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 中重度 …(共6项) | ADAS-Cog P1 · 12 |
| `total_score` | 总分 | `computed_readonly` | 否 | 是 | — | — | ADAS-Cog P1 |

### avlt — 听觉词汇学习测验（AVLT）（41 字段）

- **分类**：专项神经心理测验 ｜ **计分策略**：`avlt_huashan` ｜ **作答角色**：`clinician` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `learning[n1].hits` | 三轮学习 / 第一次学习后回忆 / 回忆出的目标词 | `multi_choice` | 是 | 否 | — | 01:大衣 / 02:司机 / 03:海棠 / 04:木工 / 05:长裤 …(共12项) | 基线 P16 · N1 |
| `learning[n2].hits` | 三轮学习 / 第二次学习后回忆 / 回忆出的目标词 | `multi_choice` | 是 | 否 | — | 01:大衣 / 02:司机 / 03:海棠 / 04:木工 / 05:长裤 …(共12项) | 基线 P16 · N2 |
| `learning[n3].hits` | 三轮学习 / 第三次学习后回忆 / 回忆出的目标词 | `multi_choice` | 是 | 否 | — | 01:大衣 / 02:司机 / 03:海棠 / 04:木工 / 05:长裤 …(共12项) | 基线 P16 · N3 |
| `delayed[n4].hits` | 延迟自由回忆 / 5 分钟回忆 / 回忆出的目标词 | `multi_choice` | 是 | 否 | — | 01:大衣 / 02:司机 / 03:海棠 / 04:木工 / 05:长裤 …(共12项) | 基线 P16 · N4 |
| `delayed[n5].hits` | 延迟自由回忆 / 20 分钟回忆 / 回忆出的目标词 | `multi_choice` | 是 | 否 | — | 01:大衣 / 02:司机 / 03:海棠 / 04:木工 / 05:长裤 …(共12项) | 基线 P16 · N5 |
| `cues[n6_flowers].hits` | 分类提示回忆 / 花朵类 / 回忆出的目标词 | `multi_choice` | 是 | 否 | — | 08:腊梅 / 03:海棠 / 10:玉兰 / 06:百合 | 基线 P16 · N6 |
| `cues[n6_occupations].hits` | 分类提示回忆 / 职业类 / 回忆出的目标词 | `multi_choice` | 是 | 否 | — | 11:律师 / 02:司机 / 09:士兵 / 04:木工 | 基线 P16 · N6 |
| `cues[n6_clothes].hits` | 分类提示回忆 / 服饰类 / 回忆出的目标词 | `multi_choice` | 是 | 否 | — | 05:长裤 / 12:手套 / 07:头巾 / 01:大衣 | 基线 P16 · N6 |
| `recognition[l01].answer` | 24 词再认记录 / 士兵 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[r01].answer` | 24 词再认记录 / 长裤 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[l02].answer` | 24 词再认记录 / 纽扣 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[r02].answer` | 24 词再认记录 / 手套 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[l03].answer` | 24 词再认记录 / 百合 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[r03].answer` | 24 词再认记录 / 军人 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[l04].answer` | 24 词再认记录 / 西装 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[r04].answer` | 24 词再认记录 / 海棠 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[l05].answer` | 24 词再认记录 / 耳环 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[r05].answer` | 24 词再认记录 / 杜鹃 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[l06].answer` | 24 词再认记录 / 玉兰 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[r06].answer` | 24 词再认记录 / 木工 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[l07].answer` | 24 词再认记录 / 主任 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[r07].answer` | 24 词再认记录 / 牡丹 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[l08].answer` | 24 词再认记录 / 荷花 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[r08].answer` | 24 词再认记录 / 大衣 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[l09].answer` | 24 词再认记录 / 头巾 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[r09].answer` | 24 词再认记录 / 衬衫 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[l10].answer` | 24 词再认记录 / 司机 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[r10].answer` | 24 词再认记录 / 律师 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[l11].answer` | 24 词再认记录 / 皮鞋 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[r11].answer` | 24 词再认记录 / 校长 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[l12].answer` | 24 词再认记录 / 玉米 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `recognition[r12].answer` | 24 词再认记录 / 腊梅 / 患者回答是否读过 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P16 · 再认 |
| `n1_correct` | 第一次学习后回忆 · 正确回忆数 | `computed_readonly` | 否 | 是 | — | — | 基线 P16 · N1 |
| `n2_correct` | 第二次学习后回忆 · 正确回忆数 | `computed_readonly` | 否 | 是 | — | — | 基线 P16 · N2 |
| `n3_correct` | 第三次学习后回忆 · 正确回忆数 | `computed_readonly` | 否 | 是 | — | — | 基线 P16 · N3 |
| `n4_correct` | 5 分钟回忆 · 正确回忆数 | `computed_readonly` | 否 | 是 | — | — | 基线 P16 · N4 |
| `n5_correct` | 20 分钟回忆 · 正确回忆数 | `computed_readonly` | 否 | 是 | — | — | 基线 P16 · N5 |
| `n6_correct` | 分类提示回忆合计 | `computed_readonly` | 否 | 是 | — | — | 基线 P16 · N6 |
| `n7_left` | 再认左栏正确数 | `computed_readonly` | 否 | 是 | — | — | 基线 P16 · 再认 |
| `n7_right` | 再认右栏正确数 | `computed_readonly` | 否 | 是 | — | — | 基线 P16 · 再认 |
| `paper_total` | AVLT 表头总分 | `computed_readonly` | 否 | 是 | — | — | 基线 P16 · H3 |

### bnt — 波士顿命名测试（BNT）（91 字段）

- **分类**：专项神经心理测验 ｜ **计分策略**：`custom` ｜ **作答角色**：`clinician` ｜ **双盲**：否 ｜ **患者屏**：是 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `cards[item_01].spontaneous` | 树 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 2 |
| `cards[item_01].semantic_reply` | 树 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 2 |
| `cards[item_01].recognition` | 树 · 辨认 | `single_choice` | 否 | 否 | — | 1:桃花 / 2:树 / 3:烟花 | 基线 P16 · 2 |
| `cards[item_02].spontaneous` | 笔 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 3 |
| `cards[item_02].semantic_reply` | 笔 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 3 |
| `cards[item_02].recognition` | 笔 · 辨认 | `single_choice` | 否 | 否 | — | 1:吸管 / 2:原珠笔 / 3:笔 | 基线 P16 · 3 |
| `cards[item_03].spontaneous` | 剪刀 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 6 |
| `cards[item_03].semantic_reply` | 剪刀 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 6 |
| `cards[item_03].recognition` | 剪刀 · 辨认 | `single_choice` | 否 | 否 | — | 1:剪刀 / 2:钳 / 3:匙羮 | 基线 P16 · 6 |
| `cards[item_04].spontaneous` | 花 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 8 |
| `cards[item_04].semantic_reply` | 花 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 8 |
| `cards[item_04].recognition` | 花 · 辨认 | `single_choice` | 否 | 否 | — | 1:蔬菜 / 2:草帽 / 3:花 | 基线 P16 · 8 |
| `cards[item_05].spontaneous` | 锯子 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 9 |
| `cards[item_05].semantic_reply` | 锯子 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 9 |
| `cards[item_05].recognition` | 锯子 · 辨认 | `single_choice` | 否 | 否 | — | 1:机关枪 / 2:锯子 / 3:刀 | 基线 P16 · 9 |
| `cards[item_06].spontaneous` | 扫把 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 12 |
| `cards[item_06].semantic_reply` | 扫把 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 12 |
| `cards[item_06].recognition` | 扫把 · 辨认 | `single_choice` | 否 | 否 | — | 1:拖布 / 2:毛笔 / 3:扫把 | 基线 P16 · 12 |
| `cards[item_07].spontaneous` | 冬菇 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 14 |
| `cards[item_07].semantic_reply` | 冬菇 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 14 |
| `cards[item_07].recognition` | 冬菇 · 辨认 | `single_choice` | 否 | 否 | — | 1:冬菇 / 2:花菜 / 3:雨伞 | 基线 P16 · 14 |
| `cards[item_08].spontaneous` | 衣架 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 15 |
| `cards[item_08].semantic_reply` | 衣架 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 15 |
| `cards[item_08].recognition` | 衣架 · 辨认 | `single_choice` | 否 | 否 | — | 1:屋顶 / 2:衣架 / 3:勾 | 基线 P16 · 15 |
| `cards[item_09].spontaneous` | 轮椅 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 16 |
| `cards[item_09].semantic_reply` | 轮椅 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 16 |
| `cards[item_09].recognition` | 轮椅 · 辨认 | `single_choice` | 否 | 否 | — | 1:大班椅 / 2:手推车 / 3:轮椅 | 基线 P16 · 16 |
| `cards[item_10].spontaneous` | 骆驼 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 17 |
| `cards[item_10].semantic_reply` | 骆驼 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 17 |
| `cards[item_10].recognition` | 骆驼 · 辨认 | `single_choice` | 否 | 否 | — | 1:骆驼 / 2:山 / 3:牛 | 基线 P16 · 17 |
| `cards[item_11].spontaneous` | 羽毛球拍 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 21 |
| `cards[item_11].semantic_reply` | 羽毛球拍 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 21 |
| `cards[item_11].recognition` | 羽毛球拍 · 辨认 | `single_choice` | 否 | 否 | — | 1:乒乓球拍 / 2:羽毛球拍 / 3:镜子 | 基线 P16 · 21 |
| `cards[item_12].spontaneous` | 蜗牛 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 22 |
| `cards[item_12].semantic_reply` | 蜗牛 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 22 |
| `cards[item_12].recognition` | 蜗牛 · 辨认 | `single_choice` | 否 | 否 | — | 1:蜗牛 / 2:鱿鱼 / 3:蚬 xian | 基线 P16 · 22 |
| `cards[item_13].spontaneous` | 海马 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 24 |
| `cards[item_13].semantic_reply` | 海马 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 24 |
| `cards[item_13].recognition` | 海马 · 辨认 | `single_choice` | 否 | 否 | — | 1:勾 / 2:鲍鱼 / 3:海马 | 基线 P16 · 24 |
| `cards[item_14].spontaneous` | 飞标 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 25 |
| `cards[item_14].semantic_reply` | 飞标 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 25 |
| `cards[item_14].recognition` | 飞标 · 辨认 | `single_choice` | 否 | 否 | — | 1:标靶 / 2:飞标 / 3:火箭 | 基线 P16 · 25 |
| `cards[item_15].spontaneous` | 口琴 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 30 |
| `cards[item_15].semantic_reply` | 口琴 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 30 |
| `cards[item_15].recognition` | 口琴 · 辨认 | `single_choice` | 否 | 否 | — | 1:口琴 / 2:冷气机 / 3:笛子 | 基线 P16 · 30 |
| `cards[item_16].spontaneous` | 犀牛 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P16 · 31 |
| `cards[item_16].semantic_reply` | 犀牛 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P16 · 31 |
| `cards[item_16].recognition` | 犀牛 · 辨认 | `single_choice` | 否 | 否 | — | 1:罐头刀 / 2:河马 / 3:犀牛 | 基线 P16 · 31 |
| `cards[item_17].spontaneous` | 冰屋 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 33 |
| `cards[item_17].semantic_reply` | 冰屋 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 33 |
| `cards[item_17].recognition` | 冰屋 · 辨认 | `single_choice` | 否 | 否 | — | 1:冰屋 / 2:草房 / 3:坟墓 | 基线 P17 · 33 |
| `cards[item_18].spontaneous` | 仙人掌 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 36 |
| `cards[item_18].semantic_reply` | 仙人掌 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 36 |
| `cards[item_18].recognition` | 仙人掌 · 辨认 | `single_choice` | 否 | 否 | — | 1:铁树 / 2:仙人掌 / 3:叉 | 基线 P17 · 36 |
| `cards[item_19].spontaneous` | 扶手电梯 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 37 |
| `cards[item_19].semantic_reply` | 扶手电梯 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 37 |
| `cards[item_19].recognition` | 扶手电梯 · 辨认 | `single_choice` | 否 | 否 | — | 1:切片面包 / 2:滑梯 / 3:扶手电梯 | 基线 P17 · 37 |
| `cards[item_20].spontaneous` | 竖琴 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 38 |
| `cards[item_20].semantic_reply` | 竖琴 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 38 |
| `cards[item_20].recognition` | 竖琴 · 辨认 | `single_choice` | 否 | 否 | — | 1:竖琴 / 2:落地灯 / 3:钢琴 | 基线 P17 · 38 |
| `cards[item_21].spontaneous` | 听诊器 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 42 |
| `cards[item_21].semantic_reply` | 听诊器 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 42 |
| `cards[item_21].recognition` | 听诊器 · 辨认 | `single_choice` | 否 | 否 | — | 1:耳筒 / 2:听诊器 / 3:血压计 | 基线 P17 · 42 |
| `cards[item_22].spontaneous` | 金字塔 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 43 |
| `cards[item_22].semantic_reply` | 金字塔 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 43 |
| `cards[item_22].recognition` | 金字塔 · 辨认 | `single_choice` | 否 | 否 | — | 1:粽子 / 2:狮身人面像 / 3:金字塔 | 基线 P17 · 43 |
| `cards[item_23].spontaneous` | 漏斗 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 46 |
| `cards[item_23].semantic_reply` | 漏斗 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 46 |
| `cards[item_23].recognition` | 漏斗 · 辨认 | `single_choice` | 否 | 否 | — | 1:漏斗 / 2:雪糕筒 / 3:泵 | 基线 P17 · 46 |
| `cards[item_24].spontaneous` | 手风琴 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 47 |
| `cards[item_24].semantic_reply` | 手风琴 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 47 |
| `cards[item_24].recognition` | 手风琴 · 辨认 | `single_choice` | 否 | 否 | — | 1:口琴 / 2:手风琴 / 3:百叶窗 | 基线 P17 · 47 |
| `cards[item_25].spontaneous` | 圆规 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 50 |
| `cards[item_25].semantic_reply` | 圆规 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 50 |
| `cards[item_25].recognition` | 圆规 · 辨认 | `single_choice` | 否 | 否 | — | 1:药棉钳 / 2:尺子 / 3:圆规 | 基线 P17 · 50 |
| `cards[item_26].spontaneous` | 三脚架 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 52 |
| `cards[item_26].semantic_reply` | 三脚架 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 52 |
| `cards[item_26].recognition` | 三脚架 · 辨认 | `single_choice` | 否 | 否 | — | 1:三脚架 / 2:机械手臂 / 3:画架 | 基线 P17 · 52 |
| `cards[item_27].spontaneous` | 钳 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 54 |
| `cards[item_27].semantic_reply` | 钳 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 54 |
| `cards[item_27].recognition` | 钳 · 辨认 | `single_choice` | 否 | 否 | — | 1:锅铲 / 2:钳 / 3:独木舟 | 基线 P17 · 54 |
| `cards[item_28].spontaneous` | 花棚 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 57 |
| `cards[item_28].semantic_reply` | 花棚 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 57 |
| `cards[item_28].recognition` | 花棚 · 辨认 | `single_choice` | 否 | 否 | — | 1:棚架 / 2:垃圾筒 / 3:网 | 基线 P17 · 57 |
| `cards[item_29].spontaneous` | 量角器 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 59 |
| `cards[item_29].semantic_reply` | 量角器 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 59 |
| `cards[item_29].recognition` | 量角器 · 辨认 | `single_choice` | 否 | 否 | — | 1:磅称 / 2:三角尺 / 3:量角器 | 基线 P17 · 59 |
| `cards[item_30].spontaneous` | 算盘 · 首次回答 | `text` | 是 | 否 | — | — | 基线 P17 · 60 |
| `cards[item_30].semantic_reply` | 算盘 · 提示后回答 | `text` | 否 | 否 | — | — | 基线 P17 · 60 |
| `cards[item_30].recognition` | 算盘 · 辨认 | `single_choice` | 否 | 否 | — | 1:计算器 / 2:算盘 / 3:门帘 | 基线 P17 · 60 |
| `total` | 命名总分 | `computed_readonly` | 否 | 是 | — | — | 基线 P16 · H5 |

### vft — 动物词语流畅性（5 字段）

- **分类**：专项神经心理测验 ｜ **计分策略**：`custom` ｜ **作答角色**：`clinician` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `animals[seconds_01_15].words` | 动物名称原答 / 1–15 秒 / 按口述顺序逐词记录 | `timed_list` | 是 | 否 | — | — | 基线 P16 |
| `animals[seconds_16_30].words` | 动物名称原答 / 16–30 秒 / 按口述顺序逐词记录 | `timed_list` | 是 | 否 | — | — | 基线 P16 |
| `animals[seconds_31_45].words` | 动物名称原答 / 31–45 秒 / 按口述顺序逐词记录 | `timed_list` | 是 | 否 | — | — | 基线 P16 |
| `animals[seconds_46_60].words` | 动物名称原答 / 46–60 秒 / 按口述顺序逐词记录 | `timed_list` | 是 | 否 | — | — | 基线 P16 |
| `correct_count` | 词语流畅性得分（正确数量） | `integer` | 是 | 否 | — | [0..] | 基线 P16 · H4 |

### stt — 形状连线测验（4 字段）

- **分类**：专项神经心理测验 ｜ **计分策略**：`custom` ｜ **作答角色**：`clinician` ｜ **双盲**：否 ｜ **患者屏**：是 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `a_practice_elapsed` | A 练习耗时 | `integer` | 否 | 否 | — | 单位:秒 | 基线 P18 · STT-A |
| `a_test_elapsed` | A 正式耗时 | `integer` | 是 | 否 | — | 单位:秒 | 基线 P18 · STT-A |
| `b_practice_elapsed` | B 练习耗时 | `integer` | 否 | 否 | — | 单位:秒 | 基线 P18 · STT-B |
| `b_test_elapsed` | B 正式耗时 | `integer` | 是 | 否 | — | 单位:秒 | 基线 P18 · STT-B |

### logical_memory — 逻辑记忆测试（8 字段）

- **分类**：专项神经心理测验 ｜ **计分策略**：`custom` ｜ **作答角色**：`clinician` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `immediate_story` | 即时回忆故事单元判定 | `multi_choice` | 是 | 否 | — | six:6 点钟（需要提到 6 点钟） / monday:星期一（需要提到周一） / evening:晚上（需要提到晚上） / wang:王（需要提到王） / jianguo:建国（需要提到建国） …(共25项) | 基线 P21 |
| `immediate_theme` | 即时回忆主题单元判定 | `multi_choice` | 是 | 否 | — | man:表明主人公是个男的 / ready_to_leave:表明主人公准备好要走了 / forecast:表明有个天气预报 / storm_area:表明该地区将迎来暴风雨 / storm_duration:表明暴风雨的持续时间 …(共8项) | 基线 P21 |
| `delayed_story` | 30 分钟后回忆故事单元判定 | `multi_choice` | 是 | 否 | — | six:6 点钟（需要提到 6 点钟） / monday:星期一（需要提到周一） / evening:晚上（需要提到晚上） / wang:王（需要提到王） / jianguo:建国（需要提到建国） …(共25项) | 基线 P22 |
| `delayed_theme` | 30 分钟后回忆主题单元判定 | `multi_choice` | 是 | 否 | — | man:表明主人公是个男的 / ready_to_leave:表明主人公准备好要走了 / forecast:表明有个天气预报 / storm_area:表明该地区将迎来暴风雨 / storm_duration:表明暴风雨的持续时间 …(共8项) | 基线 P22 |
| `immediate_story_score` | 即时回忆故事单元得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P21 |
| `immediate_theme_score` | 即时回忆主题单元得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P21 |
| `delayed_theme_score` | 延迟回忆主题单元得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P22 |
| `delayed_result` | 最终得分（30 分钟后正确回忆的故事单元数，满分 25 分） | `computed_readonly` | 否 | 是 | — | — | 基线 P22 |

### mes — 记忆与执行功能量表（MES）（28 字段）

- **分类**：专项神经心理测验 ｜ **计分策略**：`custom` ｜ **作答角色**：`clinician` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `learning[n1].points` | 三轮句子学习 / 第 1 轮正确要点 / 正确要点 | `multi_choice` | 是 | 否 | — | 1:李 / 2:小明 / 3:2只 / 4:灰色 / 5:小狗 …(共10项) | 基线 P23 · N1 |
| `learning[n2].points` | 三轮句子学习 / 第 2 轮正确要点 / 正确要点 | `multi_choice` | 是 | 否 | — | 1:李 / 2:小明 / 3:2只 / 4:灰色 / 5:小狗 …(共10项) | 基线 P23 · N2 |
| `learning[n3].points` | 三轮句子学习 / 第 3 轮正确要点 / 正确要点 | `multi_choice` | 是 | 否 | — | 1:李 / 2:小明 / 3:2只 / 4:灰色 / 5:小狗 …(共10项) | 基线 P23 · N3 |
| `kitchen_words` | 30 秒内的全部原答 | `timed_list` | 否 | 否 | — | — | 基线 P23 · 2 |
| `kitchen_score` | 厨房词语流畅性得分 | `integer` | 是 | 否 | — | [0..10] | 基线 P23 · 2 |
| `conflict_errors` | 矛盾刺激错误位置 | `multi_choice` | 是 | 否 | — | 01:第 1 次刺激 / 02:第 2 次刺激 / 03:第 3 次刺激 / 04:第 4 次刺激 / 05:第 5 次刺激 …(共15项) | 基线 P23 · 3 |
| `short_points` | 第 4 次回忆正确要点 | `multi_choice` | 是 | 否 | — | 1:李 / 2:小明 / 3:2只 / 4:灰色 / 5:小狗 …(共10项) | 基线 P23 · 4 |
| `stop_errors` | 敲／不敲错误位置 | `multi_choice` | 是 | 否 | — | 01:第 1 次刺激 / 02:第 2 次刺激 / 03:第 3 次刺激 / 04:第 4 次刺激 / 05:第 5 次刺激 …(共15项) | 基线 P24 · 6 |
| `long_points` | 第 5 次回忆正确要点 | `multi_choice` | 是 | 否 | — | 1:李 / 2:小明 / 3:2只 / 4:灰色 / 5:小狗 …(共10项) | 基线 P24 · 7 |
| `n1_score` | 第 1 轮学习得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · N1 |
| `n2_score` | 第 2 轮学习得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · N2 |
| `n3_score` | 第 3 轮学习得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · N3 |
| `conflict_score` | 矛盾刺激得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 3 |
| `short_score` | 短延迟回忆得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 4 |
| `touch_right_score` | 拇指连续触四指尖（右手）得分 | `single_choice` | 是 | 否 | — | 0:两次均错（0 分） / 1:第二次正确（1 分） / 2:首次正确（2 分） | 基线 P23 · ① |
| `touch_left_score` | 拇指连续触四指尖（左手）得分 | `single_choice` | 是 | 否 | — | 0:两次均错（0 分） / 1:第二次正确（1 分） / 2:首次正确（2 分） | 基线 P23 · ① |
| `scissors_right_score` | 剪刀状（右手）得分 | `single_choice` | 是 | 否 | — | 0:两次均错（0 分） / 1:第二次正确（1 分） / 2:首次正确（2 分） | 基线 P23 · ② |
| `scissors_left_score` | 剪刀状（左手）得分 | `single_choice` | 是 | 否 | — | 0:两次均错（0 分） / 1:第二次正确（1 分） / 2:首次正确（2 分） | 基线 P23 · ② |
| `tube_right_score` | 眼前—同侧耳—嘴前（右手）得分 | `single_choice` | 是 | 否 | — | 0:两次均错（0 分） / 1:第二次正确（1 分） / 2:首次正确（2 分） | 基线 P23 · ③ |
| `tube_left_score` | 眼前—同侧耳—嘴前（左手）得分 | `single_choice` | 是 | 否 | — | 0:两次均错（0 分） / 1:第二次正确（1 分） / 2:首次正确（2 分） | 基线 P23 · ③ |
| `cross_right_score` | 画十字（右手）得分 | `single_choice` | 是 | 否 | — | 0:两次均错（0 分） / 1:第二次正确（1 分） / 2:首次正确（2 分） | 基线 P23 · ④ |
| `cross_left_score` | 画十字（左手）得分 | `single_choice` | 是 | 否 | — | 0:两次均错（0 分） / 1:第二次正确（1 分） / 2:首次正确（2 分） | 基线 P23 · ④ |
| `fist_right_score` | 握拳—掌缘—平放（右手）得分 | `single_choice` | 是 | 否 | — | 0:两次均错（0 分） / 1:第二次正确（1 分） / 2:首次正确（2 分） | 基线 P23 · ⑤ |
| `fist_left_score` | 握拳—掌缘—平放（左手）得分 | `single_choice` | 是 | 否 | — | 0:两次均错（0 分） / 1:第二次正确（1 分） / 2:首次正确（2 分） | 基线 P23 · ⑤ |
| `gestures_score` | 左右手动作小计 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 5 |
| `stop_score` | 敲／不敲得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P24 · 6 |
| `long_score` | 长延迟回忆得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P24 · 7 |
| `total_score` | MES 总分 | `computed_readonly` | 否 | 是 | — | — | 基线 P24 |

### hamd17 — 汉密尔顿抑郁量表 17 项（HAMD）（18 字段）

- **分类**：情绪与神经精神评估 ｜ **计分策略**：`sum` ｜ **作答角色**：`clinician` ｜ **双盲**：是 ｜ **患者屏**：否 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `score_01` | 忧郁情绪 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 问到才说 / 2:2 · 自发表达忧郁 / 3:3 · 表情音调中流露 / 4:4 · 言行极著 | 基线 P10 · F9.1 |
| `score_02` | 有罪感 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 责备自己 / 2:2 · 反复思考自己过失 / 3:3 · 有罪恶妄想 / 4:4 · 威胁幻觉 | 基线 P10 · F9.2 |
| `score_03` | 自杀 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 感生活没意义 / 2:2 · 常想与死相关的事 / 3:3 · 自杀念头 / 4:4 · 有严重自杀行为 | 基线 P10 · F9.3 |
| `score_04` | 入睡困难 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 有时有 / 2:2 · 每晚有 | 基线 P10 · F9.4 |
| `score_05` | 睡眠不深 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 轻度 / 2:2 · 严重 | 基线 P11 · F9.5 |
| `score_06` | 早醒 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 醒后能睡 / 2:2 · 醒后不能睡 | 基线 P11 · F9.6 |
| `score_07` | 工作和兴趣 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 问到才说 / 2:2 · 自发表达兴趣减退 / 3:3 · 活动少，效率降 / 4:4 · 停止工作 | 基线 P11 · F9.7 |
| `score_08` | 阻滞（缓慢） | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 轻度缓慢 / 2:2 · 明显缓慢 / 3:3 · 交谈困难 / 4:4 · 木僵 | 基线 P11 · F9.8 |
| `score_09` | 激越 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 有点心神不定 / 2:2 · 明显心神不定 / 3:3 · 不能静坐 / 4:4 · 小动作多 | 基线 P11 · F9.9 |
| `score_10` | 精神性焦虑 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 问到才说 / 2:2 · 自发表达 / 3:3 · 表情音调中流露 / 4:4 · 明显惊恐 | 基线 P11 · F9.10 |
| `score_11` | 躯体性焦虑 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 / 4:4 · 影响生活 | 基线 P11 · F9.11 |
| `score_12` | 胃肠道症状 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 食欲减退 / 2:2 · 需要用消化药 | 基线 P11 · F9.12 |
| `score_13` | 全身症状 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 疼痛或疲倦 / 2:2 · 症状明显 | 基线 P11 · F9.13 |
| `score_14` | 性症状 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 性欲减退 / 2:2 · 症状明显 | 基线 P11 · F9.14 |
| `score_15` | 疑病 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 过分关注身体 / 2:2 · 反复考虑健康问题 / 3:3 · 有疑病妄想 / 4:4 · 同时有幻觉 | 基线 P11 · F9.15 |
| `score_16` | 体重减轻 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 可能有 / 2:2 · 肯定有 | 基线 P11 · F9.16 |
| `score_17` | 自知力 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 承认有病 / 2:2 · 否认有病 | 基线 P11 · F9.17 |
| `total` | 总分 | `computed_readonly` | 否 | 是 | — | — | 基线 P11 |

### hama14 — 汉密尔顿焦虑量表 14 项（HAMA）（15 字段）

- **分类**：情绪与神经精神评估 ｜ **计分策略**：`sum` ｜ **作答角色**：`clinician` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `score_01` | 焦虑心境 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P11 · F10.1 |
| `score_02` | 紧张 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P11 · F10.2 |
| `score_03` | 害怕 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P11 · F10.3 |
| `score_04` | 失眠 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P11 · F10.4 |
| `score_05` | 认知功能 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P11 · F10.5 |
| `score_06` | 抑郁心境 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P11 · F10.6 |
| `score_07` | 躯体性焦虑（肌肉系统） | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P12 · F10.7 |
| `score_08` | 躯体性焦虑（感觉系统） | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P12 · F10.8 |
| `score_09` | 心血管系统症状 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P12 · F10.9 |
| `score_10` | 呼吸系统症状 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P12 · F10.10 |
| `score_11` | 胃肠道症状 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P12 · F10.11 |
| `score_12` | 生殖泌尿系统症状 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P12 · F10.12 |
| `score_13` | 植物神经系统症状 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P12 · F10.13 |
| `score_14` | 会谈时行为表现 | `single_choice` | 是 | 否 | — | 0:0 · 无 / 1:1 · 症状轻微 / 2:2 · 有肯定症状但不影响生活与活动 / 3:3 · 症状重需加处理 / 4:4 · 症状极重严重影响生活 | 基线 P12 · F.14 |
| `total` | 总分 | `computed_readonly` | 否 | 是 | — | — | 基线 P12 |

### gds15 — 老年抑郁量表 15 项（31 字段）

- **分类**：情绪与神经精神评估 ｜ **计分策略**：`gds15` ｜ **作答角色**：`patient` ｜ **双盲**：否 ｜ **患者屏**：是 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `q1` | 你对你的生活基本满意吗？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 1 |
| `q2` | 你是否已经放弃了许多爱好与兴趣 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 2 |
| `q3` | 你是否觉得生活空虚？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 3 |
| `q4` | 你是否感到厌倦？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 4 |
| `q5` | 你是否大部分时间精力充沛？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 5 |
| `q6` | 你是否害怕会有不幸的事落到你头上？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 6 |
| `q7` | 你是否大部分时间感到幸福？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 7 |
| `q8` | 你是否经常感到孤立无援？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 8 |
| `q9` | 你是否愿意呆在家里而不愿去室外做些新鲜事？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 9 |
| `q10` | 你是否觉得记忆力比以前差？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 10 |
| `q11` | 你觉得现在活着很开心吗？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 11 |
| `q12` | 你是否觉得像现在这样活着毫无意义？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 12 |
| `q13` | 你觉得生活充满活力吗？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 13 |
| `q14` | 你是否觉得你的处境已毫无希望？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 14 |
| `q15` | 你是否觉得大多数人比你强得多？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P23 · 15 |
| `q1_score` | 你对你的生活基本满意吗？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 1 |
| `q2_score` | 你是否已经放弃了许多爱好与兴趣 · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 2 |
| `q3_score` | 你是否觉得生活空虚？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 3 |
| `q4_score` | 你是否感到厌倦？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 4 |
| `q5_score` | 你是否大部分时间精力充沛？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 5 |
| `q6_score` | 你是否害怕会有不幸的事落到你头上？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 6 |
| `q7_score` | 你是否大部分时间感到幸福？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 7 |
| `q8_score` | 你是否经常感到孤立无援？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 8 |
| `q9_score` | 你是否愿意呆在家里而不愿去室外做些新鲜事？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 9 |
| `q10_score` | 你是否觉得记忆力比以前差？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 10 |
| `q11_score` | 你觉得现在活着很开心吗？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 11 |
| `q12_score` | 你是否觉得像现在这样活着毫无意义？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 12 |
| `q13_score` | 你觉得生活充满活力吗？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 13 |
| `q14_score` | 你是否觉得你的处境已毫无希望？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 14 |
| `q15_score` | 你是否觉得大多数人比你强得多？ · 评分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 15 |
| `total` | 总分 | `computed_readonly` | 否 | 是 | — | — | 基线 P23 · 16 |

### npi — 神经精神量表（NPI）（64 字段）

- **分类**：情绪与神经精神评估 ｜ **计分策略**：`npi_composite` ｜ **作答角色**：`informant` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：是

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `informant_relation` | 知情者与患者的关系 | `single_choice` | 否 | 否 | — | 1:老伴 / 2:子女 / 3:其他 | 基线 P25 |
| `informant_relation_other` | 其他知情者关系 | `text` | 否 | 否 | informant_relation neq "3" | — | 基线 P25 |
| `symptoms[q1].present` | 近一个月的行为变化 / 妄想：（错误的观念如：认为别人偷他/她的东西？怀疑有人害他？怀疑配偶不忠？怀疑要遗弃他？） / 有无 | `single_choice` | 是 | 否 | — | 1:有 / 0:无 | 基线 P25 · 1 |
| `symptoms[q1].frequency` | 近一个月的行为变化 / 妄想：（错误的观念如：认为别人偷他/她的东西？怀疑有人害他？怀疑配偶不忠？怀疑要遗弃他？） / 发生频率 | `single_choice` | 是 | 否 | symptoms[q1].present neq "1" | 1:1 · 偶尔 / 2:2 · 经常 / 3:3 · 频繁 / 4:4 · 十分频繁 | 基线 P25 · 1 |
| `symptoms[q1].severity` | 近一个月的行为变化 / 妄想：（错误的观念如：认为别人偷他/她的东西？怀疑有人害他？怀疑配偶不忠？怀疑要遗弃他？） / 严重度 | `single_choice` | 是 | 否 | symptoms[q1].present neq "1" | 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 | 基线 P25 · 1 |
| `symptoms[q1].product` | 近一个月的行为变化 / 妄想：（错误的观念如：认为别人偷他/她的东西？怀疑有人害他？怀疑配偶不忠？怀疑要遗弃他？） / 发生频率×严重度 | `computed_readonly` | 否 | 是 | — | — | 基线 P25 · 1 |
| `symptoms[q1].distress` | 近一个月的行为变化 / 妄想：（错误的观念如：认为别人偷他/她的东西？怀疑有人害他？怀疑配偶不忠？怀疑要遗弃他？） / 痛苦度 | `single_choice` | 是 | 否 | symptoms[q1].present neq "1" | 0:0 · 不苦恼 / 1:1 · 极轻度 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 重度 …(共6项) | 基线 P25 · 1 |
| `symptoms[q2].present` | 近一个月的行为变化 / 幻觉：（视幻觉或听幻觉？看到或听到不存在的东西或声音？和实际不存在的人说话？） / 有无 | `single_choice` | 是 | 否 | — | 1:有 / 0:无 | 基线 P25 · 2 |
| `symptoms[q2].frequency` | 近一个月的行为变化 / 幻觉：（视幻觉或听幻觉？看到或听到不存在的东西或声音？和实际不存在的人说话？） / 发生频率 | `single_choice` | 是 | 否 | symptoms[q2].present neq "1" | 1:1 · 偶尔 / 2:2 · 经常 / 3:3 · 频繁 / 4:4 · 十分频繁 | 基线 P25 · 2 |
| `symptoms[q2].severity` | 近一个月的行为变化 / 幻觉：（视幻觉或听幻觉？看到或听到不存在的东西或声音？和实际不存在的人说话？） / 严重度 | `single_choice` | 是 | 否 | symptoms[q2].present neq "1" | 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 | 基线 P25 · 2 |
| `symptoms[q2].product` | 近一个月的行为变化 / 幻觉：（视幻觉或听幻觉？看到或听到不存在的东西或声音？和实际不存在的人说话？） / 发生频率×严重度 | `computed_readonly` | 否 | 是 | — | — | 基线 P25 · 2 |
| `symptoms[q2].distress` | 近一个月的行为变化 / 幻觉：（视幻觉或听幻觉？看到或听到不存在的东西或声音？和实际不存在的人说话？） / 痛苦度 | `single_choice` | 是 | 否 | symptoms[q2].present neq "1" | 0:0 · 不苦恼 / 1:1 · 极轻度 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 重度 …(共6项) | 基线 P25 · 2 |
| `symptoms[q3].present` | 近一个月的行为变化 / 激越/攻击性：（拒绝别人的帮助？难以驾驭？固执？向别人大喊大叫？大骂别人？） / 有无 | `single_choice` | 是 | 否 | — | 1:有 / 0:无 | 基线 P25 · 3 |
| `symptoms[q3].frequency` | 近一个月的行为变化 / 激越/攻击性：（拒绝别人的帮助？难以驾驭？固执？向别人大喊大叫？大骂别人？） / 发生频率 | `single_choice` | 是 | 否 | symptoms[q3].present neq "1" | 1:1 · 偶尔 / 2:2 · 经常 / 3:3 · 频繁 / 4:4 · 十分频繁 | 基线 P25 · 3 |
| `symptoms[q3].severity` | 近一个月的行为变化 / 激越/攻击性：（拒绝别人的帮助？难以驾驭？固执？向别人大喊大叫？大骂别人？） / 严重度 | `single_choice` | 是 | 否 | symptoms[q3].present neq "1" | 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 | 基线 P25 · 3 |
| `symptoms[q3].product` | 近一个月的行为变化 / 激越/攻击性：（拒绝别人的帮助？难以驾驭？固执？向别人大喊大叫？大骂别人？） / 发生频率×严重度 | `computed_readonly` | 否 | 是 | — | — | 基线 P25 · 3 |
| `symptoms[q3].distress` | 近一个月的行为变化 / 激越/攻击性：（拒绝别人的帮助？难以驾驭？固执？向别人大喊大叫？大骂别人？） / 痛苦度 | `single_choice` | 是 | 否 | symptoms[q3].present neq "1" | 0:0 · 不苦恼 / 1:1 · 极轻度 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 重度 …(共6项) | 基线 P25 · 3 |
| `symptoms[q4].present` | 近一个月的行为变化 / 抑郁/心境恶劣：（说或表现出伤心或情绪低落？哭泣？） / 有无 | `single_choice` | 是 | 否 | — | 1:有 / 0:无 | 基线 P25 · 4 |
| `symptoms[q4].frequency` | 近一个月的行为变化 / 抑郁/心境恶劣：（说或表现出伤心或情绪低落？哭泣？） / 发生频率 | `single_choice` | 是 | 否 | symptoms[q4].present neq "1" | 1:1 · 偶尔 / 2:2 · 经常 / 3:3 · 频繁 / 4:4 · 十分频繁 | 基线 P25 · 4 |
| `symptoms[q4].severity` | 近一个月的行为变化 / 抑郁/心境恶劣：（说或表现出伤心或情绪低落？哭泣？） / 严重度 | `single_choice` | 是 | 否 | symptoms[q4].present neq "1" | 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 | 基线 P25 · 4 |
| `symptoms[q4].product` | 近一个月的行为变化 / 抑郁/心境恶劣：（说或表现出伤心或情绪低落？哭泣？） / 发生频率×严重度 | `computed_readonly` | 否 | 是 | — | — | 基线 P25 · 4 |
| `symptoms[q4].distress` | 近一个月的行为变化 / 抑郁/心境恶劣：（说或表现出伤心或情绪低落？哭泣？） / 痛苦度 | `single_choice` | 是 | 否 | symptoms[q4].present neq "1" | 0:0 · 不苦恼 / 1:1 · 极轻度 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 重度 …(共6项) | 基线 P25 · 4 |
| `symptoms[q5].present` | 近一个月的行为变化 / 焦虑：（与照料者分开后不安？精神紧张的表现如呼吸急促、叹气、不能放松或感觉紧张？对将来的事情担心？） / 有无 | `single_choice` | 是 | 否 | — | 1:有 / 0:无 | 基线 P25 · 5 |
| `symptoms[q5].frequency` | 近一个月的行为变化 / 焦虑：（与照料者分开后不安？精神紧张的表现如呼吸急促、叹气、不能放松或感觉紧张？对将来的事情担心？） / 发生频率 | `single_choice` | 是 | 否 | symptoms[q5].present neq "1" | 1:1 · 偶尔 / 2:2 · 经常 / 3:3 · 频繁 / 4:4 · 十分频繁 | 基线 P25 · 5 |
| `symptoms[q5].severity` | 近一个月的行为变化 / 焦虑：（与照料者分开后不安？精神紧张的表现如呼吸急促、叹气、不能放松或感觉紧张？对将来的事情担心？） / 严重度 | `single_choice` | 是 | 否 | symptoms[q5].present neq "1" | 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 | 基线 P25 · 5 |
| `symptoms[q5].product` | 近一个月的行为变化 / 焦虑：（与照料者分开后不安？精神紧张的表现如呼吸急促、叹气、不能放松或感觉紧张？对将来的事情担心？） / 发生频率×严重度 | `computed_readonly` | 否 | 是 | — | — | 基线 P25 · 5 |
| `symptoms[q5].distress` | 近一个月的行为变化 / 焦虑：（与照料者分开后不安？精神紧张的表现如呼吸急促、叹气、不能放松或感觉紧张？对将来的事情担心？） / 痛苦度 | `single_choice` | 是 | 否 | symptoms[q5].present neq "1" | 0:0 · 不苦恼 / 1:1 · 极轻度 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 重度 …(共6项) | 基线 P25 · 5 |
| `symptoms[q6].present` | 近一个月的行为变化 / 情感高涨/欣快：（过于高兴、感觉过于良好？对别人的并不觉得有趣的事情感到幽默并开怀大笑？与情景场合不符的欢乐？） / 有无 | `single_choice` | 是 | 否 | — | 1:有 / 0:无 | 基线 P25 · 6 |
| `symptoms[q6].frequency` | 近一个月的行为变化 / 情感高涨/欣快：（过于高兴、感觉过于良好？对别人的并不觉得有趣的事情感到幽默并开怀大笑？与情景场合不符的欢乐？） / 发生频率 | `single_choice` | 是 | 否 | symptoms[q6].present neq "1" | 1:1 · 偶尔 / 2:2 · 经常 / 3:3 · 频繁 / 4:4 · 十分频繁 | 基线 P25 · 6 |
| `symptoms[q6].severity` | 近一个月的行为变化 / 情感高涨/欣快：（过于高兴、感觉过于良好？对别人的并不觉得有趣的事情感到幽默并开怀大笑？与情景场合不符的欢乐？） / 严重度 | `single_choice` | 是 | 否 | symptoms[q6].present neq "1" | 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 | 基线 P25 · 6 |
| `symptoms[q6].product` | 近一个月的行为变化 / 情感高涨/欣快：（过于高兴、感觉过于良好？对别人的并不觉得有趣的事情感到幽默并开怀大笑？与情景场合不符的欢乐？） / 发生频率×严重度 | `computed_readonly` | 否 | 是 | — | — | 基线 P25 · 6 |
| `symptoms[q6].distress` | 近一个月的行为变化 / 情感高涨/欣快：（过于高兴、感觉过于良好？对别人的并不觉得有趣的事情感到幽默并开怀大笑？与情景场合不符的欢乐？） / 痛苦度 | `single_choice` | 是 | 否 | symptoms[q6].present neq "1" | 0:0 · 不苦恼 / 1:1 · 极轻度 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 重度 …(共6项) | 基线 P25 · 6 |
| `symptoms[q7].present` | 近一个月的行为变化 / 情感淡漠：（对以前感兴趣的活动丧失兴趣？对别人的活动和计划漠不关心？自发活动比以前少？） / 有无 | `single_choice` | 是 | 否 | — | 1:有 / 0:无 | 基线 P25 · 7 |
| `symptoms[q7].frequency` | 近一个月的行为变化 / 情感淡漠：（对以前感兴趣的活动丧失兴趣？对别人的活动和计划漠不关心？自发活动比以前少？） / 发生频率 | `single_choice` | 是 | 否 | symptoms[q7].present neq "1" | 1:1 · 偶尔 / 2:2 · 经常 / 3:3 · 频繁 / 4:4 · 十分频繁 | 基线 P25 · 7 |
| `symptoms[q7].severity` | 近一个月的行为变化 / 情感淡漠：（对以前感兴趣的活动丧失兴趣？对别人的活动和计划漠不关心？自发活动比以前少？） / 严重度 | `single_choice` | 是 | 否 | symptoms[q7].present neq "1" | 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 | 基线 P25 · 7 |
| `symptoms[q7].product` | 近一个月的行为变化 / 情感淡漠：（对以前感兴趣的活动丧失兴趣？对别人的活动和计划漠不关心？自发活动比以前少？） / 发生频率×严重度 | `computed_readonly` | 否 | 是 | — | — | 基线 P25 · 7 |
| `symptoms[q7].distress` | 近一个月的行为变化 / 情感淡漠：（对以前感兴趣的活动丧失兴趣？对别人的活动和计划漠不关心？自发活动比以前少？） / 痛苦度 | `single_choice` | 是 | 否 | symptoms[q7].present neq "1" | 0:0 · 不苦恼 / 1:1 · 极轻度 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 重度 …(共6项) | 基线 P25 · 7 |
| `symptoms[q8].present` | 近一个月的行为变化 / 去抑制：（行为突兀，如与陌生人讲话，自来熟？说话不顾及别人的感受？说一些粗话或谈论性？而以前他/她不会说这些） / 有无 | `single_choice` | 是 | 否 | — | 1:有 / 0:无 | 基线 P25 · 8 |
| `symptoms[q8].frequency` | 近一个月的行为变化 / 去抑制：（行为突兀，如与陌生人讲话，自来熟？说话不顾及别人的感受？说一些粗话或谈论性？而以前他/她不会说这些） / 发生频率 | `single_choice` | 是 | 否 | symptoms[q8].present neq "1" | 1:1 · 偶尔 / 2:2 · 经常 / 3:3 · 频繁 / 4:4 · 十分频繁 | 基线 P25 · 8 |
| `symptoms[q8].severity` | 近一个月的行为变化 / 去抑制：（行为突兀，如与陌生人讲话，自来熟？说话不顾及别人的感受？说一些粗话或谈论性？而以前他/她不会说这些） / 严重度 | `single_choice` | 是 | 否 | symptoms[q8].present neq "1" | 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 | 基线 P25 · 8 |
| `symptoms[q8].product` | 近一个月的行为变化 / 去抑制：（行为突兀，如与陌生人讲话，自来熟？说话不顾及别人的感受？说一些粗话或谈论性？而以前他/她不会说这些） / 发生频率×严重度 | `computed_readonly` | 否 | 是 | — | — | 基线 P25 · 8 |
| `symptoms[q8].distress` | 近一个月的行为变化 / 去抑制：（行为突兀，如与陌生人讲话，自来熟？说话不顾及别人的感受？说一些粗话或谈论性？而以前他/她不会说这些） / 痛苦度 | `single_choice` | 是 | 否 | symptoms[q8].present neq "1" | 0:0 · 不苦恼 / 1:1 · 极轻度 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 重度 …(共6项) | 基线 P25 · 8 |
| `symptoms[q9].present` | 近一个月的行为变化 / 易激惹/不稳定：（不耐烦或疯狂的举动？对延误无法忍受？对计划中的活动不能耐心等待？突然暴动？） / 有无 | `single_choice` | 是 | 否 | — | 1:有 / 0:无 | 基线 P26 · 9 |
| `symptoms[q9].frequency` | 近一个月的行为变化 / 易激惹/不稳定：（不耐烦或疯狂的举动？对延误无法忍受？对计划中的活动不能耐心等待？突然暴动？） / 发生频率 | `single_choice` | 是 | 否 | symptoms[q9].present neq "1" | 1:1 · 偶尔 / 2:2 · 经常 / 3:3 · 频繁 / 4:4 · 十分频繁 | 基线 P26 · 9 |
| `symptoms[q9].severity` | 近一个月的行为变化 / 易激惹/不稳定：（不耐烦或疯狂的举动？对延误无法忍受？对计划中的活动不能耐心等待？突然暴动？） / 严重度 | `single_choice` | 是 | 否 | symptoms[q9].present neq "1" | 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 | 基线 P26 · 9 |
| `symptoms[q9].product` | 近一个月的行为变化 / 易激惹/不稳定：（不耐烦或疯狂的举动？对延误无法忍受？对计划中的活动不能耐心等待？突然暴动？） / 发生频率×严重度 | `computed_readonly` | 否 | 是 | — | — | 基线 P26 · 9 |
| `symptoms[q9].distress` | 近一个月的行为变化 / 易激惹/不稳定：（不耐烦或疯狂的举动？对延误无法忍受？对计划中的活动不能耐心等待？突然暴动？） / 痛苦度 | `single_choice` | 是 | 否 | symptoms[q9].present neq "1" | 0:0 · 不苦恼 / 1:1 · 极轻度 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 重度 …(共6项) | 基线 P26 · 9 |
| `symptoms[q10].present` | 近一个月的行为变化 / 异常运动行为：（反复进行无意义的活动，如围着房屋转圈、摆弄纽扣、用绳子包扎捆绑等？无目的的活动，多动？） / 有无 | `single_choice` | 是 | 否 | — | 1:有 / 0:无 | 基线 P26 · 10 |
| `symptoms[q10].frequency` | 近一个月的行为变化 / 异常运动行为：（反复进行无意义的活动，如围着房屋转圈、摆弄纽扣、用绳子包扎捆绑等？无目的的活动，多动？） / 发生频率 | `single_choice` | 是 | 否 | symptoms[q10].present neq "1" | 1:1 · 偶尔 / 2:2 · 经常 / 3:3 · 频繁 / 4:4 · 十分频繁 | 基线 P26 · 10 |
| `symptoms[q10].severity` | 近一个月的行为变化 / 异常运动行为：（反复进行无意义的活动，如围着房屋转圈、摆弄纽扣、用绳子包扎捆绑等？无目的的活动，多动？） / 严重度 | `single_choice` | 是 | 否 | symptoms[q10].present neq "1" | 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 | 基线 P26 · 10 |
| `symptoms[q10].product` | 近一个月的行为变化 / 异常运动行为：（反复进行无意义的活动，如围着房屋转圈、摆弄纽扣、用绳子包扎捆绑等？无目的的活动，多动？） / 发生频率×严重度 | `computed_readonly` | 否 | 是 | — | — | 基线 P26 · 10 |
| `symptoms[q10].distress` | 近一个月的行为变化 / 异常运动行为：（反复进行无意义的活动，如围着房屋转圈、摆弄纽扣、用绳子包扎捆绑等？无目的的活动，多动？） / 痛苦度 | `single_choice` | 是 | 否 | symptoms[q10].present neq "1" | 0:0 · 不苦恼 / 1:1 · 极轻度 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 重度 …(共6项) | 基线 P26 · 10 |
| `symptoms[q11].present` | 近一个月的行为变化 / 睡眠/夜间行为：（晚上把别人弄醒？早晨很早起床？白天频繁打盹？） / 有无 | `single_choice` | 是 | 否 | — | 1:有 / 0:无 | 基线 P26 · 11 |
| `symptoms[q11].frequency` | 近一个月的行为变化 / 睡眠/夜间行为：（晚上把别人弄醒？早晨很早起床？白天频繁打盹？） / 发生频率 | `single_choice` | 是 | 否 | symptoms[q11].present neq "1" | 1:1 · 偶尔 / 2:2 · 经常 / 3:3 · 频繁 / 4:4 · 十分频繁 | 基线 P26 · 11 |
| `symptoms[q11].severity` | 近一个月的行为变化 / 睡眠/夜间行为：（晚上把别人弄醒？早晨很早起床？白天频繁打盹？） / 严重度 | `single_choice` | 是 | 否 | symptoms[q11].present neq "1" | 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 | 基线 P26 · 11 |
| `symptoms[q11].product` | 近一个月的行为变化 / 睡眠/夜间行为：（晚上把别人弄醒？早晨很早起床？白天频繁打盹？） / 发生频率×严重度 | `computed_readonly` | 否 | 是 | — | — | 基线 P26 · 11 |
| `symptoms[q11].distress` | 近一个月的行为变化 / 睡眠/夜间行为：（晚上把别人弄醒？早晨很早起床？白天频繁打盹？） / 痛苦度 | `single_choice` | 是 | 否 | symptoms[q11].present neq "1" | 0:0 · 不苦恼 / 1:1 · 极轻度 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 重度 …(共6项) | 基线 P26 · 11 |
| `symptoms[q12].present` | 近一个月的行为变化 / 食欲和进食障碍：（体重增加？体重减轻？喜欢食物的口味发生变化？） / 有无 | `single_choice` | 是 | 否 | — | 1:有 / 0:无 | 基线 P26 · 12 |
| `symptoms[q12].frequency` | 近一个月的行为变化 / 食欲和进食障碍：（体重增加？体重减轻？喜欢食物的口味发生变化？） / 发生频率 | `single_choice` | 是 | 否 | symptoms[q12].present neq "1" | 1:1 · 偶尔 / 2:2 · 经常 / 3:3 · 频繁 / 4:4 · 十分频繁 | 基线 P26 · 12 |
| `symptoms[q12].severity` | 近一个月的行为变化 / 食欲和进食障碍：（体重增加？体重减轻？喜欢食物的口味发生变化？） / 严重度 | `single_choice` | 是 | 否 | symptoms[q12].present neq "1" | 1:1 · 轻度 / 2:2 · 中度 / 3:3 · 重度 | 基线 P26 · 12 |
| `symptoms[q12].product` | 近一个月的行为变化 / 食欲和进食障碍：（体重增加？体重减轻？喜欢食物的口味发生变化？） / 发生频率×严重度 | `computed_readonly` | 否 | 是 | — | — | 基线 P26 · 12 |
| `symptoms[q12].distress` | 近一个月的行为变化 / 食欲和进食障碍：（体重增加？体重减轻？喜欢食物的口味发生变化？） / 痛苦度 | `single_choice` | 是 | 否 | symptoms[q12].present neq "1" | 0:0 · 不苦恼 / 1:1 · 极轻度 / 2:2 · 轻度 / 3:3 · 中度 / 4:4 · 重度 …(共6项) | 基线 P26 · 12 |
| `symptom_total` | 总分（发生频率×严重度） | `computed_readonly` | 否 | 是 | — | — | 基线 P26 · 13 |
| `distress_total` | 总分（痛苦度） | `computed_readonly` | 否 | 是 | — | — | 基线 P26 · 13 |

### faq — 功能活动问卷（FAQ）（14 字段）

- **分类**：日常功能与睡眠评估 ｜ **计分策略**：`custom` ｜ **作答角色**：`informant` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：是

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `informant_present` | 知情者是否在现场？ | `single_choice` | 否 | 否 | — | 1:是 / 2:否 | 基线 P24 |
| `informant_relation` | 知情者与患者的关系 | `single_choice` | 否 | 否 | — | 1:老伴 / 2:子女 / 3:其他 | 基线 P24 |
| `informant_relation_other` | 请填写知情者与患者的具体关系 | `text` | 否 | 否 | informant_relation neq "3" | — | 基线 P24 |
| `q1` | 使用电话或手机 | `single_choice` | 是 | 否 | — | 0:没有任何困难，能独立完成，不需他人帮助 / 1:有些困难，需要他人指导或监督 / 2:需要帮助才能完成，部分依赖 / 3:本人无法完成，或完全由他人代替完成 | 基线 P24 · 1 |
| `q2` | 整理家庭物品井井有条、不凌乱 | `single_choice` | 是 | 否 | — | 0:没有任何困难，能独立完成，不需他人帮助 / 1:有些困难，需要他人指导或监督 / 2:需要帮助才能完成，部分依赖 / 3:本人无法完成，或完全由他人代替完成 | 基线 P24 · 2 |
| `q3` | 自行购物（如购买衣服、食品及家庭用品） | `single_choice` | 是 | 否 | — | 0:没有任何困难，能独立完成，不需他人帮助 / 1:有些困难，需要他人指导或监督 / 2:需要帮助才能完成，部分依赖 / 3:本人无法完成，或完全由他人代替完成 | 基线 P24 · 3 |
| `q4` | 参加需技巧性的游戏或活动（如：打扑克、下棋、打麻将、绘画、摄影、集邮、书法、木工） | `single_choice` | 是 | 否 | — | 0:没有任何困难，能独立完成，不需他人帮助 / 1:有些困难，需要他人指导或监督 / 2:需要帮助才能完成，部分依赖 / 3:本人无法完成，或完全由他人代替完成 | 基线 P24 · 4 |
| `q5` | 使用各种电器（如电视、空调、微波炉、电饭煲） | `single_choice` | 是 | 否 | — | 0:没有任何困难，能独立完成，不需他人帮助 / 1:有些困难，需要他人指导或监督 / 2:需要帮助才能完成，部分依赖 / 3:本人无法完成，或完全由他人代替完成 | 基线 P24 · 5 |
| `q6` | 准备和烧一顿饭菜（包括加工蔬菜、使用炉子、调味品用量恰当） | `single_choice` | 是 | 否 | — | 0:没有任何困难，能独立完成，不需他人帮助 / 1:有些困难，需要他人指导或监督 / 2:需要帮助才能完成，部分依赖 / 3:本人无法完成，或完全由他人代替完成 | 基线 P24 · 6 |
| `q7` | 关心和了解新鲜事物（国家大事或邻居中发生的重要事情） | `single_choice` | 是 | 否 | — | 0:没有任何困难，能独立完成，不需他人帮助 / 1:有些困难，需要他人指导或监督 / 2:需要帮助才能完成，部分依赖 / 3:本人无法完成，或完全由他人代替完成 | 基线 P24 · 7 |
| `q8` | 持续一小时以上注意力集中地看电视或小说，或收听收音机并能理解、评论或讨论其内容 | `single_choice` | 是 | 否 | — | 0:没有任何困难，能独立完成，不需他人帮助 / 1:有些困难，需要他人指导或监督 / 2:需要帮助才能完成，部分依赖 / 3:本人无法完成，或完全由他人代替完成 | 基线 P24 · 8 |
| `q9` | 记得重要的时间点（如领退休金日期、按时服药、接送幼儿等） | `single_choice` | 是 | 否 | — | 0:没有任何困难，能独立完成，不需他人帮助 / 1:有些困难，需要他人指导或监督 / 2:需要帮助才能完成，部分依赖 / 3:本人无法完成，或完全由他人代替完成 | 基线 P24 · 9 |
| `q10` | 独自外出活动或走亲访友（指较远距离、如相当于三站公共车辆的距离） | `single_choice` | 是 | 否 | — | 0:没有任何困难，能独立完成，不需他人帮助 / 1:有些困难，需要他人指导或监督 / 2:需要帮助才能完成，部分依赖 / 3:本人无法完成，或完全由他人代替完成 | 基线 P24 · 10 |
| `total` | 总分 | `computed_readonly` | 否 | 是 | — | — | 基线 P24 |

### ecog — 日常认知量表（16 字段）

- **分类**：日常功能与睡眠评估 ｜ **计分策略**：`ecog_mean` ｜ **作答角色**：`informant` ｜ **双盲**：否 ｜ **患者屏**：否 ｜ **家属扫码**：是

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `informant_present` | 知情者是否在现场 | `single_choice` | 否 | 否 | — | 1:是 / 2:否 | 基线 P26 |
| `informant_relation` | 知情者与患者的关系 | `single_choice` | 否 | 否 | — | 1:老伴 / 2:子女 / 3:其他 | 基线 P26 |
| `informant_relation_other` | 其他知情者关系 | `text` | 否 | 否 | informant_relation neq "3" | — | 基线 P26 |
| `q1` | 记得自己把东西放在哪里 | `single_choice` | 是 | 否 | — | 1:比 10 年前的状况要好，或跟 10 年前差不多 / 2:好像差一点，或偶尔差一点 / 3:肯定差一点 / 4:差多了，或明显减退 | 基线 P26 · 1 |
| `q2` | 记得今天是几号或星期几 | `single_choice` | 是 | 否 | — | 1:比 10 年前的状况要好，或跟 10 年前差不多 / 2:好像差一点，或偶尔差一点 / 3:肯定差一点 / 4:差多了，或明显减退 | 基线 P26 · 2 |
| `q3` | 能听懂口头的指令 | `single_choice` | 是 | 否 | — | 1:比 10 年前的状况要好，或跟 10 年前差不多 / 2:好像差一点，或偶尔差一点 / 3:肯定差一点 / 4:差多了，或明显减退 | 基线 P26 · 3 |
| `q4` | 在与人交谈中能正确表达自己的想法 | `single_choice` | 是 | 否 | — | 1:比 10 年前的状况要好，或跟 10 年前差不多 / 2:好像差一点，或偶尔差一点 / 3:肯定差一点 / 4:差多了，或明显减退 | 基线 P26 · 4 |
| `q5` | 能看着地图找到一个新地方 | `single_choice` | 是 | 否 | — | 1:比 10 年前的状况要好，或跟 10 年前差不多 / 2:好像差一点，或偶尔差一点 / 3:肯定差一点 / 4:差多了，或明显减退 | 基线 P26 · 5 |
| `q6` | 到去过很多次的地方时，能认得路 | `single_choice` | 是 | 否 | — | 1:比 10 年前的状况要好，或跟 10 年前差不多 / 2:好像差一点，或偶尔差一点 / 3:肯定差一点 / 4:差多了，或明显减退 | 基线 P26 · 6 |
| `q7` | 能预计天气的变化，并根据变化调整自己的计划 | `single_choice` | 是 | 否 | — | 1:比 10 年前的状况要好，或跟 10 年前差不多 / 2:好像差一点，或偶尔差一点 / 3:肯定差一点 / 4:差多了，或明显减退 | 基线 P26 · 7 |
| `q8` | 对可能要发生的事情预先做好应对计划（未雨绸缪） | `single_choice` | 是 | 否 | — | 1:比 10 年前的状况要好，或跟 10 年前差不多 / 2:好像差一点，或偶尔差一点 / 3:肯定差一点 / 4:差多了，或明显减退 | 基线 P26 · 8 |
| `q9` | 保持工作和生活环境的整洁 | `single_choice` | 是 | 否 | — | 1:比 10 年前的状况要好，或跟 10 年前差不多 / 2:好像差一点，或偶尔差一点 / 3:肯定差一点 / 4:差多了，或明显减退 | 基线 P26 · 9 |
| `q10` | 准确、有条不紊地记账而不出错 | `single_choice` | 是 | 否 | — | 1:比 10 年前的状况要好，或跟 10 年前差不多 / 2:好像差一点，或偶尔差一点 / 3:肯定差一点 / 4:差多了，或明显减退 | 基线 P26 · 10 |
| `q11` | 能同时做两件事（比如一边看电视一边打毛线） | `single_choice` | 是 | 否 | — | 1:比 10 年前的状况要好，或跟 10 年前差不多 / 2:好像差一点，或偶尔差一点 / 3:肯定差一点 / 4:差多了，或明显减退 | 基线 P26 · 11 |
| `q12` | 烧饭或工作的同时能说话 | `single_choice` | 是 | 否 | — | 1:比 10 年前的状况要好，或跟 10 年前差不多 / 2:好像差一点，或偶尔差一点 / 3:肯定差一点 / 4:差多了，或明显减退 | 基线 P26 · 12 |
| `item_sum` | 表内总分 | `computed_readonly` | 否 | 是 | — | — | 基线 P26 |

### psqi — 匹茨堡睡眠质量指数量表（PSQI）（34 字段）

- **分类**：日常功能与睡眠评估 ｜ **计分策略**：`psqi_global` ｜ **作答角色**：`mixed` ｜ **双盲**：否 ｜ **患者屏**：是 ｜ **家属扫码**：是

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `q1` | 过去 1 个月，你晚上通常几点上床睡觉？ | `time` | 是 | 否 | — | — | 基线 P27 · 1 |
| `q2` | 近 1 个月，从上床到睡着通常需要几分钟？ | `integer` | 是 | 否 | — | [0..1440] 分钟 | 基线 P27 · 2 |
| `q3` | 过去 1 个月，你早上通常几点起床？ | `time` | 是 | 否 | — | — | 基线 P27 · 3 |
| `q4` | 近 1 个月，每晚通常实际睡了几小时？不包括躺在床上没睡着的时间。 | `integer` | 是 | 否 | — | [..86400] 秒 | 基线 P27 · 4 |
| `q5a` | 入睡困难（30 分钟内不能入睡） | `single_choice` | 是 | 否 | — | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P27 · 5a |
| `q5b` | 夜间易醒或早醒 | `single_choice` | 是 | 否 | — | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P27 · 5b |
| `q5c` | 夜间去厕所 | `single_choice` | 是 | 否 | — | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P27 · 5c |
| `q5d` | 呼吸不畅 | `single_choice` | 是 | 否 | — | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P27 · 5d |
| `q5e` | 咳嗽或鼾声高 | `single_choice` | 是 | 否 | — | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P27 · 5e |
| `q5f` | 感觉冷 | `single_choice` | 是 | 否 | — | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P27 · 5f |
| `q5g` | 感觉热 | `single_choice` | 是 | 否 | — | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P27 · 5g |
| `q5h` | 做噩梦 | `single_choice` | 是 | 否 | — | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P27 · 5h |
| `q5i` | 疼痛不适 | `single_choice` | 是 | 否 | — | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P27 · 5i |
| `q5j` | 其它影响睡眠的事情 | `single_choice` | 是 | 否 | — | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P27 · 5j |
| `q5j_description` | 请说明其他影响睡眠的事情 | `text` | 否 | 否 | q5j not_in ["2","3","4"] | — | 基线 P27 · 5j |
| `q6` | 近 1 个月，总的来说，你觉得睡眠质量怎么样？ | `single_choice` | 是 | 否 | — | 1:很好 / 2:较好 / 3:较差 / 4:很差 | 基线 P27 · 6 |
| `q7` | 近 1 个月，你多久用一次药物帮助睡眠？医生开的药和在药店买的药都算。 | `single_choice` | 是 | 否 | — | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P27 · 7 |
| `q8` | 近 1 个月，你在开车、吃饭或参加社会活动时，多久会有一次难以保持清醒的情况？ | `single_choice` | 是 | 否 | — | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P28 · 8 |
| `q9` | 近 1 个月，你做事情时有精力不足的情况吗？ | `single_choice` | 是 | 否 | — | 1:没有 / 2:偶尔有 / 3:有时有 / 4:经常有 | 基线 P28 · 9 |
| `q10` | 你有睡眠同伴（包括配偶等）或室友吗？ | `single_choice` | 是 | 否 | — | 1:没有睡眠同伴，也没有室友 / 2:同伴或室友睡在另一个房间 / 3:同伴在同一房间但不睡同床 / 4:同伴在同一床上 | 基线 P28 · 10 |
| `partner_a` | 近 1 个月，患者睡觉时大声打鼾的频率 | `single_choice` | 否 | 否 | q10 not_in ["2","3","4"] | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P28 · 10a |
| `partner_b` | 近 1 个月，患者睡觉时呼吸长时间停顿的频率 | `single_choice` | 否 | 否 | q10 not_in ["2","3","4"] | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P28 · 10b |
| `partner_c` | 近 1 个月，患者睡觉时腿部抽动或痉挛的频率 | `single_choice` | 否 | 否 | q10 not_in ["2","3","4"] | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P28 · 10c |
| `partner_d` | 近 1 个月，患者睡觉时辨不清方向或出现混乱的频率 | `single_choice` | 否 | 否 | q10 not_in ["2","3","4"] | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P28 · 10d |
| `partner_e` | 近 1 个月，患者出现其他睡不安宁情况的频率 | `single_choice` | 否 | 否 | q10 not_in ["2","3","4"] | 1:无 / 2:每周不到 1 次 / 3:每周 1–2 次 / 4:每周 3 次或更多 | 基线 P28 · 10e |
| `partner_e_description` | 请描述患者睡不安宁的其他表现 | `text` | 否 | 否 | q10 not_in ["2","3","4"] OR partner_e not_in ["2","3","4"] | — | 基线 P28 · 10e |
| `sleep_quality_score` | 睡眠质量得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P28 |
| `sleep_latency_score` | 入睡时间得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P28 |
| `sleep_duration_score` | 睡眠时间得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P28 |
| `sleep_efficiency_score` | 睡眠效率得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P28 |
| `sleep_disturbances_score` | 睡眠障碍得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P28 |
| `sleeping_medication_score` | 催眠药物得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P28 |
| `daytime_dysfunction_score` | 日间功能障碍得分 | `computed_readonly` | 否 | 是 | — | — | 基线 P28 |
| `total_score` | 总分 | `computed_readonly` | 否 | 是 | — | — | 基线 P28 |

### rbdsq — 快速眼动睡眠期行为障碍量表（RBDSQ）（15 字段）

- **分类**：日常功能与睡眠评估 ｜ **计分策略**：`custom` ｜ **作答角色**：`mixed` ｜ **双盲**：否 ｜ **患者屏**：是 ｜ **家属扫码**：是

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `q1` | 我有时做很生动的梦 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P28 · 1 |
| `q2` | 我的梦里常出现攻击或暴力行为 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P28 · 2 |
| `q3` | 我睡着后所做的动作大部分与我的梦境一致 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P28 · 3 |
| `q4` | 我知道睡着时我的手或脚会动 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P28 · 4 |
| `q5` | 患者睡着时曾伤到或险些伤到自己或床伴 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P28 · 5 |
| `q6` | 患者过去或现在睡着时，是否出现过以下任一种情况？ | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P29 · 6 |
| `q6_1` | 患者睡着时说梦话、大声哭喊、咒骂或大笑 | `single_choice` | 是 | 否 | q6 neq "1" | 1:是 / 0:否 | 基线 P29 · 6.1 |
| `q6_2` | 患者睡着时突发肢体大动作，如打斗 | `single_choice` | 是 | 否 | q6 neq "1" | 1:是 / 0:否 | 基线 P29 · 6.2 |
| `q6_3` | 患者睡着时做出不必要的手势或复杂动作，如挥手、敬礼、拍蚊子或把手伸到床外 | `single_choice` | 是 | 否 | q6 neq "1" | 1:是 / 0:否 | 基线 P29 · 6.3 |
| `q6_4` | 患者睡着时有东西掉下床，如床头灯、书或眼镜 | `single_choice` | 是 | 否 | q6 neq "1" | 1:是 / 0:否 | 基线 P29 · 6.4 |
| `q7` | 我曾被自己睡着后做出的动作惊醒 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P29 · 7 |
| `q8` | 醒后梦的大部分内容我记得很清楚 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P29 · 8 |
| `q9` | 我的睡眠常受上述情况影响 | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P29 · 9 |
| `q10` | 我曾患或正患神经系统疾病（如脑卒中，脑外伤后帕金森综合征，不安腿综合征，发作性睡病，抑郁，癫痫，脑炎等） | `single_choice` | 是 | 否 | — | 1:是 / 0:否 | 基线 P29 · 10 |
| `total_score` | 总分（0–13 分） | `computed_readonly` | 否 | 是 | — | — | 基线 P29 |

### ess — 爱泼沃斯嗜睡量表（8 字段）

- **分类**：日常功能与睡眠评估 ｜ **计分策略**：`sum` ｜ **作答角色**：`patient` ｜ **双盲**：否 ｜ **患者屏**：是 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `situations[q1].response` | 八种情境下打瞌睡的可能性 / 坐着阅读书刊时 | `single_choice` | 是 | 否 | — | 0:不会打瞌睡 / 1:打瞌睡的可能性很小 / 2:打瞌睡的可能性中等 / 3:很可能打瞌睡 | 基线 P29 · 1 |
| `situations[q2].response` | 八种情境下打瞌睡的可能性 / 看电视时 | `single_choice` | 是 | 否 | — | 0:不会打瞌睡 / 1:打瞌睡的可能性很小 / 2:打瞌睡的可能性中等 / 3:很可能打瞌睡 | 基线 P29 · 2 |
| `situations[q3].response` | 八种情境下打瞌睡的可能性 / 在沉闷公共场所坐着不动时(如剧场、开会) | `single_choice` | 是 | 否 | — | 0:不会打瞌睡 / 1:打瞌睡的可能性很小 / 2:打瞌睡的可能性中等 / 3:很可能打瞌睡 | 基线 P29 · 3 |
| `situations[q4].response` | 八种情境下打瞌睡的可能性 / 连续乘坐汽车 1 小时无间断 | `single_choice` | 是 | 否 | — | 0:不会打瞌睡 / 1:打瞌睡的可能性很小 / 2:打瞌睡的可能性中等 / 3:很可能打瞌睡 | 基线 P29 · 4 |
| `situations[q5].response` | 八种情境下打瞌睡的可能性 / 条件允许情况下，下午躺下休息时 | `single_choice` | 是 | 否 | — | 0:不会打瞌睡 / 1:打瞌睡的可能性很小 / 2:打瞌睡的可能性中等 / 3:很可能打瞌睡 | 基线 P29 · 5 |
| `situations[q6].response` | 八种情境下打瞌睡的可能性 / 坐着与人谈话时 | `single_choice` | 是 | 否 | — | 0:不会打瞌睡 / 1:打瞌睡的可能性很小 / 2:打瞌睡的可能性中等 / 3:很可能打瞌睡 | 基线 P29 · 6 |
| `situations[q7].response` | 八种情境下打瞌睡的可能性 / 未饮酒午餐后安静地坐着 | `single_choice` | 是 | 否 | — | 0:不会打瞌睡 / 1:打瞌睡的可能性很小 / 2:打瞌睡的可能性中等 / 3:很可能打瞌睡 | 基线 P29 · 7 |
| `situations[q8].response` | 八种情境下打瞌睡的可能性 / 遇到堵车，在停车的几分钟里 | `single_choice` | 是 | 否 | — | 0:不会打瞌睡 / 1:打瞌睡的可能性很小 / 2:打瞌睡的可能性中等 / 3:很可能打瞌睡 | 基线 P29 · 8 |

### handedness — 爱丁堡利手量表（11 字段）

- **分类**：利手与情景参照 ｜ **计分策略**：`custom` ｜ **作答角色**：`patient` ｜ **双盲**：否 ｜ **患者屏**：是 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `movements[write].hand` | 各项动作的用手情况 / 写字 / 用手情况 | `single_choice` | 是 | 否 | — | 2/0:左手（左 2 分，右 0 分） / 1/1:左右手均可（各 1 分） / 0/2:右手（左 0 分，右 2 分） | 基线 P14 · F11.1 |
| `movements[draw].hand` | 各项动作的用手情况 / 画画 / 用手情况 | `single_choice` | 是 | 否 | — | 2/0:左手（左 2 分，右 0 分） / 1/1:左右手均可（各 1 分） / 0/2:右手（左 0 分，右 2 分） | 基线 P14 · F11.2 |
| `movements[throw].hand` | 各项动作的用手情况 / 扔东西 / 用手情况 | `single_choice` | 是 | 否 | — | 2/0:左手（左 2 分，右 0 分） / 1/1:左右手均可（各 1 分） / 0/2:右手（左 0 分，右 2 分） | 基线 P14 · F11.3 |
| `movements[scissors].hand` | 各项动作的用手情况 / 用剪子 / 用手情况 | `single_choice` | 是 | 否 | — | 2/0:左手（左 2 分，右 0 分） / 1/1:左右手均可（各 1 分） / 0/2:右手（左 0 分，右 2 分） | 基线 P14 · F11.4 |
| `movements[brush].hand` | 各项动作的用手情况 / 刷牙 / 用手情况 | `single_choice` | 是 | 否 | — | 2/0:左手（左 2 分，右 0 分） / 1/1:左右手均可（各 1 分） / 0/2:右手（左 0 分，右 2 分） | 基线 P14 · F11.5 |
| `movements[knife].hand` | 各项动作的用手情况 / 用刀子 / 用手情况 | `single_choice` | 是 | 否 | — | 2/0:左手（左 2 分，右 0 分） / 1/1:左右手均可（各 1 分） / 0/2:右手（左 0 分，右 2 分） | 基线 P14 · F11.6 |
| `movements[spoon].hand` | 各项动作的用手情况 / 用勺子 / 用手情况 | `single_choice` | 是 | 否 | — | 2/0:左手（左 2 分，右 0 分） / 1/1:左右手均可（各 1 分） / 0/2:右手（左 0 分，右 2 分） | 基线 P14 · F11.7 |
| `movements[comb].hand` | 各项动作的用手情况 / 梳头 / 用手情况 | `single_choice` | 是 | 否 | — | 2/0:左手（左 2 分，右 0 分） / 1/1:左右手均可（各 1 分） / 0/2:右手（左 0 分，右 2 分） | 基线 P14 · F11.8 |
| `movements[match].hand` | 各项动作的用手情况 / 划火柴 / 用手情况 | `single_choice` | 是 | 否 | — | 2/0:左手（左 2 分，右 0 分） / 1/1:左右手均可（各 1 分） / 0/2:右手（左 0 分，右 2 分） | 基线 P14 · F11.9 |
| `movements[lid].hand` | 各项动作的用手情况 / 打开瓶盖 / 用手情况 | `single_choice` | 是 | 否 | — | 2/0:左手（左 2 分，右 0 分） / 1/1:左右手均可（各 1 分） / 0/2:右手（左 0 分，右 2 分） | 基线 P14 · F11.10 |
| `laterality_index` | 利手指数（量表得分） | `computed_readonly` | 否 | 是 | — | — | 基线 P14 · H1 |

### scenario — 情景选择题（6 字段）

- **分类**：利手与情景参照 ｜ **计分策略**：`none` ｜ **作答角色**：`patient` ｜ **双盲**：否 ｜ **患者屏**：是 ｜ **家属扫码**：否

| 字段编码 | 标签 | 控件类型 | 必填 | 派生 | 条件跳题 | 值域/选项 | 原件页码 |
|---|---|---|---:|---:|---|---|---|
| `cognitive_1.severity` | 认知情景 · 张亮 / 您认为，张亮在集中注意力或记东西方面有没有困难？程度如何？ | `single_choice` | 是 | 否 | — | 1:None 没有 / 2:Mild 轻微 / 3:Moderate 中等 / 4:Severe 严重 / 5:Extreme 非常严重 | 基线 P31 · 1 |
| `cognitive_3.severity` | 认知情景 · 刘军 / 您认为，在过去一个月内，刘军在集中注意力或记东西方面有没有困难？程度如何？ | `single_choice` | 是 | 否 | — | 1:None 没有 / 2:Mild 轻微 / 3:Moderate 中等 / 4:Severe 严重 / 5:Extreme 非常严重 | 基线 P31 · 3 |
| `cognitive_4.severity` | 认知情景 · 李伟 / 您认为，李伟在集中注意力或记东西方面有没有困难？程度如何？ | `single_choice` | 是 | 否 | — | 1:None 没有 / 2:Mild 轻微 / 3:Moderate 中等 / 4:Severe 严重 / 5:Extreme 非常严重 | 基线 P31 · 4 |
| `emotional_1.severity` | 情绪情景 · 唐静 / 您认为，在过去一个月内，她有没有感觉到悲伤、消沉或抑郁？程度如何？ | `single_choice` | 是 | 否 | — | 1:None 没有 / 2:Mild 轻微 / 3:Moderate 中等 / 4:Severe 严重 / 5:Extreme 非常严重 | 基线 P32 · 1 |
| `emotional_2.severity` | 情绪情景 · 李峰 / 您认为，在过去一个月内，他有没有感觉到悲伤、消沉或抑郁？程度如何？ | `single_choice` | 是 | 否 | — | 1:None 没有 / 2:Mild 轻微 / 3:Moderate 中等 / 4:Severe 严重 / 5:Extreme 非常严重 | 基线 P32 · 2 |
| `emotional_3.severity` | 情绪情景 · 郑波 / 您认为，在过去一个月内，他有没有感觉到悲伤、消沉或抑郁？程度如何？ | `single_choice` | 是 | 否 | — | 1:None 没有 / 2:Mild 轻微 / 3:Moderate 中等 / 4:Severe 严重 / 5:Extreme 非常严重 | 基线 P32 · 3 |

# 数据集

本目录定义 `ad-shared-dataset/1.0.0` 班级共享格式，并提供 G01–G10 合成黄金病例及两种外部组导入演示。先看 [Schema 说明](schema/README.md)；黄金数据的字段和限制见 [Golden Dataset](golden/README.md)。

校验与重建：`python scripts/validate_datasets.py`；`python scripts/validate_datasets.py --generate`。外部 CSV 示例带 UTF-8 BOM、中文/英文别名列、乱序和一条评估量表缺失行，用于演示宽容映射后报告错误行；不得静默丢弃错误。精简 JSON 示例展示映射前的形状。

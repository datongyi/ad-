-- AD 认知评估工作台演示种子数据（均为虚构样例，仅用于本机演示与建库验证）
-- A 院 MoCA-B 仅含三项作答，保留为无分草稿。B 院 CDR 示例保留同题冲突。
BEGIN TRANSACTION;
INSERT INTO "assessments" VALUES('A','A-SYN-MOCA-1','SYN-007','V-A-001','MoCA-B','2026-12-10T09:00:00.000Z','draft',NULL,1);
INSERT INTO "assessments" VALUES('B','B-SYN-CDR-1','SYN-007','V-B-001','CDR','2026-12-11T10:00:00.000Z','draft',NULL,0);
INSERT INTO "conflicts" VALUES('ebe5347d-0249-4ad7-8e60-e99745870ff9','B','B-SYN-CDR-1','cdr.1','ev-b-3',NULL,NULL,NULL);
INSERT INTO "events" VALUES(1,'A','ev-a-1','A-SYN-MOCA-1','exec','{"assessment":"A-SYN-MOCA-1","base":null,"device":"demo-tablet-a","id":"ev-a-1","key":"exec","kind":"MoCA-B","patient":"SYN-007","site":"A","time":"2026-12-10T09:00:00.000Z","value":"完全按顺序","visit":"V-A-001"}','6fc1576d2b1454a9ca9ffd5fa98fa3d3edf05ce2b819258c857dd69ffe3e26f6','apply','ev-a-1');
INSERT INTO "events" VALUES(2,'A','ev-a-2','A-SYN-MOCA-1','delay.0','{"assessment":"A-SYN-MOCA-1","base":null,"device":"demo-tablet-a","id":"ev-a-2","key":"delay.0","kind":"MoCA-B","patient":"SYN-007","site":"A","time":"2026-12-10T09:05:00.000Z","value":"自由找回","visit":"V-A-001"}','c6849fdf1748b273bc407c900e3514f5355e39f6ca7cde1d8165d070d7e88e72','apply','ev-a-2');
INSERT INTO "events" VALUES(3,'A','ev-a-3','A-SYN-MOCA-1','delay.1','{"assessment":"A-SYN-MOCA-1","base":null,"device":"demo-tablet-a","id":"ev-a-3","key":"delay.1","kind":"MoCA-B","patient":"SYN-007","site":"A","time":"2026-12-10T09:06:00.000Z","value":"分类提示后找回","visit":"V-A-001"}','c191d1f8252a03cdb6c7d0a0fe41e9e2312c482fa34228a45891a1d1eb9fc859','apply','ev-a-3');
INSERT INTO "events" VALUES(5,'A','ev-a-5','A-SYN-MOCA-1','__researchConsent','{"assessment":"A-SYN-MOCA-1","base":null,"device":"demo-tablet-a","id":"ev-a-5","key":"__researchConsent","kind":"MoCA-B","patient":"SYN-007","site":"A","time":"2026-12-10T09:11:00.000Z","value":true,"visit":"V-A-001"}','e7d5f071f03af77efbe411539a3eb8e1a6c242c39d8795b004b4da37a5b310ee','apply','ev-a-5');
INSERT INTO "events" VALUES(7,'B','ev-b-1','B-SYN-CDR-1','cdr.0','{"assessment":"B-SYN-CDR-1","base":null,"device":"demo-tablet-b1","id":"ev-b-1","key":"cdr.0","kind":"CDR","patient":"SYN-007","site":"B","time":"2026-12-11T10:00:00.000Z","value":0.5,"visit":"V-B-001"}','72c2e77551bc92539154f0769ce2f18690e7676ccf5b7bd7dbfd4a611b6e9822','apply','ev-b-1');
INSERT INTO "events" VALUES(8,'B','ev-b-2','B-SYN-CDR-1','cdr.1','{"assessment":"B-SYN-CDR-1","base":null,"device":"demo-tablet-b1","id":"ev-b-2","key":"cdr.1","kind":"CDR","patient":"SYN-007","site":"B","time":"2026-12-11T10:02:00.000Z","value":1,"visit":"V-B-001"}','3b9b33f548b5c4a54b9fa216afdc8831db776aef1027d4f773fb1bd26864d8d2','apply','ev-b-2');
INSERT INTO "events" VALUES(9,'B','ev-b-3','B-SYN-CDR-1','cdr.1','{"assessment":"B-SYN-CDR-1","base":null,"device":"demo-tablet-b2","id":"ev-b-3","key":"cdr.1","kind":"CDR","patient":"SYN-007","site":"B","time":"2026-12-11T10:03:00.000Z","value":0.5,"visit":"V-B-001"}','c7236593d769d80407f94e8616e054e92f6b3d4155edd0e382617973b2681cb9','conflict','ev-b-3');
INSERT INTO "heads" VALUES('A','A-SYN-MOCA-1','exec','ev-a-1','"完全按顺序"');
INSERT INTO "heads" VALUES('A','A-SYN-MOCA-1','delay.0','ev-a-2','"自由找回"');
INSERT INTO "heads" VALUES('A','A-SYN-MOCA-1','delay.1','ev-a-3','"分类提示后找回"');
INSERT INTO "heads" VALUES('A','A-SYN-MOCA-1','__researchConsent','ev-a-5','true');
INSERT INTO "heads" VALUES('B','B-SYN-CDR-1','cdr.0','ev-b-1','0.5');
INSERT INTO "heads" VALUES('B','B-SYN-CDR-1','cdr.1','ev-b-2','1');
INSERT INTO "shared_dataset_imports" VALUES('f58a6890-2e2c-4cd7-87f9-08e5a4022025','demo-seed-pkg-1','207831320ed821f81924fc89d85b96a8ab3b0e4c1aa46f45d56efd4809019e37','demo-seed','standard_json',2,'imported','2026-12-16T10:09:15Z');
INSERT INTO "shared_dataset_records" VALUES(1,'f58a6890-2e2c-4cd7-87f9-08e5a4022025','{"details":{"scenario":"G01 正常认知基线"},"patient_code":"SYN-G01","scale":"MoCA-B","score":27.0,"site_id":"SITE-A","status":"completed","visit_date":"2026-12-01"}');
INSERT INTO "shared_dataset_records" VALUES(2,'f58a6890-2e2c-4cd7-87f9-08e5a4022025','{"details":{"scenario":"G08 六域冲突待裁决"},"patient_code":"SYN-G08","scale":"CDR","score":4.0,"site_id":"SITE-B","status":"unknown","visit_date":"2026-12-08"}');
COMMIT;

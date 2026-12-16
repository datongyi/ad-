-- 知衡 · AD 认知评估离线工作台合成演示种子（禁止用于真实临床部署）
-- 包含：A 院已签核 MoCA-B（含真实可校验 SHA-256 快照）、B 院同号异人 CDR 并发冲突示例、班级共享数据集隔离导入样例。
BEGIN TRANSACTION;
INSERT INTO "assessments" VALUES('A','A-SYN-MOCA-1','SYN-007','V-A-001','MoCA-B','2026-12-10T09:00:00.000Z','signed',24.0,1);
INSERT INTO "assessments" VALUES('B','B-SYN-CDR-1','SYN-007','V-B-001','CDR','2026-12-11T10:00:00.000Z','draft',NULL,0);
INSERT INTO "conflicts" VALUES('ebe5347d-0249-4ad7-8e60-e99745870ff9','B','B-SYN-CDR-1','cdr.1','ev-b-3',NULL,NULL,NULL);
INSERT INTO "events" VALUES(1,'A','ev-a-1','A-SYN-MOCA-1','exec','{"assessment":"A-SYN-MOCA-1","base":null,"device":"demo-tablet-a","id":"ev-a-1","key":"exec","kind":"MoCA-B","patient":"SYN-007","site":"A","time":"2026-12-10T09:00:00.000Z","value":"完全按顺序","visit":"V-A-001"}','6fc1576d2b1454a9ca9ffd5fa98fa3d3edf05ce2b819258c857dd69ffe3e26f6','apply','ev-a-1');
INSERT INTO "events" VALUES(2,'A','ev-a-2','A-SYN-MOCA-1','delay.0','{"assessment":"A-SYN-MOCA-1","base":null,"device":"demo-tablet-a","id":"ev-a-2","key":"delay.0","kind":"MoCA-B","patient":"SYN-007","site":"A","time":"2026-12-10T09:05:00.000Z","value":"自由找回","visit":"V-A-001"}','c6849fdf1748b273bc407c900e3514f5355e39f6ca7cde1d8165d070d7e88e72','apply','ev-a-2');
INSERT INTO "events" VALUES(3,'A','ev-a-3','A-SYN-MOCA-1','delay.1','{"assessment":"A-SYN-MOCA-1","base":null,"device":"demo-tablet-a","id":"ev-a-3","key":"delay.1","kind":"MoCA-B","patient":"SYN-007","site":"A","time":"2026-12-10T09:06:00.000Z","value":"分类提示后找回","visit":"V-A-001"}','c191d1f8252a03cdb6c7d0a0fe41e9e2312c482fa34228a45891a1d1eb9fc859','apply','ev-a-3');
INSERT INTO "events" VALUES(4,'A','ev-a-4','A-SYN-MOCA-1','__score','{"assessment":"A-SYN-MOCA-1","base":null,"device":"demo-tablet-a","id":"ev-a-4","key":"__score","kind":"MoCA-B","patient":"SYN-007","site":"A","time":"2026-12-10T09:10:00.000Z","value":24,"visit":"V-A-001"}','3c8f71075893c40042dd197a4c1d66cd1925a8c79f997d4e2c781de27eeea400','apply','ev-a-4');
INSERT INTO "events" VALUES(5,'A','ev-a-5','A-SYN-MOCA-1','__researchConsent','{"assessment":"A-SYN-MOCA-1","base":null,"device":"demo-tablet-a","id":"ev-a-5","key":"__researchConsent","kind":"MoCA-B","patient":"SYN-007","site":"A","time":"2026-12-10T09:11:00.000Z","value":true,"visit":"V-A-001"}','e7d5f071f03af77efbe411539a3eb8e1a6c242c39d8795b004b4da37a5b310ee','apply','ev-a-5');
INSERT INTO "events" VALUES(6,'A','ev-a-6','A-SYN-MOCA-1','__status','{"assessment":"A-SYN-MOCA-1","base":null,"device":"demo-tablet-a","id":"ev-a-6","key":"__status","kind":"MoCA-B","patient":"SYN-007","site":"A","time":"2026-12-10T09:12:00.000Z","value":"signed","visit":"V-A-001"}','0672cee7803aa5ac42ce0d01aeebffe85089560d3a313efdb152e4a47de1102d','apply','ev-a-6');
INSERT INTO "events" VALUES(7,'B','ev-b-1','B-SYN-CDR-1','cdr.0','{"assessment":"B-SYN-CDR-1","base":null,"device":"demo-tablet-b1","id":"ev-b-1","key":"cdr.0","kind":"CDR","patient":"SYN-007","site":"B","time":"2026-12-11T10:00:00.000Z","value":0.5,"visit":"V-B-001"}','72c2e77551bc92539154f0769ce2f18690e7676ccf5b7bd7dbfd4a611b6e9822','apply','ev-b-1');
INSERT INTO "events" VALUES(8,'B','ev-b-2','B-SYN-CDR-1','cdr.1','{"assessment":"B-SYN-CDR-1","base":null,"device":"demo-tablet-b1","id":"ev-b-2","key":"cdr.1","kind":"CDR","patient":"SYN-007","site":"B","time":"2026-12-11T10:02:00.000Z","value":1,"visit":"V-B-001"}','3b9b33f548b5c4a54b9fa216afdc8831db776aef1027d4f773fb1bd26864d8d2','apply','ev-b-2');
INSERT INTO "events" VALUES(9,'B','ev-b-3','B-SYN-CDR-1','cdr.1','{"assessment":"B-SYN-CDR-1","base":null,"device":"demo-tablet-b2","id":"ev-b-3","key":"cdr.1","kind":"CDR","patient":"SYN-007","site":"B","time":"2026-12-11T10:03:00.000Z","value":0.5,"visit":"V-B-001"}','c7236593d769d80407f94e8616e054e92f6b3d4155edd0e382617973b2681cb9','conflict','ev-b-3');
INSERT INTO "heads" VALUES('A','A-SYN-MOCA-1','exec','ev-a-1','"完全按顺序"');
INSERT INTO "heads" VALUES('A','A-SYN-MOCA-1','delay.0','ev-a-2','"自由找回"');
INSERT INTO "heads" VALUES('A','A-SYN-MOCA-1','delay.1','ev-a-3','"分类提示后找回"');
INSERT INTO "heads" VALUES('A','A-SYN-MOCA-1','__score','ev-a-4','24');
INSERT INTO "heads" VALUES('A','A-SYN-MOCA-1','__researchConsent','ev-a-5','true');
INSERT INTO "heads" VALUES('A','A-SYN-MOCA-1','__status','ev-a-6','"signed"');
INSERT INTO "heads" VALUES('B','B-SYN-CDR-1','cdr.0','ev-b-1','0.5');
INSERT INTO "heads" VALUES('B','B-SYN-CDR-1','cdr.1','ev-b-2','1');
INSERT INTO "shared_dataset_imports" VALUES('f58a6890-2e2c-4cd7-87f9-08e5a4022025','demo-seed-pkg-1','207831320ed821f81924fc89d85b96a8ab3b0e4c1aa46f45d56efd4809019e37','demo-seed','standard_json',2,'imported','2026-12-16T10:09:15Z');
INSERT INTO "shared_dataset_records" VALUES(1,'f58a6890-2e2c-4cd7-87f9-08e5a4022025','{"details":{"scenario":"G01 正常认知基线"},"patient_code":"SYN-G01","scale":"MoCA-B","score":27.0,"site_id":"SITE-A","status":"completed","visit_date":"2026-12-01"}');
INSERT INTO "shared_dataset_records" VALUES(2,'f58a6890-2e2c-4cd7-87f9-08e5a4022025','{"details":{"scenario":"G08 六域冲突待裁决"},"patient_code":"SYN-G08","scale":"CDR","score":4.0,"site_id":"SITE-B","status":"unknown","visit_date":"2026-12-08"}');
INSERT INTO "signatures" VALUES('A','A-SYN-MOCA-1','ev-a-6','fdfb2fbbd37e92b1b9e6a8017ba75a4ccbdc4d78f15d023aa3b79dc4bf9d220c','[{"id":"ev-a-5","k":"__researchConsent","v":"true"},{"id":"ev-a-4","k":"__score","v":"24"},{"id":"ev-a-6","k":"__status","v":"\"signed\""},{"id":"ev-a-2","k":"delay.0","v":"\"自由找回\""},{"id":"ev-a-3","k":"delay.1","v":"\"分类提示后找回\""},{"id":"ev-a-1","k":"exec","v":"\"完全按顺序\""}]');
COMMIT;

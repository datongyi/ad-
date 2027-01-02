-- v1.0.0 public contract smoke seed. All identifiers and answers are synthetic.
PRAGMA foreign_keys = ON;
BEGIN;
INSERT INTO scale_response(hospital_id,response_id,patient_id,scale_code,assessment_date,revision)
VALUES ('DEMO-A','response-demo-1','patient-demo-1','mocab','2026-12-16',1);
INSERT INTO scale_result(hospital_id,response_id,field_code,purpose,value_type,value,answer_state)
VALUES
 ('DEMO-A','response-demo-1','executive_score','response','number','1','answered'),
 ('DEMO-A','response-demo-1','total_score','derived','number','24','answered'),
 ('DEMO-A','response-demo-1','payment_errors','response','text',NULL,'blank');
COMMIT;

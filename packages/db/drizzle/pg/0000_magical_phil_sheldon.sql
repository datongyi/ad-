CREATE TABLE "answer_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hospital_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"item_code" varchar(64) NOT NULL,
	"answer_status" varchar(32) NOT NULL,
	"raw_value" jsonb,
	"item_score" numeric(10, 4),
	"prompt_level" integer,
	"response_ms" integer,
	"is_current" boolean DEFAULT true NOT NULL,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_scores" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hospital_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"scale_code" varchar(64) NOT NULL,
	"total_score" numeric(10, 4),
	"exact_fraction" varchar(64),
	"subscores_json" jsonb NOT NULL,
	"cutoff_flag" varchar(64),
	"needs_review" boolean DEFAULT false NOT NULL,
	"engine_version" varchar(32) NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_scores_assessment_id_unique" UNIQUE("assessment_id")
);
--> statement-breakpoint
CREATE TABLE "assessments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hospital_id" uuid NOT NULL,
	"visit_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"scale_version_id" uuid NOT NULL,
	"scale_code" varchar(64) NOT NULL,
	"rater_id" uuid NOT NULL,
	"second_rater_id" uuid,
	"reviewer_id" uuid,
	"delivery_mode" varchar(32) DEFAULT 'clinician_direct' NOT NULL,
	"status" varchar(24) DEFAULT 'draft' NOT NULL,
	"last_item_code" varchar(64),
	"paused_at" timestamp with time zone,
	"elapsed_ms" integer DEFAULT 0 NOT NULL,
	"signed_hash" text,
	"signed_signature" text,
	"signed_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hospital_id" uuid NOT NULL,
	"actor_id" uuid,
	"device_id" varchar(128),
	"action_type" varchar(48) NOT NULL,
	"target_type" varchar(64) NOT NULL,
	"target_id" varchar(128),
	"diff_summary_json" jsonb,
	"prev_hash" varchar(64) NOT NULL,
	"record_hash" varchar(64) NOT NULL,
	"client_ip" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hospitals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(128) NOT NULL,
	"public_key" text,
	"rsa_public_key" text,
	"status" varchar(16) DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hospitals_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "media_files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hospital_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"item_code" varchar(64) NOT NULL,
	"media_type" varchar(24) NOT NULL,
	"storage_key" varchar(512) NOT NULL,
	"file_size" integer NOT NULL,
	"sha256" varchar(64) NOT NULL,
	"upload_status" varchar(24) DEFAULT 'local_encrypted' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patient_pii" (
	"patient_id" uuid PRIMARY KEY NOT NULL,
	"hospital_id" uuid NOT NULL,
	"full_name_enc" text NOT NULL,
	"birth_date_enc" text NOT NULL,
	"id_card_enc" text,
	"phone_enc" text,
	"address_enc" text,
	"informant_contact_enc" text,
	"key_version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patients" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hospital_id" uuid NOT NULL,
	"local_mrn" varchar(64) NOT NULL,
	"research_code" varchar(128) NOT NULL,
	"gender" varchar(16) NOT NULL,
	"birth_year" integer NOT NULL,
	"edu_years" real NOT NULL,
	"edu_level" varchar(32) NOT NULL,
	"default_informant_relation" varchar(64),
	"consent_research" boolean DEFAULT true NOT NULL,
	"consent_withdrawn_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patients_research_code_unique" UNIQUE("research_code")
);
--> statement-breakpoint
CREATE TABLE "scale_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scale_code" varchar(64) NOT NULL,
	"scale_name" varchar(128) NOT NULL,
	"version" varchar(32) NOT NULL,
	"schema_json" jsonb NOT NULL,
	"scoring_rules_json" jsonb NOT NULL,
	"checksum_sha256" varchar(64) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_outbox_conflicts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hospital_id" uuid NOT NULL,
	"record_type" varchar(16) NOT NULL,
	"entity_type" varchar(24) NOT NULL,
	"entity_id" uuid NOT NULL,
	"assessment_id" uuid,
	"item_code" varchar(64),
	"idempotency_key" uuid NOT NULL,
	"sync_seq" bigint,
	"base_version" integer DEFAULT 0 NOT NULL,
	"local_payload_json" jsonb NOT NULL,
	"server_payload_json" jsonb,
	"status" varchar(24) DEFAULT 'pending' NOT NULL,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_outbox_conflicts_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hospital_id" uuid NOT NULL,
	"username" varchar(64) NOT NULL,
	"password_hash" text NOT NULL,
	"display_name" varchar(64) NOT NULL,
	"role_code" varchar(32) NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"status" varchar(16) DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE "visits" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hospital_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"visit_no" integer NOT NULL,
	"visit_code" varchar(64) NOT NULL,
	"visit_date" date NOT NULL,
	"age_at_visit" real NOT NULL,
	"bundle_code" varchar(32),
	"informant_relation" varchar(64),
	"status" varchar(24) DEFAULT 'in_progress' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "answer_events" ADD CONSTRAINT "answer_events_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "answer_events" ADD CONSTRAINT "answer_events_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "answer_events" ADD CONSTRAINT "answer_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_scores" ADD CONSTRAINT "assessment_scores_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_scores" ADD CONSTRAINT "assessment_scores_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_scale_version_id_scale_versions_id_fk" FOREIGN KEY ("scale_version_id") REFERENCES "public"."scale_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_rater_id_users_id_fk" FOREIGN KEY ("rater_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_second_rater_id_users_id_fk" FOREIGN KEY ("second_rater_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_files" ADD CONSTRAINT "media_files_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_files" ADD CONSTRAINT "media_files_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_pii" ADD CONSTRAINT "patient_pii_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_pii" ADD CONSTRAINT "patient_pii_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_outbox_conflicts" ADD CONSTRAINT "sync_outbox_conflicts_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_outbox_conflicts" ADD CONSTRAINT "sync_outbox_conflicts_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_outbox_conflicts" ADD CONSTRAINT "sync_outbox_conflicts_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_hospital_id_hospitals_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."hospitals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_answer_current" ON "answer_events" USING btree ("assessment_id","item_code") WHERE "answer_events"."is_current" = true;--> statement-breakpoint
CREATE INDEX "idx_answer_hosp_item" ON "answer_events" USING btree ("hospital_id","item_code");--> statement-breakpoint
CREATE INDEX "idx_answer_assess_created" ON "answer_events" USING btree ("assessment_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_scores_hosp_scale_total" ON "assessment_scores" USING btree ("hospital_id","scale_code","total_score");--> statement-breakpoint
CREATE INDEX "idx_assess_hosp_status_upd" ON "assessments" USING btree ("hospital_id","status","updated_at");--> statement-breakpoint
CREATE INDEX "idx_assess_hosp_pat_upd" ON "assessments" USING btree ("hospital_id","patient_id","updated_at");--> statement-breakpoint
CREATE INDEX "idx_assess_hosp_visit_scale" ON "assessments" USING btree ("hospital_id","visit_id","scale_code");--> statement-breakpoint
CREATE INDEX "idx_audit_hosp_created" ON "audit_logs" USING btree ("hospital_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_audit_target" ON "audit_logs" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "idx_media_assess_item" ON "media_files" USING btree ("assessment_id","item_code");--> statement-breakpoint
CREATE INDEX "idx_media_hosp_status" ON "media_files" USING btree ("hospital_id","upload_status");--> statement-breakpoint
CREATE INDEX "idx_patient_pii_hosp" ON "patient_pii" USING btree ("hospital_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_patients_hosp_mrn" ON "patients" USING btree ("hospital_id","local_mrn");--> statement-breakpoint
CREATE INDEX "idx_patients_hosp_updated" ON "patients" USING btree ("hospital_id","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_scale_versions_code_ver" ON "scale_versions" USING btree ("scale_code","version");--> statement-breakpoint
CREATE INDEX "idx_sync_hosp_type_status" ON "sync_outbox_conflicts" USING btree ("hospital_id","record_type","status","created_at");--> statement-breakpoint
CREATE INDEX "idx_sync_hosp_seq" ON "sync_outbox_conflicts" USING btree ("hospital_id","sync_seq");--> statement-breakpoint
CREATE INDEX "idx_users_hosp_role" ON "users" USING btree ("hospital_id","role_code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_visits_hosp_pat_no" ON "visits" USING btree ("hospital_id","patient_id","visit_no");--> statement-breakpoint
CREATE INDEX "idx_visits_hosp_pat_date" ON "visits" USING btree ("hospital_id","patient_id","visit_date");
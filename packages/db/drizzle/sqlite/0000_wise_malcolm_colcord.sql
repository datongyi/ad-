CREATE TABLE `answer_events` (
	`id` text PRIMARY KEY NOT NULL,
	`hospital_id` text NOT NULL,
	`assessment_id` text NOT NULL,
	`item_code` text NOT NULL,
	`answer_status` text NOT NULL,
	`raw_value` text,
	`item_score` text,
	`prompt_level` integer,
	`response_ms` integer,
	`is_current` integer DEFAULT true NOT NULL,
	`actor_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`assessment_id`) REFERENCES `assessments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_answer_current` ON `answer_events` (`assessment_id`,`item_code`) WHERE "answer_events"."is_current" = 1;--> statement-breakpoint
CREATE INDEX `idx_answer_hosp_item` ON `answer_events` (`hospital_id`,`item_code`);--> statement-breakpoint
CREATE INDEX `idx_answer_assess_created` ON `answer_events` (`assessment_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `assessment_scores` (
	`id` text PRIMARY KEY NOT NULL,
	`hospital_id` text NOT NULL,
	`assessment_id` text NOT NULL,
	`scale_code` text NOT NULL,
	`total_score` text,
	`exact_fraction` text,
	`subscores_json` text NOT NULL,
	`cutoff_flag` text,
	`needs_review` integer DEFAULT false NOT NULL,
	`engine_version` text NOT NULL,
	`computed_at` text NOT NULL,
	FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`assessment_id`) REFERENCES `assessments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assessment_scores_assessment_id_unique` ON `assessment_scores` (`assessment_id`);--> statement-breakpoint
CREATE INDEX `idx_scores_hosp_scale_total` ON `assessment_scores` (`hospital_id`,`scale_code`,`total_score`);--> statement-breakpoint
CREATE TABLE `assessments` (
	`id` text PRIMARY KEY NOT NULL,
	`hospital_id` text NOT NULL,
	`visit_id` text NOT NULL,
	`patient_id` text NOT NULL,
	`scale_version_id` text NOT NULL,
	`scale_code` text NOT NULL,
	`rater_id` text NOT NULL,
	`second_rater_id` text,
	`reviewer_id` text,
	`delivery_mode` text DEFAULT 'clinician_direct' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`last_item_code` text,
	`paused_at` text,
	`elapsed_ms` integer DEFAULT 0 NOT NULL,
	`signed_hash` text,
	`signed_signature` text,
	`signed_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`scale_version_id`) REFERENCES `scale_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`rater_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`second_rater_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`reviewer_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_assess_hosp_status_upd` ON `assessments` (`hospital_id`,`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX `idx_assess_hosp_pat_upd` ON `assessments` (`hospital_id`,`patient_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `idx_assess_hosp_visit_scale` ON `assessments` (`hospital_id`,`visit_id`,`scale_code`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`hospital_id` text NOT NULL,
	`actor_id` text,
	`device_id` text,
	`action_type` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text,
	`diff_summary_json` text,
	`prev_hash` text NOT NULL,
	`record_hash` text NOT NULL,
	`client_ip` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_audit_hosp_created` ON `audit_logs` (`hospital_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_target` ON `audit_logs` (`target_type`,`target_id`);--> statement-breakpoint
CREATE TABLE `hospitals` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`public_key` text,
	`rsa_public_key` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hospitals_code_unique` ON `hospitals` (`code`);--> statement-breakpoint
CREATE TABLE `media_files` (
	`id` text PRIMARY KEY NOT NULL,
	`hospital_id` text NOT NULL,
	`assessment_id` text NOT NULL,
	`item_code` text NOT NULL,
	`media_type` text NOT NULL,
	`storage_key` text NOT NULL,
	`file_size` integer NOT NULL,
	`sha256` text NOT NULL,
	`upload_status` text DEFAULT 'local_encrypted' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`assessment_id`) REFERENCES `assessments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_media_assess_item` ON `media_files` (`assessment_id`,`item_code`);--> statement-breakpoint
CREATE INDEX `idx_media_hosp_status` ON `media_files` (`hospital_id`,`upload_status`);--> statement-breakpoint
CREATE TABLE `patient_pii` (
	`patient_id` text PRIMARY KEY NOT NULL,
	`hospital_id` text NOT NULL,
	`full_name_enc` text NOT NULL,
	`birth_date_enc` text NOT NULL,
	`id_card_enc` text,
	`phone_enc` text,
	`address_enc` text,
	`informant_contact_enc` text,
	`key_version` integer DEFAULT 1 NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_patient_pii_hosp` ON `patient_pii` (`hospital_id`);--> statement-breakpoint
CREATE TABLE `patients` (
	`id` text PRIMARY KEY NOT NULL,
	`hospital_id` text NOT NULL,
	`local_mrn` text NOT NULL,
	`research_code` text NOT NULL,
	`gender` text NOT NULL,
	`birth_year` integer NOT NULL,
	`edu_years` real NOT NULL,
	`edu_level` text NOT NULL,
	`default_informant_relation` text,
	`consent_research` integer DEFAULT true NOT NULL,
	`consent_withdrawn_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `patients_research_code_unique` ON `patients` (`research_code`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_patients_hosp_mrn` ON `patients` (`hospital_id`,`local_mrn`);--> statement-breakpoint
CREATE INDEX `idx_patients_hosp_updated` ON `patients` (`hospital_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `scale_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`scale_code` text NOT NULL,
	`scale_name` text NOT NULL,
	`version` text NOT NULL,
	`schema_json` text NOT NULL,
	`scoring_rules_json` text NOT NULL,
	`checksum_sha256` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_scale_versions_code_ver` ON `scale_versions` (`scale_code`,`version`);--> statement-breakpoint
CREATE TABLE `sync_outbox_conflicts` (
	`id` text PRIMARY KEY NOT NULL,
	`hospital_id` text NOT NULL,
	`record_type` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`assessment_id` text,
	`item_code` text,
	`idempotency_key` text NOT NULL,
	`sync_seq` integer,
	`base_version` integer DEFAULT 0 NOT NULL,
	`local_payload_json` text NOT NULL,
	`server_payload_json` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`retry_count` integer DEFAULT 0 NOT NULL,
	`resolved_by` text,
	`resolved_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`assessment_id`) REFERENCES `assessments`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`resolved_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sync_outbox_conflicts_idempotency_key_unique` ON `sync_outbox_conflicts` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_sync_hosp_type_status` ON `sync_outbox_conflicts` (`hospital_id`,`record_type`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_sync_hosp_seq` ON `sync_outbox_conflicts` (`hospital_id`,`sync_seq`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`hospital_id` text NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`display_name` text NOT NULL,
	`role_code` text NOT NULL,
	`failed_attempts` integer DEFAULT 0 NOT NULL,
	`locked_until` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE INDEX `idx_users_hosp_role` ON `users` (`hospital_id`,`role_code`);--> statement-breakpoint
CREATE TABLE `visits` (
	`id` text PRIMARY KEY NOT NULL,
	`hospital_id` text NOT NULL,
	`patient_id` text NOT NULL,
	`visit_no` integer NOT NULL,
	`visit_code` text NOT NULL,
	`visit_date` text NOT NULL,
	`age_at_visit` real NOT NULL,
	`bundle_code` text,
	`informant_relation` text,
	`status` text DEFAULT 'in_progress' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`hospital_id`) REFERENCES `hospitals`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_visits_hosp_pat_no` ON `visits` (`hospital_id`,`patient_id`,`visit_no`);--> statement-breakpoint
CREATE INDEX `idx_visits_hosp_pat_date` ON `visits` (`hospital_id`,`patient_id`,`visit_date`);
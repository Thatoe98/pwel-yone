CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` text NOT NULL,
	`action` text NOT NULL,
	`entity` text NOT NULL,
	`entity_id` integer,
	`detail` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `day_closings` (
	`date` text PRIMARY KEY NOT NULL,
	`closed_at` text NOT NULL,
	`reopened_at` text
);
--> statement-breakpoint
CREATE TABLE `dropoffs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`merchant_id` integer NOT NULL,
	`vehicle_no` text DEFAULT '' NOT NULL,
	`car_fee` integer DEFAULT 0 NOT NULL,
	`worker_fee` integer DEFAULT 0 NOT NULL,
	`misc_fee` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `dropoffs_merchant_idx` ON `dropoffs` (`merchant_id`);--> statement-breakpoint
CREATE TABLE `lots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`dropoff_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`weight_ticals` integer DEFAULT 0 NOT NULL,
	`merchant_price` integer,
	FOREIGN KEY (`dropoff_id`) REFERENCES `dropoffs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `lots_dropoff_idx` ON `lots` (`dropoff_id`);--> statement-breakpoint
CREATE TABLE `merchants` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`town` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`commission_bp` integer DEFAULT 500 NOT NULL,
	`payment_note` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`merchant_id` integer NOT NULL,
	`slip_id` integer NOT NULL,
	`voucher_no` text NOT NULL,
	`method` text NOT NULL,
	`amount` integer NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`voided` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`slip_id`) REFERENCES `slips`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `payments_slip_idx` ON `payments` (`slip_id`);--> statement-breakpoint
CREATE INDEX `payments_merchant_idx` ON `payments` (`merchant_id`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`tracks_count` integer DEFAULT true NOT NULL,
	`tracks_weight` integer DEFAULT true NOT NULL,
	`is_active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sales` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`lot_id` integer NOT NULL,
	`date` text NOT NULL,
	`sold_count` integer DEFAULT 0 NOT NULL,
	`sold_weight_ticals` integer DEFAULT 0 NOT NULL,
	`selling_price` integer DEFAULT 0 NOT NULL,
	`counted_remaining` integer,
	FOREIGN KEY (`lot_id`) REFERENCES `lots`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `sales_lot_idx` ON `sales` (`lot_id`);--> statement-breakpoint
CREATE INDEX `sales_date_idx` ON `sales` (`date`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `slip_lines` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slip_id` integer NOT NULL,
	`lot_id` integer NOT NULL,
	`price` integer NOT NULL,
	FOREIGN KEY (`slip_id`) REFERENCES `slips`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`lot_id`) REFERENCES `lots`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `slip_lines_slip_idx` ON `slip_lines` (`slip_id`);--> statement-breakpoint
CREATE TABLE `slips` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`serial_no` integer NOT NULL,
	`merchant_seq` integer NOT NULL,
	`date` text NOT NULL,
	`merchant_id` integer NOT NULL,
	`dropoff_id` integer NOT NULL,
	`car_fee` integer DEFAULT 0 NOT NULL,
	`worker_fee` integer DEFAULT 0 NOT NULL,
	`misc_fee` integer DEFAULT 0 NOT NULL,
	`commission_bp` integer NOT NULL,
	`voided` integer DEFAULT false NOT NULL,
	`void_reason` text,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`dropoff_id`) REFERENCES `dropoffs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `slips_serial_no_unique` ON `slips` (`serial_no`);--> statement-breakpoint
CREATE UNIQUE INDEX `slips_one_active_per_dropoff` ON `slips` (`dropoff_id`) WHERE "slips"."voided" = 0;--> statement-breakpoint
CREATE INDEX `slips_merchant_idx` ON `slips` (`merchant_id`);
CREATE TABLE `stock_adjustments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`lot_id` integer NOT NULL,
	`date` text NOT NULL,
	`count_delta` integer DEFAULT 0 NOT NULL,
	`weight_delta_ticals` integer DEFAULT 0 NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`lot_id`) REFERENCES `lots`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `stock_adjustments_lot_idx` ON `stock_adjustments` (`lot_id`);--> statement-breakpoint
ALTER TABLE `dropoffs` ADD `round_no` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `lots` ADD `amount_override` integer;--> statement-breakpoint
ALTER TABLE `lots` ADD `hidden` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `slip_lines` ADD `amount_override` integer;
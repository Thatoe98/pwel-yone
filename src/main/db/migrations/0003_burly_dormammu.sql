ALTER TABLE `slip_lines` ADD `count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `slip_lines` ADD `weight_ticals` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `slip_lines` ADD `commission_bp` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- slip lines now carry their own quantity and commission: copy them for slips already issued
UPDATE `slip_lines` SET
	`count` = (SELECT `count` FROM `lots` WHERE `lots`.`id` = `slip_lines`.`lot_id`),
	`weight_ticals` = (SELECT `weight_ticals` FROM `lots` WHERE `lots`.`id` = `slip_lines`.`lot_id`),
	`commission_bp` = (SELECT `commission_bp` FROM `slips` WHERE `slips`.`id` = `slip_lines`.`slip_id`);

CREATE TABLE `design_deduction` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`design_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`lines` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`design_id`) REFERENCES `design`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `design_deduction_design_uq` ON `design_deduction` (`design_id`);--> statement-breakpoint
CREATE TABLE `shopping_item` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`bead_id` text NOT NULL,
	`quantity` real NOT NULL,
	`unit` text NOT NULL,
	`bought_at` integer,
	`source_design_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`bead_id`) REFERENCES `bead`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_design_id`) REFERENCES `design`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shopping_item_user_bead_uq` ON `shopping_item` (`user_id`,`bead_id`);--> statement-breakpoint
ALTER TABLE `design` ADD `tracker_state` text;
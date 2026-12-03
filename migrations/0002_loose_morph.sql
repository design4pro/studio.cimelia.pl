CREATE TABLE `design` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`stitch` text NOT NULL,
	`bead_size` text NOT NULL,
	`bead_shape` text NOT NULL,
	`cols` integer NOT NULL,
	`rows` integer NOT NULL,
	`grid` text NOT NULL,
	`mask` text,
	`palette` text NOT NULL,
	`preview` text NOT NULL,
	`beadwork_length_mm` real NOT NULL,
	`revision` text NOT NULL,
	`wrist_cm` real,
	`ease_cm` real,
	`clasp_mm` real,
	`cord` text,
	`collection` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `design_user_updated_idx` ON `design` (`user_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `design_user_collection_idx` ON `design` (`user_id`,`collection`);
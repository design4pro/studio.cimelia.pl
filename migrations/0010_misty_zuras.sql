CREATE TABLE `stamp` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`stitch` text NOT NULL,
	`drop` integer NOT NULL,
	`cols` integer NOT NULL,
	`rows` integer NOT NULL,
	`cells` text NOT NULL,
	`from_fringe` integer NOT NULL,
	`colors` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `stamp_user_match_idx` ON `stamp` (`user_id`,`stitch`,`drop`);
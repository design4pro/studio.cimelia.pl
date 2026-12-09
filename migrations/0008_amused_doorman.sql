ALTER TABLE `design` ADD `loom_ending` text DEFAULT 'square' NOT NULL;--> statement-breakpoint
ALTER TABLE `design` ADD `warp_shown` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `design` ADD `warp_hex` text;
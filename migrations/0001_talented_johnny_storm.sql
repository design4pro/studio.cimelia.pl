CREATE TABLE `bead` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`brand` text,
	`series` text,
	`manufacturer_code` text,
	`shape` text,
	`size_label` text,
	`finish` text,
	`color_name` text,
	`color_family` text,
	`material` text,
	`color_hex` text,
	`color_source` text,
	`diameter_mm` real,
	`length_mm` real,
	`hole_mm` real,
	`beads_per_gram` real,
	`unit` text DEFAULT 'g' NOT NULL,
	`package_size` real,
	`price` real,
	`currency` text DEFAULT 'PLN',
	`supplier` text,
	`source_url` text,
	`image_key` text,
	`notes` text,
	`archived_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `bead_user_name_idx` ON `bead` (`user_id`,`name`);--> statement-breakpoint
CREATE INDEX `bead_user_archived_idx` ON `bead` (`user_id`,`archived_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `bead_user_brand_code_uq` ON `bead` (`user_id`,`brand`,`manufacturer_code`) WHERE "bead"."manufacturer_code" is not null;--> statement-breakpoint
ALTER TABLE `item` ADD `bead_id` text REFERENCES bead(id) ON UPDATE no action ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX `item_user_bead_uq` ON `item` (`user_id`,`bead_id`) WHERE "item"."bead_id" is not null;
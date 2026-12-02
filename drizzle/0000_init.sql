CREATE TABLE `lobbies` (
	`channel_id` text PRIMARY KEY NOT NULL,
	`guild_id` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`name_template` text,
	`activity_name_template` text,
	`placement` text,
	`category_id` text,
	`sort_order` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `lobbies_guild_idx` ON `lobbies` (`guild_id`);--> statement-breakpoint
CREATE TABLE `temp_channels` (
	`channel_id` text PRIMARY KEY NOT NULL,
	`guild_id` text NOT NULL,
	`lobby_channel_id` text NOT NULL,
	`number` integer NOT NULL,
	`owner_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `temp_channels_guild_idx` ON `temp_channels` (`guild_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `temp_channels_lobby_number_idx` ON `temp_channels` (`lobby_channel_id`,`number`);
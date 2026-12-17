CREATE TABLE `scenario_records` (
	`scenario` text NOT NULL,
	`collection` text NOT NULL,
	`id` text NOT NULL,
	`json` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`scenario`, `collection`, `id`)
);

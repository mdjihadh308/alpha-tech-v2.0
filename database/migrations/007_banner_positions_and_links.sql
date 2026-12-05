-- Safe non-destructive migration: add banner layout position, clickable destination URL, and target tab behavior
ALTER TABLE `banners`
  ADD COLUMN `position` ENUM('main_slider', 'side_top', 'side_bottom') NOT NULL DEFAULT 'main_slider' AFTER `cloudinary_public_id`,
  ADD COLUMN `destination_url` VARCHAR(512) NULL AFTER `category_id`,
  ADD COLUMN `open_in_new_tab` TINYINT(1) NOT NULL DEFAULT 0 AFTER `destination_url`,
  ADD KEY `idx_banners_position_enabled_order` (`enabled`, `position`, `display_order`);

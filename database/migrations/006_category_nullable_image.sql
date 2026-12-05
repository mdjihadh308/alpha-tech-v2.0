-- Safe non-destructive migration: allow categories without an uploaded image or when an admin removes a category image
ALTER TABLE `categories`
  MODIFY COLUMN `image_url` VARCHAR(512) NULL DEFAULT NULL;

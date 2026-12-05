-- Migration 001: Support guest checkout with nullable user_id and guest snapshot columns
-- Target: MySQL 8.0+ (alpha_tech)

USE `alpha_tech`;

ALTER TABLE `orders`
  DROP FOREIGN KEY `fk_orders_user`;

ALTER TABLE `orders`
  MODIFY COLUMN `user_id` VARCHAR(64) NULL,
  ADD COLUMN `guest_name` VARCHAR(150) NULL AFTER `user_id`,
  ADD COLUMN `guest_email` VARCHAR(191) NULL AFTER `guest_name`,
  ADD COLUMN `guest_phone` VARCHAR(32) NULL AFTER `guest_email`;

ALTER TABLE `orders`
  ADD CONSTRAINT `fk_orders_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

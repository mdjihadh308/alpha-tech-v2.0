-- Migration 003: Payment verification hardening, Confirmed order status, and single stock source of truth
-- Target: MySQL 8.0+ (alpha_tech)

USE `alpha_tech`;

-- 1. Orders: add 'Confirmed' to status ENUM and normalize payment_status default to 'unpaid'
ALTER TABLE `orders`
  MODIFY COLUMN `status` ENUM('Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled') NOT NULL DEFAULT 'Pending',
  MODIFY COLUMN `payment_status` ENUM('unpaid', 'paid', 'failed', 'refunded', 'Pending', 'Verified', 'Paid', 'Failed', 'Refunded') NOT NULL DEFAULT 'unpaid';

UPDATE `orders` SET `payment_status` = 'unpaid' WHERE `payment_status` = 'Pending';
UPDATE `orders` SET `payment_status` = 'paid' WHERE `payment_status` IN ('Verified', 'Paid');
UPDATE `orders` SET `payment_status` = 'failed' WHERE `payment_status` = 'Failed';
UPDATE `orders` SET `payment_status` = 'refunded' WHERE `payment_status` = 'Refunded';

ALTER TABLE `orders`
  MODIFY COLUMN `payment_status` ENUM('unpaid', 'paid', 'failed', 'refunded') NOT NULL DEFAULT 'unpaid';

-- 2. Payments: add trx_id and raw_response columns, normalize payment statuses to lowercase ('unpaid' default)
ALTER TABLE `payments`
  ADD COLUMN `trx_id` VARCHAR(128) NULL AFTER `sender_number`,
  ADD COLUMN `raw_response` JSON NULL AFTER `verified_at`,
  ADD KEY `idx_payments_trx_id` (`trx_id`),
  MODIFY COLUMN `status` ENUM('unpaid', 'paid', 'failed', 'refunded', 'Pending', 'Verified', 'Paid', 'Failed', 'Refunded') NOT NULL DEFAULT 'unpaid';

UPDATE `payments` SET `trx_id` = COALESCE(`trx_id`, `transaction_id`) WHERE `trx_id` IS NULL;
UPDATE `payments` SET `status` = 'unpaid' WHERE `status` = 'Pending';
UPDATE `payments` SET `status` = 'paid' WHERE `status` IN ('Verified', 'Paid');
UPDATE `payments` SET `status` = 'failed' WHERE `status` = 'Failed';
UPDATE `payments` SET `status` = 'refunded' WHERE `status` = 'Refunded';

ALTER TABLE `payments`
  MODIFY COLUMN `status` ENUM('unpaid', 'paid', 'failed', 'refunded') NOT NULL DEFAULT 'unpaid';

-- 3. Products: remove duplicate stock_remaining column (inventory.stock_qty is the single source of truth)
ALTER TABLE `products`
  DROP COLUMN `stock_remaining`;

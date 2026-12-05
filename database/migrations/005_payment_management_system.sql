-- ============================================================================
-- Migration 005: Alpha Tech Production Payment Management System
-- Adds payment_methods, payment_transactions, payment_refunds, payment_webhooks,
-- payment_audit_logs; safely expands orders & payments with 5 methods,
-- 7 canonical statuses, idempotency protection, and private proof storage.
-- Idempotent & non-destructive for MySQL 8.4.
-- ============================================================================

SET @db_name = DATABASE();

-- 1. Create `payment_methods` configuration table (no gateway secrets stored)
CREATE TABLE IF NOT EXISTS `payment_methods` (
  `code` ENUM('COD', 'MANUAL_BANK', 'bKash', 'Nagad', 'SSLCommerz') NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `name_bn` VARCHAR(120) NULL,
  `description` VARCHAR(512) NULL,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `mode` ENUM('offline', 'manual', 'gateway_disconnected', 'gateway_live') NOT NULL DEFAULT 'manual',
  `instructions` TEXT NULL,
  `account_details_json` JSON NULL,
  `display_order` INT NOT NULL DEFAULT 0,
  `updated_by` VARCHAR(64) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`code`),
  KEY `idx_payment_methods_enabled_order` (`enabled`, `display_order`),
  CONSTRAINT `fk_payment_methods_updater` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed default 5 payment methods if missing (preserving any existing admin edits)
INSERT IGNORE INTO `payment_methods`
  (`code`, `name`, `name_bn`, `description`, `enabled`, `mode`, `instructions`, `account_details_json`, `display_order`)
VALUES
  (
    'COD',
    'Cash on Delivery',
    'ক্যাশ অন ডেলিভারি',
    'Pay with cash upon receiving your order from our courier.',
    1,
    'offline',
    'Pay the exact invoice amount in cash to the delivery rider upon arrival.',
    JSON_OBJECT('settlementType', 'courier_cash'),
    1
  ),
  (
    'MANUAL_BANK',
    'Manual Bank Transfer',
    'ম্যানুয়াল ব্যাংক ট্রান্সফার',
    'Transfer directly to our corporate bank account and upload your deposit slip or receipt for admin verification.',
    1,
    'manual',
    'Transfer the exact total to the bank account below, then submit your reference number and upload proof of transfer.',
    JSON_OBJECT(
      'bankName', 'Dutch-Bangla Bank PLC',
      'accountName', 'Alpha Tech Hardware',
      'accountNumber', '101-110-0048291',
      'branchName', 'Gulshan Avenue Branch',
      'routingNumber', '090261724'
    ),
    2
  ),
  (
    'bKash',
    'bKash',
    'বিকাশ',
    'Pay via bKash mobile wallet. Automated gateway API not yet connected; payments remain PENDING until verified.',
    1,
    'gateway_disconnected',
    'Automated bKash API is not connected yet. Send money or submit your transaction reference for manual verification.',
    JSON_OBJECT('accountNumber', '01996321472', 'accountType', 'Personal / Send Money'),
    3
  ),
  (
    'Nagad',
    'Nagad',
    'নগদ',
    'Pay via Nagad mobile wallet. Automated gateway API not yet connected; payments remain PENDING until verified.',
    1,
    'gateway_disconnected',
    'Automated Nagad API is not connected yet. Send money or submit your transaction reference for manual verification.',
    JSON_OBJECT('accountNumber', '01996321472', 'accountType', 'Personal / Send Money'),
    4
  ),
  (
    'SSLCommerz',
    'SSLCommerz (Cards / MFS / NetBanking)',
    'এসএসএলকমার্জ (কার্ড / ব্যাংকিং)',
    'Online card & multi-channel checkout via SSLCommerz. Gateway API not connected yet.',
    1,
    'gateway_disconnected',
    'SSLCommerz online gateway API is not connected yet. Orders created with SSLCommerz remain in PENDING status until gateway integration or admin confirmation.',
    JSON_OBJECT('supportedChannels', JSON_ARRAY('VISA', 'Mastercard', 'Amex', 'DBBL Nexus', 'Internet Banking')),
    5
  );

-- 2. Safely expand `orders.payment_method` ENUM and add `orders.idempotency_key`
ALTER TABLE `orders`
  MODIFY COLUMN `payment_method` ENUM('COD', 'MANUAL_BANK', 'bKash', 'Nagad', 'SSLCommerz') NOT NULL DEFAULT 'COD';

-- Safely expand & normalize `orders.payment_status` to the 7 canonical uppercase statuses
ALTER TABLE `orders`
  MODIFY COLUMN `payment_status` ENUM(
    'unpaid', 'paid', 'failed', 'refunded',
    'PENDING', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED'
  ) NOT NULL DEFAULT 'PENDING';

UPDATE `orders`
SET `payment_status` = CASE LOWER(CAST(`payment_status` AS CHAR))
  WHEN 'paid' THEN 'PAID'
  WHEN 'failed' THEN 'FAILED'
  WHEN 'refunded' THEN 'REFUNDED'
  ELSE 'PENDING'
END
WHERE CAST(`payment_status` AS CHAR) IN ('unpaid', 'paid', 'failed', 'refunded');

ALTER TABLE `orders`
  MODIFY COLUMN `payment_status` ENUM(
    'PENDING', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED'
  ) NOT NULL DEFAULT 'PENDING';

SET @has_ord_idem = (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'idempotency_key'
);
SET @sql_ord_idem = IF(
  @has_ord_idem = 0,
  'ALTER TABLE `orders` ADD COLUMN `idempotency_key` VARCHAR(128) NULL AFTER `payment_status`, ADD UNIQUE KEY `uq_orders_idempotency_key` (`idempotency_key`)',
  'SELECT 1'
);
PREPARE stmt_ord_idem FROM @sql_ord_idem;
EXECUTE stmt_ord_idem;
DEALLOCATE PREPARE stmt_ord_idem;

-- 3. Safely upgrade `payments` table without losing existing records
ALTER TABLE `payments`
  MODIFY COLUMN `method` ENUM('COD', 'MANUAL_BANK', 'bKash', 'Nagad', 'SSLCommerz') NOT NULL;

ALTER TABLE `payments`
  MODIFY COLUMN `status` ENUM(
    'unpaid', 'paid', 'failed', 'refunded',
    'PENDING', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED'
  ) NOT NULL DEFAULT 'PENDING';

UPDATE `payments`
SET `status` = CASE LOWER(CAST(`status` AS CHAR))
  WHEN 'paid' THEN 'PAID'
  WHEN 'failed' THEN 'FAILED'
  WHEN 'refunded' THEN 'REFUNDED'
  ELSE 'PENDING'
END
WHERE CAST(`status` AS CHAR) IN ('unpaid', 'paid', 'failed', 'refunded');

ALTER TABLE `payments`
  MODIFY COLUMN `status` ENUM(
    'PENDING', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED'
  ) NOT NULL DEFAULT 'PENDING';

-- Helper procedure-free column additions on `payments`
SET @has_pay_currency = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'currency');
SET @sql_pay_currency = IF(@has_pay_currency = 0, 'ALTER TABLE `payments` ADD COLUMN `currency` CHAR(3) NOT NULL DEFAULT ''BDT'' AFTER `amount`', 'SELECT 1');
PREPARE s1 FROM @sql_pay_currency; EXECUTE s1; DEALLOCATE PREPARE s1;

SET @has_pay_provider = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'provider');
SET @sql_pay_provider = IF(@has_pay_provider = 0, 'ALTER TABLE `payments` ADD COLUMN `provider` VARCHAR(64) NOT NULL DEFAULT ''COD'' AFTER `currency`', 'SELECT 1');
PREPARE s2 FROM @sql_pay_provider; EXECUTE s2; DEALLOCATE PREPARE s2;

UPDATE `payments` SET `provider` = CAST(`method` AS CHAR) WHERE `provider` = 'COD' AND CAST(`method` AS CHAR) <> 'COD';

SET @has_pay_gw = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'gateway_connected');
SET @sql_pay_gw = IF(@has_pay_gw = 0, 'ALTER TABLE `payments` ADD COLUMN `gateway_connected` TINYINT(1) NOT NULL DEFAULT 0 AFTER `provider`', 'SELECT 1');
PREPARE s3 FROM @sql_pay_gw; EXECUTE s3; DEALLOCATE PREPARE s3;

SET @has_pay_idem = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'idempotency_key');
SET @sql_pay_idem = IF(@has_pay_idem = 0, 'ALTER TABLE `payments` ADD COLUMN `idempotency_key` VARCHAR(128) NULL AFTER `transaction_id`, ADD UNIQUE KEY `uq_payments_idempotency_key` (`idempotency_key`)', 'SELECT 1');
PREPARE s4 FROM @sql_pay_idem; EXECUTE s4; DEALLOCATE PREPARE s4;

SET @has_pay_ref_amt = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'refunded_amount');
SET @sql_pay_ref_amt = IF(@has_pay_ref_amt = 0, 'ALTER TABLE `payments` ADD COLUMN `refunded_amount` DECIMAL(12, 2) NOT NULL DEFAULT 0.00 AFTER `amount`', 'SELECT 1');
PREPARE s5 FROM @sql_pay_ref_amt; EXECUTE s5; DEALLOCATE PREPARE s5;

SET @has_pay_bank = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'bank_name');
SET @sql_pay_bank = IF(@has_pay_bank = 0, 'ALTER TABLE `payments` ADD COLUMN `bank_name` VARCHAR(160) NULL AFTER `sender_number`', 'SELECT 1');
PREPARE s6 FROM @sql_pay_bank; EXECUTE s6; DEALLOCATE PREPARE s6;

SET @has_pay_sender_acc = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'sender_account');
SET @sql_pay_sender_acc = IF(@has_pay_sender_acc = 0, 'ALTER TABLE `payments` ADD COLUMN `sender_account` VARCHAR(128) NULL AFTER `bank_name`', 'SELECT 1');
PREPARE s7 FROM @sql_pay_sender_acc; EXECUTE s7; DEALLOCATE PREPARE s7;

SET @has_pay_proof_name = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'proof_filename');
SET @sql_pay_proof_name = IF(@has_pay_proof_name = 0, 'ALTER TABLE `payments` ADD COLUMN `proof_filename` VARCHAR(255) NULL AFTER `notes`', 'SELECT 1');
PREPARE s8 FROM @sql_pay_proof_name; EXECUTE s8; DEALLOCATE PREPARE s8;

SET @has_pay_proof_mime = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'proof_mime');
SET @sql_pay_proof_mime = IF(@has_pay_proof_mime = 0, 'ALTER TABLE `payments` ADD COLUMN `proof_mime` VARCHAR(64) NULL AFTER `proof_filename`', 'SELECT 1');
PREPARE s9 FROM @sql_pay_proof_mime; EXECUTE s9; DEALLOCATE PREPARE s9;

SET @has_pay_proof_size = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'proof_size');
SET @sql_pay_proof_size = IF(@has_pay_proof_size = 0, 'ALTER TABLE `payments` ADD COLUMN `proof_size` INT UNSIGNED NULL AFTER `proof_mime`', 'SELECT 1');
PREPARE s10 FROM @sql_pay_proof_size; EXECUTE s10; DEALLOCATE PREPARE s10;

SET @has_pay_proof_data = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'proof_data');
SET @sql_pay_proof_data = IF(@has_pay_proof_data = 0, 'ALTER TABLE `payments` ADD COLUMN `proof_data` MEDIUMBLOB NULL AFTER `proof_size`', 'SELECT 1');
PREPARE s11 FROM @sql_pay_proof_data; EXECUTE s11; DEALLOCATE PREPARE s11;

SET @has_pay_proof_at = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'proof_uploaded_at');
SET @sql_pay_proof_at = IF(@has_pay_proof_at = 0, 'ALTER TABLE `payments` ADD COLUMN `proof_uploaded_at` DATETIME NULL AFTER `proof_data`', 'SELECT 1');
PREPARE s12 FROM @sql_pay_proof_at; EXECUTE s12; DEALLOCATE PREPARE s12;

SET @has_pay_rej = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'rejection_reason');
SET @sql_pay_rej = IF(@has_pay_rej = 0, 'ALTER TABLE `payments` ADD COLUMN `rejection_reason` VARCHAR(512) NULL AFTER `verified_at`', 'SELECT 1');
PREPARE s13 FROM @sql_pay_rej; EXECUTE s13; DEALLOCATE PREPARE s13;

SET @has_pay_fail = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'failure_reason');
SET @sql_pay_fail = IF(@has_pay_fail = 0, 'ALTER TABLE `payments` ADD COLUMN `failure_reason` VARCHAR(512) NULL AFTER `rejection_reason`', 'SELECT 1');
PREPARE s14 FROM @sql_pay_fail; EXECUTE s14; DEALLOCATE PREPARE s14;

SET @has_pay_idx = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = @db_name AND TABLE_NAME = 'payments' AND INDEX_NAME = 'idx_payments_status_method_created');
SET @sql_pay_idx = IF(@has_pay_idx = 0, 'ALTER TABLE `payments` ADD KEY `idx_payments_status_method_created` (`status`, `method`, `created_at`)', 'SELECT 1');
PREPARE s15 FROM @sql_pay_idx; EXECUTE s15; DEALLOCATE PREPARE s15;

-- 4. Payment Transactions Ledger Table
CREATE TABLE IF NOT EXISTS `payment_transactions` (
  `id` VARCHAR(64) NOT NULL,
  `payment_id` VARCHAR(64) NOT NULL,
  `order_id` VARCHAR(64) NOT NULL,
  `provider` VARCHAR(64) NOT NULL,
  `type` ENUM('AUTHORIZE', 'CAPTURE', 'PAYMENT', 'VERIFICATION', 'REFUND', 'WEBHOOK', 'MANUAL_REVIEW', 'STATUS_UPDATE') NOT NULL,
  `status` VARCHAR(32) NOT NULL,
  `amount` DECIMAL(12, 2) NOT NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'BDT',
  `external_trx_id` VARCHAR(128) NULL,
  `idempotency_key` VARCHAR(128) NULL,
  `raw_payload` JSON NULL,
  `notes` VARCHAR(512) NULL,
  `created_by` VARCHAR(64) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_payment_tx_idempotency` (`idempotency_key`),
  KEY `idx_payment_tx_payment` (`payment_id`, `created_at`),
  KEY `idx_payment_tx_order` (`order_id`),
  KEY `idx_payment_tx_external` (`external_trx_id`),
  CONSTRAINT `fk_payment_tx_payment` FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_payment_tx_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_payment_tx_creator` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_payment_tx_amount` CHECK (`amount` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Payment Refunds Table (full & partial refunds)
CREATE TABLE IF NOT EXISTS `payment_refunds` (
  `id` VARCHAR(64) NOT NULL,
  `payment_id` VARCHAR(64) NOT NULL,
  `order_id` VARCHAR(64) NOT NULL,
  `amount` DECIMAL(12, 2) NOT NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'BDT',
  `reason` VARCHAR(512) NOT NULL,
  `status` ENUM('PENDING', 'PROCESSED', 'FAILED') NOT NULL DEFAULT 'PROCESSED',
  `refund_reference` VARCHAR(128) NULL,
  `processed_by` VARCHAR(64) NULL,
  `processed_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_payment_refunds_payment` (`payment_id`, `created_at`),
  KEY `idx_payment_refunds_order` (`order_id`),
  CONSTRAINT `fk_payment_refunds_payment` FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_payment_refunds_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_payment_refunds_actor` FOREIGN KEY (`processed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_payment_refunds_amount` CHECK (`amount` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Payment Webhooks Table (Replay & Duplicate Event Protection)
CREATE TABLE IF NOT EXISTS `payment_webhooks` (
  `id` VARCHAR(64) NOT NULL,
  `provider` VARCHAR(64) NOT NULL,
  `event_id` VARCHAR(191) NOT NULL,
  `payment_id` VARCHAR(64) NULL,
  `order_id` VARCHAR(64) NULL,
  `signature_valid` TINYINT(1) NOT NULL DEFAULT 0,
  `status` ENUM('RECEIVED', 'PROCESSED', 'IGNORED_DUPLICATE', 'REJECTED', 'UNCONFIGURED') NOT NULL DEFAULT 'RECEIVED',
  `payload_json` JSON NULL,
  `error_message` VARCHAR(512) NULL,
  `processed_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_payment_webhooks_provider_event` (`provider`, `event_id`),
  KEY `idx_payment_webhooks_payment` (`payment_id`),
  KEY `idx_payment_webhooks_status` (`status`, `created_at`),
  CONSTRAINT `fk_payment_webhooks_payment` FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_payment_webhooks_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Payment Audit Logs Table
CREATE TABLE IF NOT EXISTS `payment_audit_logs` (
  `id` VARCHAR(64) NOT NULL,
  `payment_id` VARCHAR(64) NULL,
  `order_id` VARCHAR(64) NULL,
  `actor_id` VARCHAR(64) NULL,
  `actor_role` VARCHAR(64) NULL,
  `action` VARCHAR(80) NOT NULL,
  `previous_status` VARCHAR(32) NULL,
  `new_status` VARCHAR(32) NULL,
  `reason` VARCHAR(512) NULL,
  `metadata_json` JSON NULL,
  `ip_address` VARCHAR(64) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_payment_audit_payment` (`payment_id`, `created_at`),
  KEY `idx_payment_audit_order` (`order_id`),
  KEY `idx_payment_audit_actor` (`actor_id`, `created_at`),
  CONSTRAINT `fk_payment_audit_payment` FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_payment_audit_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_payment_audit_actor` FOREIGN KEY (`actor_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

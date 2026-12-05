-- ============================================================================
-- Migration 004: Coupons Validity Window (valid_from, valid_until) & Max Cap
-- Non-destructive, idempotent migration matching MySQL 8.4 syntax.
-- ============================================================================

SET @db_name = DATABASE();

-- 1. Add max_discount_amount if missing
SET @has_max_discount = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'coupons'
    AND COLUMN_NAME = 'max_discount_amount'
);
SET @sql_max_discount = IF(
  @has_max_discount = 0,
  'ALTER TABLE `coupons` ADD COLUMN `max_discount_amount` DECIMAL(12, 2) NULL AFTER `min_order_amount`',
  'SELECT 1'
);
PREPARE stmt_max_discount FROM @sql_max_discount;
EXECUTE stmt_max_discount;
DEALLOCATE PREPARE stmt_max_discount;

-- 2. Add valid_from if missing
SET @has_valid_from = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'coupons'
    AND COLUMN_NAME = 'valid_from'
);
SET @sql_valid_from = IF(
  @has_valid_from = 0,
  'ALTER TABLE `coupons` ADD COLUMN `valid_from` DATETIME NULL AFTER `used_count`',
  'SELECT 1'
);
PREPARE stmt_valid_from FROM @sql_valid_from;
EXECUTE stmt_valid_from;
DEALLOCATE PREPARE stmt_valid_from;

-- 3. Add valid_until if missing
SET @has_valid_until = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'coupons'
    AND COLUMN_NAME = 'valid_until'
);
SET @sql_valid_until = IF(
  @has_valid_until = 0,
  'ALTER TABLE `coupons` ADD COLUMN `valid_until` DATETIME NULL AFTER `valid_from`',
  'SELECT 1'
);
PREPARE stmt_valid_until FROM @sql_valid_until;
EXECUTE stmt_valid_until;
DEALLOCATE PREPARE stmt_valid_until;

-- 4. Backfill valid_until from existing expires_at (non-destructive)
UPDATE `coupons`
SET `valid_until` = `expires_at`
WHERE `valid_until` IS NULL AND `expires_at` IS NOT NULL;

UPDATE `coupons`
SET `expires_at` = `valid_until`
WHERE `expires_at` IS NULL AND `valid_until` IS NOT NULL;

-- 5. Add validity index if missing
SET @has_validity_idx = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.STATISTICS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'coupons'
    AND INDEX_NAME = 'idx_coupons_validity'
);
SET @sql_validity_idx = IF(
  @has_validity_idx = 0,
  'ALTER TABLE `coupons` ADD KEY `idx_coupons_validity` (`enabled`, `valid_from`, `valid_until`)',
  'SELECT 1'
);
PREPARE stmt_validity_idx FROM @sql_validity_idx;
EXECUTE stmt_validity_idx;
DEALLOCATE PREPARE stmt_validity_idx;

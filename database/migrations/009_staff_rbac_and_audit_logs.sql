-- ============================================================================
-- Migration 009: Staff RBAC Hierarchy (manager role) & Staff Audit Logs
-- Safely expands `roles.name` ENUM to support `manager`, ensures canonical roles
-- exist, and adds `staff_audit_logs` for staff creation, role changes, and
-- account status audits. Idempotent & non-destructive for MySQL 8.
-- ============================================================================

-- 1. Expand `roles.name` ENUM to include `manager`
ALTER TABLE `roles`
  MODIFY COLUMN `name` ENUM('customer', 'manager', 'admin', 'super_admin') NOT NULL;

-- 2. Ensure canonical roles exist without overwriting existing rows
INSERT IGNORE INTO `roles` (`id`, `name`, `description`)
VALUES
  ('role-customer', 'customer', 'Standard storefront customer account'),
  ('role-manager', 'manager', 'Operations manager for products, orders, and inventory'),
  ('role-admin', 'admin', 'Store catalog, order, customer, and manager administrator'),
  ('role-super-admin', 'super_admin', 'Full system administrator with role and staff management');

-- 3. Staff & RBAC Audit Logs table
CREATE TABLE IF NOT EXISTS `staff_audit_logs` (
  `id` VARCHAR(64) NOT NULL,
  `target_user_id` VARCHAR(64) NULL,
  `actor_user_id` VARCHAR(64) NULL,
  `actor_role` VARCHAR(64) NULL,
  `action` VARCHAR(80) NOT NULL,
  `previous_role` VARCHAR(64) NULL,
  `new_role` VARCHAR(64) NULL,
  `previous_status` VARCHAR(32) NULL,
  `new_status` VARCHAR(32) NULL,
  `details_json` JSON NULL,
  `ip_address` VARCHAR(64) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_staff_audit_target` (`target_user_id`, `created_at`),
  KEY `idx_staff_audit_actor` (`actor_user_id`, `created_at`),
  KEY `idx_staff_audit_action` (`action`, `created_at`),
  CONSTRAINT `fk_staff_audit_target` FOREIGN KEY (`target_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_staff_audit_actor` FOREIGN KEY (`actor_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Alpha Tech E-Commerce Normalized MySQL Schema
-- Engine: InnoDB | Charset: utf8mb4 | Target: MySQL 8.0+ (CHECK constraints enforced in 8.0.16+)
-- Database: alpha_tech (note: managed hosts with pre-provisioned schemas can omit CREATE DATABASE / USE)

CREATE DATABASE IF NOT EXISTS `alpha_tech`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `alpha_tech`;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 1;

-- ==========================================================
-- 1. AUTHENTICATION, ROLES & RBAC
-- ==========================================================

CREATE TABLE IF NOT EXISTS `roles` (
  `id` VARCHAR(36) NOT NULL,
  `name` ENUM('customer', 'manager', 'admin', 'super_admin') NOT NULL,
  `description` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_roles_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `phone` VARCHAR(32) NULL,
  `password_hash` VARCHAR(255) NULL,
  `avatar_url` VARCHAR(512) NULL,
  `provider` ENUM('local', 'phone', 'google') NOT NULL DEFAULT 'local',
  `status` ENUM('active', 'inactive', 'blocked') NOT NULL DEFAULT 'active',
  `email_verified` TINYINT(1) NOT NULL DEFAULT 0,
  `email_verification_token` VARCHAR(128) NULL,
  `email_verification_expires_at` DATETIME NULL,
  `last_login_at` DATETIME NULL,
  `total_orders` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_spent` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`),
  UNIQUE KEY `uq_users_phone` (`phone`),
  KEY `idx_users_status` (`status`),
  KEY `idx_users_verification_token` (`email_verification_token`),
  CONSTRAINT `chk_users_total_spent` CHECK (`total_spent` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_roles` (
  `user_id` VARCHAR(64) NOT NULL,
  `role_id` VARCHAR(36) NOT NULL,
  `assigned_by` VARCHAR(64) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `role_id`),
  KEY `idx_user_roles_role` (`role_id`),
  CONSTRAINT `fk_user_roles_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_user_roles_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_user_roles_assigned_by` FOREIGN KEY (`assigned_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `refresh_tokens` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `revoked_at` DATETIME NULL,
  `replaced_by_token_id` VARCHAR(64) NULL,
  `user_agent` VARCHAR(512) NULL,
  `ip_address` VARCHAR(64) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_refresh_tokens_hash` (`token_hash`),
  KEY `idx_refresh_tokens_user` (`user_id`),
  KEY `idx_refresh_tokens_expires` (`expires_at`),
  KEY `idx_refresh_tokens_replaced_by` (`replaced_by_token_id`),
  CONSTRAINT `fk_refresh_tokens_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_refresh_tokens_replaced_by` FOREIGN KEY (`replaced_by_token_id`) REFERENCES `refresh_tokens` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `password_resets` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `used_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_password_resets_hash` (`token_hash`),
  KEY `idx_password_resets_user` (`user_id`),
  KEY `idx_password_resets_expires` (`expires_at`),
  CONSTRAINT `fk_password_resets_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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

-- ==========================================================
-- 2. CATALOG: CATEGORIES, SUBCATEGORIES, BRANDS, PRODUCTS, INVENTORY
-- ==========================================================

CREATE TABLE IF NOT EXISTS `categories` (
  `id` VARCHAR(64) NOT NULL,
  `slug` VARCHAR(160) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `name_bn` VARCHAR(160) NULL,
  `image_url` VARCHAR(512) NULL DEFAULT NULL,
  `cloudinary_public_id` VARCHAR(255) NULL,
  `bg_color` VARCHAR(32) NOT NULL DEFAULT '#0F172A',
  `text_color` VARCHAR(32) NOT NULL DEFAULT '#ffffff',
  `item_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `display_order` INT NOT NULL DEFAULT 0,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categories_slug` (`slug`),
  UNIQUE KEY `uq_categories_name` (`name`),
  KEY `idx_categories_enabled_order` (`enabled`, `display_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `subcategories` (
  `id` VARCHAR(64) NOT NULL,
  `category_id` VARCHAR(64) NOT NULL,
  `slug` VARCHAR(127) NOT NULL,
  `name` VARCHAR(127) NOT NULL,
  `name_bn` VARCHAR(127) NULL,
  `display_order` INT NOT NULL DEFAULT 0,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_subcategories_cat_slug` (`category_id`, `slug`),
  UNIQUE KEY `uq_subcategories_cat_name` (`category_id`, `name`),
  KEY `idx_subcategories_category` (`category_id`, `display_order`),
  CONSTRAINT `fk_subcategories_category` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `brands` (
  `id` VARCHAR(64) NOT NULL,
  `slug` VARCHAR(160) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `name_bn` VARCHAR(160) NULL,
  `tagline` VARCHAR(255) NULL,
  `tagline_bn` VARCHAR(255) NULL,
  `category_label` VARCHAR(160) NULL,
  `popular_item` VARCHAR(160) NULL,
  `popular_item_bn` VARCHAR(160) NULL,
  `logo_url` VARCHAR(512) NOT NULL,
  `cloudinary_public_id` VARCHAR(255) NULL,
  `color` VARCHAR(32) NOT NULL DEFAULT '#2563EB',
  `display_order` INT NOT NULL DEFAULT 0,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_brands_slug` (`slug`),
  UNIQUE KEY `uq_brands_name` (`name`),
  KEY `idx_brands_enabled_order` (`enabled`, `display_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `subcategory_brands` (
  `subcategory_id` VARCHAR(64) NOT NULL,
  `brand_id` VARCHAR(64) NOT NULL,
  `display_order` INT NOT NULL DEFAULT 0,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`subcategory_id`, `brand_id`),
  KEY `idx_subcategory_brands_brand` (`brand_id`),
  KEY `idx_subcategory_brands_order` (`subcategory_id`, `display_order`),
  CONSTRAINT `fk_subcat_brands_subcategory` FOREIGN KEY (`subcategory_id`) REFERENCES `subcategories` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_subcat_brands_brand` FOREIGN KEY (`brand_id`) REFERENCES `brands` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `measurement_units` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(64) NOT NULL,
  `name_bn` VARCHAR(64) NULL,
  `display_order` INT NOT NULL DEFAULT 0,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_measurement_units_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `products` (
  `id` VARCHAR(64) NOT NULL,
  `sku` VARCHAR(100) NOT NULL,
  `barcode` VARCHAR(100) NULL,
  `slug` VARCHAR(191) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `name_bn` VARCHAR(255) NULL,
  `category_id` VARCHAR(64) NOT NULL,
  `subcategory_id` VARCHAR(64) NULL,
  `brand_id` VARCHAR(64) NULL,
  `short_description` TEXT NULL,
  `short_description_bn` TEXT NULL,
  `description` LONGTEXT NOT NULL,
  `description_bn` LONGTEXT NULL,
  `warranty` VARCHAR(255) NULL,
  `warranty_bn` VARCHAR(255) NULL,
  `specs_json` JSON NULL,
  `tags_json` JSON NULL,
  -- Pricing semantics:
  --   price          = current selling price
  --   original_price = crossed-out original / MRP price (when higher than price)
  --   discount_price = optional promotional selling price only when separately active
  `price` DECIMAL(12, 2) NOT NULL,
  `discount_price` DECIMAL(12, 2) NULL,
  `original_price` DECIMAL(12, 2) NULL,
  `discount_percent` DECIMAL(5, 2) NULL,
  `unit` VARCHAR(64) NOT NULL DEFAULT 'pcs',
  `unit_bn` VARCHAR(64) NULL,
  `unit_value` VARCHAR(64) NULL,
  `delivery_weight` DECIMAL(8, 2) NULL,
  `primary_image_url` VARCHAR(512) NOT NULL,
  `primary_cloudinary_id` VARCHAR(255) NULL,
  `rating` DECIMAL(3, 2) NOT NULL DEFAULT 5.00,
  `reviews_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `badge` VARCHAR(64) NULL,
  `featured` TINYINT(1) NOT NULL DEFAULT 0,
  `best_seller` TINYINT(1) NOT NULL DEFAULT 0,
  `flash_sale` TINYINT(1) NOT NULL DEFAULT 0,
  `trending` TINYINT(1) NOT NULL DEFAULT 0,
  `is_new` TINYINT(1) NOT NULL DEFAULT 0,
  `claimed_percent` TINYINT UNSIGNED NULL,
  `status` ENUM('Active', 'Inactive', 'Out of Stock', 'Draft') NOT NULL DEFAULT 'Active',
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_products_sku` (`sku`),
  UNIQUE KEY `uq_products_slug` (`slug`),
  KEY `idx_products_category` (`category_id`),
  KEY `idx_products_subcategory` (`subcategory_id`),
  KEY `idx_products_brand` (`brand_id`),
  KEY `idx_products_status_flags` (`status`, `enabled`, `featured`, `flash_sale`, `trending`, `is_new`),
  KEY `idx_products_price` (`price`),
  CONSTRAINT `fk_products_category` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_products_subcategory` FOREIGN KEY (`subcategory_id`) REFERENCES `subcategories` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_products_brand` FOREIGN KEY (`brand_id`) REFERENCES `brands` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_products_price` CHECK (`price` >= 0),
  CONSTRAINT `chk_products_discount_price` CHECK (`discount_price` IS NULL OR `discount_price` >= 0),
  CONSTRAINT `chk_products_original_price` CHECK (`original_price` IS NULL OR `original_price` >= 0),
  CONSTRAINT `chk_products_discount_percent` CHECK (`discount_percent` IS NULL OR (`discount_percent` >= 0 AND `discount_percent` <= 100)),
  CONSTRAINT `chk_products_delivery_weight` CHECK (`delivery_weight` IS NULL OR `delivery_weight` >= 0),
  CONSTRAINT `chk_products_rating` CHECK (`rating` >= 0 AND `rating` <= 5),
  CONSTRAINT `chk_products_claimed_percent` CHECK (`claimed_percent` IS NULL OR `claimed_percent` <= 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `product_images` (
  `id` VARCHAR(64) NOT NULL,
  `product_id` VARCHAR(64) NOT NULL,
  `image_url` VARCHAR(512) NOT NULL,
  `cloudinary_public_id` VARCHAR(255) NULL,
  `is_primary` TINYINT(1) NOT NULL DEFAULT 0,
  `display_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_product_images_product` (`product_id`, `display_order`),
  CONSTRAINT `fk_product_images_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `inventory` (
  `id` VARCHAR(64) NOT NULL,
  `product_id` VARCHAR(64) NOT NULL,
  `stock_qty` INT UNSIGNED NOT NULL DEFAULT 0,
  `reserved_qty` INT UNSIGNED NOT NULL DEFAULT 0,
  `low_stock_threshold` INT UNSIGNED NOT NULL DEFAULT 5,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_inventory_product` (`product_id`),
  KEY `idx_inventory_low_stock` (`stock_qty`),
  CONSTRAINT `fk_inventory_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_inventory_non_negative` CHECK (`stock_qty` >= 0 AND `reserved_qty` >= 0 AND `low_stock_threshold` >= 0),
  CONSTRAINT `chk_inventory_reserved_lte_stock` CHECK (`reserved_qty` <= `stock_qty`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 3. CUSTOMER ENGAGEMENT: ADDRESSES, CARTS, WISHLISTS, REVIEWS
-- ==========================================================

CREATE TABLE IF NOT EXISTS `delivery_areas` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `name_bn` VARCHAR(191) NULL,
  `shipping_charge` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  `estimated_days` VARCHAR(64) NULL,
  `estimated_days_bn` VARCHAR(64) NULL,
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_delivery_areas_name` (`name`),
  KEY `idx_delivery_areas_active` (`active`),
  CONSTRAINT `chk_delivery_areas_charge` CHECK (`shipping_charge` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `addresses` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `label` VARCHAR(64) NOT NULL DEFAULT 'Home',
  `recipient_name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(32) NOT NULL,
  `street_address` VARCHAR(512) NOT NULL,
  `city` VARCHAR(120) NOT NULL,
  `postal_code` VARCHAR(32) NOT NULL,
  `delivery_area_id` VARCHAR(64) NULL,
  `is_default` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_addresses_user` (`user_id`, `is_default`),
  CONSTRAINT `fk_addresses_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_addresses_area` FOREIGN KEY (`delivery_area_id`) REFERENCES `delivery_areas` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `carts` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_carts_user` (`user_id`),
  CONSTRAINT `fk_carts_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cart_items` (
  `id` VARCHAR(64) NOT NULL,
  `cart_id` VARCHAR(64) NOT NULL,
  `product_id` VARCHAR(64) NOT NULL,
  `quantity` INT UNSIGNED NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_cart_items_cart_product` (`cart_id`, `product_id`),
  KEY `idx_cart_items_product` (`product_id`),
  CONSTRAINT `fk_cart_items_cart` FOREIGN KEY (`cart_id`) REFERENCES `carts` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_cart_items_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `chk_cart_items_qty` CHECK (`quantity` >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wishlists` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_wishlists_user` (`user_id`),
  CONSTRAINT `fk_wishlists_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wishlist_items` (
  `id` VARCHAR(64) NOT NULL,
  `wishlist_id` VARCHAR(64) NOT NULL,
  `product_id` VARCHAR(64) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_wishlist_items_list_product` (`wishlist_id`, `product_id`),
  KEY `idx_wishlist_items_product` (`product_id`),
  CONSTRAINT `fk_wishlist_items_wishlist` FOREIGN KEY (`wishlist_id`) REFERENCES `wishlists` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_wishlist_items_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reviews` (
  `id` VARCHAR(64) NOT NULL,
  `product_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `author_name` VARCHAR(150) NOT NULL,
  `rating` TINYINT UNSIGNED NOT NULL,
  `title` VARCHAR(200) NULL,
  `comment` TEXT NOT NULL,
  `verified_purchase` TINYINT(1) NOT NULL DEFAULT 0,
  `status` ENUM('published', 'pending', 'hidden') NOT NULL DEFAULT 'published',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_reviews_product_status` (`product_id`, `status`, `created_at`),
  KEY `idx_reviews_user` (`user_id`),
  KEY `idx_reviews_user_product` (`user_id`, `product_id`),
  CONSTRAINT `fk_reviews_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_reviews_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_reviews_rating` CHECK (`rating` >= 1 AND `rating` <= 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 4. PROMOTIONS, ORDERS & PAYMENTS
-- ==========================================================

CREATE TABLE IF NOT EXISTS `coupons` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(64) NOT NULL,
  `description` VARCHAR(255) NULL,
  `discount_type` ENUM('fixed', 'percent') NOT NULL DEFAULT 'fixed',
  `discount_value` DECIMAL(12, 2) NOT NULL,
  `min_order_amount` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  `max_discount_amount` DECIMAL(12, 2) NULL,
  `usage_limit` INT UNSIGNED NOT NULL DEFAULT 0,
  `used_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `valid_from` DATETIME NULL,
  `valid_until` DATETIME NULL,
  `expires_at` DATETIME NULL,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_coupons_code` (`code`),
  KEY `idx_coupons_enabled_expires` (`enabled`, `expires_at`),
  KEY `idx_coupons_validity` (`enabled`, `valid_from`, `valid_until`),
  CONSTRAINT `chk_coupons_values` CHECK (`discount_value` > 0 AND `min_order_amount` >= 0),
  CONSTRAINT `chk_coupons_percent` CHECK (`discount_type` <> 'percent' OR `discount_value` <= 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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

CREATE TABLE IF NOT EXISTS `orders` (
  `id` VARCHAR(64) NOT NULL,
  `order_number` VARCHAR(48) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `guest_name` VARCHAR(150) NULL,
  `guest_email` VARCHAR(191) NULL,
  `guest_phone` VARCHAR(32) NULL,
  `address_id` VARCHAR(64) NULL,
  `shipping_name` VARCHAR(150) NOT NULL,
  `shipping_email` VARCHAR(191) NULL,
  `shipping_phone` VARCHAR(32) NOT NULL,
  `shipping_address` VARCHAR(512) NOT NULL,
  `shipping_city` VARCHAR(120) NOT NULL,
  `shipping_postal_code` VARCHAR(32) NOT NULL,
  `shipping_area` VARCHAR(191) NOT NULL,
  `delivery_area_id` VARCHAR(64) NULL,
  `coupon_id` VARCHAR(64) NULL,
  `coupon_code` VARCHAR(64) NULL,
  `subtotal` DECIMAL(12, 2) NOT NULL,
  `discount_amount` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  `delivery_fee` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  `total` DECIMAL(12, 2) NOT NULL,
  `status` ENUM('Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled') NOT NULL DEFAULT 'Pending',
  `delivery_status` ENUM('Pending', 'Confirmed', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled') NOT NULL DEFAULT 'Pending',
  `payment_method` ENUM('COD', 'MANUAL_BANK', 'bKash', 'Nagad', 'SSLCommerz') NOT NULL DEFAULT 'COD',
  `payment_status` ENUM('PENDING', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED') NOT NULL DEFAULT 'PENDING',
  `idempotency_key` VARCHAR(128) NULL,
  `estimated_delivery_date` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_orders_order_number` (`order_number`),
  UNIQUE KEY `uq_orders_idempotency_key` (`idempotency_key`),
  KEY `idx_orders_user_created` (`user_id`, `created_at`),
  KEY `idx_orders_status` (`status`, `delivery_status`),
  KEY `idx_orders_payment` (`payment_method`, `payment_status`),
  KEY `idx_orders_delivery_area` (`delivery_area_id`),
  KEY `idx_orders_created_at` (`created_at`),
  CONSTRAINT `fk_orders_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_orders_address` FOREIGN KEY (`address_id`) REFERENCES `addresses` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_orders_delivery_area` FOREIGN KEY (`delivery_area_id`) REFERENCES `delivery_areas` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_orders_coupon` FOREIGN KEY (`coupon_id`) REFERENCES `coupons` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_orders_amounts` CHECK (`subtotal` >= 0 AND `discount_amount` >= 0 AND `delivery_fee` >= 0 AND `total` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `order_items` (
  `id` VARCHAR(64) NOT NULL,
  `order_id` VARCHAR(64) NOT NULL,
  `product_id` VARCHAR(64) NULL,
  `product_name` VARCHAR(255) NOT NULL,
  `product_name_bn` VARCHAR(255) NULL,
  `product_sku` VARCHAR(100) NULL,
  `product_category` VARCHAR(160) NULL,
  `product_image` VARCHAR(512) NULL,
  `unit_price` DECIMAL(12, 2) NOT NULL,
  `quantity` INT UNSIGNED NOT NULL DEFAULT 1,
  `line_total` DECIMAL(12, 2) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_order_items_order` (`order_id`),
  KEY `idx_order_items_product` (`product_id`),
  CONSTRAINT `fk_order_items_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_order_items_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_order_items_qty` CHECK (`quantity` >= 1),
  CONSTRAINT `chk_order_items_amounts` CHECK (`unit_price` >= 0 AND `line_total` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payments` (
  `id` VARCHAR(64) NOT NULL,
  `order_id` VARCHAR(64) NOT NULL,
  `method` ENUM('COD', 'MANUAL_BANK', 'bKash', 'Nagad', 'SSLCommerz') NOT NULL,
  `status` ENUM('PENDING', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED') NOT NULL DEFAULT 'PENDING',
  `amount` DECIMAL(12, 2) NOT NULL,
  `refunded_amount` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  `currency` CHAR(3) NOT NULL DEFAULT 'BDT',
  `provider` VARCHAR(64) NOT NULL DEFAULT 'COD',
  `gateway_connected` TINYINT(1) NOT NULL DEFAULT 0,
  `sender_number` VARCHAR(32) NULL,
  `bank_name` VARCHAR(160) NULL,
  `sender_account` VARCHAR(128) NULL,
  `trx_id` VARCHAR(128) NULL,
  `transaction_id` VARCHAR(128) NULL,
  `idempotency_key` VARCHAR(128) NULL,
  `verified_by` VARCHAR(64) NULL,
  `verified_at` DATETIME NULL,
  `rejection_reason` VARCHAR(512) NULL,
  `failure_reason` VARCHAR(512) NULL,
  `raw_response` JSON NULL,
  `notes` VARCHAR(512) NULL,
  `proof_filename` VARCHAR(255) NULL,
  `proof_mime` VARCHAR(64) NULL,
  `proof_size` INT UNSIGNED NULL,
  `proof_data` MEDIUMBLOB NULL,
  `proof_uploaded_at` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_payments_order` (`order_id`),
  UNIQUE KEY `uq_payments_idempotency_key` (`idempotency_key`),
  KEY `idx_payments_trx_id` (`trx_id`),
  KEY `idx_payments_trx` (`transaction_id`),
  KEY `idx_payments_status_method_created` (`status`, `method`, `created_at`),
  CONSTRAINT `fk_payments_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_payments_verifier` FOREIGN KEY (`verified_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_payments_amount` CHECK (`amount` >= 0 AND `refunded_amount` >= 0 AND `refunded_amount` <= `amount`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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


-- ==========================================================
-- 5. CMS: BANNERS (HERO SLIDES), TESTIMONIALS, SITE SETTINGS
-- ==========================================================

CREATE TABLE IF NOT EXISTS `banners` (
  `id` VARCHAR(64) NOT NULL,
  `badge_text` VARCHAR(191) NULL,
  `badge_text_bn` VARCHAR(191) NULL,
  `title` VARCHAR(255) NOT NULL,
  `title_bn` VARCHAR(255) NULL,
  `subtitle` VARCHAR(512) NULL,
  `subtitle_bn` VARCHAR(512) NULL,
  `discount_text` VARCHAR(128) NULL,
  `discount_text_bn` VARCHAR(128) NULL,
  `button_text` VARCHAR(64) NULL,
  `button_text_bn` VARCHAR(64) NULL,
  `image_url` VARCHAR(512) NOT NULL,
  `cloudinary_public_id` VARCHAR(255) NULL,
  `position` ENUM('main_slider', 'side_top', 'side_bottom') NOT NULL DEFAULT 'main_slider',
  `category_id` VARCHAR(64) NULL,
  `destination_url` VARCHAR(512) NULL,
  `open_in_new_tab` TINYINT(1) NOT NULL DEFAULT 0,
  `display_order` INT NOT NULL DEFAULT 0,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_banners_enabled_order` (`enabled`, `display_order`),
  KEY `idx_banners_position_enabled_order` (`enabled`, `position`, `display_order`),
  CONSTRAINT `fk_banners_category` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `testimonials` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `location` VARCHAR(160) NULL,
  `role` VARCHAR(160) NULL,
  `avatar_url` VARCHAR(512) NULL,
  `cloudinary_public_id` VARCHAR(255) NULL,
  `rating` DECIMAL(3, 2) NOT NULL DEFAULT 5.00,
  `review_date` VARCHAR(64) NULL,
  `service` VARCHAR(255) NULL,
  `review_en` TEXT NOT NULL,
  `review_bn` TEXT NULL,
  `display_order` INT NOT NULL DEFAULT 0,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_testimonials_enabled_order` (`enabled`, `display_order`),
  CONSTRAINT `chk_testimonials_rating` CHECK (`rating` >= 0 AND `rating` <= 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `site_settings` (
  `setting_key` VARCHAR(64) NOT NULL,
  `config_json` JSON NOT NULL,
  `updated_by` VARCHAR(64) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`setting_key`),
  CONSTRAINT `fk_site_settings_updater` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

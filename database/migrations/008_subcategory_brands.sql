-- ==========================================================
-- Migration 008: Subcategory-to-Brand Navigation Associations
-- Enables 3-level Category -> Subcategory -> Brand hierarchy
-- ==========================================================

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
  CONSTRAINT `fk_subcat_brands_subcategory`
    FOREIGN KEY (`subcategory_id`) REFERENCES `subcategories` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_subcat_brands_brand`
    FOREIGN KEY (`brand_id`) REFERENCES `brands` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

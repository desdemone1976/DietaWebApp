-- Schema MariaDB 10+ per NutriPiano Web (Synology NAS)
-- Charset consigliato: utf8mb4_unicode_ci

CREATE DATABASE IF NOT EXISTS `tavola_dieta`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `tavola_dieta`;

CREATE TABLE IF NOT EXISTS `app_users` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `pin_hash` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_user_sessions` (
  `token_hash` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`token_hash`),
  KEY `idx_user_sessions_user` (`user_id`),
  CONSTRAINT `fk_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `app_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `app_users` (`id`, `name`, `pin_hash`) VALUES ('default', 'Profilo principale', NULL);

CREATE TABLE IF NOT EXISTS `diet_plans` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL DEFAULT 'default',
  `name` VARCHAR(160) NOT NULL,
  `goal_note` VARCHAR(255) DEFAULT NULL,
  `target_kcal` INT DEFAULT NULL,
  `target_protein` DECIMAL(6,1) DEFAULT NULL,
  `target_carbs` DECIMAL(6,1) DEFAULT NULL,
  `target_fat` DECIMAL(6,1) DEFAULT NULL,
  `goal_weight_kg` DECIMAL(5,2) DEFAULT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_plans_user` (`user_id`, `is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `diet_days` (
  `id` VARCHAR(64) NOT NULL,
  `plan_id` VARCHAR(64) NOT NULL,
  `day_index` INT NOT NULL,
  `label` VARCHAR(64) NOT NULL,
  `focus_note` VARCHAR(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_days_plan` (`plan_id`, `day_index`),
  CONSTRAINT `fk_days_plan` FOREIGN KEY (`plan_id`) REFERENCES `diet_plans` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `diet_meals` (
  `id` VARCHAR(64) NOT NULL,
  `day_id` VARCHAR(64) NOT NULL,
  `meal_order` INT NOT NULL,
  `meal_type` VARCHAR(40) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `scheduled_time` VARCHAR(16) DEFAULT NULL,
  `image_url` VARCHAR(512) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `is_done` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_meals_day` (`day_id`, `meal_order`),
  CONSTRAINT `fk_meals_day` FOREIGN KEY (`day_id`) REFERENCES `diet_days` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `diet_foods` (
  `id` VARCHAR(64) NOT NULL,
  `meal_id` VARCHAR(64) NOT NULL,
  `food_order` INT NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `category` VARCHAR(64) NOT NULL DEFAULT 'Altro',
  `quantity` DECIMAL(8,2) NOT NULL DEFAULT 0,
  `unit` VARCHAR(32) NOT NULL DEFAULT 'g',
  `kcal` DECIMAL(7,1) NOT NULL DEFAULT 0,
  `protein` DECIMAL(6,1) NOT NULL DEFAULT 0,
  `carbs` DECIMAL(6,1) NOT NULL DEFAULT 0,
  `fat` DECIMAL(6,1) NOT NULL DEFAULT 0,
  `active_alternative_id` VARCHAR(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_foods_meal` (`meal_id`, `food_order`),
  CONSTRAINT `fk_foods_meal` FOREIGN KEY (`meal_id`) REFERENCES `diet_meals` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `food_alternatives` (
  `id` VARCHAR(64) NOT NULL,
  `food_id` VARCHAR(64) NOT NULL,
  `alt_order` INT NOT NULL DEFAULT 0,
  `name` VARCHAR(160) NOT NULL,
  `category` VARCHAR(64) NOT NULL DEFAULT 'Altro',
  `quantity` DECIMAL(8,2) NOT NULL DEFAULT 0,
  `unit` VARCHAR(32) NOT NULL DEFAULT 'g',
  `kcal` DECIMAL(7,1) NOT NULL DEFAULT 0,
  `protein` DECIMAL(6,1) NOT NULL DEFAULT 0,
  `carbs` DECIMAL(6,1) NOT NULL DEFAULT 0,
  `fat` DECIMAL(6,1) NOT NULL DEFAULT 0,
  `origin` VARCHAR(16) NOT NULL DEFAULT 'json',
  PRIMARY KEY (`id`),
  KEY `idx_alt_food` (`food_id`, `alt_order`),
  CONSTRAINT `fk_alt_food` FOREIGN KEY (`food_id`) REFERENCES `diet_foods` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `recipes` (
  `id` VARCHAR(64) NOT NULL,
  `plan_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `meal_type` VARCHAR(40) NOT NULL,
  `prep_minutes` INT NOT NULL DEFAULT 15,
  `difficulty` VARCHAR(32) NOT NULL DEFAULT 'Facile',
  `servings` INT NOT NULL DEFAULT 1,
  `kcal` DECIMAL(7,1) NOT NULL DEFAULT 0,
  `protein` DECIMAL(6,1) NOT NULL DEFAULT 0,
  `carbs` DECIMAL(6,1) NOT NULL DEFAULT 0,
  `fat` DECIMAL(6,1) NOT NULL DEFAULT 0,
  `image_url` VARCHAR(512) DEFAULT NULL,
  `source_type` VARCHAR(24) NOT NULL DEFAULT 'manual',
  `source_url` VARCHAR(512) DEFAULT NULL,
  `description` TEXT DEFAULT NULL,
  `ingredients_json` JSON NOT NULL,
  `steps_json` JSON NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_recipes_plan` (`plan_id`),
  CONSTRAINT `fk_recipes_plan` FOREIGN KEY (`plan_id`) REFERENCES `diet_plans` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Stati per singola data del calendario (es. 2026-12-22)
CREATE TABLE IF NOT EXISTS `daily_food_swaps` (
  `user_id` VARCHAR(64) NOT NULL DEFAULT 'default',
  `date_key` DATE NOT NULL,
  `food_id` VARCHAR(64) NOT NULL,
  `alternative_id` VARCHAR(64) DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `date_key`, `food_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `daily_meal_status` (
  `user_id` VARCHAR(64) NOT NULL DEFAULT 'default',
  `date_key` DATE NOT NULL,
  `meal_id` VARCHAR(64) NOT NULL,
  `is_done` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `date_key`, `meal_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `daily_meal_recipes` (
  `user_id` VARCHAR(64) NOT NULL DEFAULT 'default',
  `date_key` DATE NOT NULL,
  `meal_id` VARCHAR(64) NOT NULL,
  `recipe_id` VARCHAR(64) NOT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `date_key`, `meal_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `shopping_checks` (
  `user_id` VARCHAR(64) NOT NULL DEFAULT 'default',
  `item_key` VARCHAR(191) NOT NULL,
  `is_checked` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `item_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `shopping_hidden_items` (
  `user_id` VARCHAR(64) NOT NULL DEFAULT 'default',
  `item_key` VARCHAR(191) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `item_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `shopping_custom_items` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL DEFAULT 'default',
  `name` VARCHAR(160) NOT NULL,
  `quantity` DECIMAL(8,2) NOT NULL DEFAULT 1,
  `unit` VARCHAR(32) NOT NULL DEFAULT 'pz',
  `category` VARCHAR(64) NOT NULL DEFAULT 'Altro',
  `is_checked` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_custom_shopping_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `shopping_items` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL DEFAULT 'default',
  `name` VARCHAR(160) NOT NULL,
  `quantity` DECIMAL(8,2) NOT NULL DEFAULT 1,
  `unit` VARCHAR(32) NOT NULL DEFAULT 'pz',
  `category` VARCHAR(64) NOT NULL DEFAULT 'Altro',
  `is_checked` TINYINT(1) NOT NULL DEFAULT 0,
  `sort_order` INT NOT NULL DEFAULT 0,
  `source` VARCHAR(16) NOT NULL DEFAULT 'custom',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_shopping_items_order` (`user_id`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `body_measurements` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL DEFAULT 'default',
  `recorded_on` DATE NOT NULL,
  `weight_kg` DECIMAL(5,2) NOT NULL,
  `waist_cm` DECIMAL(5,1) DEFAULT NULL,
  `hips_cm` DECIMAL(5,1) DEFAULT NULL,
  `chest_cm` DECIMAL(5,1) DEFAULT NULL,
  `arm_cm` DECIMAL(5,1) DEFAULT NULL,
  `thigh_cm` DECIMAL(5,1) DEFAULT NULL,
  `notes` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_measurements_date` (`user_id`, `recorded_on`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

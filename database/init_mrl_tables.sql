-- Script d'initialisation des tables MRL
-- Exécuter ce script après avoir créé la base de données et les tables users/password_reset_tokens

USE mrl_db;

-- Table des produits/cultures (cache local des produits EU)
CREATE TABLE IF NOT EXISTS products (
    id INT PRIMARY KEY AUTO_INCREMENT,
    product_code VARCHAR(50) UNIQUE,
    product_id_eu VARCHAR(50),
    product_name VARCHAR(255),
    product_name_fr VARCHAR(255),
    product_scientific_names TEXT,
    language VARCHAR(10) DEFAULT 'EN',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_product_code (product_code),
    INDEX idx_product_id_eu (product_id_eu)
);

-- Table des substances pesticides (cache local)
CREATE TABLE IF NOT EXISTS pesticide_residues (
    id INT PRIMARY KEY AUTO_INCREMENT,
    residue_id_eu VARCHAR(50) UNIQUE,
    residue_name VARCHAR(255),
    residue_name_fr VARCHAR(255),
    version_nbr VARCHAR(50),
    footnote_code VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_residue_id_eu (residue_id_eu),
    INDEX idx_residue_name (residue_name)
);

-- Table des analyses MRL (saisies par les utilisateurs)
CREATE TABLE IF NOT EXISTS mrl_analyses (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    lot_number VARCHAR(100),
    product_code VARCHAR(50),
    product_id_eu VARCHAR(50),
    product_name VARCHAR(255),
    residue_id_eu VARCHAR(50),
    residue_name VARCHAR(255),
    detected_value DECIMAL(10, 6),
    detected_unit VARCHAR(20),
    detected_value_mg_kg DECIMAL(10, 6),
    loq_value DECIMAL(10, 6),
    loq_unit VARCHAR(20),
    loq_value_mg_kg DECIMAL(10, 6),
    mrl_value DECIMAL(10, 6),
    mrl_source VARCHAR(255),
    mrl_regulation VARCHAR(100),
    target_market VARCHAR(50),
    compliance_score DECIMAL(5, 2),
    compliance_label VARCHAR(20),
    compliance_status ENUM('SAFE', 'VIGILANCE', 'CRITICAL'),
    hard_fail BOOLEAN DEFAULT FALSE,
    ratio_to_mrl DECIMAL(10, 6),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user_id (user_id),
    INDEX idx_lot_number (lot_number),
    INDEX idx_product_code (product_code),
    INDEX idx_compliance_status (compliance_status),
    INDEX idx_created_at (created_at)
);

-- Table des MRL historiques (cache des valeurs MRL récupérées)
CREATE TABLE IF NOT EXISTS mrl_values (
    id INT PRIMARY KEY AUTO_INCREMENT,
    residue_id_eu VARCHAR(50),
    product_id_eu VARCHAR(50),
    mrl_value DECIMAL(10, 6),
    mrl_display VARCHAR(50),
    mrl_lod VARCHAR(10),
    applicability VARCHAR(10),
    applicability_text VARCHAR(50),
    regulation_number VARCHAR(100),
    application_date DATE,
    footnote_text TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_residue_product (residue_id_eu, product_id_eu),
    INDEX idx_applicability (applicability)
);

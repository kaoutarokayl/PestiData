-- Table pour stocker les fichiers PDF uploadés et les résultats OCR
USE mrl_db;

CREATE TABLE IF NOT EXISTS ocr_uploads (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    filename VARCHAR(255) NOT NULL,
    file_path VARCHAR(500),
    file_size INT,
    upload_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    processing_status ENUM('pending', 'processing', 'completed', 'failed') DEFAULT 'pending',
    confidence_score DECIMAL(5, 2),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user_id (user_id),
    INDEX idx_status (processing_status)
);

CREATE TABLE IF NOT EXISTS ocr_extracted_data (
    id INT PRIMARY KEY AUTO_INCREMENT,
    upload_id INT NOT NULL,
    substance_name VARCHAR(255),
    detected_value DECIMAL(10, 6),
    detected_unit VARCHAR(20),
    loq_value DECIMAL(10, 6),
    loq_unit VARCHAR(20),
    product_name VARCHAR(255),
    product_code VARCHAR(50),
    lot_number VARCHAR(100),
    extraction_confidence DECIMAL(5, 2),
    requires_validation BOOLEAN DEFAULT FALSE,
    validated BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (upload_id) REFERENCES ocr_uploads(id) ON DELETE CASCADE,
    INDEX idx_upload_id (upload_id),
    INDEX idx_requires_validation (requires_validation)
);

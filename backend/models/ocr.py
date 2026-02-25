import mysql.connector
from config import Config
import os
import re
from decimal import Decimal

class OCRModel:
    def __init__(self):
        self.db_config = {
            'host': Config.MYSQL_HOST,
            'user': Config.MYSQL_USER,
            'password': Config.MYSQL_PASSWORD,
            'database': Config.MYSQL_DATABASE
        }
        self.upload_dir = os.path.join(os.path.dirname(__file__), '..', 'uploads')
        os.makedirs(self.upload_dir, exist_ok=True)
    
    def get_connection(self):
        return mysql.connector.connect(**self.db_config)
    
    def save_upload(self, user_id, filename, file_path, file_size):
        """Sauvegarder les informations d'un fichier uploadé"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor()
            
            query = """
            INSERT INTO ocr_uploads (user_id, filename, file_path, file_size, processing_status)
            VALUES (%s, %s, %s, %s, 'pending')
            """
            
            cursor.execute(query, (user_id, filename, file_path, file_size))
            upload_id = cursor.lastrowid
            conn.commit()
            cursor.close()
            conn.close()
            
            return {'success': True, 'upload_id': upload_id}
        except mysql.connector.Error as err:
            return {'success': False, 'error': str(err)}
    
    def update_upload_status(self, upload_id, status, confidence_score=None):
        """Mettre à jour le statut de traitement"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor()
            
            if confidence_score:
                query = """
                UPDATE ocr_uploads 
                SET processing_status = %s, confidence_score = %s
                WHERE id = %s
                """
                cursor.execute(query, (status, confidence_score, upload_id))
            else:
                query = """
                UPDATE ocr_uploads 
                SET processing_status = %s
                WHERE id = %s
                """
                cursor.execute(query, (status, upload_id))
            
            conn.commit()
            cursor.close()
            conn.close()
            
            return {'success': True}
        except mysql.connector.Error as err:
            return {'success': False, 'error': str(err)}
    
    def save_extracted_data(self, upload_id, extracted_data):
        """Sauvegarder les données extraites"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor()
            
            query = """
            INSERT INTO ocr_extracted_data (
                upload_id, substance_name, detected_value, detected_unit,
                loq_value, loq_unit, product_name, product_code, lot_number,
                extraction_confidence, requires_validation
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """
            
            values = (
                upload_id,
                extracted_data.get('substance_name'),
                extracted_data.get('detected_value'),
                extracted_data.get('detected_unit'),
                extracted_data.get('loq_value'),
                extracted_data.get('loq_unit'),
                extracted_data.get('product_name'),
                extracted_data.get('product_code'),
                extracted_data.get('lot_number'),
                extracted_data.get('confidence', 0),
                extracted_data.get('confidence', 0) < 0.95  # Require validation if confidence < 95%
            )
            
            cursor.execute(query, values)
            extracted_id = cursor.lastrowid
            conn.commit()
            cursor.close()
            conn.close()
            
            return {'success': True, 'extracted_id': extracted_id}
        except mysql.connector.Error as err:
            return {'success': False, 'error': str(err)}
    
    def get_user_uploads(self, user_id, limit=20):
        """Récupérer les uploads d'un utilisateur"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor(dictionary=True)
            
            query = """
            SELECT * FROM ocr_uploads
            WHERE user_id = %s
            ORDER BY upload_date DESC
            LIMIT %s
            """
            
            cursor.execute(query, (user_id, limit))
            uploads = cursor.fetchall()
            cursor.close()
            conn.close()
            
            return {'success': True, 'uploads': uploads}
        except mysql.connector.Error as err:
            return {'success': False, 'error': str(err)}
    
    def get_extracted_data(self, upload_id):
        """Récupérer les données extraites d'un upload"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor(dictionary=True)
            
            query = """
            SELECT * FROM ocr_extracted_data
            WHERE upload_id = %s
            ORDER BY id
            """
            
            cursor.execute(query, (upload_id,))
            data = cursor.fetchall()
            cursor.close()
            conn.close()
            
            return {'success': True, 'data': data}
        except mysql.connector.Error as err:
            return {'success': False, 'error': str(err)}
    
    def parse_pdf_text(self, text):
        """Parser le texte extrait du PDF pour trouver les informations"""
        extracted = {
            'substance_name': None,
            'detected_value': None,
            'detected_unit': None,
            'loq_value': None,
            'loq_unit': None,
            'product_name': None,
            'product_code': None,
            'lot_number': None,
            'confidence': 0.5
        }
        
        # Patterns pour trouver les valeurs
        # Substance (chercher des noms de pesticides courants)
        substance_patterns = [
            r'(?:Substance|Pesticide|Active ingredient)[:\s]+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)',
            r'([A-Z][a-z]+(?:clostrobin|phosate|midacloprid|carbendazim))',
        ]
        
        # Valeur détectée
        detected_patterns = [
            r'(?:Détecté|Detected|Valeur|Value|Result)[:\s]+([0-9]+\.?[0-9]*)\s*(mg/kg|ppm|ppb|µg/kg|ug/kg)',
            r'<([0-9]+\.?[0-9]*)\s*(mg/kg|ppm|ppb|µg/kg|ug/kg)',  # Format <0.01 mg/kg
            r'([0-9]+\.?[0-9]*)\s*(mg/kg|ppm|ppb|µg/kg|ug/kg)',
        ]
        
        # LOQ
        loq_patterns = [
            r'(?:LOQ|LQ|Limit of Quantification)[:\s]+([0-9]+\.?[0-9]*)\s*(mg/kg|ppm|ppb|µg/kg|ug/kg)',
            r'LOQ[:\s]+([0-9]+\.?[0-9]*)\s*(mg/kg|ppm|ppb|µg/kg|ug/kg)',
        ]
        
        # Produit
        product_patterns = [
            r'(?:Produit|Product|Culture|Crop)[:\s]+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)',
            r'(Tomatoes|Apples|Pears|Wheat|Oranges|Grapes|Lettuce|Potatoes|Peaches|Peppers|Cucumbers)',
        ]
        
        # Code produit
        code_patterns = [
            r'(?:Code|EU Code)[:\s]+([0-9]{7})',
            r'([0-9]{7})',
        ]
        
        # Numéro de lot
        lot_patterns = [
            r'(?:Lot|Batch|N° lot)[:\s]+([A-Z0-9\-]+)',
            r'LOT[:\s]+([A-Z0-9\-]+)',
        ]
        
        text_upper = text.upper()
        
        # Chercher substance
        for pattern in substance_patterns:
            match = re.search(pattern, text, re.IGNORECASE)
            if match:
                extracted['substance_name'] = match.group(1).strip()
                extracted['confidence'] += 0.1
                break
        
        # Chercher valeur détectée
        for pattern in detected_patterns:
            match = re.search(pattern, text, re.IGNORECASE)
            if match:
                try:
                    extracted['detected_value'] = float(match.group(1))
                    extracted['detected_unit'] = match.group(2).strip()
                    extracted['confidence'] += 0.2
                    break
                except:
                    continue
        
        # Chercher LOQ
        for pattern in loq_patterns:
            match = re.search(pattern, text, re.IGNORECASE)
            if match:
                try:
                    extracted['loq_value'] = float(match.group(1))
                    extracted['loq_unit'] = match.group(2).strip()
                    extracted['confidence'] += 0.1
                    break
                except:
                    continue
        
        # Chercher produit
        for pattern in product_patterns:
            match = re.search(pattern, text, re.IGNORECASE)
            if match:
                extracted['product_name'] = match.group(1).strip()
                extracted['confidence'] += 0.1
                break
        
        # Chercher code produit
        for pattern in code_patterns:
            match = re.search(pattern, text)
            if match:
                extracted['product_code'] = match.group(1).strip()
                extracted['confidence'] += 0.1
                break
        
        # Chercher numéro de lot
        for pattern in lot_patterns:
            match = re.search(pattern, text, re.IGNORECASE)
            if match:
                extracted['lot_number'] = match.group(1).strip()
                extracted['confidence'] += 0.05
                break
        
        # Normaliser la confiance entre 0 et 1
        extracted['confidence'] = min(1.0, extracted['confidence'])
        
        return extracted

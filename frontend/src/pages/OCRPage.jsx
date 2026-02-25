import React, { useState, useRef } from 'react';
import { ocrAPI } from '../api/api';
import './Dashboard.css';

export default function OCRPage() {
    const [file, setFile] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [extractedData, setExtractedData] = useState(null);
    const [error, setError] = useState('');
    const [uploads, setUploads] = useState([]);
    const fileInputRef = useRef(null);

    const handleFileChange = (e) => {
        const selectedFile = e.target.files[0];
        if (selectedFile) {
            if (selectedFile.type !== 'application/pdf') {
                setError('Veuillez sélectionner un fichier PDF');
                return;
            }
            setFile(selectedFile);
            setError('');
            setExtractedData(null);
        }
    };

    const handleUpload = async () => {
        if (!file) {
            setError('Veuillez sélectionner un fichier PDF');
            return;
        }

        setUploading(true);
        setError('');

        try {
            const response = await ocrAPI.uploadPDF(file);
            setExtractedData(response.data.extracted_data);
            setFile(null);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
            loadUploads();
        } catch (err) {
            setError(err.response?.data?.error || 'Erreur lors de l\'upload ou du traitement');
        } finally {
            setUploading(false);
        }
    };

    const loadUploads = async () => {
        try {
            const response = await ocrAPI.getUploads();
            setUploads(response.data.uploads || []);
        } catch (err) {
            console.error('Error loading uploads:', err);
        }
    };

    React.useEffect(() => {
        loadUploads();
    }, []);

    const handleUseExtractedData = () => {
        if (extractedData) {
            // Rediriger vers nouvelle analyse avec les données pré-remplies
            const data = {
                substance_name: extractedData.substance_name || '',
                product_name: extractedData.product_name || '',
                product_code: extractedData.product_code || '',
                lot_number: extractedData.lot_number || '',
                detected_value: extractedData.detected_value || '',
                detected_unit: extractedData.detected_unit || 'mg/kg',
                loq_value: extractedData.loq_value || '',
                loq_unit: extractedData.loq_unit || 'mg/kg',
            };
            
            // Stocker dans localStorage pour récupération dans Dashboard
            localStorage.setItem('ocr_extracted_data', JSON.stringify(data));
            window.location.href = '/dashboard/new-analysis';
        }
    };

    return (
        <div className="dashboard-form-container">
            <h1>Import OCR</h1>
            <p className="subtitle">Extraction automatique des données depuis les bulletins d'analyse PDF</p>

            <div className="form-section">
                <h3>📄 Upload de fichier PDF</h3>
                <div className="form-group">
                    <label>Sélectionner un bulletin d'analyse (PDF)</label>
                    <input
                        type="file"
                        accept=".pdf"
                        onChange={handleFileChange}
                        ref={fileInputRef}
                        disabled={uploading}
                    />
                    {file && (
                        <div className="file-info" style={{ marginTop: '8px', padding: '8px', background: '#f1f5f9', borderRadius: '6px' }}>
                            Fichier sélectionné: {file.name} ({(file.size / 1024).toFixed(2)} KB)
                        </div>
                    )}
                </div>

                {error && <div className="error-message">{error}</div>}

                <button
                    onClick={handleUpload}
                    disabled={!file || uploading}
                    className="btn-primary"
                    style={{ marginTop: '16px' }}
                >
                    {uploading ? 'Traitement en cours...' : 'Traiter le PDF'}
                </button>
            </div>

            {extractedData && (
                <div className="form-section">
                    <h3>✅ Données extraites</h3>
                    <div className={`result-card ${extractedData.confidence < 0.95 ? 'warning' : 'success'}`}>
                        <div style={{ marginBottom: '12px' }}>
                            <strong>Score de confiance:</strong> {(extractedData.confidence * 100).toFixed(1)}%
                            {extractedData.confidence < 0.95 && (
                                <span style={{ color: '#f57c00', marginLeft: '8px' }}>
                                    ⚠️ Validation recommandée
                                </span>
                            )}
                        </div>
                        <div className="detail-grid">
                            <div>
                                <strong>Substance:</strong> {extractedData.substance_name || 'Non trouvé'}
                            </div>
                            <div>
                                <strong>Produit:</strong> {extractedData.product_name || 'Non trouvé'}
                            </div>
                            <div>
                                <strong>Code produit:</strong> {extractedData.product_code || 'Non trouvé'}
                            </div>
                            <div>
                                <strong>Numéro de lot:</strong> {extractedData.lot_number || 'Non trouvé'}
                            </div>
                            <div>
                                <strong>Valeur détectée:</strong> {
                                    extractedData.detected_value 
                                        ? `${extractedData.detected_value} ${extractedData.detected_unit || 'mg/kg'}`
                                        : 'Non trouvé'
                                }
                            </div>
                            <div>
                                <strong>LOQ:</strong> {
                                    extractedData.loq_value 
                                        ? `${extractedData.loq_value} ${extractedData.loq_unit || 'mg/kg'}`
                                        : 'Non trouvé'
                                }
                            </div>
                        </div>
                        <button
                            onClick={handleUseExtractedData}
                            className="btn-primary"
                            style={{ marginTop: '16px' }}
                        >
                            Utiliser ces données pour créer une analyse
                        </button>
                    </div>
                </div>
            )}

            <div className="form-section">
                <h3>📋 Historique des uploads</h3>
                {uploads.length === 0 ? (
                    <p>Aucun fichier uploadé</p>
                ) : (
                    <div className="analyses-table">
                        <table>
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Fichier</th>
                                    <th>Statut</th>
                                    <th>Confiance</th>
                                </tr>
                            </thead>
                            <tbody>
                                {uploads.map(upload => (
                                    <tr key={upload.id}>
                                        <td>{new Date(upload.upload_date).toLocaleString()}</td>
                                        <td>{upload.filename}</td>
                                        <td>
                                            <span className={`status-badge ${
                                                upload.processing_status === 'completed' ? 'safe' :
                                                upload.processing_status === 'failed' ? 'critical' : 'vigilance'
                                            }`}>
                                                {upload.processing_status}
                                            </span>
                                        </td>
                                        <td>
                                            {upload.confidence_score != null 
                                                ? `${(upload.confidence_score * 100).toFixed(1)}%`
                                                : '—'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}

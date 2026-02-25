import React, { useState, useEffect, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { mrlAPI } from '../api/api';
import './Dashboard.css';

export default function Dashboard({ activeTab: propActiveTab }) {
    const navigate = useNavigate();
    const { user, logout } = useContext(AuthContext);
    const [activeTab, setActiveTab] = useState(propActiveTab || 'new');
    const [analyses, setAnalyses] = useState([]);
    const [loading, setLoading] = useState(false);
    
    // Formulaire
    const [formData, setFormData] = useState({
        lot_number: '',
        product_code: '',
        product_name: '',
        substance_name: '',
        detected_value: '',
        detected_unit: 'mg/kg',
        loq_value: '',
        loq_unit: 'mg/kg',
        target_market: 'EU',
        notes: ''
    });
    
    // Résultats de recherche
    const [residueResults, setResidueResults] = useState([]);
    const [productResults, setProductResults] = useState([]);
    const [selectedResidue, setSelectedResidue] = useState(null);
    const [selectedProduct, setSelectedProduct] = useState(null);
    const [mrlData, setMrlData] = useState(null);
    const [complianceResult, setComplianceResult] = useState(null);
    const [multiResults, setMultiResults] = useState([]);

    // Liste dynamique pour la saisie multi-substances
    const [substanceInputs, setSubstanceInputs] = useState(['']);
    
    // Produits courants
    const [commonProducts, setCommonProducts] = useState([]);
    
    useEffect(() => {
        if (!user) {
            navigate('/login');
            return;
        }
        loadAnalyses();
        loadCommonProducts();
        
        // Vérifier si des données OCR sont disponibles
        const ocrData = localStorage.getItem('ocr_extracted_data');
        if (ocrData && activeTab === 'new') {
            try {
                const parsed = JSON.parse(ocrData);
                setFormData(prev => ({
                    ...prev,
                    ...parsed
                }));
                localStorage.removeItem('ocr_extracted_data');
            } catch (e) {
                console.error('Error parsing OCR data:', e);
            }
        }
    }, [user, navigate, activeTab]);
    
    const loadAnalyses = async () => {
        try {
            const response = await mrlAPI.getAnalyses();
            setAnalyses(response.data.analyses || []);
        } catch (err) {
            console.error('Error loading analyses:', err);
        }
    };
    
    const loadCommonProducts = async () => {
        try {
            const response = await mrlAPI.getProductsList();
            setCommonProducts(response.data.products || []);
        } catch (err) {
            console.error('Error loading products:', err);
        }
    };
    
    const syncMainSubstanceFromList = (list) => {
        const first = (list && list.length > 0 ? list[0] : '') || '';
        setFormData((prev) => ({
            ...prev,
            substance_name: first
        }));
    };

    const handleSearchResidue = async () => {
        const name = formData.substance_name.trim();
        if (!name) return;
        setLoading(true);
        try {
            const response = await mrlAPI.searchResidue(name);
            setResidueResults(response.data.residues || []);
            if (response.data.residues?.length > 0) {
                const residue = response.data.residues[0];
                setSelectedResidue(residue);
                await fetchMrls(residue.pesticide_residue_id, selectedProduct?.product_id);
            } else {
                alert(`Aucun résultat pour "${formData.substance_name}". Essayez "${formData.substance_name} (R)"`);
            }
        } catch (err) {
            alert(err.response?.data?.error || 'Erreur lors de la recherche');
        } finally {
            setLoading(false);
        }
    };

    const handleMultiSearchResidues = async () => {
        if (!formData.product_code.trim()) {
            alert('Veuillez saisir un code produit EU avant de lancer une analyse multi-substances.');
            return;
        }

        const substances = substanceInputs
            .map((s) => s.trim())
            .filter(Boolean);

        if (substances.length === 0) {
            alert('Aucune substance valide trouvée (séparez-les par des virgules ou des points-virgules).');
            return;
        }

        setLoading(true);
        try {
            const response = await mrlAPI.multiSearchResidues(
                substances,
                formData.product_code,
                'EN'
            );
            const baseResults = response.data.results || [];
            setMultiResults(
                baseResults.map((item) => ({
                    ...item,
                    detected_value: '',
                    percent_of_mrl: null,
                    score: null,
                    status: null,
                }))
            );

            // Mettre à jour le produit sélectionné si retourné par l'API
            if (response.data.product) {
                setSelectedProduct(response.data.product);
                setFormData((prev) => ({
                    ...prev,
                    product_name: response.data.product.product_name || prev.product_name,
                }));
            }
        } catch (err) {
            alert(err.response?.data?.error || 'Erreur lors de la recherche multi-substances');
        } finally {
            setLoading(false);
        }
    };
    
    const handleSearchProduct = async () => {
        if (!formData.product_code.trim()) return;
        setLoading(true);
        try {
            const response = await mrlAPI.searchProduct(formData.product_code, 'EN');
            setProductResults(response.data.products || []);
            if (response.data.products && response.data.products.length > 0) {
                const product = response.data.products[0];
                setSelectedProduct(product);
                setFormData(prev => ({
                    ...prev,
                    product_name: product.product_name || '',
                    product_code: product.product_code || formData.product_code
                }));
                // Si on a déjà un résidu sélectionné, récupérer les MRL avec le produit
                if (selectedResidue) {
                    const residueId = selectedResidue.pesticide_residue_id || selectedResidue.pesticide_residue_id;
                    await fetchMrls(residueId, product.product_id);
                }
            }
        } catch (err) {
            alert(err.response?.data?.error || 'Erreur lors de la recherche');
        } finally {
            setLoading(false);
        }
    };
    
    const fetchMrls = async (residueId, productId = null) => {
        if (!residueId) return;
        try {
            const response = await mrlAPI.getMrls(residueId, productId);
            setMrlData(response.data);
            calculateCompliance(response.data.current_mrl);
        } catch (err) {
            console.error('Error fetching MRLs:', err);
        }
    };
    
    const calculateCompliance = (mrlValue) => {
        if (!formData.detected_value || !mrlValue) return;
        
        const detected = parseFloat(formData.detected_value);
        const unit = formData.detected_unit;
        const loq = formData.loq_value ? parseFloat(formData.loq_value) : null;
        
        // Conversion en mg/kg
        const unitTable = {
            "mg/kg": 1.0, "ppm": 1.0,
            "ppb": 0.001, "µg/kg": 0.001, "ug/kg": 0.001,
            "µg/g": 1.0, "ng/g": 0.001,
        };
        
        const detectedMgKg = detected * (unitTable[unit] || 1.0);
        const loqMgKg = loq ? loq * (unitTable[formData.loq_unit] || 1.0) : null;
        
        let compliance = {
            score: 0,
            label: 'CRITICAL',
            status: 'CRITICAL',
            hard_fail: false,
            ratio: 0
        };
        
        if (detectedMgKg > mrlValue) {
            compliance = {
                score: 0,
                label: 'CRITICAL',
                status: 'CRITICAL',
                hard_fail: true,
                ratio: detectedMgKg / mrlValue
            };
        } else if (loqMgKg && loqMgKg > mrlValue) {
            compliance = {
                score: 0,
                label: 'CRITICAL',
                status: 'CRITICAL',
                hard_fail: true,
                ratio: null
            };
        } else {
            const ratio = detectedMgKg / mrlValue;
            const score = Math.max(0, Math.min(100, 100 * (1 - ratio)));
            compliance = {
                score: Math.round(score * 10) / 10,
                label: score > 80 && ratio < 0.5 ? 'SAFE' : score >= 40 ? 'VIGILANCE' : 'CRITICAL',
                status: score > 80 && ratio < 0.5 ? 'SAFE' : score >= 40 ? 'VIGILANCE' : 'CRITICAL',
                hard_fail: false,
                ratio: Math.round(ratio * 10000) / 10000
            };
        }
        
        setComplianceResult({
            ...compliance,
            detected_mg_kg: detectedMgKg,
            mrl_mg_kg: mrlValue,
            loq_mg_kg: loqMgKg
        });
    };

    const handleSaveMultiAnalyses = async () => {
        const analyzable = multiResults.filter(
            (r) =>
                typeof r.current_mrl === 'number' &&
                !r.error &&
                !r.mrl_error &&
                (r.residue_id != null)
        );

        if (analyzable.length === 0) {
            alert('Aucune substance sauvegardable (MRL ou résidu manquant).');
            return;
        }

        const rows = analyzable.filter((r) => {
            const v = parseFloat(r.detected_value);
            return !isNaN(v);
        });

        if (rows.length !== analyzable.length) {
            alert('Veuillez saisir la valeur mesurée (mg/kg) pour toutes les substances avant de sauvegarder.');
            return;
        }

        setLoading(true);
        try {
            for (const row of rows) {
                const detected = parseFloat(row.detected_value);
                const mrlValue = row.current_mrl;
                const ratio = mrlValue && mrlValue > 0 ? detected / mrlValue : null;

                const analysisData = {
                    lot_number: formData.lot_number || null,
                    product_code: formData.product_code || null,
                    product_id_eu: selectedProduct?.product_id || null,
                    product_name: formData.product_name || selectedProduct?.product_name || '',
                    residue_id_eu: row.residue_id,
                    residue_name:
                        (row.residue?.pesticide_residue_name ||
                            row.residue?.PESTICIDE_RESIDUE_NAME ||
                            row.input_name) ?? '',
                    detected_value: detected,
                    detected_unit: 'mg/kg',
                    detected_value_mg_kg: detected,
                    loq_value: null,
                    loq_unit: null,
                    loq_value_mg_kg: null,
                    mrl_value: mrlValue,
                    mrl_source: row.mrl_source || null,
                    mrl_regulation: row.mrls?.[0]?.regulation_number || null,
                    target_market: formData.target_market,
                    compliance_score: row.score,
                    compliance_label: row.status,
                    compliance_status: row.status,
                    hard_fail: !!row.hard_fail,
                    ratio_to_mrl: ratio,
                    notes: formData.notes || null,
                };

                await mrlAPI.saveAnalysis(analysisData);
            }

            alert(`Analyses sauvegardées: ${rows.length}`);
            await loadAnalyses();
        } catch (err) {
            alert(err.response?.data?.error || 'Erreur lors de la sauvegarde');
        } finally {
            setLoading(false);
        }
    };

    const getMultiDecisionSummary = (results) => {
        const analyzable = results.filter(
            (r) =>
                typeof r.current_mrl === 'number' &&
                !r.error &&
                !r.mrl_error &&
                (r.residue_id != null)
        );
        const measured = analyzable.filter((r) => {
            const v = parseFloat(r.detected_value);
            return !isNaN(v);
        });
        const hasMissing = measured.length !== analyzable.length;

        const worstOrder = { SAFE: 0, VIGILANCE: 1, CRITICAL: 2 };
        const worst = measured.reduce(
            (acc, r) => {
                const s = r.status || null;
                if (!s) return acc;
                if (!acc) return s;
                return (worstOrder[s] ?? 0) > (worstOrder[acc] ?? 0) ? s : acc;
            },
            null
        );
        const anyHardFail = measured.some((r) => r.hard_fail);
        const scores = measured
            .map((r) => (typeof r.score === 'number' ? r.score : null))
            .filter((v) => typeof v === 'number');
        const overallScore = scores.length ? Math.min(...scores) : null;
        const maxPct = measured
            .map((r) =>
                typeof r.percent_of_mrl === 'number' ? r.percent_of_mrl : null
            )
            .filter((v) => typeof v === 'number');
        const overallPct = maxPct.length ? Math.max(...maxPct) : null;

        let decisionText = null;
        let decisionStatus = null;

        if (analyzable.length === 0) {
            decisionText =
                "Aucune substance analysable (MRL manquante).";
            decisionStatus = 'vigilance';
        } else if (hasMissing) {
            decisionText =
                "Saisissez la valeur mesurée (mg/kg) pour toutes les substances afin d'obtenir la décision d'export.";
            decisionStatus = 'vigilance';
        } else if (anyHardFail || worst === 'CRITICAL') {
            decisionText =
                "REJET — Non conforme à l'export (au moins une substance dépasse la MRL).";
            decisionStatus = 'critical';
        } else {
            decisionText =
                "CONFORME — Produit exportable (toutes les substances sont sous la MRL).";
            decisionStatus = 'safe';
        }

        return {
            analyzableCount: analyzable.length,
            measuredCount: measured.length,
            overallScore,
            overallPct,
            decisionText,
            decisionStatus,
        };
    };
    
    if (!user) return null;
    
    // Si on est dans le layout, ne pas afficher le header
    const isInLayout = propActiveTab !== undefined;
    
    if (activeTab === 'overview') {
        return (
            <div className="dashboard-form-container">
                <h1>Vue d'ensemble</h1>
                <p className="subtitle">Bienvenue sur AgriMRL Alert</p>
                
                <div className="stats-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginBottom: '32px' }}>
                    <div className="stat-card">
                        <div className="stat-value">{analyses.length}</div>
                        <div className="stat-label">Total Analyses</div>
                    </div>
                    <div className="stat-card safe">
                        <div className="stat-value">{analyses.filter(a => a.compliance_status === 'SAFE').length}</div>
                        <div className="stat-label">Conformes</div>
                    </div>
                    <div className="stat-card critical">
                        <div className="stat-value">{analyses.filter(a => a.compliance_status === 'CRITICAL').length}</div>
                        <div className="stat-label">Critiques</div>
                    </div>
                </div>
            </div>
        );
    }
    
    return (
        <div className={isInLayout ? '' : 'dashboard-container'}>
            {!isInLayout && (
                <>
                    <header className="dashboard-header">
                        <div className="dashboard-brand">
                            <div className="brand-badge">M</div>
                            <div className="brand-text">
                                <span className="brand-name">AgriMRL Alert</span>
                                <span className="brand-tagline">Surveillance des résidus avant export</span>
                            </div>
                        </div>
                        <div className="dashboard-user">
                            <span>{user.full_name || user.username}</span>
                            <button onClick={logout} className="btn-logout">Déconnexion</button>
                        </div>
                    </header>
                    
                    <div className="dashboard-tabs">
                        <button 
                            className={activeTab === 'new' ? 'active' : ''}
                            onClick={() => setActiveTab('new')}
                        >
                            Nouvelle analyse
                        </button>
                        <button 
                            className={activeTab === 'history' ? 'active' : ''}
                            onClick={() => setActiveTab('history')}
                        >
                            Historique ({analyses.length})
                        </button>
                    </div>
                </>
            )}
            
            <main className={isInLayout ? '' : 'dashboard-main'}>
                {activeTab === 'new' ? (
                    <div className="dashboard-form-container">
                        <form onSubmit={(e) => e.preventDefault()} className="mrl-form">
                            <div className="form-section">
                                <h3>🌾 Produit / Culture</h3>
                                <div className="form-row">
                                    <div className="form-group">
                                        <label>Code produit EU</label>
                                        <div className="input-with-button">
                                            <input
                                                type="text"
                                                value={formData.product_code}
                                                onChange={(e) => setFormData({...formData, product_code: e.target.value})}
                                                placeholder="ex: 0231010"
                                            />
                                            <button type="button" onClick={handleSearchProduct} disabled={loading}>
                                                Rechercher
                                            </button>
                                        </div>
                                    </div>
                                    <div className="form-group">
                                        <label>Ou sélectionner un produit courant</label>
                                        <select
                                            value={formData.product_code}
                                            onChange={async (e) => {
                                                const selected = commonProducts.find(p => p.code === e.target.value);
                                                if (selected) {
                                                    setFormData({
                                                        ...formData,
                                                        product_code: selected.code,
                                                        product_name: selected.name
                                                    });
                                                    // Rechercher le produit via l'API
                                                    setLoading(true);
                                                    try {
                                                        const response = await mrlAPI.searchProduct(selected.code, 'EN');
                                                        if (response.data.products && response.data.products.length > 0) {
                                                            const product = response.data.products[0];
                                                            setSelectedProduct(product);
                                                            setFormData(prev => ({
                                                                ...prev,
                                                                product_name: product.product_name || selected.name
                                                            }));
                                                            // Si on a déjà un résidu, récupérer les MRL
                                                            if (selectedResidue) {
                                                                const residueId = selectedResidue.pesticide_residue_id || selectedResidue.pesticide_residue_id;
                                                                await fetchMrls(residueId, product.product_id);
                                                            }
                                                        }
                                                    } catch (err) {
                                                        console.error('Error searching product:', err);
                                                    } finally {
                                                        setLoading(false);
                                                    }
                                                }
                                            }}
                                        >
                                            <option value="">-- Sélectionner --</option>
                                            {commonProducts.map(p => (
                                                <option key={p.code} value={p.code}>{p.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                {selectedProduct && (
                                    <div className="result-card success">
                                        <strong>✅ Produit identifié:</strong> {selectedProduct.product_name} 
                                        (ID: {selectedProduct.product_id})
                                    </div>
                                )}
                            </div>
                            
                            <div className="form-section">
                                <h3>🧪 Substance pesticide</h3>
                                <div className="form-group">
                                    <label>Nom de la substance (anglais/latin)</label>
                                    <div className="multi-substances-wrapper">
                                        {substanceInputs.map((value, index) => (
                                            <div className="multi-substance-row" key={index}>
                                                <input
                                                    type="text"
                                                    value={value}
                                                    onChange={(e) => {
                                                        const next = [...substanceInputs];
                                                        next[index] = e.target.value;
                                                        setSubstanceInputs(next);
                                                        if (index === 0) {
                                                            syncMainSubstanceFromList(next);
                                                        }
                                                    }}
                                                    placeholder={index === 0 ? 'ex: Glyphosate' : 'Ajouter une autre substance'}
                                                />
                                                {substanceInputs.length > 1 && (
                                                    <button
                                                      type="button"
                                                      className="multi-substance-remove"
                                                      onClick={() => {
                                                          const next = substanceInputs.filter((_, i) => i !== index);
                                                          setSubstanceInputs(next.length ? next : ['']);
                                                          syncMainSubstanceFromList(next.length ? next : ['']);
                                                      }}
                                                    >
                                                        ×
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                        <button
                                            type="button"
                                            className="multi-substance-add"
                                            onClick={() => {
                                                const next = [...substanceInputs, ''];
                                                setSubstanceInputs(next);
                                            }}
                                        >
                                            + Ajouter substance
                                        </button>
                                    </div>
                                    <div className="input-with-button" style={{ marginTop: '8px' }}>
                                        <button type="button" onClick={handleSearchResidue} disabled={loading || !formData.substance_name.trim()}>
                                            Rechercher la première substance
                                        </button>
                                        <button type="button" onClick={handleMultiSearchResidues} disabled={loading}>
                                            Analyse multi-substances
                                        </button>
                                    </div>
                                </div>
                                {selectedResidue && (
                                    <div className="result-card success">
                                        <strong>✅ Résidu identifié:</strong> {selectedResidue.pesticide_residue_name || selectedResidue.pesticide_residue_name}
                                        {mrlData && (
                                            <div style={{marginTop: '8px'}}>
                                                <strong>MRL:</strong> {mrlData.current_mrl} mg/kg ({mrlData.mrl_source})
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                            
                            {multiResults.length > 0 && (
                                <div className="form-section">
                                    <h3>📊 Résumé multi-substances</h3>
                                    {(() => {
                                        const summary = getMultiDecisionSummary(multiResults);

                                        return (
                                            <div className={`export-decision-card ${summary.decisionStatus}`}>
                                                <div className="export-decision-title">Décision export</div>
                                                <div className="export-decision-text">{summary.decisionText}</div>
                                                <div className="export-decision-metrics">
                                                    <div><strong>Substances analysées:</strong> {summary.analyzableCount}</div>
                                                    <div><strong>Valeurs saisies:</strong> {summary.measuredCount}/{summary.analyzableCount}</div>
                                                    <div><strong>Score global:</strong> {summary.overallScore != null ? summary.overallScore.toFixed(1) : '—'}</div>
                                                    <div><strong>% max de la MRL:</strong> {summary.overallPct != null ? `${summary.overallPct.toFixed(1)} %` : '—'}</div>
                                                </div>
                                            </div>
                                        );
                                    })()}
                                    <div className="analyses-table">
                                        <table>
                                            <thead>
                                                <tr>
                                                    <th>Substance (saisie)</th>
                                                    <th>Résidu trouvé</th>
                                                    <th>ID résidu</th>
                                                    <th>MRL actuel (mg/kg)</th>
                                                    <th>Valeur mesurée (mg/kg)</th>
                                                    <th>% de la LMR</th>
                                                    <th>Score</th>
                                                    <th>Statut</th>
                                                    <th>Source MRL</th>
                                                    <th>Erreur</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {multiResults.map((item, idx) => (
                                                    <tr key={idx}>
                                                        <td>{item.input_name}</td>
                                                        <td>
                                                            {item.residue
                                                                ? (item.residue.pesticide_residue_name ||
                                                                   item.residue.PESTICIDE_RESIDUE_NAME)
                                                                : '—'}
                                                        </td>
                                                        <td>{item.residue_id || '—'}</td>
                                                        <td>
                                                            {typeof item.current_mrl === 'number'
                                                                ? item.current_mrl
                                                                : '—'}
                                                        </td>
                                                        <td>
                                                            {typeof item.current_mrl === 'number' ? (
                                                                <input
                                                                    type="number"
                                                                    step="0.0001"
                                                                    value={item.detected_value ?? ''}
                                                                    onChange={(e) => {
                                                                        const value = e.target.value;
                                                                        setMultiResults((prev) => {
                                                                            const next = [...prev];
                                                                            const row = { ...next[idx] };
                                                                            row.detected_value = value;
                                                                            const num = parseFloat(value);
                                                                            const mrl =
                                                                                typeof row.current_mrl === 'number'
                                                                                    ? row.current_mrl
                                                                                    : null;
                                                                            if (!isNaN(num) && mrl && mrl > 0) {
                                                                                const ratio = num / mrl;
                                                                                const hardFail = ratio > 1;
                                                                                const rawScore = 100 * (1 - ratio);
                                                                                const score = hardFail
                                                                                    ? 0
                                                                                    : Math.max(0, Math.min(100, rawScore));
                                                                                let label;
                                                                                if (hardFail) {
                                                                                    label = 'CRITICAL';
                                                                                } else if (score > 80 && ratio < 0.5) {
                                                                                    label = 'SAFE';
                                                                                } else if (score >= 40) {
                                                                                    label = 'VIGILANCE';
                                                                                } else {
                                                                                    label = 'CRITICAL';
                                                                                }
                                                                                row.percent_of_mrl = ratio * 100;
                                                                                row.score = Math.round(score * 10) / 10;
                                                                                row.status = label;
                                                                                row.hard_fail = hardFail;
                                                                            } else {
                                                                                row.percent_of_mrl = null;
                                                                                row.score = null;
                                                                                row.status = null;
                                                                                row.hard_fail = false;
                                                                            }
                                                                            next[idx] = row;
                                                                            return next;
                                                                        });
                                                                    }}
                                                                />
                                                            ) : (
                                                                '—'
                                                            )}
                                                        </td>
                                                        <td>
                                                            {typeof item.percent_of_mrl === 'number'
                                                                ? `${item.percent_of_mrl.toFixed(1)} %`
                                                                : '—'}
                                                        </td>
                                                        <td>
                                                            {typeof item.score === 'number'
                                                                ? item.score.toFixed(1)
                                                                : '—'}
                                                        </td>
                                                        <td>
                                                            {item.status ? (
                                                                <span
                                                                    className={`status-badge ${item.status.toLowerCase()}`}
                                                                >
                                                                    {item.status}
                                                                </span>
                                                            ) : (
                                                                '—'
                                                            )}
                                                        </td>
                                                        <td>{item.mrl_source || '—'}</td>
                                                        <td style={{ color: '#b71c1c', fontSize: '0.85rem' }}>
                                                            {item.error || item.mrl_error || ''}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                            
                            <div className="form-section">
                                <h3>📋 Informations complémentaires</h3>
                                <div className="form-row">
                                    <div className="form-group">
                                        <label>Numéro de lot</label>
                                        <input
                                            type="text"
                                            value={formData.lot_number}
                                            onChange={(e) => setFormData({...formData, lot_number: e.target.value})}
                                            placeholder="ex: LOT-2025-001"
                                        />
                                    </div>
                                    <div className="form-group">
                                        <label>Marché cible</label>
                                        <select
                                            value={formData.target_market}
                                            onChange={(e) => setFormData({...formData, target_market: e.target.value})}
                                        >
                                            <option value="EU">EU</option>
                                            <option value="ONSSA">ONSSA</option>
                                            <option value="Codex">Codex</option>
                                        </select>
                                    </div>
                                </div>
                                <div className="form-group">
                                    <label>Notes</label>
                                    <textarea
                                        value={formData.notes}
                                        onChange={(e) => setFormData({...formData, notes: e.target.value})}
                                        rows="3"
                                        placeholder="Notes additionnelles..."
                                    />
                                </div>
                            </div>

                            <div className="form-actions">
                                {(() => {
                                    if (!multiResults.length) return null;
                                    const summary = getMultiDecisionSummary(multiResults);
                                    const canSave =
                                        summary.analyzableCount > 0 &&
                                        summary.measuredCount === summary.analyzableCount;

                                    return (
                                        <button
                                            type="button"
                                            className="btn-primary"
                                            disabled={loading || !canSave}
                                            onClick={handleSaveMultiAnalyses}
                                        >
                                            {loading ? 'Sauvegarde...' : "Sauvegarder dans l'historique"}
                                        </button>
                                    );
                                })()}
                            </div>
                        </form>
                    </div>
                ) : (
                    <div className="dashboard-history">
                        <h2>Historique des analyses</h2>
                        {analyses.length === 0 ? (
                            <p>Aucune analyse enregistrée</p>
                        ) : (
                            <div className="analyses-table">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Date</th>
                                            <th>Lot</th>
                                            <th>Produit</th>
                                            <th>Substance</th>
                                            <th>Détecté</th>
                                            <th>MRL</th>
                                            <th>Score</th>
                                            <th>Statut</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {analyses.map(analysis => (
                                            <tr key={analysis.id}>
                                                <td>{new Date(analysis.created_at).toLocaleDateString()}</td>
                                                <td>{analysis.lot_number || '—'}</td>
                                                <td>{analysis.product_name || '—'}</td>
                                                <td>{analysis.residue_name || '—'}</td>
                                                <td>
                                                    {analysis.detected_value_mg_kg != null && typeof analysis.detected_value_mg_kg === 'number' 
                                                        ? `${analysis.detected_value_mg_kg.toFixed(4)} mg/kg` 
                                                        : '—'}
                                                </td>
                                                <td>
                                                    {analysis.mrl_value != null && typeof analysis.mrl_value === 'number'
                                                        ? `${analysis.mrl_value} mg/kg`
                                                        : '—'}
                                                </td>
                                                <td>
                                                    {analysis.compliance_score != null && typeof analysis.compliance_score === 'number'
                                                        ? analysis.compliance_score.toFixed(1)
                                                        : '—'}
                                                </td>
                                                <td>
                                                    <span className={`status-badge ${analysis.compliance_status?.toLowerCase()}`}>
                                                        {analysis.compliance_status || '—'}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                )}
            </main>
        </div>
    );
}

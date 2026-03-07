import React, { useState } from 'react';
import { apiFetch } from '../../lib/apiClient';


interface ZoneRow {
    id: string;
    price: string;
    timeframe: string;
}

interface AddZoneModalProps {
    isOpen: boolean;
    onClose: (successMessage?: string) => void;
    instrumentName: string;
    symbolId: string;
}

export default function AddZoneModal({ isOpen, onClose, instrumentName, symbolId }: AddZoneModalProps) {
    const [resistanceZones, setResistanceZones] = useState<ZoneRow[]>([
        { id: 'r1', price: '', timeframe: '30m' }
    ]);
    const [supportZones, setSupportZones] = useState<ZoneRow[]>([
        { id: 's1', price: '', timeframe: '30m' }
    ]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (!isOpen) return null;

    const addResistanceRow = () => {
        setResistanceZones([...resistanceZones, { id: Date.now().toString(), price: '', timeframe: '30m' }]);
    };

    const removeResistanceRow = (id: string) => {
        setResistanceZones(resistanceZones.filter(z => z.id !== id));
    };

    const addSupportRow = () => {
        setSupportZones([...supportZones, { id: Date.now().toString(), price: '', timeframe: '30m' }]);
    };

    const removeSupportRow = (id: string) => {
        setSupportZones(supportZones.filter(z => z.id !== id));
    };

    const handleDeploy = async () => {
        // Prepare the payload mapping from rows
        const payloadZones = [];

        // Map resistance zones (V-High)
        resistanceZones.forEach(z => {
            if (z.price) {
                payloadZones.push({
                    symbol_id: symbolId,
                    zone_timeframe: z.timeframe,
                    v_zone_price: parseFloat(z.price),
                    is_v_high: true,
                    is_v_low: false,
                });
            }
        });

        // Map support zones (V-Low)
        supportZones.forEach(z => {
            if (z.price) {
                payloadZones.push({
                    symbol_id: symbolId,
                    zone_timeframe: z.timeframe,
                    v_zone_price: parseFloat(z.price),
                    is_v_high: false,
                    is_v_low: true,
                });
            }
        });

        if (payloadZones.length === 0) {
            setError('Please enter at least one valid price.');
            return;
        }

        setIsLoading(true);
        setError(null);

        try {
            const res = await apiFetch('/api/v1/zones/bulk', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ zones: payloadZones }),
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.message || 'Failed to save zones');
            }

            onClose('Zones deployed successfully!');
        } catch (err: any) {
            setError(err.message || 'An error occurred.');
        } finally {
            setIsLoading(false);
        }
    };

    const totalZones = resistanceZones.filter(z => z.price).length + supportZones.filter(z => z.price).length;

    return (
        <div className="det-modal-overlay">
            <div className="det-modal" onClick={e => e.stopPropagation()}>
                <div className="det-modal-header">
                    <div className="det-modal-title-wrap">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#8b5cf6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                            <polyline points="2 17 12 22 22 17"></polyline>
                            <polyline points="2 12 12 17 22 12"></polyline>
                        </svg>
                        <div>
                            <h3 className="det-modal-title">Manage Multi-Zones</h3>
                            <div className="det-modal-subtitle">INSTRUMENT: {instrumentName}</div>
                        </div>
                    </div>
                    <button className="det-modal-close" onClick={() => onClose()}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>

                <div className="det-modal-body">
                    {/* Resistance Section */}
                    <div>
                        <div className="det-modal-section-header">
                            <div className="det-modal-section-title red">
                                <div className="det-modal-section-dot red"></div>
                                V-HIGH / RESISTANCE ZONES
                            </div>
                            <button className="det-modal-add-btn red" onClick={addResistanceRow}>
                                + ADD NEW
                            </button>
                        </div>
                        {resistanceZones.map(zone => (
                            <div key={zone.id} className="det-modal-row">
                                <div className="det-modal-input-wrap">
                                    <span className="det-modal-currency">₹</span>
                                    <input 
                                        type="text" 
                                        className="det-modal-input" 
                                        placeholder="Price" 
                                        value={zone.price}
                                        onChange={(e) => {
                                            const newZones = [...resistanceZones];
                                            const z = newZones.find(x => x.id === zone.id);
                                            if (z) z.price = e.target.value;
                                            setResistanceZones(newZones);
                                        }}
                                    />
                                </div>
                                <select 
                                    className="det-modal-select"
                                    value={zone.timeframe}
                                    onChange={(e) => {
                                        const newZones = [...resistanceZones];
                                        const z = newZones.find(x => x.id === zone.id);
                                        if (z) z.timeframe = e.target.value;
                                        setResistanceZones(newZones);
                                    }}
                                >
                                    <option value="5m">5m</option>
                                    <option value="15m">15m</option>
                                    <option value="30m">30m</option>
                                    <option value="1h">1h</option>
                                    <option value="1d">1d</option>
                                </select>
                                <button className="det-modal-del-btn" onClick={() => removeResistanceRow(zone.id)}>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                                </button>
                            </div>
                        ))}
                    </div>

                    {/* Support Section */}
                    <div>
                        <div className="det-modal-section-header">
                            <div className="det-modal-section-title green">
                                <div className="det-modal-section-dot green"></div>
                                V-LOW / SUPPORT ZONES
                            </div>
                            <button className="det-modal-add-btn green" onClick={addSupportRow}>
                                + ADD NEW
                            </button>
                        </div>
                        {supportZones.map(zone => (
                            <div key={zone.id} className="det-modal-row">
                                <div className="det-modal-input-wrap">
                                    <span className="det-modal-currency">₹</span>
                                    <input 
                                        type="text" 
                                        className="det-modal-input" 
                                        placeholder="Price" 
                                        value={zone.price}
                                        onChange={(e) => {
                                            const newZones = [...supportZones];
                                            const z = newZones.find(x => x.id === zone.id);
                                            if (z) z.price = e.target.value;
                                            setSupportZones(newZones);
                                        }}
                                    />
                                </div>
                                <select 
                                    className="det-modal-select"
                                    value={zone.timeframe}
                                    onChange={(e) => {
                                        const newZones = [...supportZones];
                                        const z = newZones.find(x => x.id === zone.id);
                                        if (z) z.timeframe = e.target.value;
                                        setSupportZones(newZones);
                                    }}
                                >
                                    <option value="5m">5m</option>
                                    <option value="15m">15m</option>
                                    <option value="30m">30m</option>
                                    <option value="1h">1h</option>
                                    <option value="1d">1d</option>
                                </select>
                                <button className="det-modal-del-btn" onClick={() => removeSupportRow(zone.id)}>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                                </button>
                            </div>
                        ))}
                    </div>

                    {/* Error / Alert Box */}
                    {error ? (
                        <div className="det-modal-alert" style={{ borderColor: '#f85149', background: 'rgba(248,81,73,0.1)' }}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#f85149" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="det-modal-alert-icon"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                            <div className="det-modal-alert-text" style={{ color: '#f85149' }}>
                                <strong>Error: </strong> {error}
                            </div>
                        </div>
                    ) : (
                        <div className="det-modal-alert">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="det-modal-alert-icon"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                            <div className="det-modal-alert-text">
                                System will track <strong>{Math.max(2, totalZones || 2)}</strong> unique price levels. Real-time proximity alerts will trigger when price is within 0.1% of any defined zone.
                            </div>
                        </div>
                    )}
                </div>

                <div className="det-modal-footer">
                    <button className="det-modal-btn det-modal-btn-secondary" onClick={() => onClose()} disabled={isLoading}>
                        Discard
                    </button>
                    <button className="det-modal-btn det-modal-btn-primary" onClick={handleDeploy} disabled={isLoading}>
                        {isLoading ? (
                            <span>Deploying...</span>
                        ) : (
                            <>
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
                                Deploy Active Zones
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
}

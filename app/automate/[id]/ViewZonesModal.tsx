import React, { useState } from 'react';
import { ZoneData } from './ClientPage';

interface ViewZonesModalProps {
    isOpen: boolean;
    onClose: () => void;
    onDeleteSuccess: (msg: string, deletedZoneId: string) => void;
    instrumentName: string;
    type: 'V-HIGH' | 'V-LOW' | null;
    zones: ZoneData[];
    currentPrice: number | null;
}

export default function ViewZonesModal({ isOpen, onClose, onDeleteSuccess, instrumentName, type, zones, currentPrice }: ViewZonesModalProps) {
    const [deletingId, setDeletingId] = useState<string | null>(null);

    if (!isOpen || !type) return null;

    // Filter zones based on type
    const filteredZones = zones
        .filter(z => type === 'V-HIGH' ? z.is_v_high : z.is_v_low)
        .sort((a, b) => b.v_zone_price - a.v_zone_price); // descending price

    const titleColor = type === 'V-HIGH' ? '#f85149' : '#3fb950';

    const handleDelete = async (e: React.MouseEvent, zoneId: string) => {
        e.stopPropagation();
        try {
            setDeletingId(zoneId);
            const res = await fetch(`/api/v1/zones/${zoneId}`, {
                method: 'DELETE',
            });
            if (res.ok) {
                onDeleteSuccess(`Successfully deleted ${type} zone.`, zoneId);
                // The parent component should refetch which will update `zones` prop
            } else {
                const data = await res.json();
                console.error('Delete failed:', data.message);
                alert(`Failed to delete zone: ${data.message}`);
            }
        } catch (error) {
            console.error('Error deleting zone:', error);
            alert('An error occurred while deleting the zone.');
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <div className="det-modal-overlay" onClick={onClose}>
            <div className="det-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 500 }}>
                {/* Header */}
                <div className="det-modal-header">
                    <div className="det-modal-title-row">
                        <div className="det-modal-icon-bg">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={titleColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                        </div>
                        <div>
                            <div className="det-modal-title">All {type} Zones</div>
                            <div className="det-modal-subtitle">INSTRUMENT: {instrumentName}</div>
                        </div>
                    </div>
                    <button className="det-modal-close" onClick={onClose}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>

                {/* Body */}
                <div className="det-modal-body" style={{ maxHeight: '60vh', overflowY: 'auto', padding: '16px 24px' }}>
                    {filteredZones.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '20px', color: '#8b949e' }}>
                            No {type} zones configured.
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            {filteredZones.map(zone => {
                                const dist = currentPrice ? Math.abs(currentPrice - zone.v_zone_price).toFixed(1) : '...';
                                return (
                                    <div key={zone.id} style={{ 
                                        display: 'flex', 
                                        justifyContent: 'space-between', 
                                        alignItems: 'center',
                                        padding: '12px 16px',
                                        background: '#0d1117',
                                        border: `1px solid ${type === 'V-HIGH' ? 'rgba(248,81,73,0.3)' : 'rgba(63,185,80,0.3)'}`,
                                        borderRadius: '8px'
                                    }}>
                                        <div>
                                            <div style={{ fontSize: '16px', fontWeight: 600, color: '#e6edf3' }}>
                                                ₹{zone.v_zone_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                <span style={{ fontSize: '12px', color: '#8b949e', marginLeft: '8px', fontWeight: 400 }}>({zone.zone_timeframe})</span>
                                            </div>
                                            <div style={{ fontSize: '13px', color: '#8b949e', marginTop: '4px' }}>
                                                Status: <span style={{ color: zone.status === 'ACTIVE' ? '#e6edf3' : '#8b949e' }}>{zone.status}</span>
                                            </div>
                                        </div>
                                        <div style={{ textAlign: 'right' }}>
                                            <div style={{ fontSize: '13px', color: '#8b949e' }}>Distance</div>
                                            <div style={{ fontSize: '14px', color: '#e6edf3', fontWeight: 500, marginBottom: '4px' }}>{dist} pts</div>
                                            <button 
                                                onClick={(e) => handleDelete(e, zone.id)}
                                                disabled={deletingId === zone.id}
                                                style={{
                                                    background: 'transparent',
                                                    border: 'none',
                                                    cursor: deletingId === zone.id ? 'not-allowed' : 'pointer',
                                                    color: '#f85149',
                                                    opacity: deletingId === zone.id ? 0.5 : 1,
                                                    padding: '4px',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    borderRadius: '4px'
                                                }}
                                                title="Delete Zone"
                                            >
                                                {deletingId === zone.id ? (
                                                    <svg className="det-spinner" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="2" x2="12" y2="6"></line><line x1="12" y1="18" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"></line><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"></line><line x1="2" y1="12" x2="6" y2="12"></line><line x1="18" y1="12" x2="22" y2="12"></line><line x1="4.93" y1="19.07" x2="7.76" y2="16.24"></line><line x1="16.24" y1="7.76" x2="19.07" y2="4.93"></line></svg>
                                                ) : (
                                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
                                                )}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="det-modal-footer">
                    <button className="det-modal-btn det-modal-btn-primary" onClick={onClose}>
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
}

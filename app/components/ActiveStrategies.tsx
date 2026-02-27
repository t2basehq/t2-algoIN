'use client';

import React from 'react';
import useSWR from 'swr';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';

const authFetcher = ([url, token]: [string, string]) => 
    fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }).then(r => {
        if (!r.ok) throw new Error('Network error');
        return r.json();
    });

export default function ActiveStrategies() {
    const { session } = useAuth();

    // Fetch Global Allocated Strategies
    const { data: allocatedStrategiesRes, mutate: mutateAllocatedStrategies } = useSWR(
        session?.access_token ? ['/api/v1/strategies/allocated', session.access_token] : null,
        authFetcher,
        { refreshInterval: 5000, revalidateOnFocus: true }
    );
    const allocatedStrategies = allocatedStrategiesRes || [];

    const handleToggleStrategy = async (strategyId: string, symbolId: string, currentStatus: string, instanceId: string | null) => {
        try {
            if (currentStatus === 'INACTIVE' || currentStatus === 'PAUSED') {
                 // Activate it
                 const res = await fetch(`/api/v1/strategies/${strategyId}/activate`, {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${session?.access_token}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ symbol_id: symbolId })
                });
                if (res.ok) {
                    toast.success('Strategy Activated');
                    mutateAllocatedStrategies();
                } else {
                    const err = await res.json();
                    toast.error(err.message || 'Failed to activate strategy');
                }
            } else if (instanceId) {
                // Pause it
                const res = await fetch(`/api/v1/strategies/instance/${instanceId}/pause`, {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${session?.access_token}`,
                        'Content-Type': 'application/json'
                    }
                });
                if (res.ok) {
                    toast.success('Strategy Paused');
                    mutateAllocatedStrategies();
                } else {
                    const err = await res.json();
                    toast.error(err.message || 'Failed to pause strategy');
                }
            }
        } catch (error) {
            toast.error('Network error modifying strategy status');
        }
    };

    return (
        <div style={{ maxWidth: '1200px', margin: '40px auto 0 auto', padding: '0 24px' }}>
            {/* Header Row */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M12.5 3L8.5 13H15.5L11.5 21" stroke="#F97316" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                    <h1 style={{ fontSize: '24px', fontWeight: 600, color: '#fff', margin: 0 }}>Active Strategies</h1>
                </div>
                <button style={{ 
                    background: '#F97316', 
                    color: 'white', 
                    border: 'none', 
                    padding: '10px 20px', 
                    borderRadius: '8px', 
                    fontWeight: 600, 
                    fontSize: '14px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    transition: 'background 0.2s'
                }}
                onMouseEnter={e => e.currentTarget.style.background = '#ea580c'}
                onMouseLeave={e => e.currentTarget.style.background = '#F97316'}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                    Activate New Strategy
                </button>
            </div>

            {/* Strategy List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {allocatedStrategies.map((strat: any, idx: number) => {
                    
                    const isLive = strat.status === 'ACTIVE' || strat.status === 'LIVE' || strat.mode === 'LIVE';
                    const isMock = strat.mode === 'MOCK' && strat.status === 'ACTIVE';
                    const isPaused = strat.status === 'PAUSED' || strat.status === 'INACTIVE';
                    const isToggleOn = !isPaused;

                    // Mock icons and P&L for visuals based on strategy hash/index
                    const iconColor = idx % 2 === 0 ? '#3b82f6' : '#a855f7';
                    const iconBg = idx % 2 === 0 ? 'rgba(59, 130, 246, 0.1)' : 'rgba(168, 85, 247, 0.1)';
                    const SvgIcon = idx % 2 === 0 ? (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={iconColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="22 7 13.5 15.5 8.5 10.5 2 17"></polyline><polyline points="16 7 22 7 22 13"></polyline>
                        </svg>
                    ) : (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={iconColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path>
                        </svg>
                    );

                    const pnlVal = idx % 2 === 0 ? '+₹4,250.00' : '-₹120.45';
                    const pnlColor = idx % 2 === 0 ? '#10b981' : '#f87171';

                    return (
                        <div key={`${strat.strategy_id}-${strat.symbol_id}`} style={{
                            background: '#12141a',
                            border: '1px solid rgba(255,255,255,0.08)',
                            borderRadius: '16px',
                            padding: '24px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '32px',
                            transition: 'border-color 0.2s'
                        }}
                        onMouseEnter={e => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)'}
                        onMouseLeave={e => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)'}>
                            
                            {/* Icon & Titles (Left Side) */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '20px', minWidth: '240px' }}>
                                <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: iconBg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    {SvgIcon}
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                    <h3 style={{ margin: 0, color: '#fff', fontSize: '16px', fontWeight: 600 }}>{strat.strategy_name}</h3>
                                    <span style={{ color: '#8b949e', fontSize: '13px' }}>{strat.version} • {strat.type || 'Pro'}</span>
                                </div>
                            </div>

                            {/* Metrics Row */}
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flex: 1 }}>
                                
                                {/* Symbol */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '120px' }}>
                                    <span style={{ fontSize: '11px', fontWeight: 600, color: '#8b949e', letterSpacing: '0.05em' }}>SYMBOL</span>
                                    <span style={{ color: '#e5e7eb', fontSize: '15px', fontWeight: 600 }}>{strat.symbol_name}</span>
                                </div>

                                {/* Allocation */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '120px' }}>
                                    <span style={{ fontSize: '11px', fontWeight: 600, color: '#8b949e', letterSpacing: '0.05em' }}>ALLOCATION</span>
                                    <span style={{ color: '#e5e7eb', fontSize: '15px', fontWeight: 600 }}>₹{strat.capital_allocated?.toLocaleString('en-IN') || '0'}</span>
                                </div>

                                {/* Status Badge */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '120px' }}>
                                    <span style={{ fontSize: '11px', fontWeight: 600, color: '#8b949e', letterSpacing: '0.05em' }}>STATUS</span>
                                    <div>
                                        {isPaused ? (
                                            <span style={{ background: 'rgba(255, 255, 255, 0.05)', color: '#6e7681', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 600, border: '1px solid rgba(255,255,255,0.1)' }}>
                                                PAUSED
                                            </span>
                                        ) : isMock ? (
                                            <span style={{ background: 'rgba(168, 85, 247, 0.1)', color: '#c084fc', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 600, border: '1px solid rgba(168, 85, 247, 0.2)' }}>
                                                MOCK
                                            </span>
                                        ) : (
                                            <span style={{ background: 'rgba(59, 130, 246, 0.1)', color: '#60a5fa', padding: '4px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 600, border: '1px solid rgba(59, 130, 246, 0.2)' }}>
                                                LIVE
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Today's P&L */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '120px' }}>
                                    <span style={{ fontSize: '11px', fontWeight: 600, color: '#8b949e', letterSpacing: '0.05em' }}>TODAY'S P&L</span>
                                    <span style={{ color: pnlColor, fontSize: '15px', fontWeight: 600 }}>{isPaused ? '—' : pnlVal}</span>
                                </div>

                            </div>

                            {/* Actions (Settings, View, Toggle) */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                                <button style={{ background: 'transparent', border: 'none', color: '#8b949e', cursor: 'pointer', padding: '4px' }} title="Settings">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                                </button>
                                <button style={{ background: 'transparent', border: 'none', color: '#8b949e', cursor: 'pointer', padding: '4px' }} title="View Logs">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                                </button>
                                
                                {/* Toggle Switch */}
                                <div 
                                    onClick={() => handleToggleStrategy(strat.strategy_id, strat.symbol_id, strat.status, strat.instance_id)}
                                    style={{
                                        width: '46px',
                                        height: '26px',
                                        borderRadius: '20px',
                                        background: isToggleOn ? '#F97316' : 'rgba(255,255,255,0.1)',
                                        position: 'relative',
                                        cursor: 'pointer',
                                        transition: 'background 0.3s ease',
                                        display: 'flex',
                                        alignItems: 'center',
                                        padding: '0 3px'
                                    }}
                                >
                                    <div style={{
                                        width: '20px',
                                        height: '20px',
                                        borderRadius: '50%',
                                        background: '#fff',
                                        position: 'absolute',
                                        left: isToggleOn ? 'calc(100% - 23px)' : '3px',
                                        transition: 'left 0.3s cubic-bezier(0.4, 0.0, 0.2, 1)',
                                        boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                                    }}/>
                                </div>
                            </div>

                        </div>
                    );
                })}

                {allocatedStrategies.length === 0 && (
                    <div style={{ padding: '64px 24px', textAlign: 'center', color: '#8b949e', border: '1px dashed rgba(255,255,255,0.1)', borderRadius: '16px' }}>
                        <p style={{ margin: 0 }}>No active strategies configured.</p>
                        <p style={{ margin: '8px 0 0 0', fontSize: '14px' }}>Map a strategy to a symbol using the Admin API to see it here.</p>
                    </div>
                )}
            </div>
        </div>
    );
}

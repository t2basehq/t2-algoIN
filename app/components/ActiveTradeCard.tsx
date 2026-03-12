'use client';
import React, { useState } from 'react';
import { motion } from 'framer-motion';

export interface TradeDetails {
    id: string;
    stage: 'ENTRY' | 'ACTIVE' | 'TP_HIT' | 'SL_HIT' | 'CLOSED';
    entryPrice: number;
    slPrice: number;
    targetPrice: number;
    quantity: number;
    contractName: string;
    zoneHigh: number;
    zoneLow: number;
    entryTime: string;
    exitTime?: string;
    pnl?: number;
}

export interface ActiveTradeCardProps {
    trade: TradeDetails;
}

export default function ActiveTradeCard({ trade }: ActiveTradeCardProps) {
    const [isHovered, setIsHovered] = useState(false);
    
    const isClosed = trade.stage === 'TP_HIT' || trade.stage === 'SL_HIT' || trade.stage === 'CLOSED';
    const isTP = trade.stage === 'TP_HIT' || (trade.pnl && trade.pnl > 0);
    const isSL = trade.stage === 'SL_HIT' || (trade.pnl && trade.pnl < 0);

    let borderColor = '#3fb950'; // Default active green
    if (isTP) borderColor = '#3fb950';
    else if (isSL) borderColor = '#f85149';
    else if (isClosed) borderColor = '#8b949e';

    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                padding: '20px',
                background: '#0d1117',
                borderRadius: '12px',
                border: `1px solid ${borderColor}`,
                boxShadow: isClosed ? 'none' : `0 0 15px ${borderColor}20`,
                position: 'relative',
                overflow: 'hidden'
            }}
            className="group" // Useful for hover details
        >
            <div
                onMouseEnter={() => setIsHovered(true)}
                onMouseLeave={() => setIsHovered(false)}
                style={{ width: '100%', height: '100%' }}
            >
                {/* Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div style={{ width: 8, height: 8, borderRadius: '50%', background: borderColor, boxShadow: `0 0 8px ${borderColor}` }} />
                        <h3 style={{ color: '#c9d1d9', fontSize: '15px', margin: 0, fontWeight: 600 }}>Active Trade</h3>
                        <span style={{ fontSize: '12px', color: '#8b949e', fontFamily: 'monospace' }}>{trade.id.split('-')[0]}</span>
                    </div>
                    <div style={{ padding: '4px 10px', borderRadius: '12px', background: `${borderColor}20`, color: borderColor, fontSize: '11px', fontWeight: 600 }}>
                        {trade.stage.replace('_', ' ')}
                    </div>
                </div>

                {/* Quick Summary */}
                <div style={{ display: 'flex', gap: '20px', marginTop: '8px' }}>
                     <div style={{ flex: 1 }}>
                         <div style={{ fontSize: '11px', color: '#8b949e' }}>Entry</div>
                         <div style={{ fontSize: '16px', color: '#c9d1d9', fontWeight: 600, fontFamily: 'monospace' }}>{trade.entryPrice}</div>
                     </div>
                     <div style={{ flex: 1 }}>
                         <div style={{ fontSize: '11px', color: '#8b949e' }}>Target</div>
                         <div style={{ fontSize: '16px', color: '#3fb950', fontWeight: 600, fontFamily: 'monospace' }}>{trade.targetPrice}</div>
                     </div>
                     <div style={{ flex: 1 }}>
                         <div style={{ fontSize: '11px', color: '#8b949e' }}>Stop Loss</div>
                         <div style={{ fontSize: '16px', color: '#f85149', fontWeight: 600, fontFamily: 'monospace' }}>{trade.slPrice}</div>
                     </div>
                </div>

                {/* Hover Details overlay inside card */}
                {isHovered && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #30363d' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px' }}>
                             <div style={{ color: '#8b949e' }}>Contract: <span style={{ color: '#c9d1d9' }}>{trade.contractName}</span></div>
                             <div style={{ color: '#8b949e' }}>Qty: <span style={{ color: '#c9d1d9' }}>{trade.quantity}</span></div>
                             <div style={{ color: '#8b949e' }}>Zone High: <span style={{ color: '#c9d1d9' }}>{trade.zoneHigh}</span></div>
                             <div style={{ color: '#8b949e' }}>Zone Low: <span style={{ color: '#c9d1d9' }}>{trade.zoneLow}</span></div>
                             <div style={{ color: '#8b949e' }}>Entry Time: <span style={{ color: '#c9d1d9' }}>{trade.entryTime}</span></div>
                             {trade.exitTime && <div style={{ color: '#8b949e' }}>Exit Time: <span style={{ color: '#c9d1d9' }}>{trade.exitTime}</span></div>}
                             {trade.pnl !== undefined && <div style={{ color: '#8b949e' }}>PnL: <span style={{ color: trade.pnl > 0 ? '#3fb950' : '#f85149', fontWeight: 600 }}>{trade.pnl > 0 ? '+' : ''}{trade.pnl}</span></div>}
                        </div>
                    </div>
                )}
            </div>
        </motion.div>
    );
}

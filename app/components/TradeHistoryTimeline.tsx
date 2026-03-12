'use client';
import React from 'react';
import { TradeDetails } from './ActiveTradeCard';
import { motion } from 'framer-motion';

export interface TradeHistoryTimelineProps {
    trades: TradeDetails[];
}

export default function TradeHistoryTimeline({ trades }: TradeHistoryTimelineProps) {
    if (!trades || trades.length === 0) return null;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '24px' }}>
            <h3 style={{ color: '#8b949e', fontSize: '13px', margin: 0, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Trade History</h3>
            
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                {trades.map((trade, idx) => {
                    const isTP = trade.stage === 'TP_HIT' || (trade.pnl && trade.pnl > 0);
                    const color = isTP ? '#3fb950' : '#f85149';
                    const Icon = isTP ? '🏆' : '🛑';
                    
                    return (
                        <motion.div
                             key={trade.id}
                             initial={{ opacity: 0, scale: 0.9 }}
                             animate={{ opacity: 1, scale: 1 }}
                             style={{ 
                                 display: 'flex', 
                                 alignItems: 'center', 
                                 gap: '12px',
                                 padding: '12px 16px',
                                 background: '#161b22',
                                 border: `1px solid ${color}40`,
                                 borderRadius: '8px',
                                 minWidth: '200px'
                             }}
                        >
                            <div style={{ fontSize: '16px' }}>{Icon}</div>
                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                <div style={{ fontSize: '12px', color: '#c9d1d9', fontWeight: 600 }}>Trade {idx + 1}</div>
                                <div style={{ fontSize: '11px', color: '#8b949e' }}>
                                    {trade.stage.replace('_', ' ')}
                                </div>
                            </div>
                            <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                                <div style={{ fontSize: '13px', color: color, fontWeight: 600 }}>
                                    {trade.pnl && trade.pnl > 0 ? '+' : ''}{trade.pnl}
                                </div>
                                <div style={{ fontSize: '10px', color: '#6e7681', fontFamily: 'monospace' }}>
                                    {trade.id.split('-')[0]}
                                </div>
                            </div>
                        </motion.div>
                    );
                })}
            </div>
        </div>
    );
}

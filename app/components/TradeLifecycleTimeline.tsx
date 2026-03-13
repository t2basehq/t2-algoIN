'use client';
import React, { useState } from 'react';
import { motion } from 'framer-motion';
import PreparationTimeline from './PreparationTimeline';

export interface TradeLifecycleTimelineProps {
    currentPrepStage: string;
    activeTrade: any | null;
    closedTrades: any[];
    mode: 'PREPARATION' | 'TRADE_ACTIVE' | 'TRADE_CLOSED';
}

function Tooltip({ trade, children }: { trade: any; children: React.ReactNode }) {
    const [show, setShow] = useState(false);

    return (
        <div 
            style={{ position: 'relative', display: 'inline-block' }}
            onMouseEnter={() => setShow(true)}
            onMouseLeave={() => setShow(false)}
        >
            {children}
            {show && (
                <div style={{
                    position: 'absolute',
                    top: '100%',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    marginTop: '8px',
                    padding: '12px',
                    background: '#161b22',
                    border: '1px solid #30363d',
                    borderRadius: '8px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                    zIndex: 100,
                    width: '240px',
                    fontSize: '12px',
                    color: '#c9d1d9',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px'
                }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        <div style={{ color: '#8b949e' }}>Entry: <span style={{ color: '#c9d1d9' }}>{trade.entryPrice || trade.entry_price || '—'}</span></div>
                        <div style={{ color: '#8b949e' }}>Exit: <span style={{ color: '#c9d1d9' }}>{trade.currentPrice || trade.exit_price || '—'}</span></div>
                        <div style={{ color: '#8b949e' }}>PnL: <span style={{ color: trade.pnl > 0 ? '#3fb950' : (trade.pnl < 0 ? '#f85149' : '#c9d1d9'), fontWeight: 600 }}>{trade.pnl > 0 ? '+' : ''}{trade.pnl || 0}</span></div>
                        <div style={{ color: '#8b949e' }}>Qty: <span style={{ color: '#c9d1d9' }}>{trade.qty || trade.quantity || '—'}</span></div>
                        <div style={{ color: '#8b949e' }}>SL: <span style={{ color: '#c9d1d9' }}>{trade.slPrice || trade.sl_price || '—'}</span></div>
                        <div style={{ color: '#8b949e' }}>Target: <span style={{ color: '#c9d1d9' }}>{trade.targetPrice || trade.target || '—'}</span></div>
                        <div style={{ color: '#8b949e' }}>Side: <span style={{ color: '#c9d1d9' }}>{trade.direction || trade.zoneSide || '—'}</span></div>
                        <div style={{ color: '#8b949e' }}>Inst: <span style={{ color: '#c9d1d9' }}>{trade.contractName || trade.instrument || '—'}</span></div>
                    </div>
                    <div style={{ marginTop: '4px', borderTop: '1px solid #30363d', paddingTop: '4px' }}>
                        <div style={{ color: '#8b949e' }}>Time: <span style={{ color: '#c9d1d9' }}>{trade.entryTime} {trade.exitTime ? `→ ${trade.exitTime}` : ''}</span></div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default function TradeLifecycleTimeline({ currentPrepStage, activeTrade, closedTrades, mode }: TradeLifecycleTimelineProps) {
    // If we only have preparation and no trades yet, show ONLY the pipeline (no vertical structural lines).
    if (closedTrades.length === 0 && !activeTrade) {
        return (
            <div style={{ width: '100%' }}>
                <PreparationTimeline currentStage={currentPrepStage} />
            </div>
        );
    }

    const items: any[] = [];
    const allTrades = [...closedTrades].reverse(); // Render in chronological order
    
    let tradeCounter = 1;
    
    // 1. Initial Engine Setup
    items.push({ id: `setup-1`, type: 'ENGINE_SETUP_COLLAPSED' });
    
    allTrades.forEach((trade, idx) => {
        const isTP = trade.stage === 'TP_HIT' || (trade.pnl && trade.pnl > 0);
        const isSL = trade.stage === 'SL_HIT' || (trade.pnl && trade.pnl < 0);
        
        items.push({ id: `trade-${trade.id || idx}`, type: 'TRADE_CLOSED', trade, tradeNumber: tradeCounter, isTP, isSL });
        
        const isLastClosed = idx === allTrades.length - 1;
        const hasNext = !isLastClosed || activeTrade || mode === 'PREPARATION';
        
        if (hasNext) {
            if (isTP) {
                items.push({ id: `search-${trade.id || idx}`, type: 'SEARCHING_ZONE' });
                
                // If the next trade already started (not in preparation), we just show a collapsed Engine Setup
                const nextTradeStarted = !isLastClosed || activeTrade;
                if (nextTradeStarted) {
                    items.push({ id: `setup-${tradeCounter + 1}`, type: 'ENGINE_SETUP_COLLAPSED' });
                }
            } else if (isSL) {
                // Reversal trade bypasses zone search, we draw a small linking text
                const nextTradeStarted = !isLastClosed || activeTrade;
                if (nextTradeStarted) {
                    items.push({ id: `reversal-${trade.id || idx}`, type: 'REVERSAL_LINK' });
                }
            }
        }
        tradeCounter++;
    });
    
    if (activeTrade) {
        items.push({ id: 'trade-active', type: 'TRADE_ACTIVE', trade: activeTrade, tradeNumber: tradeCounter });
        items.push({ id: 'breakout-waiting-active', type: 'BREAKOUT_WAITING_INDICATOR' });
    } else if (mode === 'PREPARATION' || mode === 'TRADE_CLOSED') {
        const lastTrade = allTrades.length > 0 ? allTrades[allTrades.length - 1] : null;
        const isLastSL = lastTrade && (lastTrade.stage === 'SL_HIT' || (lastTrade.pnl && lastTrade.pnl < 0));
        
        if (isLastSL) {
            items.push({ id: 'breakout-waiting-active', type: 'BREAKOUT_WAITING_INDICATOR' });
        } else {
            items.push({ id: 'pipeline-active', type: 'PIPELINE_ACTIVE' });
        }
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', width: '100%', position: 'relative', paddingLeft: '24px', paddingTop: '8px' }}>
            {/* Main vertical line */}
            <div style={{ position: 'absolute', left: '33px', top: '16px', bottom: '0', width: '2px', background: '#30363d', zIndex: 0 }} />

            {items.map((item, index) => {
                const isLast = index === items.length - 1;

                return (
                    <div key={item.id} style={{ display: 'flex', gap: '20px', position: 'relative', marginBottom: isLast ? 0 : '24px', alignItems: 'flex-start' }}>
                        
                        {/* Icon/Node */}
                        <div style={{ zIndex: 2, background: '#0d1117', padding: '4px 0', marginTop: '-4px' }}>
                            {item.type === 'ENGINE_SETUP_COLLAPSED' && (
                                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#161b22', border: '1px solid #8b949e', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#c9d1d9', fontSize: '12px' }}>
                                    ⚙️
                                </div>
                            )}
                            
                            {item.type === 'TRADE_CLOSED' && (
                                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: item.isTP ? '#3fb950' : '#f85149', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 0 10px ${item.isTP ? '#3fb950' : '#f85149'}80` }}>
                                </div>
                            )}

                            {item.type === 'TRADE_ACTIVE' && (
                                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#38bdf8', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 10px #38bdf8' }}>
                                    <motion.div 
                                        animate={{ scale: [1, 1.8, 1], opacity: [0.7, 0, 0.7] }} 
                                        transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                                        style={{ position: 'absolute', width: '20px', height: '20px', borderRadius: '50%', background: '#38bdf8' }}
                                    />
                                    <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'white' }} />
                                </div>
                            )}

                            {item.type === 'BREAKOUT_WAITING_INDICATOR' && (
                                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#161b22', border: '1px solid #d2a8ff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <motion.div 
                                        animate={{ opacity: [1, 0.5, 1] }} 
                                        transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
                                        style={{ fontSize: '10px' }}
                                    >
                                        ⏳
                                    </motion.div>
                                </div>
                            )}

                            {item.type === 'SEARCHING_ZONE' && (
                                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#161b22', border: '1px solid #30363d', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                     <motion.div 
                                        animate={{ rotate: 360 }} 
                                        transition={{ duration: 1.5, repeat: Infinity, ease: "linear" }}
                                        style={{ fontSize: '10px' }}
                                    >
                                        🔍
                                    </motion.div>
                                </div>
                            )}

                            {item.type === 'REVERSAL_LINK' && (
                                <div style={{ width: '20px', height: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <span style={{ fontSize: '16px', color: '#8b949e', background: '#0d1117', padding: '4px' }}>↓</span>
                                </div>
                            )}

                            {item.type === 'PIPELINE_ACTIVE' && (
                                <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#161b22', border: '1px solid #2dd4bf', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <span style={{ fontSize: '10px' }}>⚙️</span>
                                </div>
                            )}
                        </div>

                        {/* Content */}
                        <div style={{ flex: 1, marginTop: '-2px' }}>
                            {item.type === 'ENGINE_SETUP_COLLAPSED' && (
                                <div style={{ color: '#8b949e', fontSize: '14px', fontWeight: 500 }}>Engine Setup ✓</div>
                            )}

                            {item.type === 'TRADE_CLOSED' && (
                                <Tooltip trade={item.trade}>
                                    <motion.div
                                        initial={{ opacity: 0, x: -10 }}
                                        animate={{ opacity: 1, x: 0 }} 
                                        style={{ 
                                            display: 'inline-flex', 
                                            alignItems: 'center', 
                                            gap: '8px', 
                                            padding: '6px 16px', 
                                            borderRadius: '20px', 
                                            background: item.isTP ? '#3fb95020' : '#f8514920',
                                            border: `1px solid ${item.isTP ? '#3fb950' : '#f85149'}80`,
                                            cursor: 'pointer'
                                        }}
                                    >
                                        <span style={{ color: item.isTP ? '#3fb950' : '#f85149', fontWeight: 600, fontSize: '14px' }}>
                                            Trade {item.tradeNumber} {item.isTP ? '✓ TP' : '✕ SL'}
                                        </span>
                                    </motion.div>
                                </Tooltip>
                            )}

                            {item.type === 'TRADE_ACTIVE' && (
                                <Tooltip trade={item.trade}>
                                    <motion.div
                                        initial={{ opacity: 0, x: -10 }}
                                        animate={{ opacity: 1, x: 0 }} 
                                        style={{ 
                                            display: 'inline-flex', 
                                            alignItems: 'center', 
                                            gap: '8px', 
                                            padding: '6px 16px', 
                                            borderRadius: '20px', 
                                            background: '#38bdf820',
                                            border: '1px solid #38bdf8',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '2px' }}>
                                            <span style={{ color: '#c9d1d9', fontWeight: 600, fontSize: '14px' }}>
                                                Trade {item.tradeNumber}
                                            </span>
                                            <span style={{ color: '#38bdf8', fontSize: '13px' }}>
                                                Monitoring...
                                            </span>
                                        </div>
                                    </motion.div>
                                </Tooltip>
                            )}

                            {item.type === 'BREAKOUT_WAITING_INDICATOR' && (
                                <div style={{ color: '#d2a8ff', fontSize: '14px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    Breakout Waiting
                                    <span style={{ fontSize: '12px', color: '#8b949e', fontWeight: 400 }}>(for reversal trade)</span>
                                </div>
                            )}

                            {item.type === 'SEARCHING_ZONE' && (
                                <div style={{ color: '#c9d1d9', fontSize: '14px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    Search Zone
                                    <span style={{ fontSize: '12px', color: '#8b949e', fontWeight: 400 }}>New cycle</span>
                                </div>
                            )}

                            {item.type === 'REVERSAL_LINK' && (
                                <div style={{ color: '#8b949e', fontSize: '12px', fontStyle: 'italic' }}>
                                    Reversal Trade (Bypass Zone Search)
                                </div>
                            )}

                            {item.type === 'PIPELINE_ACTIVE' && (
                                <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    style={{ marginTop: '8px', overflow: 'hidden' }}
                                >
                                    <PreparationTimeline currentStage={currentPrepStage} />
                                </motion.div>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

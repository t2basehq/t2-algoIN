'use client';
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import PreparationTimeline from './PreparationTimeline';
import ActiveTradeCard, { TradeDetails } from './ActiveTradeCard';
import TradeHistoryTimeline from './TradeHistoryTimeline';

export type UISessionMode = 'PREPARATION' | 'TRADE_ACTIVE' | 'TRADE_CLOSED';

export interface SessionLifecycleProps {
    currentPrepStage: string;
    activeTrade: TradeDetails | null;
    closedTrades: TradeDetails[];
    mode: UISessionMode;
}

export default function SessionLifecycle({ currentPrepStage, activeTrade, closedTrades, mode }: SessionLifecycleProps) {
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', width: '100%', padding: '10px 0', overflow: 'hidden' }}>
            <h2 style={{ fontSize: '17px', fontWeight: 700, color: '#e6edf3', margin: '0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '16px' }}>⚙️</span> 
                Session Engine Lifecycle 
            </h2>

            <AnimatePresence mode="popLayout">
                {/* PREPARATION MODE */}
                {mode === 'PREPARATION' && (
                    <motion.div
                        key="preparation"
                        initial={{ opacity: 0, y: -20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, height: 0, overflow: 'hidden' }}
                        transition={{ duration: 0.4 }}
                    >
                        <PreparationTimeline currentStage={currentPrepStage} />
                    </motion.div>
                )}

                {/* ACTIVE OR CLOSED TRADE MODE */}
                {(mode === 'TRADE_ACTIVE' || mode === 'TRADE_CLOSED') && activeTrade && (
                     <motion.div
                         key="active-trade"
                         initial={{ opacity: 0, scale: 0.95 }}
                         animate={{ opacity: 1, scale: 1 }}
                         exit={{ opacity: 0, scale: 0.95 }}
                         transition={{ duration: 0.4 }}
                     >
                         <ActiveTradeCard trade={activeTrade} />
                     </motion.div>
                )}
            </AnimatePresence>

            {/* CLOSED TRADE HISTORY */}
            <TradeHistoryTimeline trades={closedTrades} />
        </div>
    );
}

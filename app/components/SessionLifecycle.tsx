'use client';
import React, { useState, useEffect } from 'react';
import TradeLifecycleTimeline from './TradeLifecycleTimeline';

export type UISessionMode = 'PREPARATION' | 'TRADE_ACTIVE' | 'TRADE_CLOSED';

export interface SessionLifecycleProps {
    currentPrepStage: string;
    activeTrade: any | null;
    closedTrades: any[];
    mode: UISessionMode;
}

export default function SessionLifecycle({ currentPrepStage, activeTrade, closedTrades, mode }: SessionLifecycleProps) {
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', width: '100%', padding: '10px 0', overflow: 'hidden' }}>
            <h2 style={{ fontSize: '17px', fontWeight: 700, color: '#e6edf3', margin: '0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '16px' }}>⚙️</span> 
                Session Engine Lifecycle 
            </h2>

            <TradeLifecycleTimeline 
                currentPrepStage={currentPrepStage}
                activeTrade={activeTrade}
                closedTrades={closedTrades}
                mode={mode}
            />
        </div>
    );
}

'use client';

import React, { useEffect, useState } from 'react';
import { SessionRuntimeState } from '../hooks/useSessionRuntime';

interface CurrentStatusCardProps {
    runtimeState: SessionRuntimeState | null;
}

export default function CurrentStatusCard({ runtimeState }: CurrentStatusCardProps) {
    // Generate an ongoing time value to display and calculate realtime properties
    // when between updates from backend
    const [currentTime, setCurrentTime] = useState(new Date());

    useEffect(() => {
        const timer = setInterval(() => {
            setCurrentTime(new Date());
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    if (!runtimeState) {
        return (
            <div style={{
                background: '#151b23',
                border: '1px solid #30363d',
                borderRadius: '8px',
                padding: '16px',
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                color: '#8b949e',
                fontSize: '14px',
                textAlign: 'center'
            }}>
                Waiting for session runtime data...
            </div>
        );
    }

    const {
        tradingDate,
        mode,
        state,
        morningSession,
        afternoonSession,
        sessionClose,
        entryAllowed,
        exitAllowed,
        ignoreTimeRules
    } = runtimeState;

    // Use local time when available, backend syncs the clock but frontend changes second by second
    const displayTime = [
        currentTime.getHours().toString().padStart(2, '0'),
        currentTime.getMinutes().toString().padStart(2, '0'),
        currentTime.getSeconds().toString().padStart(2, '0')
    ].join(':');

    return (
        <div style={{
            background: '#151b23',
            border: '1px solid #30363d',
            borderRadius: '8px',
            padding: '16px',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            color: '#c9d1d9',
            fontFamily: 'SFMono-Regular, Consolas, "Liberation Mono", Menlo, Courier, monospace',
            fontSize: '13px'
        }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: '#e6edf3', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '14px' }}>⏱️</span> 
                    CURRENT STATUS
                </h3>
                <div style={{ color: '#8b949e' }}>{displayTime}</div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>Date: <strong style={{ color: '#e6edf3' }}>{tradingDate}</strong></div>
                <div>Mode: <strong style={{ color: mode === 'LIVE' ? '#ff7b72' : '#79c0ff' }}>{mode}</strong></div>
            </div>
            
            <div style={{ borderTop: '1px solid #30363d', margin: '4px 0' }} />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#8b949e' }}>Morning Session</span>
                    <strong style={{ color: morningSession.active ? '#3fb950' : '#8b949e' }}>
                        {morningSession.start} → {morningSession.end}
                    </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#8b949e' }}>Afternoon Session</span>
                    <strong style={{ color: afternoonSession.active ? '#3fb950' : '#8b949e' }}>
                        {afternoonSession.start} → {afternoonSession.end}
                    </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#8b949e' }}>Session Close</span>
                    <strong style={{ color: '#e6edf3' }}>{sessionClose}</strong>
                </div>
            </div>

            <div style={{ borderTop: '1px solid #30363d', margin: '4px 0' }} />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ color: '#8b949e', fontSize: '11px', textTransform: 'uppercase' }}>Entry Window</span>
                    <strong style={{ color: entryAllowed ? '#3fb950' : '#ff7b72' }}>
                        {entryAllowed ? 'OPEN' : 'CLOSED'}
                    </strong>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ color: '#8b949e', fontSize: '11px', textTransform: 'uppercase' }}>Exit Window</span>
                    <strong style={{ color: exitAllowed ? '#3fb950' : '#ff7b72' }}>
                        {exitAllowed ? 'OPEN' : 'CLOSED'}
                    </strong>
                </div>
            </div>
            
            {ignoreTimeRules && (
                <div style={{ 
                    marginTop: '4px', 
                    padding: '4px 8px', 
                    background: 'rgba(210, 168, 255, 0.1)', 
                    color: '#d2a8ff', 
                    borderRadius: '4px', 
                    fontSize: '11px', 
                    textAlign: 'center' 
                }}>
                    Time rules ignored (Strategy Override)
                </div>
            )}
        </div>
    );
}

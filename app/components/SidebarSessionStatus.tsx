'use client';

import React, { useEffect, useState } from 'react';
import { SessionRuntimeState } from '../hooks/useSessionRuntime';

interface SidebarSessionStatusProps {
    runtimeState: SessionRuntimeState | null;
}

export default function SidebarSessionStatus({ runtimeState }: SidebarSessionStatusProps) {
    const [currentTime, setCurrentTime] = useState(new Date());

    useEffect(() => {
        const timer = setInterval(() => {
            setCurrentTime(new Date());
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    if (!runtimeState) return null;

    const {
        mode,
        morningSession,
        afternoonSession,
        sessionClose,
        entryAllowed,
        exitAllowed
    } = runtimeState;

    return (
        <div style={{
            background: '#0d1117',
            border: '1px solid #30363d',
            borderRadius: '12px',
            padding: '20px',
            width: '100%',
            marginTop: '24px',
            boxSizing: 'border-box',
            fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
        }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                <span style={{ fontSize: '13px', fontWeight: 800, color: '#8b949e', letterSpacing: '0.05em' }}>SESSION</span>
                <span style={{ 
                    fontSize: '11px', 
                    fontWeight: 800, 
                    color: '#58a6ff', 
                    background: 'rgba(56, 139, 253, 0.1)', 
                    padding: '4px 8px', 
                    borderRadius: '4px',
                    border: '1px solid rgba(56, 139, 253, 0.2)'
                }}>{mode}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                {/* Morning Session */}
                <div style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    alignItems: 'center',
                    opacity: morningSession.active ? 1 : 0.4,
                    transition: 'all 0.3s ease'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {morningSession.active && <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#3fb950', boxShadow: '0 0 8px #3fb950' }} />}
                        <span style={{ color: morningSession.active ? '#3fb950' : '#8b949e', fontSize: '13px', fontWeight: morningSession.active ? 700 : 500 }}>Morning</span>
                    </div>
                    <span style={{ color: morningSession.active ? '#fff' : '#c9d1d9', fontSize: '14px', fontWeight: 700, fontFamily: 'monospace' }}>
                        {morningSession.start.substring(0, 5)} <span style={{ color: '#30363d', margin: '0 4px' }}>→</span> {morningSession.end.substring(0, 5)}
                    </span>
                </div>

                {/* Afternoon Session */}
                <div style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    alignItems: 'center',
                    opacity: afternoonSession.active ? 1 : 0.4,
                    transition: 'all 0.3s ease'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {afternoonSession.active && <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#3fb950', boxShadow: '0 0 8px #3fb950' }} />}
                        <span style={{ color: afternoonSession.active ? '#3fb950' : '#8b949e', fontSize: '13px', fontWeight: afternoonSession.active ? 700 : 500 }}>Afternoon</span>
                    </div>
                    <span style={{ color: afternoonSession.active ? '#fff' : '#c9d1d9', fontSize: '14px', fontWeight: 700, fontFamily: 'monospace' }}>
                        {afternoonSession.start.substring(0, 5)} <span style={{ color: '#30363d', margin: '0 4px' }}>→</span> {afternoonSession.end.substring(0, 5)}
                    </span>
                </div>

                {/* Session Close */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: '#8b949e', fontSize: '13px', fontWeight: 500 }}>Close</span>
                    <span style={{ color: '#fff', fontSize: '14px', fontWeight: 700, fontFamily: 'monospace' }}>
                        {sessionClose.substring(0, 5)}
                    </span>
                </div>

                <div style={{ height: '1px', background: '#30363d', margin: '4px 0' }} />

                {/* Windows */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: '#8b949e', fontSize: '13px', fontWeight: 500 }}>Entry Window</span>
                    <span style={{ 
                        color: entryAllowed ? '#3fb950' : '#8b949e', 
                        fontSize: '11px', 
                        fontWeight: 800,
                        padding: '4px 10px',
                        background: entryAllowed ? 'rgba(63, 185, 80, 0.1)' : 'rgba(139, 148, 158, 0.1)',
                        borderRadius: '6px',
                        border: `1px solid ${entryAllowed ? 'rgba(63, 185, 80, 0.2)' : 'rgba(139, 148, 158, 0.2)'}`,
                        letterSpacing: '0.02em'
                    }}>
                        {entryAllowed ? 'OPEN' : 'CLOSED'}
                    </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: '#8b949e', fontSize: '13px', fontWeight: 500 }}>Exit Window</span>
                    <span style={{ 
                        color: exitAllowed ? '#3fb950' : '#8b949e', 
                        fontSize: '11px', 
                        fontWeight: 800,
                        padding: '4px 10px',
                        background: exitAllowed ? 'rgba(63, 185, 80, 0.1)' : 'rgba(139, 148, 158, 0.1)',
                        borderRadius: '6px',
                        border: `1px solid ${exitAllowed ? 'rgba(63, 185, 80, 0.2)' : 'rgba(139, 148, 158, 0.2)'}`,
                        letterSpacing: '0.02em'
                    }}>
                        {exitAllowed ? 'OPEN' : 'CLOSED'}
                    </span>
                </div>

                <div style={{ height: '1px', background: '#1e222b', margin: '4px 0' }} />

                {/* Real-time Clock */}
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', color: '#8b949e', fontSize: '11px', fontWeight: 600, opacity: 0.8 }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                    </svg>
                    <span style={{ fontFamily: 'monospace', letterSpacing: '0.1em' }}>
                        {currentTime.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                </div>
            </div>
        </div>
    );
}

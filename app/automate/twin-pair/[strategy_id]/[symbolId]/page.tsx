'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Header from '../../../../components/Header';
import ConnectionBanner from '../../../../components/ConnectionBanner';
import useSWR from 'swr';
import { useAuth } from '../../../../contexts/AuthContext';
import { toast } from 'react-hot-toast';
import { useKillSwitch } from '../../../../contexts/KillSwitchContext';
import { useMarketData } from '../../../../hooks/useMarketData';
import '../../../automate.css';

const fetcher = (url: string) => fetch(url, { cache: 'no-store' }).then(r => r.json());
const authFetcher = ([url, token]: [string, string]) => 
    fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }).then(r => {
        if (!r.ok) throw new Error('Network error');
        return r.json();
    });

export default function TwinPairDetailsPage({ params }: { params: { strategy_id: string, symbolId: string } }) {
    const router = useRouter();
    const { session } = useAuth();
    const strategyId = params.strategy_id;
    const symbolId = params.symbolId;

    // Using SWR for session data fetching
    const { data: sessionsData, mutate: mutateSessions } = useSWR(
        session?.access_token ? ['/api/v1/sessions', session?.access_token] : null,
        authFetcher,
        { refreshInterval: 5000 }
    );
    
    // Find active session matching this symbol and strategy
    const activeSession = sessionsData?.find((s: any) => 
        s.symbol_id === symbolId && s.strategy_id === strategyId && s.status === 'ACTIVE'
    );
    const isSessionStopped = sessionsData?.some((s: any) => 
        s.symbol_id === symbolId && s.strategy_id === strategyId && s.status === 'CLOSED'
    );
    
    const isActive = !!activeSession;
    const [isStoppingSession, setIsStoppingSession] = useState(false);
    const [isStartingSession, setIsStartingSession] = useState(false);

    const handleStartTradeSession = async () => {
        setIsStartingSession(true);
        try {
            const res = await fetch(`/api/v1/sessions/start`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${session?.access_token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ strategy_id: strategyId, symbol_id: symbolId })
            });

            if (res.ok) {
                toast.success('Trade session started!');
                mutateSessions(); // Refresh sessions data
            } else {
                const err = await res.json();
                toast.error(err.message || 'Failed to start trade session');
            }
        } catch (e) {
            toast.error('Error starting trade session');
        } finally {
            setIsStartingSession(false);
        }
    };

    const steps = [
        { label: 'ZONE CREATED', status: isActive ? 'completed' : 'pending' },
        { label: 'STRIKES PREPARED', status: isActive ? 'completed' : 'pending' },
        { label: 'PREMIUM FETCHED', status: isActive ? 'completed' : 'pending' },
        { label: 'SL COMPUTED', status: isActive ? 'active' : 'pending' },
        { label: 'BREAKOUT WAITING', status: 'pending' },
    ];

    const handleStopTradeSession = async (sId: string) => {
        setIsStoppingSession(true);
        try {
            const res = await fetch(`/api/v1/sessions/stop/${sId}`, {
                method: 'PATCH',
                headers: {
                    Authorization: `Bearer ${session?.access_token}`,
                    'Content-Type': 'application/json'
                }
            });

            if (res.ok) {
                toast.success('Trade session stopped');
                mutateSessions();
            } else {
                toast.error('Failed to stop trade session');
            }
        } catch (e) {
            toast.error('Error stopping trade session');
        } finally {
            setIsStoppingSession(false);
        }
    };

    const { connectionStatus } = useMarketData();

    return (
        <div style={{ background: '#0d1117', color: '#c9d1d9', minHeight: '100vh', fontFamily: 'var(--font-inter, -apple-system, sans-serif)', display: 'flex', flexDirection: 'column' }}>
            <Header connectionStatus={connectionStatus} />
            <ConnectionBanner />
            <div style={{ padding: '32px' }}>
                <button 
                    onClick={() => router.back()}
                    style={{ 
                        background: 'transparent', border: 'none', color: '#8b949e', 
                        cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '24px', fontSize: '14px', fontWeight: 500
                    }}
                >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="19" y1="12" x2="5" y2="12"></line>
                        <polyline points="12 19 5 12 12 5"></polyline>
                    </svg>
                    Back to Strategies
                </button>

                <div className="auto-header-row" style={{ marginBottom: '32px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div className="auto-header-titles">
                        <h1 className="auto-title">Twin Pairs Detailed View</h1>
                        <p className="auto-subtitle">Live execution pipeline and breakdown logs.</p>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        {activeSession ? (
                            <button
                                onClick={() => handleStopTradeSession(activeSession.id)}
                                disabled={isStoppingSession}
                                style={{
                                    background: 'rgba(248, 113, 113, 0.1)',
                                    color: '#f87171',
                                    border: '1px solid rgba(248, 113, 113, 0.4)',
                                    padding: '8px 16px',
                                    borderRadius: '8px',
                                    fontSize: '13px',
                                    fontWeight: 500,
                                    cursor: isStoppingSession ? 'not-allowed' : 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}
                            >
                                Stop Session
                            </button>
                        ) : (
                            <button
                                onClick={handleStartTradeSession}
                                disabled={isStartingSession}
                                style={{
                                    background: '#3b82f6',
                                    color: 'white',
                                    border: 'none',
                                    padding: '8px 16px',
                                    borderRadius: '8px',
                                    fontSize: '13px',
                                    fontWeight: 500,
                                    cursor: isStartingSession ? 'not-allowed' : 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    opacity: isStartingSession ? 0.7 : 1
                                }}
                            >
                                {isStartingSession ? 'Starting...' : 'Start Session'}
                            </button>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: isActive ? 'rgba(16, 185, 129, 0.08)' : isSessionStopped ? 'rgba(248, 113, 113, 0.08)' : 'rgba(255, 255, 255, 0.05)', border: `1px solid ${isActive ? 'rgba(16, 185, 129, 0.2)' : isSessionStopped ? 'rgba(248, 113, 113, 0.2)' : 'rgba(255,255,255,0.1)'}`, padding: '8px 16px', borderRadius: '24px', color: isActive ? '#10b981' : isSessionStopped ? '#f87171' : '#6e7681', fontSize: '13px', fontWeight: 500 }}>
                            <span style={{ width: 8, height: 8, borderRadius: '50%', background: isActive ? '#10b981' : isSessionStopped ? '#f87171' : '#6e7681', boxShadow: isActive ? '0 0 8px rgba(16,185,129,0.8)' : isSessionStopped ? '0 0 8px rgba(248,113,113,0.8)' : 'none' }} />
                            {isActive ? 'Session Active' : isSessionStopped ? 'Session Closed' : 'Session Idle'}
                        </div>
                    </div>
                </div>

                <div style={{ background: '#12141a', border: '1px solid #1e222b', borderRadius: '16px', padding: '48px', position: 'relative', marginTop: '16px', overflow: 'hidden' }}>
                    <div style={{ position: 'relative', margin: '0 auto', maxWidth: '800px' }}>
                        {/* Background Connecting Line */}
                        <div style={{ position: 'absolute', top: '18px', left: '72px', right: '72px', height: '2px', display: 'flex', zIndex: 0 }}>
                            {steps.map((step, index) => {
                                if (index === steps.length - 1) return null;
                                const nextStep = steps[index + 1];
                                const isGreen = step.status === 'completed' && nextStep.status !== 'pending';
                                return (
                                    <div key={`line-${index}`} style={{ flex: 1, background: isGreen ? '#10b981' : '#2d333b', transition: 'background 0.3s' }} />
                                );
                            })}
                        </div>

                        {/* Pipeline Nodes */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            {steps.map((step, index) => {
                                const isCompleted = step.status === 'completed';
                                const isActiveNode = step.status === 'active';
                                const isPending = step.status === 'pending';

                                return (
                                    <div key={index} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', zIndex: 1, width: '120px' }}>
                                        <div style={{
                                            width: '38px', height: '38px', borderRadius: '50%',
                                            display: 'flex', justifyContent: 'center', alignItems: 'center',
                                            background: isCompleted ? '#10b981' : isActiveNode ? '#3b82f6' : '#1e222b',
                                            boxShadow: isActiveNode ? '0 0 0 6px rgba(59, 130, 246, 0.2), 0 0 16px rgba(59, 130, 246, 0.6)' : isCompleted ? '0 0 16px rgba(16, 185, 129, 0.4)' : 'none',
                                            border: isPending ? '1.5px solid #2d333b' : 'none',
                                            transition: 'all 0.3s ease'
                                        }}>
                                            {isCompleted && (
                                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                                    <polyline points="20 6 9 17 4 12" />
                                                </svg>
                                            )}
                                            {isActiveNode && (
                                                <svg className="spin-animation" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ animation: 'spin 2s linear infinite' }}>
                                                    <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.59-9.21l5.63-2.19"/>
                                                </svg>
                                            )}
                                            {isPending && (
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6e7681" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                    <path d="M5 22h14M5 2h14l-7-8 7-8v-2H5v2l7 8-7 8v2z" />
                                                </svg>
                                            )}
                                        </div>
                                        <div style={{
                                            marginTop: '16px',
                                            fontSize: '11px',
                                            fontWeight: 700,
                                            letterSpacing: '0.05em',
                                            color: isCompleted ? '#10b981' : isActiveNode ? '#3b82f6' : '#6e7681',
                                            textAlign: 'center',
                                            transition: 'color 0.3s',
                                            maxWidth: '96px',
                                            lineHeight: 1.3
                                        }}>
                                            {step.label}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                <style dangerouslySetInnerHTML={{__html: `
                    @keyframes spin { 100% { transform: rotate(360deg); } }
                `}} />
            </div>
        </div>
    );
}

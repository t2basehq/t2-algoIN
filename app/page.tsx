'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from './contexts/AuthContext';
import { useMarketData } from './hooks/useMarketData';
import { useKillSwitch } from './contexts/KillSwitchContext';
import Header from './components/Header';
import PageLayout from './components/PageLayout';
import MarketStatusCard from './components/MarketStatusCard';
import ChangelogCard from './components/ChangelogCard';
import PortfolioCard from './components/PortfolioCard';
import ProtectedRoute from './components/ProtectedRoute';
import ConnectionBanner from './components/ConnectionBanner';
import StrategyStatCard from './components/StrategyStatCard';

import useSWR from 'swr';
import { apiFetch } from './lib/apiClient';

const authFetcher = ([url, token]: [string, string]) =>
    apiFetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }).then(r => {
        if (!r.ok) throw new Error('Network error');
        return r.json();
    });

function HomeContent() {
    const [isMounted, setIsMounted] = useState(false);
    const { marketStatus, currentTime, isMarketOpen, connectionStatus } =
        useMarketData();

    const { session } = useAuth();
    
    // Fetch overview data
    const { data: overviewsData, error: overviewsError } = useSWR(
        session?.access_token ? ['/api/v1/strategies/overview', session.access_token] : null,
        authFetcher,
        { refreshInterval: 10000, revalidateOnFocus: true }
    );
    const overviews = Array.isArray(overviewsData) ? overviewsData : (overviewsData?.data || []);

    const {
        isKilled,
        showKillConfirm,
        showRestartConfirm,
        isProcessing,
        closeKillConfirm,
        closeRestartConfirm,
        kill,
        restart,
    } = useKillSwitch();

    useEffect(() => {
        setIsMounted(true);

        // Clean up auth-related query parameters from URL to prevent refresh loops
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            const hasAuthParams =
                url.searchParams.has('code') ||
                url.searchParams.has('error') ||
                url.searchParams.has('error_description');

            // If we have auth-related query parameters, clean them up
            if (hasAuthParams) {
                url.searchParams.delete('code');
                url.searchParams.delete('error');
                url.searchParams.delete('error_description');

                // Only update if URL actually changed
                if (url.search !== window.location.search) {
                    window.history.replaceState({}, '', url.pathname);
                }
            }
        }
    }, []);

    // Prevent hydration mismatch by not rendering time-dependent content until mounted
    if (!isMounted) {
        return (
            <>
                <Header connectionStatus="connecting" />
                <PageLayout>
                    <div
                        className={`container ${isKilled ? 'killswitch-active' : ''}`}
                        data-killswitch-state={isKilled ? 'killed' : 'active'}
                    >
                        <main>
                            <h2 style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '1.5rem' }}>Strategy Overview</h2>
                            <div className="dashboard-grid">
                                <div style={{ color: 'var(--text-secondary)' }}>Loading strategies...</div>
                            </div>
                        </main>
                    </div>
                </PageLayout>
            </>
        );
    }

    return (
        <>
            <ConnectionBanner />
            <Header connectionStatus={connectionStatus} />
            <PageLayout>
                <div
                    className={`container ${isKilled ? 'killswitch-active' : ''}`}
                    data-killswitch-state={isKilled ? 'killed' : 'active'}
                >
                    <main>
                        <h2 style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '1.5rem', marginTop: '1rem' }}>Strategy Overview</h2>
                        <div className="strategy-overview-grid">
                            {overviews.map((stat: any) => (
                                <StrategyStatCard
                                    key={stat.id}
                                    strategyId={stat.id}
                                    strategyName={stat.name}
                                    totalTrades={stat.totalTrades}
                                    winRate={stat.winRate}
                                />
                            ))}
                            {overviews.length === 0 && (
                                <div style={{ color: 'var(--text-secondary)' }}>No strategies found.</div>
                            )}
                        </div>
                    </main>
                </div>
            </PageLayout>
        </>
    );
}

export default function Home() {
    return (
        <ProtectedRoute>
            <HomeContent />
        </ProtectedRoute>
    );
}

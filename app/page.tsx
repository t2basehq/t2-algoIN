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

function HomeContent() {
    const [isMounted, setIsMounted] = useState(false);
    const { marketStatus, currentTime, isMarketOpen, connectionStatus } =
        useMarketData();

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

    const marketHours = marketStatus
        ? `${marketStatus.open} - ${marketStatus.close} IST`
        : '09:15 - 15:30 IST';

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
                            <div className="dashboard-grid">
                                <MarketStatusCard
                                    exchange={marketStatus?.exchange}
                                    marketHours={marketHours}
                                    isMarketOpen={undefined}
                                />
                                <PortfolioCard />
                                <ChangelogCard />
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
                        <div className="dashboard-grid">
                            <MarketStatusCard
                                exchange={marketStatus?.exchange}
                                marketHours={marketHours}
                                isMarketOpen={isMarketOpen}
                            />
                            <PortfolioCard />
                            <ChangelogCard />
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

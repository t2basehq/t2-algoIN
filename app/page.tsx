'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from './contexts/AuthContext';
import { useMarketData } from './hooks/useMarketData';
import { useKillSwitch } from './contexts/KillSwitchContext';
import Header from './components/Header';
import NotificationBar from './components/NotificationBar';
import PageLayout from './components/PageLayout';
import MarketStatusCard from './components/MarketStatusCard';
import TimeCard from './components/TimeCard';
import PortfolioCard from './components/PortfolioCard';
import ActivityCard from './components/ActivityCard';
import ConfirmationDialog from './components/ConfirmationDialog';
import ProtectedRoute from './components/ProtectedRoute';
import ConnectionBanner from './components/ConnectionBanner';

function HomeContent() {
    const [isMounted, setIsMounted] = useState(false);
    const {
        marketStatus,
        currentTime,
        isMarketOpen,
        connectionStatus,
        activities,
    } = useMarketData();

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

    const handleKillConfirm = async () => {
        try {
            await kill();
        } catch (error) {
            alert('Failed to kill connections. Please try again.');
        }
    };

    const handleRestartConfirm = async () => {
        try {
            await restart();
        } catch (error) {
            alert('Failed to restart connections. Please try again.');
        }
    };

    useEffect(() => {
        setIsMounted(true);
        
        // Clean up auth-related query parameters from URL to prevent refresh loops
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            const hasAuthParams = url.searchParams.has('code') || 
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
                                <TimeCard currentTime="--:--:--" />
                                <PortfolioCard />
                            </div>
                            <ActivityCard activities={[]} />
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
            <NotificationBar />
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
                            <TimeCard currentTime={currentTime} />
                            <PortfolioCard />
                        </div>
                        <ActivityCard activities={activities} />
                    </main>
                </div>
            </PageLayout>

            {/* Confirmation Dialogs - Rendered at page level for proper centering */}
            <ConfirmationDialog
                isOpen={showKillConfirm}
                title="Kill All Connections"
                message="Are you sure you want to kill all API and WebSocket connections? This will stop all data feeds and connections."
                confirmText="Kill All"
                cancelText="Cancel"
                type="danger"
                onConfirm={handleKillConfirm}
                onCancel={closeKillConfirm}
            />

            <ConfirmationDialog
                isOpen={showRestartConfirm}
                title="Restart All Connections"
                message="Are you sure you want to restart all API and WebSocket connections? This will reconnect all data feeds."
                confirmText="Restart All"
                cancelText="Cancel"
                type="info"
                onConfirm={handleRestartConfirm}
                onCancel={closeRestartConfirm}
            />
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

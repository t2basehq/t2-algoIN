'use client';

import { useMarketData } from '../hooks/useMarketData';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import Header from '../components/Header';
import PageLayout from '../components/PageLayout';
import DhanAPIDashboard from '../components/DhanAPIDashboard';
import ProtectedRoute from '../components/ProtectedRoute';
import ConnectionBanner from '../components/ConnectionBanner';

function ProfilePageContent() {
    const { connectionStatus } = useMarketData();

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

    return (
        <>
            <ConnectionBanner />
            <Header connectionStatus={connectionStatus} />
            <PageLayout>
                <div
                    className={`profile-container ${isKilled ? 'killswitch-active' : ''}`}
                    data-killswitch-state={isKilled ? 'killed' : 'active'}
                >
                    <DhanAPIDashboard />
                </div>
            </PageLayout>
        </>
    );
}

export default function ProfilePage() {
    return (
        <ProtectedRoute>
            <ProfilePageContent />
        </ProtectedRoute>
    );
}

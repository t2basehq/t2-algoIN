'use client';

import { useMarketData } from '../hooks/useMarketData';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import Header from '../components/Header';
import PageLayout from '../components/PageLayout';
import DhanAPIDashboard from '../components/DhanAPIDashboard';
import ConfirmationDialog from '../components/ConfirmationDialog';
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

            <ConfirmationDialog
                isOpen={showKillConfirm}
                title="Kill All Connections"
                message="Are you sure you want to kill all API and WebSocket connections? This will stop all data feeds and connections."
                confirmText="Kill All"
                cancelText="Cancel"
                type="danger"
                onConfirm={handleKillConfirm}
                onCancel={closeKillConfirm}
                isLoading={isProcessing}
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
                isLoading={isProcessing}
            />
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

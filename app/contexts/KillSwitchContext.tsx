'use client';

import { createContext, useContext, useState, ReactNode } from 'react';

interface KillSwitchContextType {
    isKilled: boolean;
    showKillConfirm: boolean;
    showRestartConfirm: boolean;
    isProcessing: boolean;
    openKillConfirm: () => void;
    openRestartConfirm: () => void;
    closeKillConfirm: () => void;
    closeRestartConfirm: () => void;
    kill: () => Promise<void>;
    restart: () => Promise<void>;
}

const KillSwitchContext = createContext<KillSwitchContextType | undefined>(undefined);

export function KillSwitchProvider({ children }: { children: ReactNode }) {
    const [isKilled, setIsKilled] = useState(false);
    const [showKillConfirm, setShowKillConfirm] = useState(false);
    const [showRestartConfirm, setShowRestartConfirm] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);

    const kill = async () => {
        setIsProcessing(true);
        try {
            // Call backend API to kill all connections
            const response = await fetch('/api/v1/system/kill', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
            });

            if (!response.ok) {
                throw new Error('Failed to kill connections');
            }

            setIsKilled(true);
            setShowKillConfirm(false);
            console.log('[KillSwitch] 🔴 All connections killed');
        } catch (error) {
            console.error('[KillSwitch] ❌ Error killing connections:', error);
            throw error;
        } finally {
            setIsProcessing(false);
        }
    };

    const restart = async () => {
        setIsProcessing(true);
        try {
            // Call backend API to restart all connections
            const response = await fetch('/api/v1/system/restart', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
            });

            if (!response.ok) {
                throw new Error('Failed to restart connections');
            }

            setIsKilled(false);
            setShowRestartConfirm(false);
            console.log('[KillSwitch] 🟢 All connections restarted');
        } catch (error) {
            console.error('[KillSwitch] ❌ Error restarting connections:', error);
            throw error;
        } finally {
            setIsProcessing(false);
        }
    };

    return (
        <KillSwitchContext.Provider
            value={{
                isKilled,
                showKillConfirm,
                showRestartConfirm,
                isProcessing,
                openKillConfirm: () => setShowKillConfirm(true),
                openRestartConfirm: () => setShowRestartConfirm(true),
                closeKillConfirm: () => setShowKillConfirm(false),
                closeRestartConfirm: () => setShowRestartConfirm(false),
                kill,
                restart,
            }}
        >
            {children}
        </KillSwitchContext.Provider>
    );
}

export function useKillSwitch() {
    const context = useContext(KillSwitchContext);
    if (context === undefined) {
        throw new Error('useKillSwitch must be used within a KillSwitchProvider');
    }
    return context;
}


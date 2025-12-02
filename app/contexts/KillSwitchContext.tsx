'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface KillSwitchContextType {
    isKilled: boolean;
    isMounted: boolean;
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

const KILLSWITCH_STORAGE_KEY = 'trade-automation-killswitch-state';

export function KillSwitchProvider({ children }: { children: ReactNode }) {
    // Track if component has mounted on client to prevent hydration mismatches
    const [isMounted, setIsMounted] = useState(false);
    
    // Always start with false during SSR, then load from localStorage after mount
    const [isKilled, setIsKilled] = useState<boolean>(false);
    
    const [showKillConfirm, setShowKillConfirm] = useState(false);
    const [showRestartConfirm, setShowRestartConfirm] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);

    // Load persisted state from localStorage after mount
    useEffect(() => {
        setIsMounted(true);
        if (typeof window !== 'undefined') {
            try {
                const saved = localStorage.getItem(KILLSWITCH_STORAGE_KEY);
                if (saved === 'true') {
                    setIsKilled(true);
                }
            } catch {
                // Silently handle localStorage errors
            }
        }
    }, []);

    // Persist isKilled state to localStorage whenever it changes (only after mount)
    useEffect(() => {
        if (isMounted && typeof window !== 'undefined') {
            try {
                localStorage.setItem(KILLSWITCH_STORAGE_KEY, String(isKilled));
            } catch (error) {
                // Silently handle localStorage errors (e.g., quota exceeded, private browsing)
            }
        }
    }, [isKilled, isMounted]);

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
        } catch (error) {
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
        } catch (error) {
            throw error;
        } finally {
            setIsProcessing(false);
        }
    };

    return (
        <KillSwitchContext.Provider
            value={{
                isKilled,
                isMounted,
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


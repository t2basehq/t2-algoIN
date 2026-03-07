'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import toast from 'react-hot-toast';
import { useAuth } from './AuthContext';
import ConfirmationDialog from '../components/ConfirmationDialog';
import { apiFetch } from '../lib/apiClient';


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
    const { session } = useAuth();
    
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
            const headers: HeadersInit = {
                'Content-Type': 'application/json',
            };

            // Add authentication token if available
            if (session?.access_token) {
                headers['Authorization'] = `Bearer ${session.access_token}`;
            }

            const response = await apiFetch('/api/v1/system/kill', {
                method: 'POST',
                headers,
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
            const headers: HeadersInit = {
                'Content-Type': 'application/json',
            };

            // Add authentication token if available
            if (session?.access_token) {
                headers['Authorization'] = `Bearer ${session.access_token}`;
            }

            const response = await apiFetch('/api/v1/system/restart', {
                method: 'POST',
                headers,
            });

            if (!response.ok) {
                throw new Error('Failed to restart connections');
            }

            const result = await response.json();

            setIsKilled(false);
            setShowRestartConfirm(false);

            if (result.notification) {
                console.log('[KillSwitch] Toasting system restart notification:', result.notification.message);
                toast.success(result.notification.message || 'System restarted successfully', {
                    duration: result.delay || 10000 
                });
            } else {
                console.log('[KillSwitch] System restarted but no notification received');
            }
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
            {isMounted && (
                <>
                    <ConfirmationDialog
                        isOpen={showKillConfirm}
                        title="Kill All Connections"
                        message="Are you sure you want to kill all API and WebSocket connections? This will stop all data feeds and connections."
                        confirmText="Kill All"
                        cancelText="Cancel"
                        type="danger"
                        onConfirm={kill}
                        onCancel={() => setShowKillConfirm(false)}
                        isLoading={isProcessing}
                    />

                    <ConfirmationDialog
                        isOpen={showRestartConfirm}
                        title="Restart All Connections"
                        message="Are you sure you want to restart all API and WebSocket connections? This will reconnect all data feeds."
                        confirmText="Restart All"
                        cancelText="Cancel"
                        type="info"
                        onConfirm={restart}
                        onCancel={() => setShowRestartConfirm(false)}
                        isLoading={isProcessing}
                    />
                </>
            )}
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


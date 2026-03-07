'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/apiClient';


interface DhanModeData {
    isLiveMode: boolean;
    mode: 'live' | 'sandbox';
    is_sandbox: boolean;
}

interface UseDhanModeReturn {
    modeData: DhanModeData | null;
    isLoading: boolean;
    error: string | null;
    updateMode: (isLiveMode: boolean) => Promise<boolean>;
    refreshMode: () => Promise<void>;
}

export function useDhanMode(): UseDhanModeReturn {
    const { session } = useAuth();
    const [modeData, setModeData] = useState<DhanModeData | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchMode = useCallback(async () => {
        if (!session?.access_token) {
            console.log('[useDhanMode] No session token, skipping fetch');
            setIsLoading(false);
            return;
        }

        try {
            console.log('[useDhanMode] Fetching mode from API...');
            setIsLoading(true);
            setError(null);

            const response = await apiFetch('/api/v1/profile/dhan-mode', {
                method: 'GET',
                headers: {
                    Authorization: `Bearer ${session.access_token}`,
                    'Content-Type': 'application/json',
                },
            });

            console.log('[useDhanMode] API response status:', response.status);

            if (!response.ok) {
                const errorText = await response.text();
                let errorData: any = {};
                try {
                    errorData = JSON.parse(errorText);
                } catch {
                    errorData = { message: errorText || response.statusText };
                }
                console.error('[useDhanMode] API error:', errorData);
                throw new Error(
                    errorData.message ||
                        errorData.error?.message ||
                        `Failed to fetch mode: ${response.statusText}`,
                );
            }

            const data = await response.json();
            console.log('[useDhanMode] API response data:', data);

            if (data.success && data.data) {
                setModeData({
                    isLiveMode: data.data.isLiveMode,
                    mode: data.data.mode,
                    is_sandbox: data.data.is_sandbox ?? false,
                });
                console.log('[useDhanMode] Mode data set:', data.data);
            } else {
                throw new Error(data.message || 'Failed to fetch mode');
            }
        } catch (err: any) {
            console.error('[useDhanMode] Error fetching DhanHQ mode:', err);
            setError(err.message || 'Failed to fetch mode');
        } finally {
            setIsLoading(false);
        }
    }, [session?.access_token]);

    const updateMode = useCallback(
        async (isLiveMode: boolean): Promise<boolean> => {
            if (!session?.access_token) {
                console.error(
                    '[useDhanMode] Not authenticated, cannot update mode',
                );
                setError('Not authenticated');
                return false;
            }

            try {
                console.log('[useDhanMode] Updating mode to:', isLiveMode);
                setError(null);

                const response = await apiFetch('/api/v1/profile/dhan-mode', {
                    method: 'PATCH',
                    headers: {
                        Authorization: `Bearer ${session.access_token}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({ isLiveMode }),
                });

                console.log(
                    '[useDhanMode] API response status:',
                    response.status,
                );

                if (!response.ok) {
                    const errorText = await response.text();
                    let errorData: any = {};
                    try {
                        errorData = JSON.parse(errorText);
                    } catch {
                        errorData = {
                            message: errorText || response.statusText,
                        };
                    }
                    console.error('[useDhanMode] API error:', errorData);
                    throw new Error(
                        errorData.message ||
                            errorData.error?.message ||
                            `Failed to update mode: ${response.statusText}`,
                    );
                }

                const data = await response.json();
                console.log('[useDhanMode] API response data:', data);

                if (data.success && data.data) {
                    setModeData({
                        isLiveMode: data.data.isLiveMode,
                        mode: data.data.mode,
                        is_sandbox: data.data.is_sandbox ?? false,
                    });
                    console.log(
                        '[useDhanMode] Mode updated successfully:',
                        data.data,
                    );
                    return true;
                } else {
                    throw new Error(data.message || 'Failed to update mode');
                }
            } catch (err: any) {
                console.error('[useDhanMode] Error updating DhanHQ mode:', err);
                setError(err.message || 'Failed to update mode');
                return false;
            }
        },
        [session?.access_token],
    );

    const refreshMode = useCallback(async () => {
        await fetchMode();
    }, [fetchMode]);

    useEffect(() => {
        fetchMode();
    }, [fetchMode]);

    return {
        modeData,
        isLoading,
        error,
        updateMode,
        refreshMode,
    };
}

/**
 * Hook for managing DhanHQ credentials
 * Fetches and updates DhanHQ access token and client ID from user profile
 */

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { apiFetch } from '../lib/apiClient';


interface DhanCredentials {
    dhan_access_token?: string;
    dhan_client_id?: string;
}

interface UseDhanCredentialsReturn {
    credentials: DhanCredentials | null;
    isLoading: boolean;
    error: string | null;
    updateCredentials: (credentials: DhanCredentials) => Promise<boolean>;
    refreshCredentials: () => Promise<void>;
}

const API_BASE = '/api/v1/profile';

export function useDhanCredentials(): UseDhanCredentialsReturn {
    const { session } = useAuth();
    const [credentials, setCredentials] = useState<DhanCredentials | null>(
        null,
    );
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    /**
     * Fetch credentials from API
     */
    const fetchCredentials = useCallback(async () => {
        if (!session?.access_token) {
            setIsLoading(false);
            return;
        }

        try {
            setIsLoading(true);
            setError(null);

            // Add timeout to prevent hanging
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout

            const response = await apiFetch(`${API_BASE}/dhan-credentials`, {
                method: 'GET',
                headers: {
                    Authorization: `Bearer ${session.access_token}`,
                    'Content-Type': 'application/json',
                },
                signal: controller.signal,
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                if (response.status === 401) {
                    throw new Error('Unauthorized. Please sign in again.');
                }
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.message || `HTTP ${response.status}`);
            }

            const data = await response.json();

            if (data.success) {
                // Set credentials - ensure we handle null/undefined properly
                const credentialsData = data.data || {};
                // Log for debugging
                console.log('[useDhanCredentials] Received credentials:', {
                    hasToken: !!credentialsData.dhan_access_token,
                    hasClientId: !!credentialsData.dhan_client_id,
                    tokenLength: credentialsData.dhan_access_token?.length || 0,
                });
                setCredentials(credentialsData);
            } else {
                throw new Error(data.message || 'Failed to fetch credentials');
            }
        } catch (err: any) {
            if (err.name === 'AbortError') {
                setError('Request timeout. Please check your connection.');
                console.error('Request timeout fetching credentials');
            } else {
                const errorMessage =
                    err.message || 'Failed to fetch DhanHQ credentials';
                setError(errorMessage);
                console.error('Error fetching credentials:', err);
            }
        } finally {
            setIsLoading(false);
        }
    }, [session?.access_token]);

    /**
     * Update credentials via API
     */
    const updateCredentials = useCallback(
        async (newCredentials: DhanCredentials): Promise<boolean> => {
            if (!session?.access_token) {
                setError('Not authenticated. Please sign in.');
                return false;
            }

            try {
                setIsLoading(true);
                setError(null);

                // Add timeout to prevent hanging
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout

                const response = await apiFetch(`${API_BASE}/dhan-credentials`, {
                    method: 'PUT',
                    headers: {
                        Authorization: `Bearer ${session.access_token}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(newCredentials),
                    signal: controller.signal,
                });

                clearTimeout(timeoutId);

                if (!response.ok) {
                    if (response.status === 401) {
                        throw new Error('Unauthorized. Please sign in again.');
                    }
                    if (response.status === 400) {
                        const errorData = await response
                            .json()
                            .catch(() => ({}));
                        throw new Error(
                            errorData.message || 'Invalid input data',
                        );
                    }
                    const errorData = await response.json().catch(() => ({}));
                    throw new Error(
                        errorData.message || `HTTP ${response.status}`,
                    );
                }

                const data = await response.json();

                if (data.success) {
                    setCredentials(data.data || {});
                    return true;
                } else {
                    throw new Error(
                        data.message || 'Failed to update credentials',
                    );
                }
            } catch (err: any) {
                if (err.name === 'AbortError') {
                    setError('Request timeout. Please check your connection.');
                    console.error('Request timeout updating credentials');
                } else {
                    const errorMessage =
                        err.message || 'Failed to update DhanHQ credentials';
                    setError(errorMessage);
                    console.error('Error updating credentials:', err);
                }
                return false;
            } finally {
                setIsLoading(false);
            }
        },
        [session?.access_token],
    );

    // Fetch credentials on mount and when session changes
    useEffect(() => {
        if (session?.access_token) {
            fetchCredentials();
        } else {
            setCredentials(null);
            setIsLoading(false);
        }
    }, [session?.access_token, fetchCredentials]);

    return {
        credentials,
        isLoading,
        error,
        updateCredentials,
        refreshCredentials: fetchCredentials,
    };
}


'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { waitForBackendReady } from '../utils/backendReady';
import { apiFetch } from '../lib/apiClient';


export function useUnreadNotificationCount() {
  const { session } = useAuth();
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(false);

  const fetchUnreadCount = useCallback(async () => {
    if (!session?.access_token) {
      setUnreadCount(0);
      return;
    }

    setIsLoading(true);
    try {
      const response = await apiFetch('/api/v1/notifications/unread-count', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
      });

      if (response.ok) {
        const result = await response.json();
        if (result.success && result.data?.count !== undefined) {
          setUnreadCount(result.data.count);
        } else {
          setUnreadCount(0);
        }
      } else {
        setUnreadCount(0);
      }
    } catch (error) {
      console.error('[useUnreadNotificationCount] Error fetching unread count:', error);
      setUnreadCount(0);
    } finally {
      setIsLoading(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    let isActive = true;

    const startPolling = async () => {
      const isReady = await waitForBackendReady();
      if (!isActive) return;

      if (isReady) {
        fetchUnreadCount();
        
        // Poll for updates every 30 seconds
        interval = setInterval(() => {
          fetchUnreadCount();
        }, 30000);
      }
    };
    
    startPolling();

    return () => {
      isActive = false;
      if (interval) clearInterval(interval);
    };
  }, [fetchUnreadCount]);

  return { unreadCount, isLoading, refetch: fetchUnreadCount };
}


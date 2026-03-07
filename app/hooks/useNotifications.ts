'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/apiClient';


export interface Notification {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  is_read?: boolean;
  read_at?: string;
  metadata?: Record<string, any>;
  created_at?: string;
  updated_at?: string;
  response?: string;
  message_response?: string;
}

interface UseNotificationsReturn {
  notifications: Notification[];
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  unreadCount: number;
}

export function useNotifications(): UseNotificationsReturn {
  const { session } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchNotifications = useCallback(async () => {
    if (!session?.access_token) {
      setNotifications([]);
      setError(null);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await apiFetch('/api/v1/notifications', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to fetch notifications: ${response.status} - ${errorText}`);
      }

      const result = await response.json();
      
      if (result.success && Array.isArray(result.data)) {
        // Preserve all fields from the API response, including any response message fields
        setNotifications(result.data.map((n: any) => ({
          ...n, // Preserve all fields from the API response
          metadata: n.metadata || {},
        })));
      } else {
        setNotifications([]);
      }
    } catch (err: any) {
      console.error('[useNotifications] Error fetching notifications:', err);
      setError(err.message || 'Failed to fetch notifications');
      setNotifications([]);
    } finally {
      setIsLoading(false);
    }
  }, [session?.access_token]);

  const markAsRead = useCallback(async (id: string) => {
    if (!session?.access_token) return;

    try {
      const response = await apiFetch(`/api/v1/notifications/${id}/read`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Failed to mark notification as read: ${response.status}`);
      }

      // Update local state optimistically
      setNotifications((prev) =>
        prev.map((notif) =>
          notif.id === id
            ? { ...notif, is_read: true, read_at: new Date().toISOString() }
            : notif
        )
      );
    } catch (err: any) {
      console.error('[useNotifications] Error marking notification as read:', err);
      // Refetch to sync with server
      await fetchNotifications();
    }
  }, [session?.access_token, fetchNotifications]);

  const markAllAsRead = useCallback(async () => {
    if (!session?.access_token) return;

    try {
      const response = await apiFetch('/api/v1/notifications/read-all', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`Failed to mark all notifications as read: ${response.status}`);
      }

      // Update local state optimistically
      setNotifications((prev) =>
        prev.map((notif) => ({
          ...notif,
          is_read: true,
          read_at: notif.read_at || new Date().toISOString(),
        }))
      );
    } catch (err: any) {
      console.error('[useNotifications] Error marking all notifications as read:', err);
      // Refetch to sync with server
      await fetchNotifications();
    }
  }, [session?.access_token, fetchNotifications]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return {
    notifications,
    isLoading,
    error,
    refetch: fetchNotifications,
    markAsRead,
    markAllAsRead,
    unreadCount,
  };
}






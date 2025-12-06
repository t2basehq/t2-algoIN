'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { extractAndDispatchNotification } from '../lib/api-utils';

const API_BASE = '/api';
const UPDATE_INTERVALS = {
  STATUS: 30000, // Check status every 30 seconds
};
// Market open/close times in IST
const MARKET_OPEN_TIME = { hour: 9, minute: 15 };
const MARKET_CLOSE_TIME = { hour: 15, minute: 30 };

interface MarketStatus {
  exchange: string;
  status: string;
  open: string;
  close: string;
}

interface MarketTime {
  istTime: string;
  isMarketOpen: boolean;
}

interface Activity {
  time: string;
  message: string;
  type: 'success' | 'error' | 'warning' | 'info';
}

export function useMarketData() {
  const { isKilled } = useKillSwitch();
  const [marketStatus, setMarketStatus] = useState<MarketStatus | null>(null);
  const [marketTime, setMarketTime] = useState<MarketTime | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'disconnected' | 'connecting'>('connecting');
  const [activities, setActivities] = useState<Activity[]>([]);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const addActivity = useCallback((message: string, type: Activity['type'] = 'info') => {
    if (typeof window === 'undefined') return; // Skip on server
    
    const now = new Date();
    const timeString = now.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    setActivities((prev) => {
      const newActivity = { time: timeString, message, type };
      const updated = [newActivity, ...prev];
      // Keep only last 20 activities
      return updated.slice(0, 20);
    });
  }, []);

  const checkStatus = useCallback(async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000); // 5s timeout

      const response = await fetch(`${API_BASE}/status`, {
        signal: controller.signal,
        headers: {
          'Cache-Control': 'no-cache',
        },
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        // Try to extract notification from error response
        try {
          const errorText = await response.text();
          const errorData = JSON.parse(errorText);
          extractAndDispatchNotification(errorData, 'market-status-api');
        } catch {
          // Ignore parsing errors
        }
        const errorMsg = `Failed to fetch market status: HTTP ${response.status}`;
        console.error('[useMarketData]', errorMsg);
        throw new Error(errorMsg);
      }

      const data = await response.json() as { market: MarketStatus; notification?: any };
      
      // Check for notification in successful response
      extractAndDispatchNotification(data, 'market-status-api');
      
      setMarketStatus(data.market);
      setIsConnected(true);
      setConnectionStatus('connected');
      return data;
    } catch (error: any) {
      if (error.name !== 'AbortError') {
        const errorMessage = error.message || 'Failed to connect to API. Make sure the backend server is running.';
        console.error('[useMarketData] checkStatus error:', errorMessage, error);
        setConnectionStatus('disconnected');
        setIsConnected(false);
        addActivity(errorMessage, 'error');
      }
      return null;
    }
  }, [addActivity]);

  const updateMarketTime = useCallback(async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000); // 5s timeout

      const response = await fetch(`${API_BASE}/market-time`, {
        signal: controller.signal,
        headers: {
          'Cache-Control': 'no-cache',
        },
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        // Try to extract notification from error response
        try {
          const errorText = await response.text();
          const errorData = JSON.parse(errorText);
          extractAndDispatchNotification(errorData, 'market-time-api');
        } catch {
          // Ignore parsing errors
        }
        // Silently handle errors - don't spam console
        return;
      }

      const data = await response.json() as MarketTime & { notification?: any };
      
      // Check for notification in successful response
      extractAndDispatchNotification(data, 'market-time-api');
      
      setMarketTime(data);
    } catch (error: any) {
      // Only log non-abort errors, and only once to avoid spam
      if (error.name !== 'AbortError') {
        // Silently handle - errors are expected if server is down
      }
    }
  }, []);

  // Helper to check if current time matches market open/close times
  const shouldUpdateMarketTime = useCallback(() => {
    const now = new Date();
    const istTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const currentHour = istTime.getHours();
    const currentMinute = istTime.getMinutes();
    
    // Check if it's market open time (9:15 AM)
    if (currentHour === MARKET_OPEN_TIME.hour && currentMinute === MARKET_OPEN_TIME.minute) {
      return true;
    }
    
    // Check if it's market close time (3:30 PM)
    if (currentHour === MARKET_CLOSE_TIME.hour && currentMinute === MARKET_CLOSE_TIME.minute) {
      return true;
    }
    
    return false;
  }, []);

  useEffect(() => {
    // Only run on client side
    if (typeof window === 'undefined') return;

    // If killswitch is active, stop all API calls
    if (isKilled) {
      setConnectionStatus('disconnected');
      setIsConnected(false);
      return;
    }

    // Initial load with error handling
    Promise.all([checkStatus(), updateMarketTime()])
      .then((results) => {
        // Only show success message if both calls succeeded and killswitch is still not active
        const statusSuccess = results[0] !== null;
        if (!isKilled && statusSuccess) {
          addActivity('System initialized and connected', 'success');
        } else if (!statusSuccess) {
          addActivity('Failed to connect to backend API. Please check if the server is running.', 'error');
        }
      })
      .catch((error) => {
        console.error('[useMarketData] Initial load error:', error);
        addActivity('Failed to initialize system. Please check your connection and ensure the backend server is running.', 'error');
      });

    // Set up status check interval (every 30 seconds)
    const statusInterval = setInterval(checkStatus, UPDATE_INTERVALS.STATUS);

    // Check every minute if we need to update market time (at 9:15 AM or 3:30 PM)
    const marketTimeCheckInterval = setInterval(() => {
      if (shouldUpdateMarketTime()) {
        updateMarketTime();
      }
    }, 60000); // Check every minute

    // Handle visibility change (page refresh/focus)
    const handleVisibilityChange = () => {
      if (!document.hidden && !isKilled) {
        updateMarketTime();
        checkStatus();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(statusInterval);
      clearInterval(marketTimeCheckInterval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isKilled]); // Only depend on isKilled, callbacks are stable

  const currentTime = useMemo(() => {
    if (!marketTime?.istTime || !isMounted) return '--:--:--';
    const date = new Date(marketTime.istTime);
    return date.toLocaleTimeString('en-IN', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }, [marketTime?.istTime, isMounted]);

  return {
    marketStatus,
    marketTime,
    isConnected,
    connectionStatus,
    activities,
    currentTime,
    isMarketOpen: marketTime?.isMarketOpen || false,
  };
}


'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { extractAndDispatchNotification } from '../lib/api-utils';

const API_BASE = '/api';
const UPDATE_INTERVALS = {
  STATUS: 30000, // Check status every 30 seconds
};
// Cache duration in milliseconds
const CACHE_DURATION = {
  STATUS: 10000, // Cache status for 10 seconds
  MARKET_TIME: 5000, // Cache market time for 5 seconds
};
// Debounce delay for visibility change
const VISIBILITY_DEBOUNCE = 2000; // 2 seconds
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
  isPreMarket?: boolean;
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
  
  // Cache timestamps
  const lastStatusFetchRef = useRef<number>(0);
  const lastMarketTimeFetchRef = useRef<number>(0);
  const visibilityDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const isInitialMountRef = useRef(true);
  const consecutiveFailuresRef = useRef<number>(0);
  const failureTimeoutRef = useRef<NodeJS.Timeout | null>(null);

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

  const checkStatus = useCallback(async (force = false) => {
    const now = Date.now();
    // Check cache - skip if recently fetched (unless forced)
    if (!force && now - lastStatusFetchRef.current < CACHE_DURATION.STATUS) {
      return marketStatus ? { market: marketStatus } : null;
    }

    const handleFailure = () => {
      // Increment failure count
      consecutiveFailuresRef.current += 1;
      
      // Clear any existing timeout first
      if (failureTimeoutRef.current) {
        clearTimeout(failureTimeoutRef.current);
      }
      
      if (consecutiveFailuresRef.current >= 2) {
        // Set to disconnected after a short delay to allow for quick recovery
        failureTimeoutRef.current = setTimeout(() => {
          // Double-check we still have failures before setting to disconnected
          if (consecutiveFailuresRef.current >= 2) {
            setConnectionStatus('disconnected');
            setIsConnected(false);
            // Only add activity for persistent errors (not transient ones)
            if (consecutiveFailuresRef.current === 2) {
              addActivity('Failed to connect to backend API. Please check if the server is running.', 'error');
            }
          }
        }, 1000); // 1 second delay before showing as disconnected
      } else {
        // Keep as 'connecting' for first failure (transient error)
        setConnectionStatus('connecting');
      }
    };

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000); // 5s timeout

      let response: Response;
      try {
        response = await fetch(`${API_BASE}/market-status`, {
          signal: controller.signal,
          headers: {
            'Cache-Control': 'no-cache',
          },
        });
      } catch (networkError: any) {
        if (networkError.name !== 'AbortError') {
          // Only log silently on debug instead of erroring out the terminal
          console.debug('[useMarketData] Cannot reach backend API:', networkError.message);
        }
        handleFailure();
        return null;
      }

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
        handleFailure();
        return null;
      }

      const data = await response.json() as { market: MarketStatus; notification?: any };
      
      // Check for notification in successful response
      extractAndDispatchNotification(data, 'market-status-api');
      
      setMarketStatus(data.market);
      setIsConnected(true);
      setConnectionStatus('connected');
      lastStatusFetchRef.current = now; // Update cache timestamp
      consecutiveFailuresRef.current = 0; // Reset failure count on success
      
      // Clear any pending failure timeout
      if (failureTimeoutRef.current) {
        clearTimeout(failureTimeoutRef.current);
        failureTimeoutRef.current = null;
      }
      
      return data;
    } catch (error: any) {
      if (error.name !== 'AbortError') {
        const errorMessage = error.message || 'Failed to connect to API. Make sure the backend server is running.';
        console.error('[useMarketData] checkStatus error:', errorMessage, error);
        
        // Increment failure count
        consecutiveFailuresRef.current += 1;
        
        // Only set to disconnected after 2 consecutive failures (prevents flickering on transient errors)
        // Clear any existing timeout first
        if (failureTimeoutRef.current) {
          clearTimeout(failureTimeoutRef.current);
        }
        
        if (consecutiveFailuresRef.current >= 2) {
          // Set to disconnected after a short delay to allow for quick recovery
          failureTimeoutRef.current = setTimeout(() => {
            // Double-check we still have failures before setting to disconnected
            if (consecutiveFailuresRef.current >= 2) {
              setConnectionStatus('disconnected');
              setIsConnected(false);
              // Only add activity for persistent errors (not transient ones)
              if (consecutiveFailuresRef.current === 2) {
                addActivity(errorMessage, 'error');
              }
            }
          }, 1000); // 1 second delay before showing as disconnected
        } else {
          // Keep as 'connecting' for first failure (transient error)
          setConnectionStatus('connecting');
        }
      }
      return null;
    }
  }, [addActivity, marketStatus]);

  const updateMarketTime = useCallback(async (force = false) => {
    const now = Date.now();
    // Check cache - skip if recently fetched (unless forced)
    if (!force && now - lastMarketTimeFetchRef.current < CACHE_DURATION.MARKET_TIME) {
      return;
    }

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
      lastMarketTimeFetchRef.current = now; // Update cache timestamp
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

    // Initial load with error handling (force fetch on mount)
    const isInitialMount = isInitialMountRef.current;
    if (isInitialMount) {
      isInitialMountRef.current = false;
      Promise.all([checkStatus(true), updateMarketTime(true)])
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
    }

    // Set up status check interval (every 30 seconds)
    const statusInterval = setInterval(() => {
      checkStatus(false); // Use cache if available
    }, UPDATE_INTERVALS.STATUS);

    // Check every minute if we need to update market time (at 9:15 AM or 3:30 PM)
    const marketTimeCheckInterval = setInterval(() => {
      if (shouldUpdateMarketTime()) {
        updateMarketTime(true); // Force update at market open/close
      }
    }, 60000); // Check every minute

    // Handle visibility change (page refresh/focus) with debouncing
    const handleVisibilityChange = () => {
      if (!document.hidden && !isKilled) {
        // Clear existing debounce timer
        if (visibilityDebounceRef.current) {
          clearTimeout(visibilityDebounceRef.current);
        }
        
        // Debounce the API calls
        visibilityDebounceRef.current = setTimeout(() => {
          // Only fetch if cache is stale
          const now = Date.now();
          if (now - lastMarketTimeFetchRef.current >= CACHE_DURATION.MARKET_TIME) {
            updateMarketTime(false);
          }
          if (now - lastStatusFetchRef.current >= CACHE_DURATION.STATUS) {
            checkStatus(false);
          }
        }, VISIBILITY_DEBOUNCE);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(statusInterval);
      clearInterval(marketTimeCheckInterval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (visibilityDebounceRef.current) {
        clearTimeout(visibilityDebounceRef.current);
      }
      if (failureTimeoutRef.current) {
        clearTimeout(failureTimeoutRef.current);
      }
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
    isPreMarket: marketTime?.isPreMarket || false,
  };
}


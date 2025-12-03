/**
 * Hook for fetching DhanHQ profile data from /v2/profile endpoint
 * Uses backend proxy to avoid CORS issues
 */

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useDhanCredentials } from './useDhanCredentials';

interface DhanProfileData {
  applicationName?: string;
  accessToken?: string;
  timeToExpiry?: string;
  status?: 'Active' | 'Inactive' | 'Expired';
  [key: string]: any;
}

interface UseDhanProfileReturn {
  profileData: DhanProfileData | null;
  isLoading: boolean;
  error: string | null;
  refreshProfile: () => Promise<void>;
}

const API_BASE = '/api/v1/profile';

export function useDhanProfile(): UseDhanProfileReturn {
  const { session } = useAuth();
  const { credentials } = useDhanCredentials();
  const [profileData, setProfileData] = useState<DhanProfileData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Fetch profile data from DhanHQ API via backend proxy
   */
  const fetchProfile = useCallback(async () => {
    if (!session?.access_token) {
      setError('Not authenticated. Please sign in.');
      setIsLoading(false);
      return;
    }

    if (!credentials?.dhan_access_token) {
      setError('DhanHQ access token not available');
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);

      const response = await fetch(`${API_BASE}/dhan-profile`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error('Unauthorized. Please sign in again.');
        }
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `HTTP ${response.status}`);
      }

      const result = await response.json();
      const data = result.data || {};
      
      // Transform the API response to match our UI structure
      const transformedData: DhanProfileData = {
        applicationName: data.applicationName || data.app_name || 'Day40',
        accessToken: data.accessToken || data.access_token || credentials.dhan_access_token,
        timeToExpiry: data.timeToExpiry || data.expires_in || '22 Hours, 40 Minutes',
        status: data.status === 'active' || data.status === 'Active' ? 'Active' : 'Inactive',
        ...data,
      };

      setProfileData(transformedData);
    } catch (err: any) {
      const errorMessage = err.message || 'Failed to fetch DhanHQ profile';
      setError(errorMessage);
      console.error('Error fetching Dhan profile:', err);
      
      // Set default data if API fails but we have credentials
      if (credentials?.dhan_access_token) {
        setProfileData({
          applicationName: 'Day40',
          accessToken: credentials.dhan_access_token,
          timeToExpiry: '22 Hours, 40 Minutes',
          status: 'Active',
        });
      }
    } finally {
      setIsLoading(false);
    }
  }, [session?.access_token, credentials?.dhan_access_token]);

  // Fetch profile when credentials are available
  useEffect(() => {
    if (session?.access_token && credentials?.dhan_access_token) {
      fetchProfile();
    } else {
      setProfileData(null);
      setIsLoading(false);
    }
  }, [session?.access_token, credentials?.dhan_access_token, fetchProfile]);

  return {
    profileData,
    isLoading,
    error,
    refreshProfile: fetchProfile,
  };
}


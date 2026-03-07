/**
 * Hook for fetching DhanHQ profile data from backend API
 * Calls: GET /api/v1/profile/dhan-profile
 * Backend proxies request to Dhan API: https://api.dhan.co/v2/profile
 * Returns: expiry, status, and other profile data from Dhan API
 */

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useDhanCredentials } from './useDhanCredentials';
import { extractAndDispatchNotification } from '../lib/api-utils';
import { apiFetch } from '../lib/apiClient';


interface DhanProfileData {
  applicationName?: string;
  accessToken?: string;
  timeToExpiry?: string;
  expires_in?: string;
  expiry?: string;
  tokenValidity?: string; // Format: "06/12/2025 13:09" (MM/DD/YYYY HH:mm)
  status?: 'Active' | 'Inactive' | 'Expired' | 'active' | 'inactive' | 'expired';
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

      // Add timeout to prevent hanging
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout

      const response = await apiFetch(`${API_BASE}/dhan-profile`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        // Try to parse the response as JSON first to check if it's a handled error
        let responseData: any = null;
        try {
          const responseClone = response.clone();
          const responseText = await responseClone.text();
          try {
            responseData = JSON.parse(responseText);
          } catch (parseError) {
            // Not JSON, continue with error handling
          }
        } catch (textError) {
          // Error reading response
        }

        // Check if backend returned a handled error response (like token expired)
        if (responseData?.success === true && responseData?.data?.status === 'Inactive') {
          // Backend handled the error and returned token validity and status
          const data = responseData.data;
          
          // Transform the handled error response to match our UI structure
          const transformedData: DhanProfileData = {
            tokenValidity: data.tokenValidity,
            status: 'Inactive',
            timeToExpiry: data.tokenValidity ? 'Expired' : 'N/A',
            error: data.error,
            errorCode: data.errorCode,
          };

          setProfileData(transformedData);
          setError(null); // Clear error since backend handled it gracefully
          setIsLoading(false);
          return;
        }

        if (response.status === 401 && !responseData?.success) {
          setError('Unauthorized. Please sign in again.');
          setIsLoading(false);
          return;
        }
        
        // Try to extract error message and notification from error response
        let errorText: string = '';
        let errorData: any = null;
        let errorMessage = `HTTP ${response.status}`;
        
        try {
          // Clone the response to read it multiple times if needed
          const responseClone = response.clone();
          errorText = await responseClone.text();
          
          try {
            errorData = JSON.parse(errorText);
            
            // Extract error message from various possible locations
            errorMessage =
              errorData.error?.message ||
              errorData.message ||
              (typeof errorData.error === 'string' ? errorData.error : null) ||
              errorMessage;
            
            // Check if error response contains a notification
            extractAndDispatchNotification(errorData, 'dhan-profile-api');
          } catch (parseError) {
            // If JSON parsing fails, use the text as error message
            errorMessage = errorText || errorMessage;
          }
        } catch (textError) {
          // If reading response fails, use default error message
          errorMessage = `HTTP ${response.status}`;
        }
        
        // Set error state instead of throwing to prevent console errors
        setError(errorMessage);
        setIsLoading(false);
        return;
      }

      const result = await response.json() as { data?: any; notification?: any };
      
      // Check for notification in successful response
      extractAndDispatchNotification(result, 'dhan-profile-api');
      
      const data = result.data || {};
      
      // Transform the API response to match our UI structure
      // Extract expiry information - could be in various formats
      let timeToExpiry = data.timeToExpiry || data.expires_in || data.expiry || data.time_to_expiry;
      
      // If expiry is in seconds, convert to readable format
      if (timeToExpiry && typeof timeToExpiry === 'number') {
        const hours = Math.floor(timeToExpiry / 3600);
        const minutes = Math.floor((timeToExpiry % 3600) / 60);
        timeToExpiry = `${hours} Hours, ${minutes} Minutes`;
      } else if (timeToExpiry && typeof timeToExpiry === 'string' && /^\d+$/.test(timeToExpiry)) {
        const seconds = parseInt(timeToExpiry, 10);
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        timeToExpiry = `${hours} Hours, ${minutes} Minutes`;
      }
      
      // Normalize status - check various possible status fields
      let status: 'Active' | 'Inactive' | 'Expired' = 'Inactive';
      const statusValue = data.status || data.token_status || data.active;
      if (statusValue) {
        const statusLower = String(statusValue).toLowerCase();
        if (statusLower === 'active' || statusLower === 'true') {
          status = 'Active';
        } else if (statusLower === 'expired' || statusLower === 'false') {
          status = 'Expired';
        } else if (statusLower === 'inactive') {
          status = 'Inactive';
        } else {
          status = 'Inactive';
        }
      }
      
      // Store all data from the API response
      const transformedData: DhanProfileData = {
        timeToExpiry: timeToExpiry || 'N/A',
        expires_in: data.expires_in,
        expiry: data.expiry,
        tokenValidity: data.tokenValidity || data.token_validity, // Format: "06/12/2025 13:09" (MM/DD/YYYY HH:mm)
        status: status,
        // Include all other fields from the API response
        ...data,
      };

      setProfileData(transformedData);
      setError(null); // Clear any previous errors on success
    } catch (err: any) {
      // Only handle unexpected errors here (network errors, etc.)
      // HTTP errors are already handled above
      if (err.name === 'AbortError') {
        setError('Request timeout. Please check your connection.');
        console.error('[useDhanProfile] Request timeout');
        // Set default data if API fails but we have credentials
        if (credentials?.dhan_access_token) {
          setProfileData({
            timeToExpiry: 'N/A',
            status: 'Active',
          });
        }
        setIsLoading(false);
        return;
      }
      
      const errorMessage = err.message || 'Failed to fetch DhanHQ profile';
      setError(errorMessage);
      
      // Only log unexpected errors, not HTTP errors which are already handled
      if (!err.message?.includes('HTTP')) {
        console.error('[useDhanProfile] Unexpected error:', err);
      }
      
      // Set default data if API fails but we have credentials
      if (credentials?.dhan_access_token) {
        setProfileData({
          timeToExpiry: 'N/A',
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


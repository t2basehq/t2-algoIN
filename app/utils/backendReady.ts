/**
 * Utility to wait for the backend to become ready during local development startup.
 * This prevents Next.js proxy ECONNREFUSED errors when the frontend starts polling
 * before the NestJS backend has fully booted.
 */

export async function waitForBackendReady(maxRetries = 30, retryIntervalMs = 2000): Promise<boolean> {
  // Only apply this logic in the browser environment
  if (typeof window === 'undefined') return true;

  let retries = 0;

  while (retries < maxRetries) {
    try {
      // Use the lightest possible endpoint that should be up first
      // We add a timestamp to prevent browser caching of the status check
      const res = await fetch(`/api/status?_t=${Date.now()}`, {
        method: 'GET',
        // Don't throw errors on 401/403, as that still means the server is reachable
      });
      
      // If we get any HTTP response, the server socket is accepting connections
      // Even a 500 means the server is up (though maybe broken), 
      // but the connection wasn't refused.
      return true;
    } catch (error) {
      // If the error is not connection refused (e.g. CORS, etc), we might want to log it
      // But for ECONNREFUSED from Next.js proxy, fetch just throws an error
    }

    retries++;
    if (retries < maxRetries) {
      // Wait before trying again
      await new Promise((resolve) => setTimeout(resolve, retryIntervalMs));
    }
  }

  console.warn(`[Backend Ready Guard] Backend did not become ready after ${maxRetries * retryIntervalMs / 1000} seconds. Giving up.`);
  return false;
}

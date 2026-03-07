import { waitForBackendReady } from '../utils/backendReady';

// Global flag to track if the backend is ready, so we only check once per session.
let isBackendReady = false;

/**
 * A global wrapper around fetch that ensures the backend is ready before 
 * attempting any HTTP requests. This prevents Next.js proxy ECONNREFUSED 
 * errors during local development startup.
 */
export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    // Only check readiness once
    if (!isBackendReady) {
        isBackendReady = await waitForBackendReady();
    }
    
    // Proceed with the actual fetch
    return fetch(input, init);
}

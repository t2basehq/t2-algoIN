# OrdersPollingService Optimization Strategies

## Current Problem

**Issue:** `OrdersPollingService` fetches and decrypts user credentials **every 1 second** for each active user, causing:
- Excessive database queries (1 query/second per user)
- Unnecessary decryption operations (1 decryption/second per user)
- Log spam
- Performance overhead
- Potential rate limiting issues

**Current Flow:**
```
Every 1 second:
  → pollOrdersForUser(userId)
  → getProfile(userId) ← Database query
  → Decrypt access token ← Decryption
  → Fetch orders from DhanHQ
```

---

## Optimization Strategies

### 1. **Credential Caching (CRITICAL - Highest Impact)**

**Strategy:** Cache decrypted credentials in memory per user

**Implementation:**
```typescript
// Add to OrdersPollingService
private credentialCache = new Map<string, {
    accessToken: string;
    clientId: string;
    cachedAt: number;
    expiresAt: number;
}>();

private readonly CREDENTIAL_CACHE_TTL = 3600000; // 1 hour

private async getCachedCredentials(userId: string): Promise<{
    accessToken: string;
    clientId: string;
} | null> {
    const cached = this.credentialCache.get(userId);
    const now = Date.now();
    
    // Return cached if valid
    if (cached && now < cached.expiresAt) {
        return {
            accessToken: cached.accessToken,
            clientId: cached.clientId,
        };
    }
    
    // Fetch and cache
    const profile = await this.supabaseService.getProfile(userId);
    if (!profile?.dhan_access_token || !profile?.dhan_client_id) {
        return null;
    }
    
    this.credentialCache.set(userId, {
        accessToken: profile.dhan_access_token,
        clientId: profile.dhan_client_id,
        cachedAt: now,
        expiresAt: now + this.CREDENTIAL_CACHE_TTL,
    });
    
    return {
        accessToken: profile.dhan_access_token,
        clientId: profile.dhan_client_id,
    };
}

// Clear cache on credential update
invalidateCredentialsCache(userId: string): void {
    this.credentialCache.delete(userId);
}
```

**Benefits:**
- ✅ Reduces database queries from 1/second to 1/hour per user
- ✅ Reduces decryption from 1/second to 1/hour per user
- ✅ 99.97% reduction in credential operations
- ✅ Immediate performance improvement

**Cache Invalidation Triggers:**
- On authentication errors (401/403) - token might have changed
- When user updates credentials via API
- After cache TTL expires (1 hour)
- Manual invalidation method

---

### 2. **Smart Polling Frequency (High Impact)**

**Current:** Polls every 1 second regardless of activity

**Optimization:** Adaptive polling based on order activity

**Strategy:**
```typescript
// Different intervals based on order state
private readonly POLLING_INTERVALS = {
    ACTIVE_ORDERS: 1000,      // 1 second - orders pending/filled
    NO_ORDERS: 30000,         // 30 seconds - no active orders
    MARKET_CLOSED: 300000,    // 5 minutes - market closed
    ERROR_BACKOFF: 10000,     // 10 seconds - after errors
};

private async pollOrdersForUser(userId: string): Promise<void> {
    // Check if user has active orders first
    const hasActiveOrders = await this.hasActiveOrders(userId);
    const isMarketOpen = this.isMarketOpen();
    
    // Skip polling if market closed and no active orders
    if (!isMarketOpen && !hasActiveOrders) {
        return;
    }
    
    // Adjust interval based on state
    const interval = this.getPollingInterval(hasActiveOrders, isMarketOpen);
    // ... rest of polling logic
}
```

**Benefits:**
- ✅ Reduces unnecessary polling when market is closed
- ✅ Reduces polling when no active orders
- ✅ Saves API calls and resources
- ✅ Still maintains real-time updates for active orders

---

### 3. **Conditional Polling (High Impact)**

**Strategy:** Only poll when necessary

**Implementation:**
```typescript
// Check conditions before polling
private shouldPollForUser(userId: string): boolean {
    // Don't poll if:
    // 1. No credentials cached
    // 2. Market is closed (unless has pending orders)
    // 3. No active orders in cache
    // 4. Recent error (backoff period)
    
    const cached = this.credentialCache.get(userId);
    if (!cached) return false;
    
    const hasActiveOrders = this.lastOrdersCache.get(userId)?.size > 0;
    const isMarketOpen = this.isMarketOpen();
    
    if (!isMarketOpen && !hasActiveOrders) {
        return false; // Skip if market closed and no orders
    }
    
    return true;
}
```

**Benefits:**
- ✅ Skips unnecessary polling cycles
- ✅ Reduces API calls by 50-80% during off-hours
- ✅ Better resource utilization

---

### 4. **Batch Credential Fetching (Medium Impact)**

**Strategy:** Fetch credentials for all active users in one batch

**Implementation:**
```typescript
// Fetch all credentials at once
private async fetchAllCredentials(): Promise<Map<string, Profile>> {
    const userIds = Array.from(this.activeUserIds);
    const profiles = new Map<string, Profile>();
    
    // Batch fetch from database (if Supabase supports it)
    const { data } = await this.supabaseService.getClient()
        .from('profiles')
        .select('*')
        .in('id', userIds);
    
    // Decrypt all at once
    for (const profile of data || []) {
        if (profile.dhan_access_token) {
            profile.dhan_access_token = await decrypt(profile.dhan_access_token);
        }
        profiles.set(profile.id, profile);
    }
    
    return profiles;
}
```

**Benefits:**
- ✅ Reduces database round trips
- ✅ More efficient for multiple users
- ✅ Better database connection utilization

---

### 5. **Error-Based Cache Invalidation (Medium Impact)**

**Strategy:** Only refresh credentials on authentication errors

**Implementation:**
```typescript
private async pollOrdersForUser(userId: string): Promise<void> {
    try {
        const credentials = await this.getCachedCredentials(userId);
        if (!credentials) return;
        
        const response = await fetch(apiUrl, {
            headers: { 'access-token': credentials.accessToken },
        });
        
        if (response.status === 401 || response.status === 403) {
            // Authentication error - invalidate cache and refresh
            this.invalidateCredentialsCache(userId);
            this.logger.warn(`Auth error for user ${userId}, refreshing credentials`);
            
            // Retry with fresh credentials
            const freshCredentials = await this.getCachedCredentials(userId);
            if (freshCredentials) {
                // Retry the request
            }
        }
    } catch (error) {
        // Handle errors
    }
}
```

**Benefits:**
- ✅ Credentials only refreshed when actually needed
- ✅ Handles token expiry gracefully
- ✅ Prevents unnecessary refreshes

---

### 6. **Polling Interval Optimization (Medium Impact)**

**Current:** Fixed 1 second interval

**Optimization:** Dynamic intervals based on order activity

**Strategy:**
```typescript
// Increase interval if no changes detected
private readonly ADAPTIVE_INTERVALS = {
    RECENT_CHANGES: 1000,     // 1 second - changes in last minute
    STABLE: 5000,             // 5 seconds - no recent changes
    INACTIVE: 30000,          // 30 seconds - no orders
};

private getAdaptiveInterval(userId: string): number {
    const lastChange = this.lastChangeTime.get(userId);
    const now = Date.now();
    
    if (!lastChange) {
        return this.ADAPTIVE_INTERVALS.INACTIVE;
    }
    
    const timeSinceChange = now - lastChange;
    if (timeSinceChange < 60000) {
        return this.ADAPTIVE_INTERVALS.RECENT_CHANGES;
    }
    
    return this.ADAPTIVE_INTERVALS.STABLE;
}
```

**Benefits:**
- ✅ Reduces polling when orders are stable
- ✅ Maintains real-time updates during active periods
- ✅ 60-80% reduction in API calls during stable periods

---

### 7. **Market Hours Awareness (Low-Medium Impact)**

**Strategy:** Skip polling outside market hours

**Implementation:**
```typescript
private isMarketOpen(): boolean {
    const now = new Date();
    const istTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const hour = istTime.getHours();
    const minute = istTime.getMinutes();
    
    // Market hours: 9:15 AM - 3:30 PM IST
    const marketOpen = hour === 9 && minute >= 15;
    const marketClose = hour === 15 && minute >= 30;
    
    if (hour < 9 || hour > 15) return false;
    if (hour === 9 && minute < 15) return false;
    if (hour === 15 && minute >= 30) return false;
    
    return true;
}

// In polling loop
if (!this.isMarketOpen() && !this.hasPendingOrders(userId)) {
    return; // Skip polling outside market hours
}
```

**Benefits:**
- ✅ No polling during off-hours (saves ~18 hours/day)
- ✅ Significant resource savings
- ✅ Still polls if pending orders exist

---

### 8. **Connection Pooling & Reuse (Low Impact)**

**Strategy:** Reuse HTTP connections for DhanHQ API calls

**Implementation:**
```typescript
// Use keep-alive connections
import https from 'https';
import http from 'http';

private httpAgent = new https.Agent({
    keepAlive: true,
    keepAliveMsecs: 1000,
    maxSockets: 50,
});

// In fetch calls
const response = await fetch(apiUrl, {
    agent: this.httpAgent, // Reuse connections
    headers: { ... },
});
```

**Benefits:**
- ✅ Reduces connection overhead
- ✅ Faster API calls
- ✅ Better resource utilization

---

### 9. **Debounced Error Handling (Low Impact)**

**Strategy:** Don't log/refresh on every error, debounce them

**Implementation:**
```typescript
private errorCounts = new Map<string, number>();
private lastErrorTime = new Map<string, number>();

private handleError(userId: string, error: any): void {
    const now = Date.now();
    const lastError = this.lastErrorTime.get(userId) || 0;
    const timeSinceLastError = now - lastError;
    
    // Only log/refresh if error persists for 30 seconds
    if (timeSinceLastError > 30000) {
        this.logger.error(`Persistent error for user ${userId}:`, error);
        this.invalidateCredentialsCache(userId);
    }
    
    this.lastErrorTime.set(userId, now);
}
```

**Benefits:**
- ✅ Reduces log spam
- ✅ Prevents cache thrashing
- ✅ Better error handling

---

### 10. **Lazy Credential Loading (Low Impact)**

**Strategy:** Only fetch credentials when actually needed

**Implementation:**
```typescript
// Don't fetch credentials until first poll
private async pollOrdersForUser(userId: string): Promise<void> {
    // Check if we have cached credentials
    let credentials = this.credentialCache.get(userId);
    
    // Only fetch if not cached
    if (!credentials) {
        credentials = await this.getCachedCredentials(userId);
        if (!credentials) {
            // No credentials, stop polling for this user
            this.stopPollingForUser(userId);
            return;
        }
    }
    
    // Use cached credentials
    // ... rest of polling logic
}
```

**Benefits:**
- ✅ Credentials only loaded when polling starts
- ✅ No unnecessary fetches for inactive users

---

## Recommended Implementation Priority

### Phase 1: Critical (Immediate)
1. ✅ **Credential Caching** - Fixes the infinite log issue
2. ✅ **Error-Based Cache Invalidation** - Handles token expiry

### Phase 2: High Impact (Next)
3. ✅ **Smart Polling Frequency** - Reduces unnecessary polling
4. ✅ **Conditional Polling** - Skips polling when not needed
5. ✅ **Market Hours Awareness** - No polling outside market hours

### Phase 3: Optimization (Future)
6. ✅ **Adaptive Intervals** - Dynamic polling based on activity
7. ✅ **Batch Credential Fetching** - For multiple users
8. ✅ **Connection Pooling** - Performance improvement

---

## Expected Results

### Before Optimization:
- **Database Queries:** 1/second per user = 3,600/hour per user
- **Decryption Operations:** 1/second per user = 3,600/hour per user
- **API Calls:** 1/second per user = 3,600/hour per user
- **Log Entries:** 2/second per user = 7,200/hour per user

### After Optimization (Phase 1 + 2):
- **Database Queries:** 1/hour per user = **99.97% reduction**
- **Decryption Operations:** 1/hour per user = **99.97% reduction**
- **API Calls:** 1-5/second (adaptive) = **50-80% reduction**
- **Log Entries:** Minimal (only on errors) = **99% reduction**

### Resource Savings:
- **Database Load:** ~99% reduction
- **CPU Usage:** ~95% reduction (no constant decryption)
- **Network Traffic:** ~50-80% reduction
- **Log File Size:** ~99% reduction

---

## Implementation Example

Here's a complete optimized version structure:

```typescript
@Injectable()
export class OrdersPollingService {
    // Credential cache
    private credentialCache = new Map<string, CachedCredentials>();
    private readonly CREDENTIAL_CACHE_TTL = 3600000; // 1 hour
    
    // Polling intervals
    private readonly POLLING_INTERVALS = {
        ACTIVE: 1000,
        STABLE: 5000,
        INACTIVE: 30000,
        MARKET_CLOSED: 300000,
    };
    
    // Error tracking
    private errorBackoff = new Map<string, number>();
    
    private async pollOrdersForUser(userId: string): Promise<void> {
        // 1. Check if should poll (market hours, errors, etc.)
        if (!this.shouldPollForUser(userId)) {
            return;
        }
        
        // 2. Get cached credentials (no DB query if cached)
        const credentials = await this.getCachedCredentials(userId);
        if (!credentials) {
            this.stopPollingForUser(userId);
            return;
        }
        
        // 3. Fetch orders with cached token
        try {
            const response = await fetch(apiUrl, {
                headers: { 'access-token': credentials.accessToken },
            });
            
            // 4. Handle auth errors (invalidate cache)
            if (response.status === 401 || response.status === 403) {
                this.invalidateCredentialsCache(userId);
                // Retry with fresh credentials
                return;
            }
            
            // 5. Process orders...
        } catch (error) {
            this.handleError(userId, error);
        }
    }
    
    private async getCachedCredentials(userId: string) {
        const cached = this.credentialCache.get(userId);
        if (cached && Date.now() < cached.expiresAt) {
            return cached; // Return cached, no DB query
        }
        
        // Fetch and cache
        const profile = await this.supabaseService.getProfile(userId);
        // ... cache logic
    }
}
```

---

## Summary

**Primary Issue:** Credentials fetched and decrypted every 1 second

**Best Solution:** Implement credential caching with smart invalidation

**Expected Improvement:** 
- 99.97% reduction in credential operations
- 50-80% reduction in API calls
- 99% reduction in log spam
- Significant performance improvement

**Implementation Time:** ~30 minutes for Phase 1 (credential caching)


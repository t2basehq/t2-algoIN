# System Health & Connection Documentation

**Last Updated:** 2025-01-XX  
**Version:** 1.0.0

This document provides a comprehensive overview of all API endpoints, WebSocket connections, dependencies, and system health monitoring in the Trading Automation System.

---

## Table of Contents

1. [System Architecture Overview](#system-architecture-overview)
2. [Backend API Endpoints](#backend-api-endpoints)
3. [Frontend API Calls](#frontend-api-calls)
4. [WebSocket Connections](#websocket-connections)
5. [Service Dependencies](#service-dependencies)
6. [System Health Monitoring](#system-health-monitoring)
7. [Connection Flow Diagrams](#connection-flow-diagrams)
8. [Error Handling & Recovery](#error-handling--recovery)

---

## System Architecture Overview

### Technology Stack

**Backend:**
- NestJS 10 (TypeScript, ES Modules)
- Socket.IO (WebSocket server)
- Supabase (PostgreSQL database)
- Node Cache (in-memory caching)
- DhanHQ API (external trading API)

**Frontend:**
- Next.js 16 (App Router)
- React 19
- Socket.IO Client (WebSocket client)
- React Context API (state management)

### Connection Flow

```
Frontend (Next.js)
    ↓ HTTP REST API
Backend (NestJS)
    ↓
    ├─→ Supabase (Database)
    ├─→ DhanHQ REST API
    └─→ DhanHQ WebSocket (via DhanHQWebSocketService)
    
Frontend (Socket.IO Client)
    ↓ WebSocket (Socket.IO)
Backend (Socket.IO Server - MarketGateway)
    ↓
    └─→ DhanHQWebSocketService
        ↓
        └─→ DhanHQ WebSocket (ws)
```

---

## Backend API Endpoints

### Base URLs
- **Development:** `http://localhost:3000`
- **Production:** Configured via environment variables

### Endpoint Categories

#### 1. Health & System Endpoints

##### `GET /health`
- **Controller:** `AppController`
- **Rate Limit:** None (for load balancer health checks)
- **Description:** Simple health check endpoint
- **Response:**
  ```json
  {
    "status": "healthy"
  }
  ```

##### `GET /api/v1/system/health`
- **Controller:** `SystemController`
- **Rate Limit:** None
- **Description:** Detailed system health check
- **Dependencies:** None
- **Response:**
  ```json
  {
    "success": true,
    "status": "healthy",
    "timestamp": "2025-01-XX...",
    "uptime": 3600,
    "memory": {
      "rss": 12345678,
      "heapTotal": 5678901,
      "heapUsed": 2345678
    }
  }
  ```

##### `GET /api/v1/system/stats`
- **Controller:** `SystemController`
- **Rate Limit:** Default (120/min)
- **Description:** System statistics including cache and WebSocket status
- **Dependencies:**
  - `CacheService` - Cache statistics
  - `DhanHQWebSocketService` - WebSocket connection status
- **Response:**
  ```json
  {
    "success": true,
    "data": {
      "cache": {
        "hits": 150,
        "misses": 25,
        "hitRate": "85.71",
        "keys": 10
      },
      "websocket": {
        "connected": true,
        "subscribedCount": 5
      },
      "process": {
        "uptime": 3600,
        "memory": {...},
        "cpu": {...}
      }
    },
    "timestamp": "2025-01-XX..."
  }
  ```

##### `GET /api/v1/system/websocket/status`
- **Controller:** `SystemController`
- **Rate Limit:** Default
- **Description:** Get DhanHQ WebSocket connection status
- **Dependencies:** `DhanHQWebSocketService`
- **Response:**
  ```json
  {
    "success": true,
    "connected": true,
    "subscribedCount": 5,
    "timestamp": "2025-01-XX..."
  }
  ```

##### `POST /api/v1/system/kill`
- **Controller:** `SystemController`
- **Rate Limit:** Default
- **Description:** Kill all WebSocket and API connections (killswitch)
- **Dependencies:** `DhanHQWebSocketService`
- **Response:**
  ```json
  {
    "success": true,
    "message": "All connections killed successfully",
    "timestamp": "2025-01-XX..."
  }
  ```

##### `POST /api/v1/system/restart`
- **Controller:** `SystemController`
- **Rate Limit:** Default
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Restart all WebSocket and API connections
- **Dependencies:**
  - `DhanHQWebSocketService` - Reconnect WebSocket
  - `SupabaseService` - Create notification
- **Response:**
  ```json
  {
    "success": true,
    "message": "All connections restarted successfully",
    "timestamp": "2025-01-XX...",
    "notification": {...},
    "delay": 10000
  }
  ```

##### `POST /api/v1/system/websocket/connect`
- **Controller:** `SystemController`
- **Rate Limit:** Default
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Manually trigger WebSocket connection
- **Dependencies:**
  - `DhanHQWebSocketService` - Connect to DhanHQ
  - `SupabaseService` - Get user credentials
- **Response:**
  ```json
  {
    "success": true,
    "message": "WebSocket connection established",
    "status": {
      "connected": true,
      "subscribedCount": 0
    },
    "timestamp": "2025-01-XX..."
  }
  ```

#### 2. Market Endpoints

##### `GET /api/v1/market/status`
- **Controller:** `MarketController`
- **Rate Limit:** 180 requests/minute
- **Cache:** 30 seconds
- **Description:** Get current market status
- **Dependencies:** `MarketService`
- **Response:**
  ```json
  {
    "success": true,
    "data": {
      "exchange": "NSE",
      "timezone": "Asia/Kolkata",
      "marketOpen": "09:15",
      "marketClose": "15:30",
      "isOpen": true,
      "currentTime": "2025-01-XX...",
      "istTime": "30/11/2025, 11:30:00 am"
    },
    "timestamp": "2025-01-XX..."
  }
  ```

##### `GET /api/v1/market/time`
- **Controller:** `MarketController`
- **Rate Limit:** 180 requests/minute
- **Cache:** 5 seconds
- **Description:** Get current market time
- **Dependencies:** `MarketService`
- **Response:**
  ```json
  {
    "success": true,
    "data": {
      "currentTime": "2025-01-XX...",
      "istTime": "30/11/2025, 11:30:00 am",
      "isMarketOpen": true,
      "timeUntilChange": {...}
    },
    "timestamp": "2025-01-XX..."
  }
  ```

##### `POST /api/v1/market/instruments/:exchangeSegment`
- **Controller:** `MarketController`
- **Rate Limit:** 60 requests/minute
- **Cache:** 5 minutes
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Search instruments from DhanHQ
- **Dependencies:**
  - `MarketService` - Search instruments
  - `SupabaseService` - Get user DhanHQ credentials
- **Request Body:**
  ```json
  {
    "symbol": "CRUDEOIL",
    "name": "Crude Oil",
    "securityId": 462523,
    "tradingSymbol": "CRUDEOIL",
    "displayname": "Crude Oil"
  }
  ```
- **Response:**
  ```json
  {
    "success": true,
    "data": [...],
    "count": 10,
    "exchangeSegment": "MCX_COM",
    "filters": {...},
    "timestamp": "2025-01-XX..."
  }
  ```

##### `GET /api/v1/market/primary-instrument`
- **Controller:** `MarketController`
- **Rate Limit:** 60 requests/minute
- **Cache:** 5 minutes
- **Description:** Get primary instrument configuration
- **Dependencies:** None (reads from constants)
- **Response:**
  ```json
  {
    "success": true,
    "data": {
      "ExchangeSegment": "MCX_COM",
      "SecurityId": 462523,
      ...
    },
    "timestamp": "2025-01-XX..."
  }
  ```

##### Legacy Market Endpoints

##### `GET /api/status`
- **Controller:** `ApiController` (Legacy)
- **Rate Limit:** 180 requests/minute
- **Cache:** 30 seconds
- **Description:** Legacy market status endpoint
- **Dependencies:** `MarketService`
- **Response:**
  ```json
  {
    "status": "running",
    "timestamp": "2025-01-XX...",
    "timezone": "Asia/Kolkata",
    "market": {
      "exchange": "NSE",
      "open": "09:15",
      "close": "15:30"
    }
  }
  ```

##### `GET /api/market-time`
- **Controller:** `ApiController` (Legacy)
- **Rate Limit:** 180 requests/minute
- **Cache:** 5 seconds
- **Description:** Legacy market time endpoint
- **Dependencies:** `MarketService`
- **Response:**
  ```json
  {
    "currentTime": "2025-01-XX...",
    "istTime": "30/11/2025, 11:30:00 am",
    "isMarketOpen": true,
    "marketHours": {
      "open": "09:15",
      "close": "15:30"
    }
  }
  ```

#### 3. Portfolio Endpoints

##### `GET /api/v1/portfolio/positions`
- **Controller:** `PortfolioController`
- **Rate Limit:** 60 requests/minute
- **Cache:** 10 seconds
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Get portfolio positions from DhanHQ
- **Dependencies:**
  - `PortfolioService` - Fetch positions from DhanHQ
  - `SupabaseService` - Get user credentials, create notifications on error
- **Response:**
  ```json
  {
    "success": true,
    "data": {
      "totalValue": 100000,
      "totalPnl": 5000,
      "totalPnlPercentage": 5.0,
      "positionsCount": 5,
      "positions": [...]
    },
    "timestamp": "2025-01-XX..."
  }
  ```
- **Error Handling:** Creates notification if DhanHQ token is invalid/expired

##### `GET /api/v1/positions`
- **Controller:** `PositionsController` (Alias)
- **Rate Limit:** 60 requests/minute
- **Cache:** 10 seconds
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Alias for `/api/v1/portfolio/positions`
- **Dependencies:** Same as above

##### `GET /api/portfolio`
- **Controller:** `ApiController` (Legacy)
- **Rate Limit:** 60 requests/minute
- **Cache:** 10 seconds
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Legacy portfolio endpoint
- **Dependencies:** `PortfolioService`
- **Response:**
  ```json
  {
    "portfolio": {...},
    "timestamp": "2025-01-XX..."
  }
  ```

#### 4. Orders Endpoints

##### `GET /api/v1/orders`
- **Controller:** `OrdersController`
- **Rate Limit:** 60 requests/minute
- **Cache:** 10 seconds
- **Description:** Get current day's orders from database
- **Dependencies:** `OrdersService`
- **Response:**
  ```json
  {
    "success": true,
    "data": {
      "totalOrders": 10,
      "orders": [...]
    },
    "timestamp": "2025-01-XX..."
  }
  ```

##### `POST /api/v1/orders/sync`
- **Controller:** `OrdersController`
- **Rate Limit:** 10 requests/minute
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Sync orders from DhanHQ API to database
- **Dependencies:**
  - `OrdersService` - Fetch and save orders
  - `OrdersPollingService` - Start polling after sync
  - `SupabaseService` - Get user credentials
- **Response:**
  ```json
  {
    "success": true,
    "data": {
      "totalFetched": 20,
      "buyOrdersCount": 15,
      "savedCount": 10,
      "updatedCount": 5
    },
    "message": "Successfully synced...",
    "timestamp": "2025-01-XX..."
  }
  ```

##### `PATCH /api/v1/orders/:orderId`
- **Controller:** `OrdersController`
- **Rate Limit:** 30 requests/minute
- **Description:** Update swing data for an order
- **Dependencies:** `OrdersService`
- **Request Body:**
  ```json
  {
    "s1_sp_data": 5000,
    "s2_sp_data": 5500,
    "is_s2": false
  }
  ```
- **Response:**
  ```json
  {
    "success": true,
    "message": "Order swing data updated successfully",
    "timestamp": "2025-01-XX..."
  }
  ```

##### `POST /api/v1/orders/:orderId/stop-comparing`
- **Controller:** `OrdersController`
- **Rate Limit:** 30 requests/minute
- **Description:** Stop comparing swing values for an order
- **Dependencies:** `MarketFeedWorkerService`
- **Response:**
  ```json
  {
    "success": true,
    "message": "Comparison stopped successfully",
    "timestamp": "2025-01-XX..."
  }
  ```

#### 5. Profile Endpoints

##### `GET /api/v1/profile/dhan-credentials`
- **Controller:** `ProfileController`
- **Rate Limit:** 60 requests/minute
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Get user's DhanHQ credentials
- **Dependencies:** `SupabaseService`
- **Response:**
  ```json
  {
    "success": true,
    "data": {
      "dhan_access_token": "encrypted_token",
      "dhan_client_id": "client_id",
      "dhan_token_validity": "2025-12-31"
    },
    "timestamp": "2025-01-XX..."
  }
  ```

##### `PUT /api/v1/profile/dhan-credentials`
- **Controller:** `ProfileController`
- **Rate Limit:** 10 requests/minute
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Update user's DhanHQ credentials
- **Dependencies:** `SupabaseService` (encryption/decryption)
- **Request Body:**
  ```json
  {
    "dhan_access_token": "new_token",
    "dhan_client_id": "client_id",
    "dhan_token_validity": "2025-12-31"
  }
  ```
- **Response:**
  ```json
  {
    "success": true,
    "message": "DhanHQ credentials updated successfully",
    "timestamp": "2025-01-XX..."
  }
  ```

##### `GET /api/v1/profile/dhan-profile`
- **Controller:** `ProfileController`
- **Rate Limit:** 60 requests/minute
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Get user's DhanHQ profile
- **Dependencies:**
  - `SupabaseService` - Get credentials
  - DhanHQ REST API - Fetch profile
- **Response:**
  ```json
  {
    "success": true,
    "data": {...},
    "timestamp": "2025-01-XX..."
  }
  ```

#### 6. Database Endpoints

##### `GET /api/v1/database/status`
- **Controller:** `DatabaseController`
- **Rate Limit:** Default
- **Description:** Get Supabase database connection status
- **Dependencies:** `SupabaseService`
- **Response:**
  ```json
  {
    "success": true,
    "data": {
      "connected": true,
      "service": "supabase"
    },
    "timestamp": "2025-01-XX..."
  }
  ```

##### `GET /api/v1/database/market-history`
- **Controller:** `DatabaseController`
- **Rate Limit:** 60 requests/minute
- **Cache:** 60 seconds
- **Description:** Get market status history
- **Dependencies:** `SupabaseService`
- **Query Parameters:**
  - `limit` (optional): Number of records (default: 100, max: 1000)
- **Response:**
  ```json
  {
    "success": true,
    "data": [...],
    "count": 100,
    "timestamp": "2025-01-XX..."
  }
  ```

##### `GET /api/v1/database/trading-logs`
- **Controller:** `DatabaseController`
- **Rate Limit:** 60 requests/minute
- **Cache:** 30 seconds
- **Description:** Get trading activity logs
- **Dependencies:** `SupabaseService`
- **Query Parameters:**
  - `limit` (optional): Number of records (default: 100, max: 1000)
- **Response:**
  ```json
  {
    "success": true,
    "data": [...],
    "count": 100,
    "timestamp": "2025-01-XX..."
  }
  ```

##### `GET /api/v1/database/system-events`
- **Controller:** `DatabaseController`
- **Rate Limit:** 60 requests/minute
- **Cache:** 30 seconds
- **Description:** Get system events and logs
- **Dependencies:** `SupabaseService`
- **Query Parameters:**
  - `limit` (optional): Number of records (default: 100, max: 1000)
  - `eventType` (optional): Filter by event type
- **Response:**
  ```json
  {
    "success": true,
    "data": [...],
    "count": 100,
    "timestamp": "2025-01-XX..."
  }
  ```

#### 7. Notifications Endpoints

##### `GET /api/v1/notifications`
- **Controller:** `NotificationsController`
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Get user notifications
- **Dependencies:** `SupabaseService`
- **Query Parameters:**
  - `limit` (optional): Number of records
  - `offset` (optional): Pagination offset
  - `isRead` (optional): Filter by read status
  - `type` (optional): Filter by type (info, success, warning, error)
- **Response:**
  ```json
  {
    "success": true,
    "data": [...],
    "timestamp": "2025-01-XX..."
  }
  ```

##### `GET /api/v1/notifications/unread-count`
- **Controller:** `NotificationsController`
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Get unread notification count
- **Dependencies:** `SupabaseService`
- **Response:**
  ```json
  {
    "success": true,
    "data": {
      "count": 5
    },
    "timestamp": "2025-01-XX..."
  }
  ```

##### `POST /api/v1/notifications`
- **Controller:** `NotificationsController`
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Create a new notification
- **Dependencies:** `SupabaseService`
- **Request Body:**
  ```json
  {
    "message": "Notification message",
    "type": "info",
    "title": "Notification Title",
    "metadata": {...}
  }
  ```
- **Response:**
  ```json
  {
    "success": true,
    "data": {...},
    "message": "Notification created successfully",
    "timestamp": "2025-01-XX..."
  }
  ```

##### `PUT /api/v1/notifications/:id/read`
- **Controller:** `NotificationsController`
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Mark notification as read
- **Dependencies:** `SupabaseService`
- **Response:**
  ```json
  {
    "success": true,
    "data": {...},
    "message": "Notification marked as read",
    "timestamp": "2025-01-XX..."
  }
  ```

##### `PUT /api/v1/notifications/read-all`
- **Controller:** `NotificationsController`
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Mark all notifications as read
- **Dependencies:** `SupabaseService`
- **Response:**
  ```json
  {
    "success": true,
    "message": "All notifications marked as read",
    "timestamp": "2025-01-XX..."
  }
  ```

##### `DELETE /api/v1/notifications/:id`
- **Controller:** `NotificationsController`
- **Auth Required:** Yes (SupabaseAuthGuard)
- **Description:** Delete a notification
- **Dependencies:** `SupabaseService`
- **Response:**
  ```json
  {
    "success": true,
    "message": "Notification deleted successfully",
    "timestamp": "2025-01-XX..."
  }
  ```

---

## Frontend API Calls

### Hooks & Components

#### 1. `useMarketData` Hook
**File:** `app/hooks/useMarketData.ts`

**API Calls:**
- `GET /api/status` (Legacy)
  - **Frequency:** Every 30 seconds (polling)
  - **Cache:** 10 seconds (prevents duplicate calls)
  - **Purpose:** Get market status and connection state
  - **Error Handling:** 
    - Tracks consecutive failures
    - Only shows disconnected after 2+ failures
    - Debounced visibility change handler (2 seconds)

- `GET /api/market-time` (Legacy)
  - **Frequency:** On mount, visibility change (debounced), market open/close times
  - **Cache:** 5 seconds
  - **Purpose:** Get current market time
  - **Error Handling:** Silent failures (expected if server down)

**Used By:**
- `app/page.tsx` (Home page)
- `app/components/ConnectionBanner.tsx`
- `app/components/Header.tsx`
- `app/trade/page.tsx`
- `app/profile/page.tsx`
- `app/notifications/page.tsx`

#### 2. `usePortfolioData` Hook
**File:** `app/hooks/usePortfolioData.ts`

**API Calls:**
- `GET /api/v1/portfolio/positions`
  - **Frequency:** On mount, every 30 seconds (polling), visibility change (debounced)
  - **Cache:** 15 seconds
  - **Auth:** Required (Bearer token)
  - **Purpose:** Get portfolio positions
  - **Error Handling:** Shows error message, allows retry

**Used By:**
- `app/components/PortfolioCard.tsx`
- `app/page.tsx` (Home page)

#### 3. `useOrdersDataGlobal` Hook
**File:** `app/hooks/useOrdersDataGlobal.ts`

**API Calls:**
- `GET /api/v1/orders`
  - **Frequency:** On mount, every 30 seconds (fallback polling)
  - **Purpose:** Get orders from database
  - **Real-time Updates:** Via WebSocket (see WebSocket section)

**Used By:**
- `app/trade/page.tsx`

#### 4. `useMarketDataForOrders` Hook
**File:** `app/hooks/useMarketDataForOrders.ts`

**WebSocket Usage:**
- Uses global WebSocket context
- Subscribes to market data for order instruments
- **Real-time Updates:** Via WebSocket (see WebSocket section)

**Used By:**
- `app/trade/page.tsx`

#### 5. `useDhanProfile` Hook
**File:** `app/hooks/useDhanProfile.ts`

**API Calls:**
- `GET /api/v1/profile/dhan-profile`
  - **Frequency:** On mount, manual refresh
  - **Auth:** Required
  - **Purpose:** Get DhanHQ profile information

**Used By:**
- `app/components/DhanAPIDashboard.tsx`
- `app/profile/page.tsx`

#### 6. `useDhanCredentials` Hook
**File:** `app/hooks/useDhanCredentials.ts`

**API Calls:**
- `GET /api/v1/profile/dhan-credentials`
  - **Frequency:** On mount
  - **Auth:** Required
  - **Purpose:** Get encrypted DhanHQ credentials

- `PUT /api/v1/profile/dhan-credentials`
  - **Frequency:** On user update
  - **Auth:** Required
  - **Purpose:** Update DhanHQ credentials

**Used By:**
- `app/components/DhanAPIDashboard.tsx`
- `app/profile/page.tsx`

#### 7. `useNotifications` Hook
**File:** `app/hooks/useNotifications.ts`

**API Calls:**
- `GET /api/v1/notifications`
  - **Frequency:** On mount, every 30 seconds (polling)
  - **Auth:** Required
  - **Purpose:** Get user notifications

- `GET /api/v1/notifications/unread-count`
  - **Frequency:** On mount, every 30 seconds
  - **Auth:** Required
  - **Purpose:** Get unread count

- `PUT /api/v1/notifications/:id/read`
  - **Frequency:** On user action
  - **Auth:** Required
  - **Purpose:** Mark notification as read

- `PUT /api/v1/notifications/read-all`
  - **Frequency:** On user action
  - **Auth:** Required
  - **Purpose:** Mark all as read

- `DELETE /api/v1/notifications/:id`
  - **Frequency:** On user action
  - **Auth:** Required
  - **Purpose:** Delete notification

**Used By:**
- `app/components/NotificationBar.tsx`
- `app/notifications/page.tsx`

#### 8. `useGoldData` Hook
**File:** `app/hooks/useGoldData.ts`

**API Calls:**
- `GET /api/gold/data` (if exists)
  - **Frequency:** Every 2 seconds (polling)
  - **Purpose:** Get gold price data

**Used By:**
- Various components (if implemented)

---

## WebSocket Connections

### Architecture

```
Frontend (Socket.IO Client)
    ↓
WebSocketContext (Global Context)
    ↓
Socket.IO Connection to /market namespace
    ↓
Backend MarketGateway
    ↓
DhanHQWebSocketService
    ↓
DhanHQ WebSocket (ws library)
```

### Frontend WebSocket Implementation

#### Global WebSocket Context
**File:** `app/contexts/WebSocketContext.tsx`

**Connection Details:**
- **URL:** `http://localhost:3000/market` (dev) or configured URL
- **Namespace:** `/market`
- **Transport:** WebSocket with polling fallback
- **Reconnection:** Automatic (5 attempts, 1-5 second delays)
- **Lifecycle:** 
  - Connects when user is authenticated
  - Stays connected across page navigations
  - Disconnects only on killswitch or unmount

**Events Emitted:**
- `start-order-polling` - Start order polling for user
- `stop-order-polling` - Stop order polling for user
- `subscribe` - Subscribe to market data (via hooks)
- `unsubscribe` - Unsubscribe from market data (via hooks)

**Events Received:**
- `connect` - Connection established
- `disconnect` - Connection lost
- `connect_error` - Connection error
- `error` - Socket error
- `connection-status` - Connection status update
- `new_order` - New order received (from OrdersPollingService)
- `order_update` - Order update received
- `tp1-hit` - TP1 target hit
- `tp2-hit` - TP2 target hit
- `ticker-data` - Ticker market data
- `quote-data` - Quote market data
- `full-data` - Full market data
- `subscribed` - Subscription confirmed
- `unsubscribed` - Unsubscription confirmed

**Used By:**
- All components via `useWebSocket()` hook
- `app/components/NotificationBar.tsx` - TP1/TP2 events
- `app/hooks/useOrdersDataGlobal.ts` - Order updates
- `app/hooks/useMarketDataForOrders.ts` - Market data

### Backend WebSocket Implementation

#### MarketGateway
**File:** `src/websocket/market.gateway.ts`

**Connection Details:**
- **Namespace:** `/market`
- **CORS:** Configured for localhost:3000, localhost:3001, and production URL
- **Transport:** WebSocket with polling fallback

**Client → Server Events:**

1. **`subscribe`**
   - **Payload:**
     ```json
     {
       "userId": "user_id",
       "symbol": "CRUDEOIL",
       "exchangeSegment": "MCX_COM",
       "securityId": 462523,
       "requestCode": 15
     }
     ```
   - **Logic:**
     - Validates instrument
     - Ensures DhanHQ WebSocket is connected (connects if not)
     - Subscribes to instrument in DhanHQ
     - Tracks subscription per client
     - Emits `subscribed` confirmation
   - **Dependencies:**
     - `DhanHQWebSocketService` - Subscribe to instrument
     - `SupabaseService` - Get user credentials (if needed)

2. **`unsubscribe`**
   - **Payload:**
     ```json
     {
       "symbol": "CRUDEOIL",
       "exchangeSegment": "MCX_COM",
       "securityId": 462523
     }
     ```
   - **Logic:**
     - Unsubscribes from instrument
     - Removes from client subscription tracking
     - Emits `unsubscribed` confirmation
   - **Dependencies:**
     - `DhanHQWebSocketService` - Unsubscribe from instrument

3. **`start-order-polling`**
   - **Payload:**
     ```json
     {
       "userId": "user_id"
     }
     ```
   - **Logic:**
     - Starts order polling for user
     - Stores userId mapping
   - **Dependencies:**
     - `OrdersPollingService` - Start polling

4. **`stop-order-polling`**
   - **Payload:**
     ```json
     {
       "userId": "user_id"
     }
     ```
   - **Logic:**
     - Stops order polling for user
   - **Dependencies:**
     - `OrdersPollingService` - Stop polling

5. **`get-status`**
   - **Payload:** None
   - **Logic:**
     - Returns current connection status
   - **Dependencies:**
     - `DhanHQWebSocketService` - Get status

**Server → Client Events:**

1. **`connection-status`**
   - Emitted on connection, status changes
   - **Payload:**
     ```json
     {
       "connected": true,
       "subscribedCount": 5
     }
     ```

2. **`subscribed`**
   - Emitted after successful subscription
   - **Payload:**
     ```json
     {
       "instrument": {
         "exchangeSegment": "MCX_COM",
         "securityId": 462523
       },
       "requestCode": 15
     }
     ```

3. **`unsubscribed`**
   - Emitted after successful unsubscription
   - **Payload:**
     ```json
     {
       "instrument": {
         "exchangeSegment": "MCX_COM",
         "securityId": 462523
       }
     }
     ```

4. **`ticker-data`**
   - Real-time ticker market data
   - **Payload:** TickerPacketDto

5. **`quote-data`**
   - Real-time quote market data
   - **Payload:** QuotePacketDto

6. **`full-data`**
   - Real-time full market data
   - **Payload:** FullPacketDto

7. **`new_order`**
   - New order received from DhanHQ
   - **Payload:**
     ```json
     {
       "type": "new_order",
       "orderId": "order_id",
       "order": {...},
       "timestamp": "2025-01-XX..."
     }
     ```

8. **`order_update`**
   - Order status update
   - **Payload:**
     ```json
     {
       "type": "order_update",
       "orderId": "order_id",
       "order": {...},
       "previous": {...},
       "timestamp": "2025-01-XX..."
     }
     ```

9. **`tp1-hit`**
   - TP1 target hit notification
   - **Payload:**
     ```json
     {
       "orderId": "order_id",
       "spotPrice": 5000,
       "swingValue": 5000,
       "tradingSymbol": "CRUDEOIL",
       "message": "TP1 hit message",
       "timestamp": "2025-01-XX..."
     }
     ```

10. **`tp2-hit`**
    - TP2 target hit notification
    - **Payload:**
      ```json
      {
        "orderId": "order_id",
        "spotPrice": 5500,
        "swingValue": 5500,
        "tradingSymbol": "CRUDEOIL",
        "message": "TP2 hit message",
        "timestamp": "2025-01-XX..."
      }
      ```

11. **`error`**
    - Error messages
    - **Payload:**
      ```json
      {
        "message": "Error description"
      }
      ```

#### DhanHQWebSocketService
**File:** `src/services/dhanhq-websocket.service.ts`

**Connection Details:**
- **Protocol:** WebSocket (ws library)
- **URL:** `wss://api-feed.dhan.co/feed`
- **Authentication:** Token and Client ID in URL query params
- **Data Format:** Binary packets
- **Reconnection:** Automatic with exponential backoff

**Connection Flow:**
1. Service receives `connect(userId)` call
2. Fetches user credentials from Supabase
3. Builds WebSocket URL with token and client ID
4. Establishes WebSocket connection
5. Sends ping/pong to keep connection alive
6. Parses binary market data packets
7. Converts to JSON and notifies callbacks
8. Handles reconnection on disconnect

**Subscription Management:**
- Tracks subscribed instruments
- Prevents duplicate subscriptions
- Handles subscription requests
- Manages unsubscribe requests

**Data Parsing:**
- Parses binary packets based on response code
- Supports: Ticker (2), Quote (4), Full (8), OI Data (5), Prev Close (6)
- Converts to DTOs for type safety

**Dependencies:**
- `SupabaseService` - Get user credentials
- `config` - WebSocket configuration

---

## Service Dependencies

### Backend Services

#### 1. CacheService
**File:** `src/services/cache.service.ts`

**Purpose:** In-memory caching for API responses

**Dependencies:** None (uses Node Cache)

**Used By:**
- All controllers (via `@CacheTTL` decorator)
- `SystemController` - Cache statistics

#### 2. MarketService
**File:** `src/services/market.service.ts`

**Purpose:** Market status and time calculations

**Dependencies:**
- None (calculates based on timezone)

**Used By:**
- `MarketController`
- `ApiController` (Legacy)

#### 3. PortfolioService
**File:** `src/services/portfolio.service.ts`

**Purpose:** Fetch portfolio positions from DhanHQ

**Dependencies:**
- `SupabaseService` - Get user DhanHQ credentials
- DhanHQ REST API - Fetch positions

**Used By:**
- `PortfolioController`
- `PositionsController`
- `ApiController` (Legacy)

#### 4. OrdersService
**File:** `src/services/orders.service.ts`

**Purpose:** Manage orders in database

**Dependencies:**
- `SupabaseService` - Database operations, get credentials
- DhanHQ REST API - Fetch orders

**Used By:**
- `OrdersController`

#### 5. OrdersPollingService
**File:** `src/services/orders-polling.service.ts`

**Purpose:** Poll DhanHQ for order updates

**Dependencies:**
- `OrdersService` - Fetch and update orders
- `SupabaseService` - Get user credentials
- `MarketGateway` - Emit WebSocket events

**Used By:**
- `MarketGateway` (via setter injection)
- `OrdersController` - Start/stop polling

**Polling Logic:**
- Polls every 30 seconds per user
- Fetches orders from DhanHQ
- Compares with database
- Emits `new_order` and `order_update` events via WebSocket

#### 6. DhanHQWebSocketService
**File:** `src/services/dhanhq-websocket.service.ts`

**Purpose:** Manage DhanHQ WebSocket connection

**Dependencies:**
- `SupabaseService` - Get user credentials
- `config` - WebSocket configuration

**Used By:**
- `MarketGateway` - Bridge to frontend
- `SystemController` - Connection status

**Features:**
- Single connection per user
- Binary packet parsing
- Automatic reconnection
- Ping/pong keepalive
- Subscription management

#### 7. SupabaseService
**File:** `src/services/supabase.service.ts`

**Purpose:** Database operations and user management

**Dependencies:**
- Supabase Client (PostgreSQL)

**Used By:**
- All controllers and services
- User profile management
- Notification management
- Order storage
- Credential encryption/decryption

**Key Methods:**
- `getUserProfile(userId)` - Get user profile
- `getDhanCredentials(userId)` - Get encrypted credentials
- `updateDhanCredentials(userId, credentials)` - Update credentials
- `createNotification(userId, notification)` - Create notification
- `getNotifications(userId, filters)` - Get notifications
- `markNotificationAsRead(notificationId, userId)` - Mark as read
- `getOrders(userId)` - Get orders from database
- `saveOrder(order)` - Save order to database
- `updateOrder(orderId, data)` - Update order

#### 8. MarketFeedWorkerService
**File:** `src/services/market-feed-worker.service.ts`

**Purpose:** Monitor spot prices and compare with swing values

**Dependencies:**
- `DhanHQWebSocketService` - Subscribe to market data
- `OrdersService` - Get orders with swing values
- `SupabaseService` - Create notifications
- `MarketGateway` - Emit TP1/TP2 events

**Logic:**
- Monitors orders with swing values
- Subscribes to spot price instruments
- Compares spot price with swing values
- Emits `tp1-hit` or `tp2-hit` events when targets are hit
- Creates notifications in database

#### 9. SwingEventsService
**File:** `src/services/swing-events.service.ts`

**Purpose:** Handle swing event logic

**Dependencies:**
- `SupabaseService` - Database operations
- `MarketFeedWorkerService` - Price monitoring

**Used By:**
- Various controllers

---

## System Health Monitoring

### Health Check Endpoints

1. **`GET /health`** - Simple health check (no dependencies)
2. **`GET /api/v1/system/health`** - Detailed health with uptime and memory
3. **`GET /api/v1/system/stats`** - Comprehensive statistics
4. **`GET /api/v1/system/websocket/status`** - WebSocket connection status
5. **`GET /api/v1/database/status`** - Database connection status

### Monitoring Metrics

**System Metrics:**
- Uptime (process.uptime())
- Memory usage (RSS, heap)
- CPU usage

**Cache Metrics:**
- Cache hits/misses
- Hit rate percentage
- Number of cached keys

**WebSocket Metrics:**
- Connection status (connected/disconnected)
- Number of subscribed instruments
- Active client connections

**Database Metrics:**
- Connection status
- Query performance (via Supabase)

### Frontend Health Monitoring

**ConnectionBanner Component:**
- Monitors `useMarketData` connection status
- Shows banner only on sustained disconnection (2+ seconds)
- Prevents flickering on transient errors

**Error Handling:**
- Consecutive failure tracking (2 failures before showing error)
- Debounced visibility change handlers
- Cache-based request deduplication

---

## Connection Flow Diagrams

### Market Data Flow

```
Frontend Component
    ↓ useMarketDataForOrders hook
    ↓ subscribe() call
Socket.IO Client (WebSocketContext)
    ↓ emit('subscribe', {...})
Backend MarketGateway
    ↓ handleSubscribe()
    ↓ DhanHQWebSocketService.subscribe()
DhanHQ WebSocket
    ↓ Binary market data packets
DhanHQWebSocketService
    ↓ Parse binary → JSON
    ↓ Notify callbacks
MarketGateway
    ↓ Broadcast to subscribed clients
Socket.IO Client
    ↓ Receive 'ticker-data' / 'quote-data' / 'full-data'
Frontend Hook
    ↓ Update state
Component Re-renders
```

### Order Updates Flow

```
OrdersPollingService (Backend)
    ↓ Poll DhanHQ API every 30s
    ↓ Compare with database
    ↓ Detect new/updated orders
MarketGateway
    ↓ emit('new_order') / emit('order_update')
Socket.IO Client
    ↓ Receive events
useOrdersDataGlobal hook
    ↓ Update orders state
Trade Page Component
    ↓ Re-render with new data
```

### TP1/TP2 Hit Flow

```
MarketFeedWorkerService (Backend)
    ↓ Monitor spot prices
    ↓ Compare with swing values
    ↓ Detect TP1/TP2 hit
MarketGateway
    ↓ emit('tp1-hit') / emit('tp2-hit')
Socket.IO Client
    ↓ Receive events
NotificationBar Component
    ↓ Display notification
    ↓ Auto-hide after 15 seconds
```

---

## Error Handling & Recovery

### Backend Error Handling

**API Errors:**
- Standardized error responses with notifications
- HTTP status codes (400, 401, 404, 500, 502, 503)
- Error messages in response body
- Notification creation for user-facing errors

**WebSocket Errors:**
- Error events emitted to clients
- Automatic reconnection with exponential backoff
- Connection status updates
- Graceful degradation

**Database Errors:**
- Connection retry logic
- Error logging
- Graceful fallbacks

### Frontend Error Handling

**API Call Errors:**
- Consecutive failure tracking
- Debounced retries
- Cache-based deduplication
- User-friendly error messages

**WebSocket Errors:**
- Automatic reconnection
- Connection status monitoring
- Fallback to polling if WebSocket fails
- Error state management

**Recovery Mechanisms:**
- Automatic reconnection for WebSocket
- Polling fallback for critical data
- Cache to prevent unnecessary requests
- Debouncing to prevent request storms

---

## Rate Limiting

### Default Limits
- **Default:** 120 requests per minute
- **Lenient (Market endpoints):** 180 requests per minute
- **Strict (Write operations):** 10-30 requests per minute

### Caching Strategy
- **Market Status:** 30 seconds
- **Market Time:** 5 seconds
- **Portfolio:** 10 seconds
- **Orders:** 10 seconds
- **Instruments:** 5 minutes
- **Database queries:** 30-60 seconds

---

## Authentication & Authorization

### Supabase Authentication
- JWT tokens in Authorization header
- `SupabaseAuthGuard` for protected endpoints
- User ID extracted from token via `@CurrentUserId()` decorator

### DhanHQ Credentials
- Stored encrypted in Supabase
- Retrieved per-user for API calls
- Token validity tracking
- Automatic notification on token expiry

---

## Dependencies Summary

### External Dependencies

1. **DhanHQ REST API**
   - Portfolio positions
   - Orders
   - Profile information
   - Instrument search

2. **DhanHQ WebSocket API**
   - Real-time market data
   - Binary packet format
   - Token-based authentication

3. **Supabase (PostgreSQL)**
   - User profiles
   - Orders storage
   - Notifications
   - System events
   - Trading logs

### Internal Dependencies

**Service Dependency Graph:**
```
Controllers
    ↓
Services
    ├─→ SupabaseService (all services)
    ├─→ CacheService (all controllers)
    ├─→ DhanHQWebSocketService (MarketGateway, SystemController)
    ├─→ OrdersService (OrdersController, OrdersPollingService)
    ├─→ PortfolioService (PortfolioController)
    ├─→ MarketService (MarketController)
    └─→ MarketFeedWorkerService (OrdersController)
```

---

## Performance Optimizations

### Caching
- In-memory cache for frequently accessed data
- TTL-based expiration
- Cache statistics tracking

### Request Optimization
- Debouncing for visibility change handlers
- Cache-based request deduplication
- Polling intervals optimized per data type

### WebSocket Optimization
- Single connection per user
- Shared subscriptions (multiple clients, one DhanHQ subscription)
- Efficient binary packet parsing
- Automatic reconnection

---

## Logging & Debugging

### Backend Logging
- NestJS Logger for all services
- Connection status logs
- Error logs with stack traces
- Subscription tracking logs

### Frontend Logging
- Console logs for WebSocket events
- Error logging in hooks
- Connection status logging
- API call logging

---

## Future Enhancements

1. **Metrics Dashboard**
   - Real-time connection monitoring
   - API call statistics
   - Error rate tracking
   - Performance metrics

2. **Health Alerts**
   - Email/SMS notifications on critical failures
   - Automated recovery attempts
   - Health status dashboard

3. **Connection Pooling**
   - Optimize database connections
   - WebSocket connection pooling
   - Resource usage monitoring

---

**End of Documentation**


# Swing TP Monitoring Implementation

## Overview
This implementation adds real-time monitoring of swing values against spot prices. When a swing value (TP1 or TP2) is hit, the system logs "TP1 HIT ============" and updates the database.

## Architecture

### Components

1. **Database Schema** (`supabase/migrations/004_add_tp_hit_columns.sql`)
   - Added `is_tp1_hit` (BOOLEAN) column
   - Added `is_tp2_hit` (BOOLEAN) column
   - Added `tp1_hit_at` (TIMESTAMPTZ) column
   - Added `tp2_hit_at` (TIMESTAMPTZ) column
   - Added indexes for active TP monitoring

2. **SwingEventsService** (`src/services/swing-events.service.ts`)
   - Event emitter for `swing:updated` events
   - Uses Node.js EventEmitter for broadcasting
   - Emits events when swing data is saved/updated

3. **OrdersService** (`src/services/orders.service.ts`)
   - Updated `updateOrderSwingData()` to emit `swing:updated` events
   - Emits event with order details, swing values, and exchange segment info

4. **MarketFeedWorkerService** (`src/services/market-feed-worker.service.ts`)
   - Listens to `swing:updated` events
   - Listens to market data from DhanHQ WebSocket
   - Compares spot prices with swing values
   - Updates database when TP1/TP2 is hit
   - Implements safety features (locks, idempotency)

## Flow

1. **Swing Update Flow:**
   ```
   Frontend saves swing → OrdersService.updateOrderSwingData() 
   → SwingEventsService.emitSwingUpdated() 
   → MarketFeedWorkerService.handleSwingUpdated()
   → Active session added/updated
   ```

2. **Market Data Flow:**
   ```
   DhanHQ WebSocket → MarketFeedWorkerService.handleMarketData()
   → Compare spot price with swing values
   → If match: Update DB, log "TP1 HIT ============"
   → Stop comparison for that order
   ```

## Spot Price Mapping

The system maps orders to their corresponding spot instruments:

- **NSE_FNO orders** → NIFTY spot (IDX_I:13)
- **MCX_COMM/MCX_COM orders** → MCX spot (MCX_COM:462523)
- **NSE_EQ orders** → Order's own securityId (NSE_EQ:{securityId})

## Safety Features

1. **Comparison Locks:**
   - Prevents duplicate processing of the same order
   - Lock expires after 5 seconds
   - 1-second delay before lock release

2. **Idempotency:**
   - Database updates are idempotent
   - TP hit status is checked before processing
   - Once TP1 is hit, comparison stops for that order

3. **Price Tolerance:**
   - Default tolerance: 0.01 (for 2 decimal places)
   - Prevents false positives from minor price fluctuations

4. **Error Handling:**
   - Graceful error handling with logging
   - Database connection checks
   - Retry logic can be added if needed

## Database Updates

When TP1 is hit:
```sql
UPDATE trade_orders 
SET is_tp1_hit = true, tp1_hit_at = NOW() 
WHERE order_id = ?
```

When TP2 is hit:
```sql
UPDATE trade_orders 
SET is_tp2_hit = true, tp2_hit_at = NOW() 
WHERE order_id = ?
```

## Logging

- **TP1 Hit:** `TP1 HIT ============ Order: {orderId}, Spot Price: {price}, S1 Swing: {swing}`
- **TP2 Hit:** `TP2 HIT ============ Order: {orderId}, Spot Price: {price}, S2 Swing: {swing}`
- **Event Emission:** `📢 Emitted swing:updated event for order {orderId}`
- **Session Updates:** `Active session updated: Order {orderId}`

## Test Mode

The service supports test mode:
```typescript
marketFeedWorkerService.setTestMode(true);
```

## Monitoring

Get active sessions count:
```typescript
const count = marketFeedWorkerService.getActiveSessionsCount();
```

Get active sessions (for debugging):
```typescript
const sessions = marketFeedWorkerService.getActiveSessions();
```

## Module Registration

All services are registered in `CoreModule`:
- `SwingEventsService` (Global)
- `MarketFeedWorkerService` (Global)

## Notes

- The worker automatically loads active sessions from the database on startup
- Comparison stops when `is_tp1_hit = true` for an order
- TP2 is only checked if `is_s2 = true` and TP1 has already been hit
- The system uses in-memory sessions for fast lookups
- Market data is received in real-time from DhanHQ WebSocket






# Crudeoil Real-Time Data Setup Guide

This guide explains how to configure the Crudeoil instrument for real-time market data from DhanHQ.

## 📋 Prerequisites

1. DhanHQ account with API access
2. `DHANHQ_ACCESS_TOKEN` and `DHANHQ_CLIENT_ID` configured in `.env`
3. WebSocket dependencies installed (already done)

## 🔍 Step 1: Find Crudeoil SecurityId

The Crudeoil instrument requires a `SecurityId` from DhanHQ. Here's how to find it:

### Option 1: Using DhanHQ Instrument List API

1. Make a GET request to DhanHQ instruments endpoint:
   ```bash
   curl -X GET "https://api.dhan.co/v2/instruments" \
     -H "access-token: YOUR_ACCESS_TOKEN"
   ```

2. Search for "CRUDEOIL" or "CRUDE OIL" in the response
3. Look for the entry with:
   - `ExchangeSegment`: `MCX_COM` (MCX Commodities)
   - `SecurityId`: This is the number you need

### Option 2: Using DhanHQ Documentation

1. Visit: https://dhanhq.co/docs/v2/instruments/
2. Search for Crudeoil in MCX Commodities segment
3. Note the SecurityId

### Option 3: Check DhanHQ Platform

1. Log in to your DhanHQ trading platform
2. Search for "CRUDEOIL" in the market watch
3. Check the instrument details - the SecurityId should be visible

## ⚙️ Step 2: Update Instrument Configuration

Once you have the SecurityId, update the file:

**File:** `src/common/constants/instruments.constants.ts`

```typescript
export const INSTRUMENTS = {
    CRUDEOIL: {
        ExchangeSegment: 'MCX_COM',
        SecurityId: YOUR_SECURITY_ID_HERE, // Update this value
        name: 'Crude Oil',
        symbol: 'CRUDEOIL',
    },
    // ... other instruments
};
```

Replace `YOUR_SECURITY_ID_HERE` with the actual SecurityId you found.

## ✅ Step 3: Verify Configuration

1. Start the backend server:
   ```bash
   npm run dev:backend
   ```

2. Start the frontend:
   ```bash
   npm run dev:frontend
   ```

3. Open the application in your browser
4. Check the Header component - it should display real-time Crudeoil price
5. Check browser console for WebSocket connection logs
6. Check backend logs for DhanHQ WebSocket connection status

## 🐛 Troubleshooting

### Error: "SecurityId not configured"

**Solution:**
- Make sure you've updated `instruments.constants.ts` with the correct SecurityId
- The SecurityId should be a number (not a string)
- Restart the backend server after updating

### Error: "WebSocket not connected"

**Solution:**
- Verify `DHANHQ_ACCESS_TOKEN` and `DHANHQ_CLIENT_ID` are set in `.env`
- Check backend logs for connection errors
- Ensure DhanHQ credentials are valid and not expired

### No data received

**Solution:**
- Verify the SecurityId is correct
- Check if market is open (Crudeoil trades on MCX during market hours)
- Check browser console for WebSocket errors
- Verify backend is receiving data from DhanHQ (check backend logs)

### Connection keeps disconnecting

**Solution:**
- Check your network connection
- Verify DhanHQ WebSocket endpoint is accessible
- Check if you've exceeded connection limits (max 5 connections per user)
- Review backend logs for disconnection reasons

## 📊 Data Types

The application subscribes to **Quote Data** (RequestCode: 2) which includes:
- Last Traded Price (LTP)
- Last Traded Quantity
- Volume
- Day Open/High/Low/Close
- Average Trade Price
- Total Buy/Sell Quantity

## 🔄 Real-Time Updates

Once configured, the Header component will:
- Display real-time Crudeoil price
- Show price change percentage (vs previous close)
- Indicate price direction (up/down) with color coding
- Auto-reconnect if connection is lost

## 📝 Notes

- The SecurityId may change if DhanHQ updates their instrument list
- Market data is only available during market hours
- The WebSocket connection is shared across all frontend clients
- Maximum 5000 instruments can be subscribed per WebSocket connection


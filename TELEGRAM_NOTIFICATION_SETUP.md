# Telegram Notification System Setup Guide

## Overview

The Telegram notification system sends real-time notifications to users via Telegram bot for all application events including:
- System connection status
- Order events (new, status change, filled, cancelled)
- Swing TP hits (TP1 and TP2)

## Prerequisites

1. A Telegram Bot Token (from [@BotFather](https://t.me/botfather))
2. Telegram Chat IDs for each user

## Setup Steps

### 1. Create a Telegram Bot

1. Open Telegram and search for [@BotFather](https://t.me/botfather)
2. Send `/newbot` command
3. Follow the instructions to create your bot
4. Copy the bot token (format: `123456789:ABCdefGHIjklMNOpqrsTUVwxyz`)

### 2. Get Your Chat ID

1. Start a conversation with your bot
2. Send any message to your bot
3. Visit: `https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getUpdates`
4. Look for `"chat":{"id":123456789}` in the response
5. Copy the chat ID (the number, e.g., `123456789`)

### 3. Configure Environment Variables

Add the following to your `.env` file:

```env
TELEGRAM_BOT_TOKEN=your_bot_token_here
```

**Note:** The bot token is shared across all users. Each user will have their own `telegram_chat_id` stored in their profile.

### 4. Run Database Migration

Run the migration to add `telegram_chat_id` column to the profiles table:

```bash
# The migration file is already created at:
# supabase/migrations/008_add_telegram_chat_id.sql
```

If using Supabase CLI:
```bash
supabase migration up
```

Or apply the SQL directly in your Supabase dashboard.

### 5. Set User Chat IDs

For each user, update their profile with their Telegram chat ID. You can do this via:

**Option A: API Endpoint (if you create one)**
```http
PATCH /api/v1/profile
Authorization: Bearer <user_token>
Content-Type: application/json

{
  "telegram_chat_id": "123456789"
}
```

**Option B: Direct Database Update**
```sql
UPDATE profiles 
SET telegram_chat_id = '123456789' 
WHERE id = '<user_id>';
```

**Option C: Update via SupabaseService**
The `SupabaseService.updateProfile()` method now supports `telegram_chat_id`:

```typescript
await supabaseService.updateProfile(userId, {
  telegram_chat_id: '123456789'
});
```

## How It Works

### System Connection Notification

When the system connects to DhanHQ WebSocket:
- Automatically sends `SYSTEM_CONNECTED` message to the user's Telegram

### Order Event Notifications

The system monitors orders and sends notifications for:
- **New Order**: When a new order is detected
- **Status Change**: When order status changes
- **Order Filled**: When order is filled (with quantity and average price)
- **Order Cancelled**: When order is cancelled
- **Order Updated**: When order details are updated

### Swing TP Hit Notifications

When swing target prices are hit:
- **TP1 Hit**: Sends notification with swing value, spot price, and order security price
- **TP2 Hit**: Sends notification with swing value, spot price, and order security price

## Notification Format

### System Connected
```
SYSTEM_CONNECTED
```

### Order Events
```
🆕 New Order
Order ID: ABC123
Symbol: NIFTY
Quantity: 50

Time: 12/01/2025, 10:30:45
```

### TP Hit
```
🎯 TP1 Hit!

Order ID: ABC123
Symbol: NIFTY
Swing Value: ₹19500
Spot Price: ₹19500.50
Order Security Price: ₹19510.25

Time: 12/01/2025, 10:30:45
```

## Multi-User Support

The system supports multiple users:
- **One Bot Token**: Shared across all users (stored in `TELEGRAM_BOT_TOKEN` env var)
- **Multiple Chat IDs**: Each user has their own `telegram_chat_id` in their profile

When an event occurs:
- For user-specific events (system connection, order events): Notification sent to that specific user
- For global events (TP hits): Notification sent to all users with `telegram_chat_id` set

## Troubleshooting

### Notifications Not Sending

1. **Check Bot Token**: Verify `TELEGRAM_BOT_TOKEN` is set correctly in `.env`
2. **Check Chat ID**: Verify user's `telegram_chat_id` is set in their profile
3. **Check Bot Permissions**: Make sure the bot can send messages to the user
4. **Check Logs**: Look for Telegram-related errors in server logs

### Common Errors

- **"Bot token not configured"**: Set `TELEGRAM_BOT_TOKEN` in environment variables
- **"Chat ID not found"**: User's profile doesn't have `telegram_chat_id` set
- **"Failed to send Telegram message"**: Check bot token validity or network connectivity

## API Reference

### TelegramNotificationService Methods

```typescript
// Send system connected notification
await telegramNotificationService.sendSystemConnectedNotification(userId);

// Send order event notification
await telegramNotificationService.sendOrderEventNotification(
  userId,
  'filled',
  {
    orderId: 'ABC123',
    tradingSymbol: 'NIFTY',
    orderStatus: 'FILLED',
    quantity: 50,
    filledQuantity: 50,
    averagePrice: 19500.50
  }
);

// Send TP hit notification
await telegramNotificationService.sendSwingTPHitNotification(
  userId,
  'TP1',
  {
    orderId: 'ABC123',
    tradingSymbol: 'NIFTY',
    swingValue: 19500,
    spotPrice: 19500.50,
    orderSecurityPrice: 19510.25
  }
);

// Send custom notification
await telegramNotificationService.sendCustomNotification(
  userId,
  'Custom Title',
  'Custom message content'
);
```

## Security Notes

1. **Bot Token**: Store securely in environment variables, never commit to version control
2. **Chat IDs**: Stored in database, accessible only to the user (via RLS policies)
3. **Error Handling**: Telegram failures don't affect core application functionality

## Testing

To test the notification system:

1. Set up bot token and chat ID
2. Connect the system (should receive "SYSTEM_CONNECTED")
3. Create/update an order (should receive order event notification)
4. Trigger a TP hit (should receive TP hit notification)

## Support

For issues or questions, check:
- Server logs for detailed error messages
- Telegram Bot API documentation: https://core.telegram.org/bots/api
- Application logs for notification service activity


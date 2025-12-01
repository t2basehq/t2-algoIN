# DhanHQ API Setup Guide

This guide explains how to configure the DhanHQ API integration for the portfolio feature.

## 📋 Prerequisites

1. A DhanHQ account (sign up at https://dhan.co)
2. API access enabled in your DhanHQ account
3. An access token from DhanHQ

## 🔑 Step 1: Get Your DhanHQ Access Token

1. Log in to your DhanHQ account
2. Navigate to API settings or Developer section
3. Generate or copy your access token
4. The token should look like a long alphanumeric string

## ⚙️ Step 2: Configure Environment Variables

Create or update your `.env` file in the project root:

```env
# DhanHQ API Configuration
DHANHQ_API_BASE_URL=https://api.dhan.co
DHANHQ_ACCESS_TOKEN=your_access_token_here
```

**Important:**
- Replace `your_access_token_here` with your actual DhanHQ access token
- Never commit your `.env` file to git (it's already in `.gitignore`)
- Keep your access token secure and private

## ✅ Step 3: Verify Configuration

1. Start the application:
   ```bash
   npm run dev
   ```

2. Check the backend console logs. You should see:
   ```
   📋 Configuration Status:
      DhanHQ API: ✅ Configured
      DhanHQ Base URL: https://api.dhan.co
   ```

3. If you see `❌ Not configured`, check that:
   - Your `.env` file exists in the project root
   - The `DHANHQ_ACCESS_TOKEN` variable is set correctly
   - You've restarted the server after adding the environment variable

## 🐛 Troubleshooting

### Error: "DhanHQ access token not configured"

**Solution:**
- Make sure your `.env` file exists in the project root
- Verify the `DHANHQ_ACCESS_TOKEN` variable is set
- Restart the backend server after adding the token

### Error: "DhanHQ API error: 401"

**Solution:**
- Your access token may be invalid or expired
- Generate a new access token from your DhanHQ account
- Update the `DHANHQ_ACCESS_TOKEN` in your `.env` file
- Restart the server

### Error: "DhanHQ API error: 403"

**Solution:**
- Your API access may not be enabled
- Check your DhanHQ account settings
- Contact DhanHQ support if needed

### No Data Showing

**Possible causes:**
1. You have no open positions in your DhanHQ account
2. The API endpoint is returning an empty array
3. Check the browser console and backend logs for detailed error messages

## 📡 API Endpoints Used

The application uses the following DhanHQ API endpoint:
- `GET https://api.dhan.co/v2/positions` - Fetches current portfolio positions

## 🔍 Testing the API

You can test the API directly using curl:

```bash
curl -X GET "https://api.dhan.co/v2/positions" \
  -H "Content-Type: application/json" \
  -H "access-token: YOUR_ACCESS_TOKEN"
```

## 📝 Notes

- The portfolio data refreshes every 30 seconds automatically
- The API is cached for 10 seconds to reduce API calls
- Rate limiting: 60 requests per minute
- All API calls are logged in the backend console for debugging

## 🆘 Need Help?

If you're still having issues:
1. Check the backend console logs for detailed error messages
2. Verify your access token is valid by testing the API directly
3. Check the browser console for frontend errors
4. Ensure both frontend and backend servers are running


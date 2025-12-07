# Token Encryption Setup Guide

## 🔐 Encryption Implementation

DhanHQ access tokens are now **encrypted** before being stored in the database using AES-256-GCM encryption.

## ⚙️ Environment Variable

Add this to your `.env` file:

```env
# Encryption Key for DhanHQ Tokens
# Generate a strong random key (32+ characters recommended)
ENCRYPTION_KEY=your-strong-random-encryption-key-here-minimum-32-characters
```

### Generate a Strong Encryption Key

You can generate a secure key using:

```bash
# Using Node.js
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or using OpenSSL
openssl rand -hex 32
```

**Important:**
- Keep this key **secret** - never commit it to git
- Use a **different key** for production
- If you change the key, existing encrypted tokens will need to be re-encrypted
- Minimum 32 characters recommended

## 🔒 How It Works

1. **When Saving:**
   - User enters token in frontend form
   - Frontend sends token to backend API
   - Backend encrypts token using AES-256-GCM
   - Encrypted token stored in database

2. **When Fetching:**
   - Backend retrieves encrypted token from database
   - Backend decrypts token
   - Decrypted token returned to frontend (for display/use)

3. **Security:**
   - Each encryption uses a unique salt and IV
   - Authentication tag prevents tampering
   - Tokens are never stored in plain text

## 📝 Database Storage

The `profiles` table stores:
- `dhan_access_token` - **Encrypted** (AES-256-GCM)
- `dhan_client_id` - **Plain text** (less sensitive, numeric ID)

## ✅ What Was Implemented

### Backend:
1. ✅ Encryption utility (`src/common/utils/encryption.util.ts`)
2. ✅ Updated `SupabaseService` to encrypt/decrypt tokens
3. ✅ Profile API endpoints with encryption support

### Frontend:
1. ✅ `useDhanCredentials` hook for API calls
2. ✅ Profile form with token input fields
3. ✅ Form validation and error handling
4. ✅ Success/error messages

## 🚀 Usage

1. **Set Encryption Key:**
   ```env
   ENCRYPTION_KEY=your-generated-key-here
   ```

2. **Restart Backend:**
   ```bash
   npm run dev:backend
   ```

3. **Use Profile Page:**
   - Navigate to `/profile`
   - Enter DhanHQ credentials
   - Click "Save Credentials"
   - Tokens are encrypted and saved to database

## 🔍 Verification

To verify encryption is working:

1. Save a token via the profile page
2. Check database - token should be encrypted (long hex string)
3. Fetch via API - token should be decrypted and readable

## ⚠️ Important Notes

- **Backup your encryption key** - losing it means losing access to encrypted tokens
- **Don't change the key** after tokens are encrypted (unless you re-encrypt all tokens)
- **Use strong key** in production (32+ random characters)
- **Client ID is not encrypted** - it's less sensitive (just a numeric ID)







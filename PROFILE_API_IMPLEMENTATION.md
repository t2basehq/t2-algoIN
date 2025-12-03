# Profile API Implementation Summary

## ✅ What Was Implemented

### 1. **Database Types** (`src/common/types/database.types.ts`)
- Added `Profile` interface with:
  - `id` (UUID, references auth.users)
  - `dhan_access_token` (optional)
  - `dhan_client_id` (optional)
  - `created_at`, `updated_at` timestamps

### 2. **Authentication Guard** (`src/common/guards/supabase-auth.guard.ts`)
- `SupabaseAuthGuard` - Verifies Supabase JWT tokens
- Extracts user from `Authorization: Bearer <token>` header
- Attaches `user` and `userId` to request object
- Throws `UnauthorizedException` if token is invalid

### 3. **Decorators** (`src/common/decorators/current-user.decorator.ts`)
- `@CurrentUser()` - Extracts authenticated user from request
- `@CurrentUserId()` - Extracts authenticated user ID from request
- Used in controllers to get current user without manual extraction

### 4. **Supabase Service Methods** (`src/services/supabase.service.ts`)
Added three new methods:
- `getProfile(userId)` - Get user profile by ID
- `upsertProfile(userId, profileData)` - Create or update profile
- `updateProfile(userId, profileData)` - Update existing profile

### 5. **Profile Controller** (`src/profile/profile.controller.ts`)
Two endpoints:

#### GET `/api/v1/profile/dhan-credentials`
- Returns current user's DhanHQ credentials
- Requires authentication (SupabaseAuthGuard)
- Returns `{ success, data: { dhan_access_token, dhan_client_id }, timestamp }`

#### PUT `/api/v1/profile/dhan-credentials`
- Updates current user's DhanHQ credentials
- Requires authentication (SupabaseAuthGuard)
- Accepts `{ dhan_access_token?, dhan_client_id? }` in body
- Returns updated credentials

### 6. **Profile Module** (`src/profile/profile.module.ts`)
- Imports `DatabaseModule` (provides SupabaseService)
- Exports `ProfileController`
- Registered in `AppModule`

## 🔐 Authentication Flow

1. **Frontend sends request** with `Authorization: Bearer <supabase_jwt_token>`
2. **SupabaseAuthGuard** intercepts request
3. **Guard verifies token** using Supabase client
4. **User extracted** and attached to request
5. **Controller uses** `@CurrentUserId()` to get user ID
6. **Service methods** use user ID to access profile data

## 📝 API Usage Examples

### Get DhanHQ Credentials

```bash
curl -X GET http://localhost:3000/api/v1/profile/dhan-credentials \
  -H "Authorization: Bearer YOUR_SUPABASE_JWT_TOKEN"
```

**Response:**
```json
{
  "success": true,
  "data": {
    "dhan_access_token": "your_token_here",
    "dhan_client_id": "your_client_id_here"
  },
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

### Update DhanHQ Credentials

```bash
curl -X PUT http://localhost:3000/api/v1/profile/dhan-credentials \
  -H "Authorization: Bearer YOUR_SUPABASE_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "dhan_access_token": "new_token_here",
    "dhan_client_id": "new_client_id_here"
  }'
```

**Response:**
```json
{
  "success": true,
  "data": {
    "dhan_access_token": "new_token_here",
    "dhan_client_id": "new_client_id_here"
  },
  "message": "DhanHQ credentials updated successfully",
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

## 🗄️ Database Schema

Make sure your `profiles` table in Supabase has this structure:

```sql
CREATE TABLE profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    dhan_access_token TEXT,
    dhan_client_id VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- Policy: Users can only view/edit their own profile
CREATE POLICY "Users can view own profile"
ON profiles FOR SELECT
USING (auth.uid() = id);

CREATE POLICY "Users can update own profile"
ON profiles FOR UPDATE
USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
ON profiles FOR INSERT
WITH CHECK (auth.uid() = id);
```

## 🔧 Frontend Integration

To use these endpoints from the frontend:

```typescript
// Get current session token
const { data: { session } } = await supabase.auth.getSession();
const token = session?.access_token;

// Get credentials
const response = await fetch('/api/v1/profile/dhan-credentials', {
  headers: {
    'Authorization': `Bearer ${token}`
  }
});

// Update credentials
await fetch('/api/v1/profile/dhan-credentials', {
  method: 'PUT',
  headers: {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    dhan_access_token: 'new_token',
    dhan_client_id: 'new_client_id'
  })
});
```

## ✅ Next Steps

1. **Test the endpoints** using Postman or curl
2. **Create frontend form** in Profile page to update credentials
3. **Update services** (DhanHQWebSocketService, PortfolioService) to fetch tokens from DB
4. **Add caching** for frequently accessed tokens
5. **Add validation** for token format if needed

## 🐛 Troubleshooting

### Issue: "Unauthorized" error
- Check that `Authorization: Bearer <token>` header is present
- Verify token is valid (not expired)
- Check Supabase configuration in `.env`

### Issue: "Profile not found"
- Profile is created automatically on first update
- Check RLS policies allow user to access their profile

### Issue: "Database connection failed"
- Verify `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `.env`
- Check Supabase service is running


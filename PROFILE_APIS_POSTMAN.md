# Profile APIs Documentation & Postman Collection

## Overview

The Profile API endpoints allow you to manage DhanHQ credentials (access token and client ID) for authenticated users. All endpoints require authentication via Supabase JWT token.

**Base URL:** `http://localhost:3000` (development) or your production URL

**API Version:** `/api/v1/profile`

**Authentication:** All endpoints require `Authorization: Bearer <SUPABASE_JWT_TOKEN>` header

---

## API Endpoints

### 1. Get DhanHQ Credentials

Retrieves the current authenticated user's DhanHQ access token and client ID from their profile.

**Endpoint:** `GET /api/v1/profile/dhan-credentials`

**Authentication:** Required (Supabase JWT Token)

**Request Headers:**
```
Authorization: Bearer <YOUR_SUPABASE_JWT_TOKEN>
Content-Type: application/json
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "dhan_access_token": "your_encrypted_token_here",
    "dhan_client_id": "your_client_id_here"
  },
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

**Response (200 OK - No Profile Found):**
```json
{
  "success": true,
  "data": {
    "dhan_access_token": undefined,
    "dhan_client_id": undefined
  },
  "message": "No profile found. Credentials not set.",
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

**Error Responses:**
- `401 Unauthorized` - Invalid or missing authentication token
- `500 Internal Server Error` - Server error

---

### 2. Update DhanHQ Credentials

Updates the current authenticated user's DhanHQ access token and/or client ID in their profile.

**Endpoint:** `PUT /api/v1/profile/dhan-credentials`

**Authentication:** Required (Supabase JWT Token)

**Request Headers:**
```
Authorization: Bearer <YOUR_SUPABASE_JWT_TOKEN>
Content-Type: application/json
```

**Request Body:**
```json
{
  "dhan_access_token": "new_access_token_here",
  "dhan_client_id": "new_client_id_here"
}
```

**Note:** 
- Both fields are optional, but at least one must be provided
- `dhan_client_id` can only be set once (first time). After that, it becomes read-only and cannot be changed
- You can update `dhan_access_token` anytime

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "dhan_access_token": "new_access_token_here",
    "dhan_client_id": "new_client_id_here"
  },
  "message": "DhanHQ credentials updated successfully",
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

**Error Responses:**
- `400 Bad Request` - Invalid input data or no credentials provided
- `401 Unauthorized` - Invalid or missing authentication token
- `500 Internal Server Error` - Server error

**Special Cases:**
- If `dhan_client_id` already exists and you try to update it, the update will be ignored (client ID is read-only after first save)
- If no fields need updating, returns existing profile with message "No changes to update"

---

### 3. Get DhanHQ Profile Data

Fetches profile data from DhanHQ API using the user's stored access token. This endpoint acts as a proxy to the DhanHQ API.

**Endpoint:** `GET /api/v1/profile/dhan-profile`

**Authentication:** Required (Supabase JWT Token)

**Request Headers:**
```
Authorization: Bearer <YOUR_SUPABASE_JWT_TOKEN>
Content-Type: application/json
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    // DhanHQ API response data (varies based on DhanHQ API)
    "userId": "user123",
    "name": "John Doe",
    "email": "john@example.com",
    // ... other DhanHQ profile fields
  },
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

**Error Responses:**
- `400 Bad Request` - DhanHQ access token not found in user profile
- `401 Unauthorized` - Invalid or missing authentication token
- `502 Bad Gateway` - DhanHQ API error
- `500 Internal Server Error` - Server error

**Note:** This endpoint requires that the user has already set their `dhan_access_token` using the update credentials endpoint.

---

## Postman Collection

### How to Get Your Supabase JWT Token

1. **From Browser (Frontend):**
   - Open browser DevTools (F12)
   - Go to Application/Storage → Local Storage
   - Look for `sb-<project-id>-auth-token`
   - Extract the `access_token` from the JSON

2. **From Supabase Client:**
   ```javascript
   const { data: { session } } = await supabase.auth.getSession();
   const token = session?.access_token;
   ```

3. **From Login Response:**
   - After successful login, the response contains the access token

---

## Postman Requests

### Request 1: Get DhanHQ Credentials

**Method:** `GET`

**URL:** `http://localhost:3000/api/v1/profile/dhan-credentials`

**Headers:**
```
Key: Authorization
Value: Bearer YOUR_SUPABASE_JWT_TOKEN

Key: Content-Type
Value: application/json
```

**Body:** None

**Pre-request Script (Optional - to set token from environment):**
```javascript
pm.request.headers.add({
    key: 'Authorization',
    value: 'Bearer ' + pm.environment.get('SUPABASE_JWT_TOKEN')
});
```

---

### Request 2: Update DhanHQ Credentials (First Time - Set Both)

**Method:** `PUT`

**URL:** `http://localhost:3000/api/v1/profile/dhan-credentials`

**Headers:**
```
Key: Authorization
Value: Bearer YOUR_SUPABASE_JWT_TOKEN

Key: Content-Type
Value: application/json
```

**Body (raw JSON):**
```json
{
  "dhan_access_token": "your_dhan_access_token_here",
  "dhan_client_id": "your_dhan_client_id_here"
}
```

---

### Request 3: Update DhanHQ Credentials (Update Access Token Only)

**Method:** `PUT`

**URL:** `http://localhost:3000/api/v1/profile/dhan-credentials`

**Headers:**
```
Key: Authorization
Value: Bearer YOUR_SUPABASE_JWT_TOKEN

Key: Content-Type
Value: application/json
```

**Body (raw JSON):**
```json
{
  "dhan_access_token": "new_access_token_here"
}
```

**Note:** This is useful when you only want to update the access token (e.g., when it expires) without changing the client ID.

---

### Request 4: Get DhanHQ Profile Data

**Method:** `GET`

**URL:** `http://localhost:3000/api/v1/profile/dhan-profile`

**Headers:**
```
Key: Authorization
Value: Bearer YOUR_SUPABASE_JWT_TOKEN

Key: Content-Type
Value: application/json
```

**Body:** None

**Prerequisites:** User must have set their `dhan_access_token` first using Request 2 or 3.

---

## Postman Environment Variables

Create a Postman environment with these variables:

```
SUPABASE_JWT_TOKEN: <your_supabase_jwt_token>
BASE_URL: http://localhost:3000
DHAN_ACCESS_TOKEN: <your_dhan_access_token>
DHAN_CLIENT_ID: <your_dhan_client_id>
```

Then use them in requests:
- URL: `{{BASE_URL}}/api/v1/profile/dhan-credentials`
- Authorization Header: `Bearer {{SUPABASE_JWT_TOKEN}}`
- Body: `{ "dhan_access_token": "{{DHAN_ACCESS_TOKEN}}", "dhan_client_id": "{{DHAN_CLIENT_ID}}" }`

---

## cURL Examples

### Get Credentials
```bash
curl -X GET http://localhost:3000/api/v1/profile/dhan-credentials \
  -H "Authorization: Bearer YOUR_SUPABASE_JWT_TOKEN" \
  -H "Content-Type: application/json"
```

### Update Credentials
```bash
curl -X PUT http://localhost:3000/api/v1/profile/dhan-credentials \
  -H "Authorization: Bearer YOUR_SUPABASE_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "dhan_access_token": "your_new_token",
    "dhan_client_id": "your_client_id"
  }'
```

### Get DhanHQ Profile
```bash
curl -X GET http://localhost:3000/api/v1/profile/dhan-profile \
  -H "Authorization: Bearer YOUR_SUPABASE_JWT_TOKEN" \
  -H "Content-Type: application/json"
```

---

## JavaScript/Fetch Examples

### Get Credentials
```javascript
const response = await fetch('http://localhost:3000/api/v1/profile/dhan-credentials', {
  method: 'GET',
  headers: {
    'Authorization': `Bearer ${supabaseToken}`,
    'Content-Type': 'application/json'
  }
});

const data = await response.json();
console.log(data);
```

### Update Credentials
```javascript
const response = await fetch('http://localhost:3000/api/v1/profile/dhan-credentials', {
  method: 'PUT',
  headers: {
    'Authorization': `Bearer ${supabaseToken}`,
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    dhan_access_token: 'new_token',
    dhan_client_id: 'client_id'
  })
});

const data = await response.json();
console.log(data);
```

### Get DhanHQ Profile
```javascript
const response = await fetch('http://localhost:3000/api/v1/profile/dhan-profile', {
  method: 'GET',
  headers: {
    'Authorization': `Bearer ${supabaseToken}`,
    'Content-Type': 'application/json'
  }
});

const data = await response.json();
console.log(data);
```

---

## Testing Workflow

1. **First, authenticate and get your Supabase JWT token**
   - Login via your frontend or Supabase client
   - Extract the access token

2. **Get current credentials (should be empty first time)**
   - Use Request 1: Get DhanHQ Credentials
   - Should return empty data if no credentials set

3. **Set credentials for the first time**
   - Use Request 2: Update DhanHQ Credentials (with both fields)
   - This sets both access token and client ID

4. **Verify credentials were saved**
   - Use Request 1 again to fetch credentials
   - Should return the saved values

5. **Update access token only (when it expires)**
   - Use Request 3: Update DhanHQ Credentials (access token only)
   - Client ID should remain unchanged

6. **Try to update client ID (should fail silently)**
   - Use Request 2 with a different client ID
   - The update will be ignored (client ID is read-only after first save)

7. **Get DhanHQ profile data**
   - Use Request 4: Get DhanHQ Profile Data
   - This fetches data from DhanHQ API using your stored token

---

## Common Issues & Solutions

### Issue: 401 Unauthorized
**Solution:** 
- Verify your Supabase JWT token is valid and not expired
- Check that the `Authorization` header is correctly formatted: `Bearer <token>`
- Make sure there's no extra whitespace in the token

### Issue: 400 Bad Request - "DhanHQ access token not found"
**Solution:**
- This occurs when calling `/dhan-profile` without setting credentials first
- Use the update credentials endpoint to set your `dhan_access_token` first

### Issue: Client ID not updating
**Solution:**
- This is expected behavior! Client ID can only be set once (first time)
- After the first save, it becomes read-only for security reasons
- Only the access token can be updated after initial setup

### Issue: 500 Internal Server Error
**Solution:**
- Check server logs for detailed error messages
- Verify Supabase configuration in `.env` file
- Ensure database connection is working
- Check that the `profiles` table exists with correct schema

---

## Database Schema

The `profiles` table structure:

```sql
CREATE TABLE profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    dhan_access_token TEXT,
    dhan_client_id VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

**Row Level Security (RLS) Policies:**
- Users can only view/edit their own profile
- Policies are enforced at the database level

---

## Security Notes

1. **Token Encryption:** DhanHQ access tokens are encrypted before storage in the database
2. **Client ID Immutability:** Client ID cannot be changed after first save for security
3. **Authentication Required:** All endpoints require valid Supabase JWT authentication
4. **RLS Policies:** Database-level security ensures users can only access their own data

---

## API Response Format

All endpoints follow a consistent response format:

**Success Response:**
```json
{
  "success": true,
  "data": { ... },
  "message": "Optional success message",
  "timestamp": "ISO 8601 timestamp"
}
```

**Error Response:**
```json
{
  "statusCode": 400,
  "message": "Error message",
  "error": "Error type"
}
```

---

## Additional Resources

- **Swagger Documentation:** `http://localhost:3000/api-docs`
- **Profile API Implementation:** See `PROFILE_API_IMPLEMENTATION.md`
- **Supabase Setup:** See `SUPABASE_SETUP.md`
- **Token Encryption:** See `TOKEN_ENCRYPTION_SETUP.md`







# API Documentation

## Base URL
- Development: `http://localhost:3000`
- Production: `https://your-domain.com`

## API Versioning
All new endpoints use versioned routes: `/api/v1/*`
Legacy endpoints are maintained for backward compatibility.

---

## Authentication
Currently, the API does not require authentication. This should be added for production use.

---

## Endpoints

### System Endpoints

#### Health Check
```http
GET /api/v1/system/health
```

**Response:**
```json
{
  "success": true,
  "status": "healthy",
  "timestamp": "2025-11-30T06:00:00.000Z",
  "uptime": 3600,
  "memory": {
    "rss": 12345678,
    "heapTotal": 5678901,
    "heapUsed": 2345678
  }
}
```

#### System Statistics
```http
GET /api/v1/system/stats
```

**Response:**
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
    "process": {
      "uptime": 3600,
      "memory": {...},
      "cpu": {...}
    }
  },
  "timestamp": "2025-11-30T06:00:00.000Z"
}
```

---

### Market Endpoints

#### Get Market Status
```http
GET /api/v1/market/status
```

**Description:** Get current market status and configuration.

**Response:**
```json
{
  "success": true,
  "data": {
    "exchange": "NSE",
    "timezone": "Asia/Kolkata",
    "marketOpen": "09:15",
    "marketClose": "15:30",
    "isOpen": true,
    "currentTime": "2025-11-30T06:00:00.000Z",
    "istTime": "30/11/2025, 11:30:00 am"
  },
  "timestamp": "2025-11-30T06:00:00.000Z"
}
```

**Cache:** 30 seconds

---

#### Get Market Time
```http
GET /api/v1/market/time
```

**Description:** Get current market time and time until market open/close.

**Query Parameters:**
- `timezone` (optional): Timezone string

**Response:**
```json
{
  "success": true,
  "data": {
    "currentTime": "2025-11-30T06:00:00.000Z",
    "istTime": "30/11/2025, 11:30:00 am",
    "isMarketOpen": true,
    "timeUntilChange": {
      "action": "close",
      "minutes": 120
    }
  },
  "timestamp": "2025-11-30T06:00:00.000Z"
}
```

**Cache:** 5 seconds

---

## Legacy Endpoints (Backward Compatibility)

### Status
```http
GET /api/status
```

### Market Time
```http
GET /api/market-time
```

### Health
```http
GET /api/health
```

---

## Response Format

### Success Response
```json
{
  "success": true,
  "data": {...},
  "timestamp": "2025-11-30T06:00:00.000Z"
}
```

### Error Response
```json
{
  "error": {
    "message": "Error message",
    "details": [...]
  },
  "timestamp": "2025-11-30T06:00:00.000Z"
}
```

---

## Rate Limiting

- **General API:** 100 requests per 15 minutes per IP
- **Strict endpoints:** 10 requests per minute per IP

Rate limit headers are included in responses:
- `X-RateLimit-Limit`: Maximum requests allowed
- `X-RateLimit-Remaining`: Remaining requests
- `X-RateLimit-Reset`: Time when limit resets

---

## Caching

API responses are cached for performance:
- Market status: 30 seconds
- Market time: 5 seconds
- System stats: No cache

Cache headers:
- `Cache-Control`: `public, max-age=30`
- `ETag`: Entity tag for conditional requests

---

## Error Codes

| Status Code | Description |
|-------------|-------------|
| 200 | Success |
| 400 | Bad Request (validation error) |
| 404 | Not Found |
| 429 | Too Many Requests (rate limit) |
| 500 | Internal Server Error |

---

## Examples

### Using cURL

```bash
# Get market status
curl http://localhost:3000/api/v1/market/status

# Get market time
curl http://localhost:3000/api/v1/market/time

# Health check
curl http://localhost:3000/api/v1/system/health
```

### Using JavaScript (Fetch API)

```javascript
// Get market status
const response = await fetch('/api/v1/market/status');
const data = await response.json();
console.log(data);

// Get market time
const timeResponse = await fetch('/api/v1/market/time');
const timeData = await timeResponse.json();
console.log(timeData);
```

---

## Future Endpoints (Planned)

- `POST /api/v1/trades/place` - Place a trade
- `GET /api/v1/trades/list` - List trades
- `GET /api/v1/portfolio/positions` - Get portfolio positions
- `POST /api/v1/strategies/create` - Create trading strategy
- `GET /api/v1/strategies/list` - List strategies


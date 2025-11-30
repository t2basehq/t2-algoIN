# Trade Automation - Indian Stock Market

A modern, optimized Node.js application for automating stock trading in the Indian market.

## 🚀 Features

- **Real-time Market Monitoring**: Live market status and time tracking
- **Database Integration**: Supabase PostgreSQL database for data persistence
- **Optimized Backend**: NestJS with TypeScript, service layer architecture with caching
- **Modern Frontend**: Vite-powered frontend with fast HMR
- **API Versioning**: Future-proof API structure
- **Performance Optimized**: Response compression, caching, rate limiting
- **Security**: Helmet, CORS, input validation
- **API Documentation**: Interactive Swagger/OpenAPI documentation

## 📁 Project Structure

```
Automation/
├── frontend/          # Frontend source (Vite)
├── public/            # Built frontend (after build)
├── src/               # Backend source
│   ├── config/        # Configuration
│   ├── middleware/    # Express middleware
│   ├── routes/        # API routes
│   │   └── v1/        # Versioned API routes
│   ├── services/      # Business logic
│   └── utils/         # Utilities
└── docs/              # Documentation
```

## 🛠️ Setup

### Prerequisites
- Node.js 18+ 
- npm or yarn

### Installation

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env
```

### Development

```bash
# Run both frontend and backend in development mode
npm run dev

# Or run separately:
npm run dev:backend   # Backend only (port 3000)
npm run dev:frontend  # Frontend only (port 5173)
```

### Production

```bash
# Build frontend
npm run build:frontend

# Start backend
npm start
```

## 🌐 Access

- **Frontend**: http://localhost:5173 (dev) or http://localhost:3000 (production)
- **Backend API**: http://localhost:3000/api
- **Swagger API Docs**: http://localhost:3000/api-docs (Interactive API documentation)
- **API Docs**: See `API_DOCUMENTATION.md`

## 📚 Documentation

- [API Documentation](./API_DOCUMENTATION.md) - Complete API reference
- [Supabase Setup Guide](./SUPABASE_SETUP.md) - Database setup and configuration
- [Architecture Decisions](./ARCHITECTURE.md) - Architecture and design decisions
- [Backend Optimization](./BACKEND_OPTIMIZATION.md) - Backend optimization details
- [Optimization Summary](./OPTIMIZATION_SUMMARY.md) - Previous optimizations

## 🔧 Configuration

Edit `.env` file for configuration:
- `PORT`: Server port (default: 3000)
- `NODE_ENV`: Environment (development/production)
- `FRONTEND_URL`: Frontend URL for CORS
- `LOG_LEVEL`: Logging level (info/debug/warn/error)
- `SUPABASE_URL`: Supabase project URL
- `SUPABASE_ANON_KEY`: Supabase anonymous/public key
- `SUPABASE_SERVICE_ROLE_KEY`: Supabase service role key (server-side only)

See [Supabase Setup Guide](./SUPABASE_SETUP.md) for detailed database setup instructions.

## 📡 API Endpoints

### Versioned (Recommended)
- `GET /api/v1/market/status` - Market status
- `GET /api/v1/market/time` - Market time
- `GET /api/v1/system/health` - Health check
- `GET /api/v1/system/stats` - System statistics
- `GET /api/v1/database/status` - Database connection status
- `GET /api/v1/database/market-history` - Market status history
- `GET /api/v1/database/trading-logs` - Trading activity logs
- `GET /api/v1/database/system-events` - System events and logs

### Legacy (Backward Compatible)
- `GET /api/status`
- `GET /api/market-time`
- `GET /api/health`

## 🎯 Tech Stack

**Backend:**
- NestJS (TypeScript)
- Node.js ES Modules
- Supabase (PostgreSQL database)
- Swagger/OpenAPI for API documentation
- Class Validator
- Node Cache
- Helmet, CORS, Compression
- Throttler for rate limiting

**Frontend:**
- Vite
- Vanilla JavaScript
- Modern CSS

## 📝 License

ISC

## 🤝 Contributing

This is a personal automation project. Feel free to fork and adapt for your needs.

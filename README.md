# Trade Automation - Indian Stock Market

A modern, full-stack application for automating stock trading in the Indian market, built with NestJS and Next.js.

## 🚀 Features

- **Real-time Market Monitoring**: Live market status and time tracking
- **Database Integration**: Supabase PostgreSQL database for data persistence
- **Optimized Backend**: NestJS with TypeScript, service layer architecture with caching
- **Modern Frontend**: Next.js 16 with React 19, optimized for performance
- **API Versioning**: Future-proof API structure with backward compatibility
- **Performance Optimized**: Response compression, caching, rate limiting
- **Security**: Helmet, CORS, input validation
- **API Documentation**: Interactive Swagger/OpenAPI documentation

## 📁 Project Structure

```
Automation/
├── app/                 # Next.js frontend (App Router)
│   ├── components/      # React components
│   ├── hooks/          # Custom React hooks
│   ├── layout.tsx      # Root layout
│   ├── page.tsx        # Main dashboard page
│   └── globals.css     # Global styles
├── src/                # NestJS backend
│   ├── api/            # Legacy API endpoints (backward compatibility)
│   ├── common/         # Shared utilities, DTOs, filters, guards
│   ├── config/         # Configuration
│   ├── core/           # Core module
│   ├── database/       # Database module (Supabase)
│   ├── market/         # Market module
│   ├── services/       # Business logic services
│   ├── system/         # System module
│   └── utils/          # Utilities
├── out/                # Next.js static export (production build)
├── dist/               # NestJS build output
└── supabase/           # Database migrations
```

## 🛠️ Setup

### Prerequisites
- Node.js 20+
- npm or yarn

### Installation

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env
# Edit .env with your configuration
```

### Development

```bash
# Run both frontend and backend in development mode
npm run dev

# This starts:
# - Backend (NestJS): http://localhost:3000
# - Frontend (Next.js): http://localhost:3001

# Or run separately:
npm run dev:backend   # Backend only (port 3000)
npm run dev:frontend  # Frontend only (port 3001)
```

### Production

```bash
# Build both frontend and backend
npm run build

# Start production server
npm run start:prod

# The backend serves the Next.js static build from /out directory
```

## 🌐 Access

- **Frontend**: http://localhost:3001 (dev) or http://localhost:3000 (production)
- **Backend API**: http://localhost:3000/api
- **Swagger API Docs**: http://localhost:3000/api-docs

## 📚 Documentation

- [API Documentation](./API_DOCUMENTATION.md) - Complete API reference
- [Supabase Setup Guide](./SUPABASE_SETUP.md) - Database setup and configuration
- [Architecture Decisions](./ARCHITECTURE.md) - Architecture and design decisions
- [Supabase Integration Summary](./SUPABASE_INTEGRATION_SUMMARY.md) - Database integration details

## 🔧 Configuration

Create a `.env` file in the project root with the following configuration:

```env
# Server
PORT=3000
NODE_ENV=development
FRONTEND_URL=http://localhost:3001

# Logging
LOG_LEVEL=info

# DhanHQ API Configuration (Required for Portfolio)
# Get your access token from https://dhan.co
DHANHQ_API_BASE_URL=https://api.dhan.co
DHANHQ_ACCESS_TOKEN=your_dhan_access_token_here

# Supabase (Optional - for database features)
SUPABASE_URL=your_supabase_url
SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

**Important Notes:**
- The `DHANHQ_ACCESS_TOKEN` is **required** for the portfolio feature to work
- Without the DhanHQ access token, the portfolio card will show an error
- See [Supabase Setup Guide](./SUPABASE_SETUP.md) for detailed database setup instructions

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

### Portfolio
- `GET /api/v1/portfolio/positions` - Get portfolio positions from DhanHQ
- `GET /api/portfolio` - Legacy portfolio endpoint (used by frontend)

### Legacy (Backward Compatible)
- `GET /api/status` - Market status (used by frontend)
- `GET /api/market-time` - Market time (used by frontend)
- `GET /api/health` - Health check

### Health Check
- `GET /health` - Simple health check (no rate limit)

## 🎯 Tech Stack

**Backend:**
- NestJS 10 (TypeScript)
- Node.js ES Modules
- Supabase (PostgreSQL database)
- Swagger/OpenAPI for API documentation
- Class Validator
- Node Cache
- Helmet, CORS, Compression
- Throttler for rate limiting

**Frontend:**
- Next.js 16 (App Router)
- React 19
- TypeScript
- Modern CSS with CSS Variables

## 📝 Scripts

```bash
npm run dev              # Start both frontend and backend in dev mode
npm run build           # Build both frontend and backend
npm run build:frontend  # Build Next.js frontend only
npm start               # Start backend only
npm run start:dev       # Start backend in watch mode
npm run start:prod      # Start production server
```

## 🔒 Security

- Rate limiting (120 requests/minute default)
- CORS protection
- Helmet security headers
- Input validation
- Error handling

## 📝 License

ISC

## 🤝 Contributing

This is a personal automation project. Feel free to fork and adapt for your needs.

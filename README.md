# 🎟️ Scalable Movie Booking System (Backend)

A production-inspired backend system built with a **module-based architecture**, designed to handle high concurrency, prevent double bookings, and simulate real-world ticketing platforms like BookMyShow.

## 🚀 Tech Stack

- **Backend:** Node.js, Express 5
- **Database:** MongoDB (Mongoose, Transactions, Compound Indexes)
- **Caching, Locking & Rate Limiting:** Redis
- **Queue System:** BullMQ (background booking confirmation with retries)
- **Payments:** Razorpay (order creation + timing-safe HMAC-SHA256 verification)
- **Logging:** Winston & Morgan
- **API Docs:** Swagger UI (`/api-docs`)
- **Containerization:** Docker & Docker Compose

## 📁 Project Structure

```text
Booking-System-main/
├── config/          # MongoDB, Redis, Razorpay, Swagger, Multer configs
├── common/
│   ├── logger/      # Winston logger
│   ├── middlewares/ # Auth (JWT), Rate limiter, Idempotency, Error handler, Morgan
│   └── utils/       # AppError, asyncWrapper, cacheKeys, releaseLock
├── modules/
│   ├── auth/        # User model
│   ├── movie/       # Movie model
│   ├── show/        # Create & list shows (with Redis caching + SCAN invalidation)
│   ├── seat/        # View available seats & lock seats (with Redis locks + rollback)
│   ├── booking/     # Confirm booking (with MongoDB transaction)
│   └── payments/    # Razorpay orders & HMAC-SHA256 verification
├── queues/          # BullMQ queue definition
├── workers/         # Standalone or embedded BullMQ worker
├── index.js         # App entry point
├── Dockerfile
└── docker-compose.yml
```

## 🔌 API Routes

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | No | Health check |
| `GET` | `/api-docs` | No | Swagger UI documentation |
| `POST` | `/api/auth/signup` | No | Register a new user (scrypt hash + JWT) |
| `POST` | `/api/auth/login` | No | Login and receive JWT token (rate-limited) |
| `GET` | `/api/shows` | No | List shows (filter + paginate + Redis cache) |
| `POST` | `/api/shows` | JWT | Create a show |
| `GET` | `/api/seats/:showId` | No | Get available seats (Redis cache) |
| `POST` | `/api/seats/:showId/lock` | JWT | Lock seats for 5 minutes (Redis `SET NX EX` + rollback) |
| `POST` | `/api/bookings/:showId` | JWT | Confirm booking (MongoDB transaction) |
| `POST` | `/api/payments/create-order/:bookingId` | JWT | Create Razorpay order (rate-limited + idempotent) |
| `POST` | `/api/payments/verify-payment/:bookingId` | JWT | Verify Razorpay signature (timing-safe HMAC-SHA256) |
| `POST` | `/api/payments/webhook` | HMAC | Razorpay webhook (`payment.captured` / `payment.failed`) |

## 🧪 Running the Project

### Option 1: Docker Compose (Recommended)
```bash
docker compose up --build
```
Starts the API server, separate BullMQ worker, MongoDB, and Redis together.

### Option 2: Local Setup
1. Install dependencies:
```bash
npm install
```
2. Create a `.env` file:
```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/booking-system
REDIS_URL=redis://127.0.0.1:6379
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
JWT_SECRET=your_jwt_secret
RZP_KEY_ID=your_razorpay_key_id
RZP_KEY_SECRET=your_razorpay_key_secret
RZP_WEBHOOK_SECRET=your_razorpay_webhook_secret
ENABLE_EMBEDDED_WORKER=true
```
3. Run the server (and optionally a separate worker):
```bash
npm start        # production
npm run dev      # watch mode
npm run worker   # run BullMQ worker separately (set ENABLE_EMBEDDED_WORKER=false)
npm test         # run unit tests (Node built-in test runner)
```

### Load Testing (100 Concurrent Users → 0 Double Bookings)
```bash
k6 run -e BASE_URL=http://localhost:5000 -e SHOW_ID=<showId> -e SEAT=A1 -e JWT_TOKEN=<token> load-tests/concurrent-booking.js
```
The test asserts **exactly 1 user gets `200 OK` and 99 users get `409 Conflict`**.

## 📄 Documentation

See [PROJECT_DOCUMENTATION.pdf](PROJECT_DOCUMENTATION.pdf) for the complete simple-English guide, system design diagrams, fresher interview Q&A, coding snippets, and exact bug fixes applied.

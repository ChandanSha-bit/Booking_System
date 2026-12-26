const availableSeatsKey = (showId) => `show:${showId}:availableSeats`;

const seatLockKey = (showId, seatNumber) =>
  `show:${showId}:seat:${seatNumber}`;

const idempotencyKey = (key) => `idempotency:${key}`;

const showsCacheKey = (filter, pageNum, limitNum) =>
  `shows:${JSON.stringify(filter)}:${pageNum}:${limitNum}`;

const SHOWS_CACHE_PATTERN = "shows:*";

module.exports = {
  availableSeatsKey,
  seatLockKey,
  idempotencyKey,
  showsCacheKey,
  SHOWS_CACHE_PATTERN,
};

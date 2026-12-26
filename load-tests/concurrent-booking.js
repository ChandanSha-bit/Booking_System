import http from "k6/http";
import { check } from "k6";
import { Counter } from "k6/metrics";

// Custom counters to prove ZERO double bookings under concurrency
const lockSuccess = new Counter("lock_success_200");
const lockConflict = new Counter("lock_conflict_409");
const otherErrors = new Counter("lock_other_errors");

export const options = {
  scenarios: {
    spike_same_seat: {
      executor: "per-vu-iterations",
      vus: 100, // 100 concurrent users hitting the exact same seat
      iterations: 1,
      maxDuration: "30s",
    },
  },
  thresholds: {
    // EXACTLY 1 user should lock the seat; 99 users should get 409 Conflict
    lock_success_200: ["count==1"],
    lock_conflict_409: ["count==99"],
    lock_other_errors: ["count==0"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://localhost:5000";
const SHOW_ID = __ENV.SHOW_ID || "REPLACE_WITH_REAL_SHOW_ID";
const SEAT = __ENV.SEAT || "A1";
const JWT_TOKEN = __ENV.JWT_TOKEN || "REPLACE_WITH_REAL_JWT_TOKEN";

export default function () {
  const url = `${BASE_URL}/api/seats/${SHOW_ID}/lock`;
  const payload = JSON.stringify({ seats: [SEAT] });
  const params = {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${JWT_TOKEN}`,
    },
  };

  const res = http.post(url, payload, params);

  if (res.status === 200) {
    lockSuccess.add(1);
  } else if (res.status === 409) {
    lockConflict.add(1);
  } else {
    otherErrors.add(1);
  }

  check(res, {
    "status is 200 (winner) or 409 (blocked)": (r) =>
      r.status === 200 || r.status === 409,
  });
}

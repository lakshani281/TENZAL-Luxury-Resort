# TENZAL Luxury Resort — Food Ordering & Menu Administration API

**Module:** In-Room Dining & Culinary Catalog Management  
**Target Database:** PostgreSQL 15–18  
**API Runtime:** Node.js / Express (`backend/server.js`)  
**Specification Version:** 2.0.0  

---

## 1. Overview & Security Architecture

The Food Ordering API powers guest in-room dining, kitchen order operations, and Web Admin culinary catalog management for TENZAL Luxury Resort.

### Key Architecture & Security Guarantees

- **Stay-Verified Guest Ordering (`POST /api/food/orders`):**
  - Anonymous ordering is strictly rejected (`401 Unauthorized`).
  - Hardcoded room whitelists (`Room 3` / `Room 4` / `Room 5`) have been removed.
  - Inside a single PostgreSQL transaction, the backend locks and verifies the target `rooms` row (`status = 'active'`) and confirms that an authenticated `guest` holds an active `confirmed` or `checked_in` booking for that room covering today's date in the resort timezone (`Asia/Colombo`).
  - Unrelated guests attempting to order to another room receive `403 Forbidden` (`code: ROOM_DELIVERY_UNAUTHORIZED`).
  - Staff and administrators (`staff`, `admin`) hold explicit assisted-ordering permissions for any active room and automatically associate the order with an active booking on that room when present.
- **Transactional Zero-Trust Pricing (`FOR SHARE` Locking):**
  - Client-supplied `price`, `subtotal`, `service_charge`, `total_amount`, `customer_id`, or `room_name` fields are strictly ignored.
  - Item existence, availability (`is_available = TRUE`), category active status (`is_active = TRUE`), and daily special scheduling windows (`special_start_at` / `special_end_at`) are re-validated inside the `BEGIN ... COMMIT` transaction using `FOR SHARE` row locks to prevent TOCTOU race conditions.
  - Monetary totals use integer-cents arithmetic with a 10% resort service charge, persisted as immutable snapshots in `order_details`.
- **High-Entropy Order Codes & Privacy:**
  - Order codes use 4 cryptographic bytes (`ORD-YYYYMMDD-XXXXXXXX`, 8 uppercase hex chars) with 3-attempt collision retry.
  - Guest responses (`POST /api/food/orders`, `GET /api/food/orders/my-orders`, `GET /api/food/orders/:id`) strip internal staff audit fields (`changed_by_user_id`).
  - Public tracking (`GET /api/food/orders/code/:order_code`, `POST /api/food/orders/track-batch`) returns strictly 5 PII-free fields (`order_code`, `status`, `estimated_delivery_minutes`, `created_at`, `item_count = SUM(quantity)`), rate-limited per IP.

---

## 2. Endpoint Inventory (`/api/food`)

### Public Menu & Tracking Endpoints

| Method | Endpoint | Auth | Rate Limiter | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/food/categories` | Optional JWT | `publicReadLimiter` | Lists active categories (`?all=true` includes inactive for `staff`/`admin` only) |
| `GET` | `/api/food/items` | Optional JWT | `publicReadLimiter` | Lists dishes (`category_id`, `category_slug`, `available=true|false|all`, `search`, `special=true`, optional `page`/`limit`) |
| `GET` | `/api/food/items/:id` | Optional JWT | `publicReadLimiter` | Single dish details by positive integer `item_id` |
| `GET` | `/api/food/specials` | None | `publicReadLimiter` | Active daily specials within current scheduling window |
| `GET` | `/api/food/orders/code/:order_code` | None | `orderTrackingRateLimiter` | Minimal 5-field PII-free order progress lookup |
| `POST` | `/api/food/orders/track-batch` | None | `orderTrackingRateLimiter` | Batch 5-field lookup for up to 20 order codes |

### Authenticated Guest & Staff Ordering Endpoints

| Method | Endpoint | Auth / Role | Rate Limiter | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/food/my-delivery-rooms` | Authenticated (`guest`/`staff`/`admin`) | `publicReadLimiter` | Returns authorized delivery rooms (guest's active stays today; all active rooms for staff/admin) |
| `POST` | `/api/food/orders` | Authenticated (`guest`/`staff`/`admin`) | `orderCreationRateLimiter` | Places stay-verified transactional in-room dining order |
| `GET` | `/api/food/orders/my-orders` | Authenticated | — | Paginated order history for the authenticated user (`customer_id = req.user.id`) |
| `GET` | `/api/food/orders/:id` | Authenticated (Owner or `staff`/`admin`) | — | Detailed order receipt + status history (audit IDs stripped for guests) |

### Staff & Admin Order Operations Endpoints

| Method | Endpoint | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/food/orders` | `admin`, `staff` | Paginated resort orders (`status`, `room`, `date` in `Asia/Colombo`, `search`, `page`, `limit`) |
| `GET` | `/api/food/orders/stats/overview` | `admin`, `staff` | Live SQL KPI aggregates (`total`, `pending`, `in_kitchen`, `out_for_delivery`, `delivered`, `cancelled`, `active`, `today_revenue_lkr`) |
| `PATCH` | `/api/food/orders/:id/status` | `admin`, `staff` | Enforced lifecycle transitions with `order_status_history` audit logging |

### Admin Food Menu & Category CRUD Endpoints

| Method | Endpoint | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/food/categories` | `admin` | Create new culinary category |
| `PUT` | `/api/food/categories/:id` | `admin` | Update category metadata or display order |
| `PATCH` | `/api/food/categories/:id/status` | `admin` | Activate or deactivate category |
| `POST` | `/api/food/items` | `admin` | Create food item (validates category, LKR price, `http(s)://` image URL, special window) |
| `PUT` | `/api/food/items/:id` | `admin` | Update food item fields (price, description, special schedule, ingredients, availability) |
| `PATCH` | `/api/food/items/:id/availability` | `admin`, `staff` | Quick toggle item availability (`is_available: true | false`) |

---

## 3. Order Placement Contract (`POST /api/food/orders`)

### Request Body

```json
{
  "room_id": 1,
  "special_note": "Extra lime and warm butter please",
  "items": [
    { "item_id": 6, "quantity": 2 },
    { "item_id": 1, "quantity": 1 }
  ]
}
```

- Provide either `room_id` (preferred, returned by `GET /api/food/my-delivery-rooms`) or `room_number` (`"3"` or `"Room 3"`).
- `items`: 1 to 50 entries; combined quantity per item must be `1..50`.
- `special_note`: optional string up to 500 characters.

### Key Error Responses

| HTTP Status | Error Code | Condition |
| :---: | :--- | :--- |
| `400` | — | Malformed payload, invalid item ID/quantity, >50 units |
| `401` | `TOKEN_MISSING` / `TOKEN_INVALID` / `TOKEN_REVOKED` | Missing, invalid, expired, or revoked JWT |
| `403` | `ROOM_DELIVERY_UNAUTHORIZED` | Guest does not hold an active stay for the requested room today |
| `404` | `ROOM_NOT_FOUND` | Requested room does not exist |
| `422` | `ROOM_INACTIVE` / `ITEM_UNAVAILABLE` / `SPECIAL_INACTIVE` / `INVALID_STATUS_TRANSITION` | Room inactive, sold-out item, expired special window, or invalid status jump |
| `429` | `RATE_LIMIT_EXCEEDED` | Exceeded order creation rate limit (includes `Retry-After`) |

---

## 4. Order Status State Machine

Allowed transitions enforced by `PATCH /api/food/orders/:id/status`:

- `Pending` → `In Kitchen` | `Cancelled`
- `In Kitchen` → `Out for Delivery` | `Cancelled`
- `Out for Delivery` → `Delivered` | `Cancelled`
- `Delivered` → *(terminal)*
- `Cancelled` → *(terminal)*

Every transition writes an audit row in `order_status_history` recording `previous_status`, `new_status`, `changed_by_user_id`, and `change_reason`.

---

## 5. Known External Boundaries

- **PMS / Room Folio Billing & Payment Processing:** Totals are authoritatively computed and persisted in PostgreSQL, but no external Property Management System (PMS) folio charge or online payment gateway is integrated.
- **Image Hosting:** Food item images store validated `http://`/`https://` URLs rather than uploaded binary files on cloud object storage.

# Saptara REST API

Generated from the server's route table by `node scripts/gen-api-docs.ts`. 157 endpoints.

All endpoints are under `/api`. Requests and responses are JSON (`application/json`) unless noted. Authentication uses an HttpOnly `sid` session cookie (SameSite=Lax). Every state-changing request must send the `csrf` cookie value in an `x-csrf-token` header. Errors look like `{ "error": { "code": "…", "message": "…", "details": {…} } }`. Money is always integer paise. Status codes: 400 validation, 401 not signed in, 402 purchase/plan required, 403 forbidden/CSRF, 404, 409 conflict/already paid, 422 invalid birth details (never charged), 429 rate limited, 503 payments not configured.

## auth

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/auth/providers` | public |  |
| `POST` | `/api/auth/register` | public | rate 10/min |
| `POST` | `/api/auth/login` | public | rate 20/min |
| `GET` | `/api/auth/google/start` | public | rate 20/min |
| `GET` | `/api/auth/google/callback` | public | rate 20/min |
| `POST` | `/api/auth/logout` | public |  |
| `POST` | `/api/auth/logout-all` | signed in |  |
| `GET` | `/api/auth/me` | public |  |
| `POST` | `/api/auth/password/forgot` | public | rate 5/min |
| `POST` | `/api/auth/password/reset` | public | rate 10/min |
| `POST` | `/api/auth/email/verify` | public | rate 20/min |

## account

| Method | Path | Access | Notes |
|---|---|---|---|
| `POST` | `/api/account/verify-email/send` | signed in | rate 5/min |
| `PATCH` | `/api/account` | signed in |  |
| `POST` | `/api/account/password` | signed in | rate 5/min |
| `GET` | `/api/account/consents` | signed in |  |
| `PUT` | `/api/account/consents` | signed in |  |
| `POST` | `/api/account/delete` | signed in | rate 5/min |

## plans

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/plans` | public |  |

## billing

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/billing/config` | public |  |
| `POST` | `/api/billing/quote` | signed in |  |
| `GET` | `/api/billing/free` | signed in |  |
| `GET` | `/api/billing/coupons` | signed in |  |
| `GET` | `/api/billing/subscriptions` | signed in |  |
| `POST` | `/api/billing/subscriptions/:id/cancel-autorenew` | signed in |  |
| `POST` | `/api/billing/autorenew` | signed in |  |
| `POST` | `/api/billing/autorenew/verify` | signed in |  |
| `GET` | `/api/billing/payments` | signed in |  |
| `GET` | `/api/billing/invoices/:id` | signed in |  |

## checkout

| Method | Path | Access | Notes |
|---|---|---|---|
| `POST` | `/api/checkout` | signed in | rate 20/min |
| `POST` | `/api/checkout/verify` | signed in |  |
| `POST` | `/api/checkout/failed` | signed in |  |
| `GET` | `/api/checkout/orders/:id` | signed in |  |

## webhooks

| Method | Path | Access | Notes |
|---|---|---|---|
| `POST` | `/api/webhooks/razorpay` | public | raw body; no CSRF (signature-verified) |

## places

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/places` | public | rate 60/min |

## jathagam

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/jathagam/reference` | public |  |
| `POST` | `/api/jathagam/compute` | public | rate 30/min |
| `GET` | `/api/jathagam/birth-details` | signed in |  |
| `PUT` | `/api/jathagam/birth-details` | signed in |  |
| `GET` | `/api/jathagam/daily` | signed in |  |
| `GET` | `/api/jathagam/daily/:date` | signed in |  |
| `POST` | `/api/jathagam/matches` | signed in | rate 20/min |
| `GET` | `/api/jathagam/matches` | signed in |  |
| `GET` | `/api/jathagam/matches/:id` | signed in |  |
| `GET` | `/api/jathagam/matches/:id/report` | signed in |  |
| `GET` | `/api/jathagam/reports` | signed in |  |

## matrimony

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/matrimony/communities` | signed in |  |
| `GET` | `/api/matrimony/ignored` | signed in |  |
| `POST` | `/api/matrimony/ignored` | signed in |  |
| `DELETE` | `/api/matrimony/ignored/:profileId` | signed in |  |
| `GET` | `/api/matrimony/profile` | signed in |  |
| `PUT` | `/api/matrimony/profile` | signed in |  |
| `PUT` | `/api/matrimony/preferences` | signed in |  |
| `POST` | `/api/matrimony/profile/submit` | signed in |  |
| `POST` | `/api/matrimony/photos` | signed in | raw body; rate 10/min |
| `DELETE` | `/api/matrimony/photos/:id` | signed in |  |
| `POST` | `/api/matrimony/photos/:id/primary` | signed in |  |
| `GET` | `/api/matrimony/search` | signed in | rate 60/min |
| `POST` | `/api/matrimony/profiles/:code/porutham` | signed in | rate 30/min |
| `GET` | `/api/matrimony/profiles/:code` | signed in | rate 120/min |
| `GET` | `/api/matrimony/shortlist` | signed in |  |
| `POST` | `/api/matrimony/shortlist` | signed in |  |
| `DELETE` | `/api/matrimony/shortlist/:profileId/:kind` | signed in |  |
| `POST` | `/api/matrimony/interests` | signed in | rate 30/min |
| `GET` | `/api/matrimony/interests` | signed in |  |
| `POST` | `/api/matrimony/interests/:id/respond` | signed in |  |
| `POST` | `/api/matrimony/interests/:id/withdraw` | signed in |  |
| `GET` | `/api/matrimony/interests/:id/messages` | signed in |  |
| `POST` | `/api/matrimony/interests/:id/messages` | signed in | rate 30/min |
| `GET` | `/api/matrimony/blocks` | signed in |  |
| `POST` | `/api/matrimony/blocks` | signed in |  |
| `DELETE` | `/api/matrimony/blocks/:userId` | signed in |  |
| `POST` | `/api/matrimony/reports` | signed in | rate 10/min |
| `GET` | `/api/matrimony/ai/recommendations` | signed in | rate 20/min |
| `POST` | `/api/matrimony/ai/recommendations/:id/dismiss` | signed in |  |
| `GET` | `/api/matrimony/ai/insights` | signed in | rate 10/min |

## media

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/media/photos/:id` | public |  |
| `GET` | `/api/media/consult-audio/:id` | public |  |

## admin

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/admin/stats` | ADMIN, FINANCE |  |
| `GET` | `/api/admin/users` | ADMIN, SUPPORT, MODERATOR |  |
| `GET` | `/api/admin/users/:id` | ADMIN, SUPPORT, MODERATOR |  |
| `PATCH` | `/api/admin/users/:id` | ADMIN, MODERATOR |  |
| `POST` | `/api/admin/users/:id/grant` | ADMIN |  |
| `POST` | `/api/admin/users/:id/coupon` | ADMIN |  |
| `DELETE` | `/api/admin/coupons/:code` | ADMIN |  |
| `PUT` | `/api/admin/users/:id/access` | ADMIN |  |
| `PUT` | `/api/admin/users/:id/roles` | ADMIN |  |
| `GET` | `/api/admin/profiles` | ADMIN, MODERATOR |  |
| `POST` | `/api/admin/profiles/:id/moderate` | ADMIN, MODERATOR |  |
| `POST` | `/api/admin/photos/:id` | ADMIN, MODERATOR |  |
| `GET` | `/api/admin/reports` | ADMIN, MODERATOR |  |
| `POST` | `/api/admin/reports/:id` | ADMIN, MODERATOR |  |
| `GET` | `/api/admin/analyses` | ADMIN, SUPPORT, MODERATOR |  |
| `GET` | `/api/admin/predictions` | ADMIN, SUPPORT, MODERATOR |  |
| `GET` | `/api/admin/payments` | ADMIN, FINANCE |  |
| `GET` | `/api/admin/payments.csv` | ADMIN, FINANCE |  |
| `GET` | `/api/admin/payments/:id` | ADMIN, FINANCE |  |
| `POST` | `/api/admin/payments/:id/refund` | ADMIN | rate 20/min |
| `GET` | `/api/admin/invoices/:id` | ADMIN, FINANCE |  |
| `GET` | `/api/admin/plans` | ADMIN, FINANCE |  |
| `PUT` | `/api/admin/plans/:code` | ADMIN |  |
| `GET` | `/api/admin/discounts` | ADMIN, FINANCE |  |
| `POST` | `/api/admin/discounts` | ADMIN |  |
| `PATCH` | `/api/admin/discounts/:code` | ADMIN |  |
| `GET` | `/api/admin/subscriptions` | ADMIN, FINANCE |  |
| `GET` | `/api/admin/content` | ADMIN |  |
| `PUT` | `/api/admin/content/:key` | ADMIN |  |
| `DELETE` | `/api/admin/content/:key` | ADMIN |  |
| `POST` | `/api/admin/announcements` | ADMIN |  |
| `GET` | `/api/admin/settings` | ADMIN |  |
| `PUT` | `/api/admin/settings/:key` | ADMIN |  |
| `GET` | `/api/admin/ai-usage` | ADMIN |  |
| `GET` | `/api/admin/audit` | ADMIN |  |
| `GET` | `/api/admin/tickets` | ADMIN, SUPPORT, MODERATOR |  |
| `GET` | `/api/admin/tickets/:id` | ADMIN, SUPPORT, MODERATOR |  |
| `POST` | `/api/admin/tickets/:id/reply` | ADMIN, SUPPORT, MODERATOR |  |
| `GET` | `/api/admin/contact` | ADMIN, SUPPORT, MODERATOR |  |
| `POST` | `/api/admin/contact/:id` | ADMIN, SUPPORT, MODERATOR |  |
| `GET` | `/api/admin/consultation-review` | ADMIN, SUPPORT |  |
| `POST` | `/api/admin/consultation-messages/:id` | ADMIN, SUPPORT |  |
| `GET` | `/api/admin/consultations` | ADMIN, SUPPORT, FINANCE |  |
| `GET` | `/api/admin/consultations/:id` | ADMIN, SUPPORT |  |
| `GET` | `/api/admin/astrologers` | ADMIN |  |
| `POST` | `/api/admin/astrologers/:id/review` | ADMIN |  |
| `GET` | `/api/admin/astrologer-payouts` | ADMIN, FINANCE |  |
| `POST` | `/api/admin/astrologer-payouts` | ADMIN, FINANCE |  |
| `GET` | `/api/admin/reconciliation` | ADMIN, FINANCE |  |

## health

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/health` | public |  |

## notifications

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/notifications` | signed in |  |
| `POST` | `/api/notifications/:id/read` | signed in |  |
| `POST` | `/api/notifications/read-all` | signed in |  |
| `GET` | `/api/notifications/preferences` | signed in |  |
| `PUT` | `/api/notifications/preferences` | signed in |  |

## push

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/push/public-key` | public |  |
| `POST` | `/api/push/subscribe` | signed in |  |
| `POST` | `/api/push/unsubscribe` | signed in |  |

## support

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/support/tickets` | signed in |  |
| `POST` | `/api/support/tickets` | signed in | rate 5/min |
| `GET` | `/api/support/tickets/:id` | signed in |  |
| `POST` | `/api/support/tickets/:id/messages` | signed in | rate 20/min |

## contact

| Method | Path | Access | Notes |
|---|---|---|---|
| `POST` | `/api/contact` | public | rate 3/min |

## content

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/content` | public |  |

## legal

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/legal` | public |  |

## assistant

| Method | Path | Access | Notes |
|---|---|---|---|
| `POST` | `/api/assistant` | public | rate 30/min |

## astrologers

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/astrologers` | public |  |
| `GET` | `/api/astrologers/:id` | public |  |
| `POST` | `/api/astrologers/apply` | signed in | rate 5/min |

## consultations

| Method | Path | Access | Notes |
|---|---|---|---|
| `POST` | `/api/consultations` | signed in | rate 10/min |
| `GET` | `/api/consultations` | signed in |  |
| `GET` | `/api/consultations/:id` | signed in |  |
| `POST` | `/api/consultations/:id/messages` | signed in | raw body; rate 20/min |
| `POST` | `/api/consultations/:id/close` | signed in |  |
| `POST` | `/api/consultations/:id/cancel` | signed in |  |

## astrologer

| Method | Path | Access | Notes |
|---|---|---|---|
| `GET` | `/api/astrologer/me` | signed in |  |
| `PATCH` | `/api/astrologer/me` | signed in |  |
| `GET` | `/api/astrologer/consultations` | ASTROLOGER |  |
| `GET` | `/api/astrologer/consultations/:id` | ASTROLOGER |  |
| `POST` | `/api/astrologer/consultations/:id/messages` | ASTROLOGER | raw body; rate 30/min |

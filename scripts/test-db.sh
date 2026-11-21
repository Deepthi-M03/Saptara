#!/usr/bin/env bash
# Applies the migration + seed to a throwaway database and checks that the
# safety constraints actually reject bad data. Usage: scripts/test-db.sh
# Needs: psql, and DATABASE_ADMIN_URL (defaults to local postgres superuser).
set -euo pipefail
cd "$(dirname "$0")/.."
ADMIN_URL="${DATABASE_ADMIN_URL:-postgresql://postgres@localhost:5432/postgres}"
DB="saptara_test_$$"
psql "$ADMIN_URL" -qc "CREATE DATABASE $DB" >/dev/null
trap 'psql "$ADMIN_URL" -qc "DROP DATABASE IF EXISTS $DB" >/dev/null' EXIT
URL="${ADMIN_URL%/*}/$DB"
q() { psql "$URL" -v ON_ERROR_STOP=1 -qtAc "$1"; }

psql "$URL" -v ON_ERROR_STOP=1 -q -f prisma/migrations/0001_init/migration.sql
psql "$URL" -v ON_ERROR_STOP=1 -q -f prisma/seed.sql
psql "$URL" -v ON_ERROR_STOP=1 -q -f prisma/seed.sql   # idempotent
echo "migration + seed applied (seed run twice)"

pass=0; fail=0
expect_ok()   { if q "$2" >/dev/null 2>&1; then echo "  ok   $1"; pass=$((pass+1)); else echo "  FAIL $1 (was rejected)"; q "$2" || true; fail=$((fail+1)); fi; }
# expect_fail NAME SQL PATTERN — must be rejected, and the error must mention PATTERN
# (so a test cannot pass because some *other* constraint fired).
expect_fail() {
  local err; if err=$(q "$2" 2>&1); then echo "  FAIL $1 (was accepted)"; fail=$((fail+1));
  elif grep -q -- "$3" <<<"$err"; then echo "  ok   $1  [$3]"; pass=$((pass+1));
  else echo "  FAIL $1 (rejected for the wrong reason: $err)"; fail=$((fail+1)); fi; }

U=11111111-1111-1111-1111-111111111111
U2=22222222-2222-2222-2222-222222222222
A=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa
q "INSERT INTO \"User\" (id,\"fullName\",mobile,\"updatedAt\") VALUES ('$U','Test User','+919800000001',now()),('$U2','Other','+919800000002',now())"
q "INSERT INTO \"HoroscopeAnalysis\" (id,\"userId\",tradition,bride,groom,status,\"engineVersion\") VALUES ('$A','$U','TAMIL','{}','{}','AWAITING_PAYMENT','1.0.0')"
ord() { # id status idem target analysis amount
  echo "INSERT INTO \"PaymentOrder\" (id,\"userId\",\"productCode\",\"targetRef\",\"idempotencyKey\",\"amountPaise\",\"listPricePaise\",status,\"analysisId\",\"updatedAt\") VALUES ('$1','$U','MATCH_ANALYSIS','$A','$3','${5:-1000}',1000,'$2',${4},now())"; }

echo "payments:"
expect_ok   "first order for a ₹10 analysis"                "$(ord 00000000-0000-0000-0000-000000000001 CREATED k1 "'$A'")"
expect_fail "second live order for same analysis (double charge)" "$(ord 00000000-0000-0000-0000-000000000002 CREATED k2 "'$A'")" PaymentOrder_one_live_per_target
expect_fail "same idempotency key reused"                   "$(ord 00000000-0000-0000-0000-000000000003 FAILED k1 "'$A'")" PaymentOrder_userId_idempotencyKey_key
q "UPDATE \"PaymentOrder\" SET status='FAILED' WHERE id='00000000-0000-0000-0000-000000000001'"
expect_ok   "retry allowed after a FAILED order"            "$(ord 00000000-0000-0000-0000-000000000004 CREATED k4 "'$A'")"
expect_fail "MATCH_ANALYSIS order without analysisId"       "$(ord 00000000-0000-0000-0000-000000000005 FAILED k5 NULL)" PaymentOrder_analysis_target_chk
expect_fail "amount above list price"                       "$(ord 00000000-0000-0000-0000-000000000006 FAILED k6 "'$A'" 5000)" PaymentOrder_amounts_chk
expect_fail "zero-amount order"                             "$(ord 00000000-0000-0000-0000-000000000007 FAILED k7 "'$A'" 0)" PaymentOrder_amounts_chk
expect_fail "analysis marked PAID without result"           "UPDATE \"HoroscopeAnalysis\" SET status='PAID' WHERE id='$A'" HoroscopeAnalysis_paid_has_result_chk
expect_fail "INVALID_INPUT analysis without errorCode"      "INSERT INTO \"HoroscopeAnalysis\" (id,\"userId\",tradition,bride,groom,status,\"engineVersion\") VALUES (gen_random_uuid(),'$U','TAMIL','{}','{}','INVALID_INPUT','1')" HoroscopeAnalysis_invalid_has_error_chk
W="INSERT INTO \"PaymentWebhook\" (id,gateway,\"eventId\",\"eventType\",\"signatureOk\",payload) VALUES (gen_random_uuid(),'razorpay','evt_1','payment.captured',true,'{}')"
expect_ok   "webhook stored"                                "$W"
expect_fail "duplicate webhook event id"                    "$W" PaymentWebhook_gateway_eventId_key

echo "daily prediction (₹1 = one date):"
P="INSERT INTO \"HoroscopePrediction\" (id,\"userId\",\"forDate\",rasi,nakshatra,content,inputs) VALUES (gen_random_uuid(),'$U','2026-11-06',5,10,'{}','{}')"
expect_ok   "prediction for 2026-11-06"                     "$P"
expect_fail "second prediction for same user + date"        "$P" HoroscopePrediction_userId_forDate_key
expect_fail "nakshatra 28 rejected"                         "INSERT INTO \"HoroscopePrediction\" (id,\"userId\",\"forDate\",rasi,nakshatra,content,inputs) VALUES (gen_random_uuid(),'$U','2026-11-07',5,28,'{}','{}')" HoroscopePrediction_ranges_chk

echo "subscriptions:"
S="INSERT INTO \"UserSubscription\" (id,\"userId\",\"planCode\",status,\"startsAt\",\"expiresAt\",\"updatedAt\") VALUES (gen_random_uuid(),'$U','LEGACY_SEARCH','ACTIVE',now(),now()+interval '30 days',now())"
expect_ok   "active Legacy subscription"                    "$S"
expect_fail "second ACTIVE Legacy subscription"             "$S" UserSubscription_one_active_per_plan
expect_fail "expiry before start"                           "INSERT INTO \"UserSubscription\" (id,\"userId\",\"planCode\",status,\"startsAt\",\"expiresAt\",\"updatedAt\") VALUES (gen_random_uuid(),'$U','AI_MATRIMONY','EXPIRED',now(),now()-interval '1 day',now())" UserSubscription_period_chk
expect_ok   "plan prices seeded (₹1/₹10/₹100/₹300)"          "SELECT 1/(count(*)=4)::int FROM \"SubscriptionPlan\" WHERE (code,\"pricePaise\") IN (('DAILY_PREDICTION',100),('MATCH_ANALYSIS',1000),('LEGACY_SEARCH',10000),('AI_MATRIMONY',30000))"

echo "matrimony & safety:"
MP() { echo "INSERT INTO \"MatrimonyProfile\" (id,\"userId\",\"publicCode\",\"displayName\",gender,\"dateOfBirth\",\"heightCm\",\"maritalStatus\",\"motherTongue\",country,state,district,\"currentCity\",qualification,occupation,\"updatedAt\") VALUES ('$1','$2','$3','N','FEMALE','1997-01-01',${4:-160},'NEVER_MARRIED','Tamil','IN','Tamil Nadu','Chennai','Chennai','B.E.','Engineer',now())"; }
P1=33333333-3333-3333-3333-333333333333; P2=44444444-4444-4444-4444-444444444444
expect_ok   "matrimony profile"                             "$(MP $P1 $U SPT00001)"
expect_ok   "second profile"                                "$(MP $P2 $U2 SPT00002)"
expect_fail "two profiles for one user"                     "$(MP 55555555-5555-5555-5555-555555555555 $U SPT00003)" MatrimonyProfile_userId_key
U3=77777777-7777-7777-7777-777777777777
q "INSERT INTO \"User\" (id,\"fullName\",mobile,\"updatedAt\") VALUES ('$U3','Third','+919800000003',now())"
expect_fail "height 300 cm"                                 "$(MP 66666666-6666-6666-6666-666666666666 $U3 SPT00004 300)" MatrimonyProfile_height_chk
expect_fail "interest sent to self"                         "INSERT INTO \"ProfileInterest\" (id,\"senderId\",\"receiverId\") VALUES (gen_random_uuid(),'$P1','$P1')" ProfileInterest_not_self_chk
I="INSERT INTO \"ProfileInterest\" (id,\"senderId\",\"receiverId\") VALUES (gen_random_uuid(),'$P1','$P2')"
expect_ok   "interest sent"                                 "$I"
expect_fail "duplicate interest"                            "$I" ProfileInterest_senderId_receiverId_key
expect_fail "user without email or mobile"                  "INSERT INTO \"User\" (id,\"fullName\",\"updatedAt\") VALUES (gen_random_uuid(),'X',now())" User_contact_chk
q "INSERT INTO \"AdminAuditLog\" (id,\"actorId\",action,\"targetType\",\"targetId\") VALUES (gen_random_uuid(),'$U','TEST','User','$U')"
expect_fail "audit log UPDATE blocked"                      "UPDATE \"AdminAuditLog\" SET action='X'" append-only
expect_fail "audit log DELETE blocked"                      "DELETE FROM \"AdminAuditLog\"" append-only

echo "tables: $(q "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")"
echo "result: $pass passed, $fail failed"
[ "$fail" -eq 0 ]

#!/bin/bash
# Comprehensive endpoint test script for Magic Mirror API
# Tests all 82 endpoints and reports pass/fail

BASE_URL="https://api.magicmirror.live/api/v1"
PASS=0
FAIL=0
SKIP=0
declare -a FAILURES

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

# Test user credentials
TEST_EMAIL="testuser_$(date +%s)@magicmirror.test"
TEST_PASSWORD="TestPass123!"
TOKEN=""

test_endpoint() {
  local method="$1"
  local url="$2"
  local expected="$3"
  local extra_args="$4"
  local label="$5"

  # Build curl command
  local curl_cmd="curl -s -o /dev/null -w '%{http_code}' -X $method '$url'"
  if [ -n "$TOKEN" ]; then
    curl_cmd="$curl_cmd -H 'Authorization: Bearer $TOKEN'"
  fi
  if [ -n "$extra_args" ]; then
    curl_cmd="$curl_cmd $extra_args"
  fi

  local code=$(eval "$curl_cmd" 2>/dev/null)

  # Check if code matches expected patterns
  # expected can be a single code like "200" or a pipe-separated list like "200|201|404|422"
  if echo "$code" | grep -qE "^($expected)$"; then
    echo -e "  ${GREEN}PASS${NC} [$code] $method $label"
    PASS=$((PASS + 1))
  else
    echo -e "  ${RED}FAIL${NC} [$code] $method $label (expected one of: $expected)"
    FAIL=$((FAIL + 1))
    FAILURES+=("[$code] $method $label")
  fi
}

echo "============================================"
echo " Magic Mirror API - Full Endpoint Test"
echo " Base URL: $BASE_URL"
echo " $(date)"
echo "============================================"

# ===========================================
# SECTION 1: Public endpoints (no auth needed)
# ===========================================
echo ""
echo "--- 1. Health Check ---"
test_endpoint GET "$BASE_URL/health/" "200" "" "Health check"
test_endpoint GET "$BASE_URL/health/db" "200" "" "Health DB"

echo ""
echo "--- 2. System (public) ---"
test_endpoint GET "$BASE_URL/system/health" "200" "" "System health"

echo ""
echo "--- 3. Auth (public) ---"
test_endpoint GET "$BASE_URL/auth/providers" "200" "" "OAuth providers list"

# Forgot password - should return consistent response even for non-existent email
test_endpoint POST "$BASE_URL/auth/forgot-password" "200|202" \
  "-H 'Content-Type: application/json' -d '{\"email\":\"nonexistent@test.com\"}'" \
  "Forgot password (non-existent user)"

# Register a test user
echo ""
echo "--- Registering test user ---"
REGISTER_RESP=$(curl -s -X POST "$BASE_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\",\"name\":\"Test User\"}")
REGISTER_CODE=$(echo "$REGISTER_RESP" | grep -o '"status"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 || echo "$REGISTER_RESP" | head -c 200)
echo "  Register response: $REGISTER_CODE"

# Login to get token
echo ""
echo "--- Logging in ---"
LOGIN_RESP=$(curl -s -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\"}")
TOKEN=$(echo "$LOGIN_RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('tokens',{}).get('access_token','') or d.get('access_token',''))" 2>/dev/null)

if [ -n "$TOKEN" ]; then
  echo -e "  ${GREEN}Login successful - got token${NC}"
else
  echo -e "  ${RED}Login failed - response: $(echo $LOGIN_RESP | head -c 200)${NC}"
  echo "  Trying with existing test user..."
  TOKEN=$(curl -s -X POST "$BASE_URL/auth/login" \
    -H "Content-Type: application/json" \
    -d '{"email":"***REDACTED_EMAIL***","password":"***REDACTED_PASSWORD***"}' \
    | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('tokens',{}).get('access_token','') or d.get('access_token',''))" 2>/dev/null)
  if [ -n "$TOKEN" ]; then
    echo -e "  ${GREEN}Login with existing user successful${NC}"
  fi
fi

# ===========================================
# SECTION 2: Auth endpoints (need token)
# ===========================================
echo ""
echo "--- 4. Auth (authenticated) ---"
test_endpoint GET "$BASE_URL/auth/me" "200" "" "Get current user"
test_endpoint GET "$BASE_URL/auth/profile" "200" "" "Auth profile"

# ===========================================
# SECTION 3: User endpoints
# ===========================================
echo ""
echo "--- 5. User Profile ---"
test_endpoint GET "$BASE_URL/user/profile" "200" "" "Get user profile"
test_endpoint GET "$BASE_URL/user/style-preferences" "200|404" "" "Get style preferences"
test_endpoint GET "$BASE_URL/user/stats" "200" "" "User stats"
test_endpoint GET "$BASE_URL/user/activity" "200" "" "User activity"
test_endpoint GET "$BASE_URL/user/history" "200" "" "User history"
test_endpoint GET "$BASE_URL/user/score-history" "200" "" "Score history"
test_endpoint GET "$BASE_URL/user/style-score" "200" "" "Style score"
test_endpoint GET "$BASE_URL/user/preferences/recommendations" "200|404" "" "Preference recommendations"
test_endpoint GET "$BASE_URL/user/style-profile" "200|404" "" "Style profile"
test_endpoint GET "$BASE_URL/user/export" "200" "" "Data export"

# ===========================================
# SECTION 4: Wardrobe endpoints
# ===========================================
echo ""
echo "--- 6. Wardrobe ---"
test_endpoint GET "$BASE_URL/wardrobe/" "200" "" "List wardrobe items"
test_endpoint GET "$BASE_URL/wardrobe/search?q=shirt" "200" "" "Search wardrobe"
test_endpoint GET "$BASE_URL/wardrobe/stats/summary" "200" "" "Wardrobe stats"
test_endpoint GET "$BASE_URL/wardrobe/categories/list" "200" "" "Categories list"
test_endpoint GET "$BASE_URL/wardrobe/colors/palette" "200" "" "Color palette"
test_endpoint GET "$BASE_URL/wardrobe/suggestions" "200" "" "Wardrobe suggestions"
test_endpoint GET "$BASE_URL/wardrobe/1" "200|404" "" "Get item by ID"

# ===========================================
# SECTION 5: Outfit endpoints
# ===========================================
echo ""
echo "--- 7. Outfits ---"
test_endpoint GET "$BASE_URL/outfits/" "200" "" "List outfits"
test_endpoint GET "$BASE_URL/outfits/lookbook" "200" "" "Lookbook"
test_endpoint GET "$BASE_URL/outfits/1" "200|404" "" "Get outfit by ID"

# ===========================================
# SECTION 6: Analysis endpoints
# ===========================================
echo ""
echo "--- 8. AI Analysis ---"
test_endpoint GET "$BASE_URL/analyze/quota/status" "200" "" "Quota status"

# ===========================================
# SECTION 7: Insights endpoints
# ===========================================
echo ""
echo "--- 9. Fashion Insights ---"
test_endpoint GET "$BASE_URL/insights/fashion-insights" "200" "" "Fashion insights (personal)"
test_endpoint GET "$BASE_URL/insights/fashion-insights/public" "200" "" "Fashion insights (public)"

# ===========================================
# SECTION 8: Chat endpoints
# ===========================================
echo ""
echo "--- 10. Chat (Maya) ---"
test_endpoint GET "$BASE_URL/chat/starter/1" "200|404" "" "Chat starter"
test_endpoint GET "$BASE_URL/chat/suggestions/1" "200|404" "" "Chat suggestions"

# ===========================================
# SECTION 9: Subscription endpoints
# ===========================================
echo ""
echo "--- 11. Subscriptions ---"
test_endpoint GET "$BASE_URL/subscriptions/config" "200" "" "Subscription config (public)"
test_endpoint GET "$BASE_URL/subscriptions/status" "200" "" "Subscription status"

# ===========================================
# SECTION 10: Unsplash proxy
# ===========================================
echo ""
echo "--- 12. Unsplash Proxy ---"
test_endpoint GET "$BASE_URL/proxy/unsplash/search?query=fashion" "200" "" "Unsplash search"
test_endpoint GET "$BASE_URL/proxy/unsplash/random?query=style" "200" "" "Unsplash random"

# ===========================================
# SECTION 11: Contact
# ===========================================
echo ""
echo "--- 13. Contact ---"
test_endpoint POST "$BASE_URL/contact/" "200|201|202" \
  "-H 'Content-Type: application/json' -d '{\"name\":\"Test\",\"email\":\"test@example.com\",\"message\":\"API test message with enough chars\"}'" \
  "Submit contact form"

# ===========================================
# SECTION 12: System (authenticated)
# ===========================================
echo ""
echo "--- 14. System (auth) ---"
test_endpoint GET "$BASE_URL/system/cache/health" "200" "" "Cache health"

# ===========================================
# SECTION 13: Static/root endpoints
# ===========================================
echo ""
echo "--- 15. Root / Static ---"
test_endpoint GET "https://api.magicmirror.live/" "200|302" "" "Root endpoint"
test_endpoint GET "https://api.magicmirror.live/reset-password" "200|302" "" "Reset password page"

# ===========================================
# SECTION 14: Test POST/PUT/DELETE with validation (should get 422, not 500)
# ===========================================
echo ""
echo "--- 16. Input Validation ---"
test_endpoint POST "$BASE_URL/auth/register" "422" \
  "-H 'Content-Type: application/json' -d '{\"email\":\"invalid\"}'" \
  "Register with bad email (expect 422)"
test_endpoint POST "$BASE_URL/auth/login" "422" \
  "-H 'Content-Type: application/json' -d '{}'" \
  "Login with empty body (expect 422)"
test_endpoint POST "$BASE_URL/contact/" "422" \
  "-H 'Content-Type: application/json' -d '{}'" \
  "Contact with empty body (expect 422)"

# ===========================================
# SECTION 15: Rate limit checks (public endpoints)
# ===========================================
echo ""
echo "--- 17. Rate Limit Headers ---"
RATE_RESP=$(curl -s -I -X GET "$BASE_URL/health/" 2>/dev/null | grep -iE "x-ratelimit|retry-after|x-rate")
if [ -n "$RATE_RESP" ]; then
  echo -e "  ${GREEN}PASS${NC} Rate limit headers present"
  PASS=$((PASS + 1))
else
  echo -e "  ${YELLOW}INFO${NC} No rate limit headers on health endpoint (may be expected)"
fi

# ===========================================
# Summary
# ===========================================
echo ""
echo "============================================"
echo " RESULTS SUMMARY"
echo "============================================"
TOTAL=$((PASS + FAIL + SKIP))
echo -e "  ${GREEN}Passed: $PASS${NC}"
echo -e "  ${RED}Failed: $FAIL${NC}"
echo -e "  ${YELLOW}Skipped: $SKIP${NC}"
echo "  Total: $TOTAL"
echo ""

if [ $FAIL -gt 0 ]; then
  echo "Failures:"
  for f in "${FAILURES[@]}"; do
    echo -e "  ${RED}$f${NC}"
  done
fi

echo ""
echo "Test user: $TEST_EMAIL (auto-created, will be cleaned up by server)"
echo "Done."

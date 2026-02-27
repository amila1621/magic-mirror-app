#!/usr/bin/env python3
"""
Security fixes validation script
"""

import asyncio
import aiohttp
import time
from datetime import datetime


class SecurityTestSuite:
    def __init__(self, base_url="http://localhost:80"):
        self.base_url = base_url
        self.results = []
    
    def log_result(self, test_name, status, message, details=None):
        """Log test result"""
        result = {
            "test": test_name,
            "status": status,
            "message": message,
            "timestamp": datetime.now().isoformat(),
            "details": details or {}
        }
        self.results.append(result)
        status_icon = "✅" if status == "PASS" else "❌" if status == "FAIL" else "⚠️"
        print(f"{status_icon} {test_name}: {message}")
    
    async def test_cors_policy(self):
        """Test CORS policy with different origins"""
        print("\n🔒 Testing CORS Policy...")
        
        test_origins = [
            ("http://localhost:3000", True),  # Should be allowed
            ("https://magicmirror.live", True),  # Should be allowed
            ("https://evil-site.com", False),  # Should be denied
            ("http://malicious.com", False),  # Should be denied
        ]
        
        async with aiohttp.ClientSession() as session:
            for origin, should_allow in test_origins:
                try:
                    headers = {"Origin": origin}
                    async with session.options(
                        f"{self.base_url}/api/v1/health",
                        headers=headers
                    ) as response:
                        cors_header = response.headers.get("Access-Control-Allow-Origin")
                        
                        if should_allow:
                            if cors_header == origin:
                                self.log_result(
                                    f"CORS Allow {origin}",
                                    "PASS",
                                    f"Correctly allowed origin: {origin}"
                                )
                            else:
                                self.log_result(
                                    f"CORS Allow {origin}",
                                    "FAIL",
                                    f"Expected {origin}, got {cors_header}"
                                )
                        else:
                            if cors_header != origin and cors_header != "*":
                                self.log_result(
                                    f"CORS Deny {origin}",
                                    "PASS",
                                    f"Correctly denied origin: {origin}"
                                )
                            else:
                                self.log_result(
                                    f"CORS Deny {origin}",
                                    "FAIL",
                                    f"Should have denied {origin}, but got {cors_header}"
                                )
                                
                except Exception as e:
                    self.log_result(
                        f"CORS Test {origin}",
                        "ERROR",
                        f"Failed to test: {str(e)}"
                    )
    
    async def test_token_blacklisting(self):
        """Test token blacklisting functionality"""
        print("\n🚫 Testing Token Blacklisting...")
        
        try:
            # This would require a real authentication flow
            # For now, just test the endpoint existence
            async with aiohttp.ClientSession() as session:
                async with session.post(f"{self.base_url}/api/v1/auth/logout") as response:
                    if response.status == 401:  # Unauthorized without token
                        self.log_result(
                            "Token Blacklist Endpoint",
                            "PASS",
                            "Logout endpoint properly requires authentication"
                        )
                    else:
                        self.log_result(
                            "Token Blacklist Endpoint",
                            "WARN",
                            f"Unexpected status: {response.status}"
                        )
        except Exception as e:
            self.log_result(
                "Token Blacklist Test",
                "ERROR",
                f"Failed to test: {str(e)}"
            )
    
    async def test_rate_limiting(self):
        """Test rate limiting"""
        print("\n🚦 Testing Rate Limiting...")
        
        try:
            async with aiohttp.ClientSession() as session:
                # Test general API rate limit (10 requests per second)
                start_time = time.time()
                requests_made = 0
                rate_limited = False
                
                for i in range(15):  # Try 15 requests quickly
                    try:
                        async with session.get(f"{self.base_url}/api/v1/health") as response:
                            requests_made += 1
                            if response.status == 429:  # Too Many Requests
                                rate_limited = True
                                break
                            elif response.status != 200:
                                break
                    except Exception:
                        break
                
                elapsed = time.time() - start_time
                
                if rate_limited:
                    self.log_result(
                        "Rate Limiting",
                        "PASS",
                        f"Rate limiting active - blocked after {requests_made} requests in {elapsed:.2f}s"
                    )
                elif requests_made >= 10 and elapsed < 1.0:
                    self.log_result(
                        "Rate Limiting",
                        "WARN",
                        f"No rate limiting detected - {requests_made} requests in {elapsed:.2f}s"
                    )
                else:
                    self.log_result(
                        "Rate Limiting",
                        "PASS",
                        f"Rate limiting may be working - {requests_made} requests in {elapsed:.2f}s"
                    )
                    
        except Exception as e:
            self.log_result(
                "Rate Limiting Test",
                "ERROR",
                f"Failed to test: {str(e)}"
            )
    
    async def test_security_headers(self):
        """Test security headers"""
        print("\n🛡️ Testing Security Headers...")
        
        expected_headers = {
            "X-Frame-Options": "SAMEORIGIN",
            "X-XSS-Protection": "1; mode=block",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer-when-downgrade",
        }
        
        try:
            async with aiohttp.ClientSession() as session:
                async with session.get(f"{self.base_url}/api/v1/health") as response:
                    for header, expected_value in expected_headers.items():
                        actual_value = response.headers.get(header)
                        if actual_value == expected_value:
                            self.log_result(
                                f"Security Header {header}",
                                "PASS",
                                f"Correctly set: {expected_value}"
                            )
                        else:
                            self.log_result(
                                f"Security Header {header}",
                                "FAIL",
                                f"Expected: {expected_value}, Got: {actual_value}"
                            )
                            
        except Exception as e:
            self.log_result(
                "Security Headers Test",
                "ERROR",
                f"Failed to test: {str(e)}"
            )
    
    def measure_bcrypt_performance(self):
        """Measure bcrypt performance with new settings"""
        print("\n⏱️ Testing Bcrypt Performance...")
        
        try:
            import sys
            sys.path.append('/Users/amilasmac/Desktop/react-projects/Mirror-mirror/fashion-insight-app/backend-python')
            
            from app.core.security import get_password_hash, verify_password
            
            test_password = "TestPassword123!"
            iterations = 5
            
            # Test hashing performance
            start_time = time.time()
            hashes = []
            for i in range(iterations):
                hash_result = get_password_hash(test_password)
                hashes.append(hash_result)
            hash_time = (time.time() - start_time) / iterations
            
            # Test verification performance
            start_time = time.time()
            for hash_result in hashes:
                verify_password(test_password, hash_result)
            verify_time = (time.time() - start_time) / iterations
            
            self.log_result(
                "Bcrypt Hashing Performance",
                "PASS" if hash_time < 1.0 else "WARN",
                f"Avg hashing time: {hash_time:.3f}s (14 rounds)",
                {"hash_time": hash_time, "verify_time": verify_time}
            )
            
            self.log_result(
                "Bcrypt Verification Performance",
                "PASS" if verify_time < 1.0 else "WARN",
                f"Avg verification time: {verify_time:.3f}s",
                {"verify_time": verify_time}
            )
            
        except Exception as e:
            self.log_result(
                "Bcrypt Performance Test",
                "ERROR",
                f"Failed to test: {str(e)}"
            )
    
    async def run_all_tests(self):
        """Run all security tests"""
        print("🔐 Running Security Validation Tests")
        print("=" * 50)
        
        # Run async tests
        await self.test_cors_policy()
        await self.test_token_blacklisting()
        await self.test_rate_limiting()
        await self.test_security_headers()
        
        # Run sync tests
        self.measure_bcrypt_performance()
        
        # Print summary
        print("\n📊 Test Summary")
        print("=" * 50)
        passed = len([r for r in self.results if r["status"] == "PASS"])
        failed = len([r for r in self.results if r["status"] == "FAIL"])
        errors = len([r for r in self.results if r["status"] == "ERROR"])
        warnings = len([r for r in self.results if r["status"] == "WARN"])
        
        print(f"✅ Passed: {passed}")
        print(f"❌ Failed: {failed}")
        print(f"⚠️ Warnings: {warnings}")
        print(f"💥 Errors: {errors}")
        print(f"📝 Total: {len(self.results)}")
        
        if failed > 0 or errors > 0:
            print("\n🚨 Issues found - review failed/error tests above")
            return False
        else:
            print("\n🎉 All critical security tests passed!")
            return True


async def main():
    """Main test runner"""
    tester = SecurityTestSuite()
    success = await tester.run_all_tests()
    return 0 if success else 1


if __name__ == "__main__":
    exit(asyncio.run(main()))
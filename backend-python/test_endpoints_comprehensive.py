#!/usr/bin/env python3
"""
Comprehensive endpoint testing for Fashion Insight API Python Backend
Tests all major endpoints and generates a detailed report
"""

import requests
import json
import sys
from datetime import datetime
from typing import Dict, Any

# Base URL for the API
BASE_URL = "http://localhost:8000"
API_V1 = f"{BASE_URL}/api/v1"

class APITester:
    def __init__(self):
        self.session = requests.Session()
        self.access_token = None
        self.user_id = None
        self.test_results = []
        
    def log_test(self, endpoint: str, method: str, status_code: int, success: bool, response_data: Any = None, error: str = None):
        """Log test result"""
        result = {
            "endpoint": endpoint,
            "method": method,
            "status_code": status_code,
            "success": success,
            "timestamp": datetime.now().isoformat(),
            "response_data": response_data,
            "error": error
        }
        self.test_results.append(result)
        
        # Print immediate feedback
        status = "✅ PASS" if success else "❌ FAIL"
        print(f"{status} {method} {endpoint} -> {status_code}")
        if error:
            print(f"   Error: {error}")
    
    def test_health_endpoints(self):
        """Test health check endpoints"""
        print("\n🏥 Testing Health Endpoints...")
        
        # Root endpoint
        try:
            response = self.session.get(f"{BASE_URL}/")
            success = response.status_code == 200 and "Fashion Insight API" in response.text
            self.log_test("/", "GET", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/", "GET", 0, False, None, str(e))
        
        # API health endpoint
        try:
            response = self.session.get(f"{API_V1}/health/")
            success = response.status_code == 200 and response.json().get("status") == "healthy"
            self.log_test("/api/v1/health/", "GET", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/health/", "GET", 0, False, None, str(e))
        
        # System health endpoint
        try:
            response = self.session.get(f"{API_V1}/system/health")
            success = response.status_code == 200
            self.log_test("/api/v1/system/health", "GET", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/system/health", "GET", 0, False, None, str(e))
    
    def test_auth_endpoints(self):
        """Test authentication endpoints"""
        print("\n🔐 Testing Authentication Endpoints...")
        
        # User registration
        try:
            registration_data = {
                "name": "Test User API",
                "email": f"test_{datetime.now().timestamp()}@example.com",
                "password": "testpassword123"
            }
            response = self.session.post(f"{API_V1}/auth/register", json=registration_data)
            success = response.status_code == 201
            if success:
                response_data = response.json()
                self.access_token = response_data.get("tokens", {}).get("access_token")
                self.user_id = response_data.get("user", {}).get("id")
                self.session.headers.update({"Authorization": f"Bearer {self.access_token}"})
            
            self.log_test("/api/v1/auth/register", "POST", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/auth/register", "POST", 0, False, None, str(e))
        
        # User login
        try:
            login_data = {
                "email": registration_data["email"],
                "password": registration_data["password"]
            }
            response = self.session.post(f"{API_V1}/auth/login", json=login_data)
            success = response.status_code == 200
            if success:
                response_data = response.json()
                # Update token if login provides new one
                new_token = response_data.get("tokens", {}).get("access_token")
                if new_token:
                    self.access_token = new_token
                    self.session.headers.update({"Authorization": f"Bearer {self.access_token}"})
            
            self.log_test("/api/v1/auth/login", "POST", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/auth/login", "POST", 0, False, None, str(e))
        
        # Get user profile
        if self.access_token:
            try:
                response = self.session.get(f"{API_V1}/auth/me")
                success = response.status_code == 200
                self.log_test("/api/v1/auth/me", "GET", response.status_code, success, response.json())
            except Exception as e:
                self.log_test("/api/v1/auth/me", "GET", 0, False, None, str(e))
    
    def test_user_endpoints(self):
        """Test user management endpoints"""
        print("\n👤 Testing User Endpoints...")
        
        if not self.access_token:
            print("❌ Skipping user tests - no access token")
            return
        
        # Get user profile (corrected endpoint)
        try:
            response = self.session.get(f"{API_V1}/users/profile")
            success = response.status_code == 200
            self.log_test("/api/v1/users/profile", "GET", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/users/profile", "GET", 0, False, None, str(e))
        
        # Update user profile
        try:
            profile_update = {
                "name": "Updated Test User",
                "phone_number": "+1234567890",
                "country": "US"
            }
            response = self.session.put(f"{API_V1}/users/profile", json=profile_update)
            success = response.status_code == 200
            self.log_test("/api/v1/users/profile", "PUT", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/users/profile", "PUT", 0, False, None, str(e))
        
        # Get user preferences (Python backend specific)
        try:
            response = self.session.get(f"{API_V1}/users/style-preferences")
            success = response.status_code in [200, 404]  # 404 is OK if no preferences set
            self.log_test("/api/v1/users/style-preferences", "GET", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/users/style-preferences", "GET", 0, False, None, str(e))
    
    def test_outfit_endpoints(self):
        """Test outfit endpoints"""
        print("\n👗 Testing Outfit Endpoints...")
        
        if not self.access_token:
            print("❌ Skipping outfit tests - no access token")
            return
        
        # List outfits
        try:
            response = self.session.get(f"{API_V1}/outfits/")
            success = response.status_code == 200
            self.log_test("/api/v1/outfits/", "GET", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/outfits/", "GET", 0, False, None, str(e))
        
        # Test outfit creation without image (should fail)
        try:
            outfit_data = {
                "occasion": "casual",
                "privacy_note": "test outfit"
            }
            response = self.session.post(f"{API_V1}/outfits/", json=outfit_data)
            success = response.status_code in [400, 422]  # Should fail without image
            self.log_test("/api/v1/outfits/", "POST", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/outfits/", "POST", 0, False, None, str(e))
    
    def test_wardrobe_endpoints(self):
        """Test wardrobe endpoints"""
        print("\n👔 Testing Wardrobe Endpoints...")
        
        if not self.access_token:
            print("❌ Skipping wardrobe tests - no access token")
            return
        
        # List wardrobe items
        try:
            response = self.session.get(f"{API_V1}/wardrobe/")
            success = response.status_code == 200
            self.log_test("/api/v1/wardrobe/", "GET", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/wardrobe/", "GET", 0, False, None, str(e))
        
        # Get wardrobe categories
        try:
            response = self.session.get(f"{API_V1}/wardrobe/categories/list")
            success = response.status_code == 200
            self.log_test("/api/v1/wardrobe/categories/list", "GET", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/wardrobe/categories/list", "GET", 0, False, None, str(e))
        
        # Get wardrobe statistics
        try:
            response = self.session.get(f"{API_V1}/wardrobe/stats/summary")
            success = response.status_code == 200
            self.log_test("/api/v1/wardrobe/stats/summary", "GET", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/wardrobe/stats/summary", "GET", 0, False, None, str(e))
        
        # Test wardrobe search
        try:
            response = self.session.get(f"{API_V1}/wardrobe/search?q=shirt")
            success = response.status_code == 200
            self.log_test("/api/v1/wardrobe/search?q=shirt", "GET", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/wardrobe/search?q=shirt", "GET", 0, False, None, str(e))
    
    def test_error_handling(self):
        """Test error handling"""
        print("\n🚨 Testing Error Handling...")
        
        # Test 404 endpoints
        try:
            response = self.session.get(f"{API_V1}/nonexistent")
            success = response.status_code == 404
            self.log_test("/api/v1/nonexistent", "GET", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/nonexistent", "GET", 0, False, None, str(e))
        
        # Test unauthorized access
        unauthorized_session = requests.Session()
        try:
            response = unauthorized_session.get(f"{API_V1}/users/me")
            success = response.status_code == 401
            self.log_test("/api/v1/users/me (unauthorized)", "GET", response.status_code, success, response.json())
        except Exception as e:
            self.log_test("/api/v1/users/me (unauthorized)", "GET", 0, False, None, str(e))
    
    def generate_report(self):
        """Generate test report"""
        print("\n" + "="*60)
        print("📊 TEST REPORT SUMMARY")
        print("="*60)
        
        total_tests = len(self.test_results)
        passed_tests = sum(1 for test in self.test_results if test["success"])
        failed_tests = total_tests - passed_tests
        
        success_rate = (passed_tests / total_tests * 100) if total_tests > 0 else 0
        
        print(f"Total Tests: {total_tests}")
        print(f"Passed: {passed_tests} ✅")
        print(f"Failed: {failed_tests} ❌")
        print(f"Success Rate: {success_rate:.1f}%")
        
        if failed_tests > 0:
            print("\n❌ FAILED TESTS:")
            for test in self.test_results:
                if not test["success"]:
                    print(f"  • {test['method']} {test['endpoint']} -> {test['status_code']}")
                    if test["error"]:
                        print(f"    Error: {test['error']}")
        
        # Print endpoint status by category
        categories = {
            "Health": ["/", "/api/v1/health/", "/api/v1/system/health"],
            "Authentication": ["/api/v1/auth/register", "/api/v1/auth/login", "/api/v1/auth/me"],
            "Users": ["/api/v1/users/profile", "/api/v1/users/style-preferences"],
            "Outfits": ["/api/v1/outfits/"],
            "Wardrobe": ["/api/v1/wardrobe/", "/api/v1/wardrobe/categories/list", "/api/v1/wardrobe/stats/summary", "/api/v1/wardrobe/search?q=shirt"],
            "Error Handling": ["/api/v1/nonexistent", "/api/v1/users/me (unauthorized)"]
        }
        
        print("\n📋 ENDPOINT STATUS BY CATEGORY:")
        for category, endpoints in categories.items():
            category_tests = [test for test in self.test_results if test["endpoint"] in endpoints]
            category_passed = sum(1 for test in category_tests if test["success"])
            category_total = len(category_tests)
            
            if category_total > 0:
                category_rate = (category_passed / category_total * 100)
                status_icon = "✅" if category_rate == 100 else "⚠️" if category_rate >= 50 else "❌"
                print(f"  {status_icon} {category}: {category_passed}/{category_total} ({category_rate:.1f}%)")
        
        # Save detailed results to file
        report_file = f"test_report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
        with open(report_file, 'w') as f:
            json.dump({
                "summary": {
                    "total_tests": total_tests,
                    "passed_tests": passed_tests,
                    "failed_tests": failed_tests,
                    "success_rate": success_rate,
                    "timestamp": datetime.now().isoformat()
                },
                "test_results": self.test_results
            }, f, indent=2)
        
        print(f"\n📁 Detailed report saved to: {report_file}")
        
        return success_rate >= 80  # Return True if success rate is >= 80%
    
    def run_all_tests(self):
        """Run all endpoint tests"""
        print("🚀 Starting Comprehensive API Testing...")
        print(f"Testing API at: {BASE_URL}")
        
        self.test_health_endpoints()
        self.test_auth_endpoints()
        self.test_user_endpoints()
        self.test_outfit_endpoints()
        self.test_wardrobe_endpoints()
        self.test_error_handling()
        
        return self.generate_report()

def main():
    """Main function"""
    tester = APITester()
    
    try:
        success = tester.run_all_tests()
        sys.exit(0 if success else 1)
    except KeyboardInterrupt:
        print("\n\n⚠️ Test execution interrupted by user")
        sys.exit(2)
    except Exception as e:
        print(f"\n\n❌ Test execution failed: {str(e)}")
        sys.exit(3)

if __name__ == "__main__":
    main()
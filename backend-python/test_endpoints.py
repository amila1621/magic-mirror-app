#!/usr/bin/env python3
"""
Test endpoints using Docker Compose
"""

import requests
import json
import time

def wait_for_api(url, max_retries=30):
    """Wait for API to be ready"""
    print(f"⏳ Waiting for API at {url}...")
    
    for i in range(max_retries):
        try:
            response = requests.get(url, timeout=5)
            if response.status_code == 200:
                print("✅ API is ready!")
                return True
        except:
            pass
        time.sleep(1)
        if i % 5 == 0:
            print(f"   Still waiting... ({i+1}/{max_retries})")
    
    print("❌ API did not start in time")
    return False

def test_endpoints():
    """Test API endpoints"""
    base_url = "http://localhost:8000"
    
    if not wait_for_api(base_url):
        return False
    
    print("\n🧪 Testing API Endpoints")
    print("=" * 50)
    
    # Test 1: Root endpoint
    print("1. Testing root endpoint...")
    try:
        response = requests.get(f"{base_url}/")
        assert response.status_code == 200
        data = response.json()
        assert "Fashion Insight API" in data["message"]
        print("   ✅ Root endpoint working")
    except Exception as e:
        print(f"   ❌ Root endpoint failed: {e}")
        return False
    
    # Test 2: Health endpoint
    print("2. Testing health endpoint...")
    try:
        response = requests.get(f"{base_url}/api/v1/health/")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"
        print("   ✅ Health endpoint working")
    except Exception as e:
        print(f"   ❌ Health endpoint failed: {e}")
        return False
    
    # Test 3: OpenAPI docs
    print("3. Testing OpenAPI docs...")
    try:
        response = requests.get(f"{base_url}/docs")
        assert response.status_code == 200
        print("   ✅ API docs accessible")
    except Exception as e:
        print(f"   ❌ API docs failed: {e}")
        return False
    
    # Test 4: Auth providers
    print("4. Testing auth providers...")
    try:
        response = requests.get(f"{base_url}/api/v1/auth/providers")
        assert response.status_code == 200
        data = response.json()
        providers = [p["name"] for p in data["providers"]]
        assert "email" in providers
        print("   ✅ Auth providers working")
    except Exception as e:
        print(f"   ❌ Auth providers failed: {e}")
        return False
    
    # Test 5: Registration validation
    print("5. Testing registration validation...")
    try:
        response = requests.post(f"{base_url}/api/v1/auth/register", json={
            "name": "",  # Invalid - too short
            "email": "not-an-email",  # Invalid email
            "password": "123"  # Invalid - too short
        })
        assert response.status_code == 422  # Validation error
        print("   ✅ Registration validation working")
    except Exception as e:
        print(f"   ❌ Registration validation failed: {e}")
        return False
    
    print("\n" + "=" * 50)
    print("🎉 All endpoint tests passed!")
    print("🚀 Phase 1 & 2: FULLY FUNCTIONAL")
    print("📋 API Documentation: http://localhost:8000/docs")
    return True

if __name__ == "__main__":
    print("🐳 Testing FastAPI with Docker Compose")
    print("Note: Make sure to run 'docker-compose up' first")
    print("=" * 50)
    
    success = test_endpoints()
    
    if success:
        print("\n✨ Migration Phase 1 & 2 Complete!")
        print("🎯 Ready to begin Phase 3: AI Features")
    else:
        print("\n⚠️  Some tests failed")
        print("💡 Try running: docker-compose up --build")
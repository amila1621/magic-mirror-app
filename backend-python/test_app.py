#!/usr/bin/env python3
"""
Simple test script for FastAPI application
"""

import asyncio
import sys
import os
sys.path.insert(0, os.path.dirname(__file__))

from fastapi.testclient import TestClient
from app.main import app

def test_basic_endpoints():
    """Test basic application functionality"""
    
    print("🧪 Testing FastAPI Application")
    print("=" * 50)
    
    # Skip database initialization for testing
    app.router.lifespan_context = None
    
    client = TestClient(app)
    
    # Test 1: Root endpoint
    print("1. Testing root endpoint...")
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert "message" in data
    assert "Fashion Insight API" in data["message"]
    print("   ✅ Root endpoint working")
    
    # Test 2: Health endpoint
    print("2. Testing health endpoint...")
    response = client.get("/api/v1/health/")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "Fashion Insight API" in data["service"]
    print("   ✅ Health endpoint working")
    
    # Test 3: Auth providers endpoint
    print("3. Testing auth providers endpoint...")
    response = client.get("/api/v1/auth/providers")
    assert response.status_code == 200
    data = response.json()
    assert "providers" in data
    providers = [p["name"] for p in data["providers"]]
    assert "email" in providers
    assert "google" in providers
    assert "apple" in providers
    print("   ✅ Auth providers endpoint working")
    
    # Test 4: User registration (should work without DB for validation)
    print("4. Testing user registration validation...")
    response = client.post("/api/v1/auth/register", json={
        "name": "Test User",
        "email": "invalid-email",  # Invalid email
        "password": "short"  # Too short password
    })
    assert response.status_code == 422  # Validation error
    print("   ✅ User registration validation working")
    
    # Test 5: Protected endpoint without auth (should fail)
    print("5. Testing protected endpoint without auth...")
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401
    print("   ✅ Protected endpoint properly secured")
    
    print("\n" + "=" * 50)
    print("🎉 All basic tests passed!")
    print("✅ FastAPI application is working correctly")
    

if __name__ == "__main__":
    test_basic_endpoints()
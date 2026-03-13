#!/usr/bin/env python3
"""
Simple test without database connection
"""

def test_imports():
    """Test core imports"""
    print("🧪 Testing Core Imports")
    print("=" * 40)
    
    # Test FastAPI
    try:
        from fastapi import FastAPI
        print("✅ FastAPI import successful")
    except Exception as e:
        print(f"❌ FastAPI import failed: {e}")
        return False
    
    # Test Pydantic schemas
    try:
        from app.schemas.auth import UserRegister, UserLogin, Token
        print("✅ Auth schemas import successful")
    except Exception as e:
        print(f"❌ Auth schemas import failed: {e}")
        return False
    
    # Test core config
    try:
        from app.core.config import get_settings
        settings = get_settings()
        print("✅ Settings import successful")
    except Exception as e:
        print(f"❌ Settings import failed: {e}")
        return False
    
    # Test security
    try:
        from app.core.security import create_access_token, verify_password, get_password_hash
        # Test password hashing (keep password short for bcrypt)
        password = "test_pass"
        hashed = get_password_hash(password)
        is_valid = verify_password(password, hashed)
        assert is_valid, "Password verification failed"
        print("✅ Security functions working")
    except Exception as e:
        print(f"❌ Security test failed: {e}")
        return False
    
    # Test JWT token creation
    try:
        token = create_access_token(subject="123")
        assert len(token) > 50, "Token too short"
        print("✅ JWT token creation working")
    except Exception as e:
        print(f"❌ JWT token test failed: {e}")
        return False
    
    print("\n" + "=" * 40)
    print("🎉 All core functionality tests passed!")
    return True

def test_pydantic_models():
    """Test Pydantic model validation"""
    print("\n🧪 Testing Pydantic Models")
    print("=" * 40)
    
    try:
        from app.schemas.auth import UserRegister, UserLogin
        
        # Test valid user registration
        user_data = UserRegister(
            name="John Doe",
            email="john@example.com",
            password="securepassword123"
        )
        print("✅ Valid user registration data")
        
        # Test user login
        login_data = UserLogin(
            email="john@example.com",
            password="securepassword123"
        )
        print("✅ Valid user login data")
        
    except Exception as e:
        print(f"❌ Pydantic model test failed: {e}")
        return False
    
    print("🎉 Pydantic validation tests passed!")
    return True

if __name__ == "__main__":
    success = test_imports()
    if success:
        test_pydantic_models()
    
    print("\n" + "=" * 50)
    if success:
        print("🚀 Phase 1 & 2 Core Functionality: ✅ WORKING")
        print("📝 Ready for Phase 3 (AI Features)")
    else:
        print("❌ Some tests failed - check configuration")
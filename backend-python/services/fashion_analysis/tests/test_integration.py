"""
Integration tests for Fashion Analysis Service
"""
import pytest
import requests
import json
import io
import base64
from PIL import Image
import time

# Test configuration
BASE_URL = "http://localhost:8001"
API_BASE = f"{BASE_URL}/api/v1"

class TestFashionAnalysisIntegration:
    """Integration tests for the Fashion Analysis Service"""
    
    @classmethod
    def setup_class(cls):
        """Setup test class - ensure service is running"""
        try:
            response = requests.get(f"{BASE_URL}/health", timeout=10)
            assert response.status_code == 200, "Service is not running"
        except requests.RequestException:
            pytest.skip("Fashion Analysis Service is not running")
    
    def create_test_image(self, size=(640, 640), color='RGB'):
        """Create a test image for testing"""
        image = Image.new(color, size, (100, 150, 200))  # Light blue
        
        # Add some basic shapes to simulate clothing
        from PIL import ImageDraw
        draw = ImageDraw.Draw(image)
        
        # Draw a shirt-like rectangle (top)
        draw.rectangle([200, 100, 440, 300], fill=(255, 255, 255))  # White shirt
        
        # Draw pants-like rectangle (bottom)
        draw.rectangle([220, 300, 420, 500], fill=(50, 50, 100))  # Dark pants
        
        return image
    
    def image_to_bytes(self, image):
        """Convert PIL image to bytes"""
        img_byte_array = io.BytesIO()
        image.save(img_byte_array, format='JPEG')
        return img_byte_array.getvalue()
    
    def test_service_health(self):
        """Test service health endpoint"""
        response = requests.get(f"{API_BASE}/health")
        
        assert response.status_code == 200
        data = response.json()
        
        assert "status" in data
        assert "components" in data
        assert "version" in data
        
        # Check component health
        components = data["components"]
        assert "outfit_scorer" in components
        print(f"Service health: {data['status']}")
    
    def test_service_capabilities(self):
        """Test service capabilities endpoint"""
        response = requests.get(f"{API_BASE}/capabilities")
        
        assert response.status_code == 200
        data = response.json()
        
        assert "models" in data
        assert "service_info" in data
        
        models = data["models"]
        assert len(models) > 0
        
        first_model = models[0]
        assert "capabilities" in first_model
        assert "supported_formats" in first_model
        
        print(f"Available capabilities: {len(first_model['capabilities'])}")
    
    def test_quick_analysis(self):
        """Test quick analysis endpoint"""
        # Create test image
        test_image = self.create_test_image()
        image_bytes = self.image_to_bytes(test_image)
        
        # Prepare request
        files = {"image": ("test.jpg", image_bytes, "image/jpeg")}
        data = {"options": json.dumps({"quick_mode": True})}
        
        start_time = time.time()
        response = requests.post(f"{API_BASE}/analyze", files=files, data=data)
        processing_time = (time.time() - start_time) * 1000
        
        assert response.status_code == 200
        result = response.json()
        
        # Verify response structure
        assert "scores" in result
        assert "detected_items" in result
        assert "processing_time_ms" in result
        assert "model_used" in result
        
        # Verify scores
        scores = result["scores"]
        assert "overall" in scores
        assert "color_harmony" in scores
        assert "style_cohesion" in scores
        assert "fit_proportion" in scores
        
        # Check score values are in valid range
        for score_type, score_data in scores.items():
            assert "value" in score_data
            assert 0 <= score_data["value"] <= 10
        
        print(f"Quick analysis completed in {processing_time:.2f}ms")
        print(f"Overall score: {scores['overall']['value']}")
        print(f"Detected items: {len(result['detected_items'])}")
    
    def test_detailed_analysis(self):
        """Test detailed analysis endpoint"""
        # Create test image
        test_image = self.create_test_image()
        image_bytes = self.image_to_bytes(test_image)
        
        # Prepare request
        files = {"image": ("test.jpg", image_bytes, "image/jpeg")}
        data = {"options": json.dumps({"include_colors": True, "include_style": True})}
        
        start_time = time.time()
        response = requests.post(f"{API_BASE}/analyze/detailed", files=files, data=data)
        processing_time = (time.time() - start_time) * 1000
        
        assert response.status_code == 200
        result = response.json()
        
        # Verify response structure
        assert "scores" in result
        assert "detected_items" in result
        assert "color_analysis" in result
        assert "style_analysis" in result
        assert "recommendations" in result
        assert "insights" in result
        
        # Verify detailed components
        if result["color_analysis"]:
            assert "overall_colors" in result["color_analysis"]
            assert "harmony_analysis" in result["color_analysis"]
        
        if result["style_analysis"]:
            assert "cohesion_score" in result["style_analysis"]
            assert "overall_style" in result["style_analysis"]
        
        print(f"Detailed analysis completed in {processing_time:.2f}ms")
        print(f"Recommendations: {len(result.get('recommendations', []))}")
    
    def test_batch_analysis(self):
        """Test batch analysis endpoint"""
        # Create test image
        test_image = self.create_test_image()
        image_bytes = self.image_to_bytes(test_image)
        
        # Prepare batch request
        batch_request = {
            "analysis_types": ["quick_score", "detailed_analysis"],
            "options": {"include_colors": True, "include_style": True}
        }
        
        files = {"image": ("test.jpg", image_bytes, "image/jpeg")}
        data = {"request_data": json.dumps(batch_request)}
        
        response = requests.post(f"{API_BASE}/analyze/batch", files=files, data=data)
        
        assert response.status_code == 200
        result = response.json()
        
        # Verify response structure
        assert "results" in result
        assert "processing_time_ms" in result
        
        # Verify batch results
        results = result["results"]
        assert "quick_score" in results
        
        print(f"Batch analysis completed: {list(results.keys())}")
    
    def test_performance_requirements(self):
        """Test that service meets performance requirements"""
        test_image = self.create_test_image()
        image_bytes = self.image_to_bytes(test_image)
        
        # Test quick analysis performance (should be < 1s)
        files = {"image": ("test.jpg", image_bytes, "image/jpeg")}
        data = {"options": json.dumps({"quick_mode": True})}
        
        start_time = time.time()
        response = requests.post(f"{API_BASE}/analyze", files=files, data=data)
        processing_time = (time.time() - start_time) * 1000
        
        assert response.status_code == 200
        result = response.json()
        
        # Performance requirements
        assert processing_time < 2000, f"Quick analysis took {processing_time:.2f}ms (should be < 2000ms)"
        
        reported_time = result.get("processing_time_ms", 0)
        assert reported_time < 1500, f"Reported processing time {reported_time:.2f}ms (should be < 1500ms)"
        
        print(f"Performance test passed: {processing_time:.2f}ms actual, {reported_time:.2f}ms reported")
    
    def test_error_handling(self):
        """Test error handling with invalid inputs"""
        # Test with no image
        response = requests.post(f"{API_BASE}/analyze")
        assert response.status_code == 422  # Validation error
        
        # Test with invalid image format
        files = {"image": ("test.txt", b"not an image", "text/plain")}
        response = requests.post(f"{API_BASE}/analyze", files=files)
        assert response.status_code == 400
        
        # Test with oversized image (simulate with large dummy data)
        large_data = b"0" * (15 * 1024 * 1024)  # 15MB
        files = {"image": ("large.jpg", large_data, "image/jpeg")}
        response = requests.post(f"{API_BASE}/analyze", files=files)
        assert response.status_code == 400
        
        print("Error handling tests passed")
    
    def test_caching(self):
        """Test caching functionality"""
        test_image = self.create_test_image()
        image_bytes = self.image_to_bytes(test_image)
        
        files = {"image": ("test.jpg", image_bytes, "image/jpeg")}
        data = {"options": json.dumps({"quick_mode": True})}
        
        # First request
        start_time = time.time()
        response1 = requests.post(f"{API_BASE}/analyze", files=files, data=data)
        time1 = (time.time() - start_time) * 1000
        
        assert response1.status_code == 200
        
        # Second request (should be faster due to caching)
        files = {"image": ("test.jpg", image_bytes, "image/jpeg")}  # Recreate files dict
        start_time = time.time()
        response2 = requests.post(f"{API_BASE}/analyze", files=files, data=data)
        time2 = (time.time() - start_time) * 1000
        
        assert response2.status_code == 200
        
        # Results should be similar
        result1 = response1.json()
        result2 = response2.json()
        
        # Scores should be identical (from cache)
        assert result1["scores"]["overall"]["value"] == result2["scores"]["overall"]["value"]
        
        print(f"Caching test: First request {time1:.2f}ms, Second request {time2:.2f}ms")
    
    def test_metrics_endpoint(self):
        """Test metrics endpoint"""
        response = requests.get(f"{API_BASE}/metrics")
        
        assert response.status_code == 200
        data = response.json()
        
        assert "performance" in data
        assert "cache_stats" in data
        assert "system_metrics" in data
        
        # Check performance metrics
        performance = data["performance"]
        assert "total_requests" in performance
        assert "success_rate" in performance
        assert "avg_processing_time_ms" in performance
        
        print(f"Total requests: {performance['total_requests']}")
        print(f"Success rate: {performance['success_rate']:.2%}")
    
    def test_feature_router_integration(self):
        """Test integration with expected feature router format"""
        # This tests the exact format expected by the feature router
        test_image = self.create_test_image()
        image_bytes = self.image_to_bytes(test_image)
        
        # Test the expected endpoint that feature router will call
        files = {"image": ("test.jpg", image_bytes, "image/jpeg")}
        data = {"options": json.dumps({"include_colors": True, "include_patterns": True})}
        
        response = requests.post(f"{API_BASE}/analyze", files=files, data=data)
        
        assert response.status_code == 200
        result = response.json()
        
        # Verify format matches feature router expectations
        assert "scores" in result
        scores = result["scores"]
        
        # Check required score format
        for score_type in ["overall", "color_harmony", "style_cohesion", "fit_proportion"]:
            assert score_type in scores
            score = scores[score_type]
            assert "value" in score
            assert isinstance(score["value"], (int, float))
            assert 0 <= score["value"] <= 10
        
        # Check detected items format
        assert "detected_items" in result
        for item in result["detected_items"]:
            assert "category" in item
            assert "type" in item
            assert "confidence" in item
        
        # Check metadata
        assert "processing_time_ms" in result
        assert "model_used" in result
        assert result["model_used"] == "fashion_analysis_v1"
        
        print("Feature router integration format verified")

def test_service_startup():
    """Test that service starts up correctly"""
    try:
        response = requests.get(f"{BASE_URL}/", timeout=30)
        assert response.status_code == 200
        
        data = response.json()
        assert "service" in data
        assert "version" in data
        assert "endpoints" in data
        
        print("Service startup test passed")
        
    except requests.RequestException as e:
        pytest.fail(f"Service is not accessible: {e}")

if __name__ == "__main__":
    # Run basic tests when executed directly
    print("Running Fashion Analysis Service Integration Tests...")
    
    # Check if service is running
    try:
        response = requests.get(f"{BASE_URL}/health", timeout=5)
        print(f"Service status: {response.json().get('status', 'unknown')}")
    except:
        print("Warning: Service may not be running. Start with: docker-compose up")
        exit(1)
    
    # Run a quick test
    test_class = TestFashionAnalysisIntegration()
    test_class.setup_class()
    
    try:
        test_class.test_service_health()
        test_class.test_quick_analysis()
        print("✅ Integration tests passed!")
    except Exception as e:
        print(f"❌ Integration tests failed: {e}")
        exit(1)
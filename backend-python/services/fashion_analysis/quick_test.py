#!/usr/bin/env python3
"""
Quick validation test for Fashion Analysis Service components
"""

import sys
import time
from PIL import Image, ImageDraw
import numpy as np

def create_test_image():
    """Create a simple test image with clothing-like shapes"""
    print("📷 Creating test image...")
    
    # Create a 640x640 image
    image = Image.new('RGB', (640, 640), (240, 240, 240))
    draw = ImageDraw.Draw(image)
    
    # Draw a shirt (top)
    draw.rectangle([200, 150, 440, 350], fill=(100, 150, 200))  # Blue shirt
    draw.rectangle([210, 160, 430, 340], fill=(120, 170, 220))  # Lighter blue details
    
    # Draw pants (bottom)  
    draw.rectangle([220, 350, 420, 550], fill=(50, 50, 100))   # Dark pants
    
    # Draw shoes
    draw.rectangle([200, 550, 260, 590], fill=(0, 0, 0))       # Left shoe
    draw.rectangle([380, 550, 440, 590], fill=(0, 0, 0))       # Right shoe
    
    print("✅ Test image created")
    return image

def test_image_preprocessor():
    """Test image preprocessing functionality"""
    print("\n🔧 Testing Image Preprocessor...")
    
    try:
        from utils.image_preprocessor import ImagePreprocessor
        
        preprocessor = ImagePreprocessor()
        test_image = create_test_image()
        
        # Test preprocessing
        start_time = time.time()
        processed_image = preprocessor.preprocess_image(test_image)
        processing_time = (time.time() - start_time) * 1000
        
        # Test image validation
        quality_check = preprocessor.validate_image_quality(processed_image)
        
        print(f"✅ Image preprocessing successful ({processing_time:.2f}ms)")
        print(f"   Image size: {processed_image.size}")
        print(f"   Quality suitable: {quality_check['is_suitable']}")
        print(f"   Warnings: {len(quality_check['warnings'])}")
        
        return True
        
    except Exception as e:
        print(f"❌ Image preprocessor test failed: {e}")
        return False

def test_color_analyzer():
    """Test color analysis functionality"""
    print("\n🎨 Testing Color Analyzer...")
    
    try:
        from models.color_analyzer import ColorAnalyzer
        
        analyzer = ColorAnalyzer()
        test_image = create_test_image()
        
        # Test color extraction
        start_time = time.time()
        colors = analyzer.extract_dominant_colors(test_image, num_colors=5)
        processing_time = (time.time() - start_time) * 1000
        
        if colors:
            print(f"✅ Color extraction successful ({processing_time:.2f}ms)")
            print(f"   Dominant colors found: {len(colors)}")
            for i, color in enumerate(colors[:3]):
                print(f"   Color {i+1}: {color['color_name']} ({color['percentage']:.1f}%)")
            
            # Test harmony analysis
            harmony = analyzer.analyze_color_harmony(colors)
            print(f"   Harmony score: {harmony['harmony_score']:.2f}")
            print(f"   Harmony type: {harmony['harmony_type']}")
            
            return True
        else:
            print("❌ No colors extracted")
            return False
            
    except Exception as e:
        print(f"❌ Color analyzer test failed: {e}")
        return False

def test_clothing_detector():
    """Test clothing detection functionality"""
    print("\n👔 Testing Clothing Detector...")
    
    try:
        from models.clothing_detector import ClothingDetector
        
        detector = ClothingDetector()
        test_image = create_test_image()
        
        # Test detection
        start_time = time.time()
        detections = detector.detect_clothing_items(test_image)
        processing_time = (time.time() - start_time) * 1000
        
        print(f"✅ Clothing detection completed ({processing_time:.2f}ms)")
        print(f"   Items detected: {len(detections)}")
        
        if detections:
            for i, item in enumerate(detections[:3]):
                print(f"   Item {i+1}: {item.get('category', 'unknown')} (confidence: {item.get('confidence', 0):.2f})")
        
        # Test fit analysis
        fit_analysis = detector.analyze_fit_proportions(detections, test_image.size)
        print(f"   Fit score: {fit_analysis['fit_score']:.2f}")
        print(f"   Proportion score: {fit_analysis['proportion_score']:.2f}")
        
        return True
        
    except Exception as e:
        print(f"❌ Clothing detector test failed: {e}")
        return False

def test_style_classifier():
    """Test style classification functionality"""
    print("\n✨ Testing Style Classifier...")
    
    try:
        from models.style_classifier import StyleClassifier
        
        classifier = StyleClassifier()
        test_image = create_test_image()
        
        # Test style classification
        start_time = time.time()
        style_result = classifier.classify_style(test_image)
        processing_time = (time.time() - start_time) * 1000
        
        print(f"✅ Style classification completed ({processing_time:.2f}ms)")
        print(f"   Primary style: {style_result['primary_style']}")
        print(f"   Confidence: {style_result['confidence']:.3f}")
        
        if 'top_3_styles' in style_result:
            print("   Top 3 styles:")
            for style, confidence in style_result['top_3_styles']:
                print(f"     {style}: {confidence:.3f}")
        
        return True
        
    except Exception as e:
        print(f"❌ Style classifier test failed: {e}")
        return False

def test_outfit_scorer():
    """Test complete outfit scoring"""
    print("\n🎯 Testing Outfit Scorer...")
    
    try:
        from models.outfit_scorer import OutfitScorer
        
        scorer = OutfitScorer()
        test_image = create_test_image()
        
        # Test quick scoring
        print("   Running quick score...")
        start_time = time.time()
        quick_result = scorer.quick_score_only(test_image)
        processing_time = (time.time() - start_time) * 1000
        
        print(f"✅ Quick scoring completed ({processing_time:.2f}ms)")
        
        if 'scores' in quick_result:
            scores = quick_result['scores']
            print(f"   Overall score: {scores['overall']['value']:.1f}/10")
            print(f"   Color harmony: {scores['color_harmony']['value']:.1f}/10")
            print(f"   Style cohesion: {scores['style_cohesion']['value']:.1f}/10")
            print(f"   Fit proportion: {scores['fit_proportion']['value']:.1f}/10")
        
        print(f"   Detected items: {len(quick_result.get('detected_items', []))}")
        print(f"   Processing time: {quick_result.get('processing_time_ms', 0):.2f}ms")
        
        return True
        
    except Exception as e:
        print(f"❌ Outfit scorer test failed: {e}")
        return False

def test_health_checks():
    """Test health check functionality"""
    print("\n❤️  Testing Health Checks...")
    
    try:
        from models.outfit_scorer import OutfitScorer
        
        scorer = OutfitScorer()
        
        # Test individual component health
        health = scorer.health_check()
        
        print(f"✅ Health check completed")
        print(f"   Overall status: {health.get('status', 'unknown')}")
        
        if 'components' in health:
            components = health['components']
            for component, status in components.items():
                print(f"   {component}: {status.get('status', 'unknown')}")
        
        return True
        
    except Exception as e:
        print(f"❌ Health check test failed: {e}")
        return False

def main():
    """Run all validation tests"""
    print("🧪 Fashion Analysis Service - Component Validation Tests")
    print("=" * 60)
    
    tests = [
        ("Image Preprocessor", test_image_preprocessor),
        ("Color Analyzer", test_color_analyzer), 
        ("Clothing Detector", test_clothing_detector),
        ("Style Classifier", test_style_classifier),
        ("Outfit Scorer", test_outfit_scorer),
        ("Health Checks", test_health_checks)
    ]
    
    passed = 0
    failed = 0
    
    for test_name, test_func in tests:
        try:
            if test_func():
                passed += 1
            else:
                failed += 1
        except Exception as e:
            print(f"❌ {test_name} failed with exception: {e}")
            failed += 1
    
    print("\n" + "=" * 60)
    print(f"📊 Test Results: {passed} passed, {failed} failed")
    
    if failed == 0:
        print("🎉 All tests passed! Service components are working correctly.")
        return 0
    else:
        print("⚠️  Some tests failed. Check the error messages above.")
        return 1

if __name__ == "__main__":
    exit_code = main()
    sys.exit(exit_code)
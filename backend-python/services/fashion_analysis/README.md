# Fashion Analysis Service

A production-ready PyTorch-based fashion analysis service providing instant outfit scoring, color harmony analysis, style classification, and clothing detection.

## Features

- **Quick Outfit Scoring**: Fast compatibility analysis (< 1 second response time)
- **Detailed Analysis**: Comprehensive styling insights and recommendations
- **Color Harmony**: Advanced color theory analysis with harmony rules
- **Style Classification**: AI-powered style categorization using CLIP
- **Clothing Detection**: YOLO-based clothing item detection
- **Fit Analysis**: Proportion and fit assessment
- **Performance Monitoring**: Built-in metrics and health checks
- **Intelligent Caching**: Optimized response times with multi-layer caching
- **Docker Support**: Production-ready containerization

## Quick Start

### Using Docker (Recommended)

1. **Build and run the service:**
   ```bash
   docker-compose up --build
   ```

2. **Test the service:**
   ```bash
   curl http://localhost:8001/health
   ```

3. **View API documentation:**
   Open http://localhost:8001/docs in your browser

### Manual Installation

1. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

2. **Run the service:**
   ```bash
   python -m uvicorn api.main:app --host 0.0.0.0 --port 8001
   ```

## API Endpoints

### Core Analysis

#### Quick Scoring
```http
POST /api/v1/analyze
Content-Type: multipart/form-data

image: [image file]
options: {"quick_mode": true}
```

**Response:**
```json
{
  "scores": {
    "overall": {"value": 8.7, "confidence": 0.92},
    "color_harmony": {"value": 9.2, "analysis": "Complementary scheme"},
    "style_cohesion": {"value": 8.1, "analysis": "Consistent aesthetic"},
    "fit_proportion": {"value": 7.9, "analysis": "Well-balanced"}
  },
  "detected_items": [
    {"category": "shirt", "type": "shirt", "confidence": 0.94}
  ],
  "processing_time_ms": 650,
  "model_used": "fashion_analysis_v1"
}
```

#### Detailed Analysis
```http
POST /api/v1/analyze/detailed
Content-Type: multipart/form-data

image: [image file]
options: {"include_colors": true, "include_style": true}
```

#### Batch Analysis
```http
POST /api/v1/analyze/batch
Content-Type: multipart/form-data

image: [image file]
request_data: {"analysis_types": ["quick_score", "detailed_analysis"]}
```

### Service Information

#### Health Check
```http
GET /api/v1/health
```

#### Metrics
```http
GET /api/v1/metrics
```

#### Capabilities
```http
GET /api/v1/capabilities
```

## Configuration

Environment variables for configuration:

```bash
# Service Settings
APP_NAME=Fashion Analysis Service
HOST=0.0.0.0
PORT=8001
DEBUG=false

# Model Settings
DEVICE=cpu  # or cuda
MAX_IMAGE_SIZE=640
BATCH_SIZE=16

# Performance
MAX_WORKERS=4
TIMEOUT_SECONDS=30
MAX_CONCURRENT_REQUESTS=50

# Cache Settings
CACHE_TTL_SECONDS=3600
```

## Architecture

### Models Used

1. **YOLO (Ultralytics)**: Clothing detection and classification
2. **CLIP (OpenAI)**: Style analysis and semantic understanding
3. **Custom Color Analysis**: Color harmony algorithms based on color theory
4. **Ensemble Scoring**: Combined multi-model analysis

### Components

```
fashion_analysis/
├── api/                    # FastAPI application
│   ├── main.py            # Application entry point
│   ├── routes.py          # API route handlers
│   └── models.py          # Pydantic models
├── models/                 # AI models
│   ├── clothing_detector.py
│   ├── color_analyzer.py
│   ├── style_classifier.py
│   └── outfit_scorer.py
├── utils/                  # Utilities
│   ├── image_preprocessor.py
│   ├── performance_monitor.py
│   └── cache_manager.py
├── config/                 # Configuration
│   └── settings.py
└── tests/                  # Tests
    └── test_integration.py
```

## Performance Targets

- **Quick Analysis**: < 1 second response time
- **Cost**: ~$0.001 per request
- **Throughput**: 50+ concurrent requests
- **Accuracy**: 85%+ outfit compatibility scoring

## Integration with Feature Router

The service is designed to integrate with the feature router at `http://localhost:8001`. The feature router expects:

- **Endpoint**: `/api/v1/analyze`
- **Input**: 640x640 normalized images
- **Output**: Structured scores matching the format above

## Development

### Running Tests

```bash
# Install test dependencies
pip install pytest pytest-asyncio httpx

# Run integration tests (service must be running)
python tests/test_integration.py

# Or use pytest
pytest tests/
```

### Local Development

1. **Start the service in development mode:**
   ```bash
   uvicorn api.main:app --reload --host 0.0.0.0 --port 8001
   ```

2. **Monitor logs:**
   ```bash
   tail -f fashion_analysis.log
   ```

3. **Clear cache:**
   ```bash
   curl -X POST http://localhost:8001/api/v1/cache/clear
   ```

## Deployment

### Production Deployment

1. **Build production image:**
   ```bash
   docker build -t fashion-analysis:production .
   ```

2. **Deploy with specific resources:**
   ```bash
   docker run -d \
     --name fashion-analysis \
     -p 8001:8001 \
     --memory=2g \
     --cpus=2.0 \
     -e DEBUG=false \
     -e MAX_WORKERS=4 \
     fashion-analysis:production
   ```

### Kubernetes Deployment

See `k8s/` directory for Kubernetes manifests.

### Health Checks

The service provides comprehensive health checks:

- **HTTP**: `GET /health` (returns 200 if healthy)
- **Docker**: Built-in health check in Dockerfile
- **Components**: Individual model health verification

## Monitoring

### Metrics Available

- Request count and success rate
- Processing time distributions
- Memory and CPU usage
- Cache hit rates
- Model performance statistics

### Prometheus Integration

Metrics are available at `/metrics` endpoint in Prometheus format.

### Grafana Dashboard

Use the provided Grafana dashboard for visualization:

```bash
# Start monitoring stack
docker-compose --profile monitoring up
```

Access Grafana at http://localhost:3000 (admin/admin)

## Troubleshooting

### Common Issues

1. **High memory usage**
   - Reduce `BATCH_SIZE` and `MAX_CONCURRENT_REQUESTS`
   - Enable model quantization (set `MODEL_PRECISION=int8`)

2. **Slow response times**
   - Check if CUDA is available and properly configured
   - Increase cache TTL for frequently analyzed images
   - Consider horizontal scaling

3. **Model loading errors**
   - Ensure sufficient disk space for model downloads
   - Check internet connectivity for first-time model downloads
   - Verify PyTorch installation

### Debug Mode

Enable debug mode for detailed logging:

```bash
export DEBUG=true
export LOG_LEVEL=DEBUG
python -m uvicorn api.main:app --reload
```

### Performance Optimization

1. **GPU Acceleration**:
   ```bash
   # Check CUDA availability
   python -c "import torch; print(torch.cuda.is_available())"
   
   # Set device
   export DEVICE=cuda
   ```

2. **Model Optimization**:
   - Use smaller YOLO models (yolov8n vs yolov8x)
   - Enable model quantization
   - Implement model warming on startup

3. **Caching Strategy**:
   - Increase cache size for frequently analyzed images
   - Implement distributed caching with Redis
   - Use image hashing for effective caching

## Security Considerations

- File size limits enforced (10MB default)
- Input validation and sanitization
- Non-root user in Docker container
- No persistent storage of user images
- Rate limiting capabilities

## Contributing

1. Fork the repository
2. Create a feature branch
3. Add tests for new functionality
4. Ensure all tests pass
5. Submit a pull request

## License

MIT License - see LICENSE file for details.

## Support

For issues and questions:
- Check the troubleshooting section
- Review logs at `/api/v1/metrics`
- Open an issue with reproduction steps
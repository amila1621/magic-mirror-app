# Fashion Insight API - Python Backend

A modern FastAPI-based backend for the Fashion Insight App, providing AI-powered fashion analysis and wardrobe management.

## 🚀 Features

- **FastAPI Framework**: Modern, fast, auto-documenting API
- **Async/Await**: High-performance async database operations
- **JWT Authentication**: Secure token-based authentication
- **AI Integration**: Claude AI for fashion analysis
- **Background Tasks**: Celery for async processing
- **Image Processing**: Advanced image optimization
- **Docker Support**: Containerized deployment
- **Auto Documentation**: Interactive API docs at `/docs`

## 🛠️ Quick Start

### 1. Environment Setup

```bash
# Copy environment file
cp .env.example .env

# Edit .env with your configuration
# - Database connection
# - Claude API key  
# - Secret keys
```

### 2. Development (Local)

```bash
# Install dependencies
pip install -r requirements.txt

# Run database migrations
alembic upgrade head

# Start the API server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 3. Development (Docker)

```bash
# Build and start all services
docker-compose up --build

# Run migrations
docker-compose exec api alembic upgrade head
```

## 📊 Services

- **API**: http://localhost:8000
- **Docs**: http://localhost:8000/docs
- **Database**: PostgreSQL on port 5432
- **Redis**: Port 6379
- **Celery Flower**: http://localhost:5555

## 🏗️ Project Structure

```
backend-python/
├── app/
│   ├── api/
│   │   ├── routes/          # API endpoints
│   │   └── dependencies/    # Auth dependencies
│   ├── core/
│   │   ├── config.py       # Settings
│   │   ├── database.py     # DB connection
│   │   └── security.py     # Auth utilities
│   ├── models/             # SQLAlchemy models
│   ├── services/           # Business logic
│   ├── schemas/            # Pydantic schemas
│   └── tasks/              # Celery tasks
├── migrations/             # Alembic migrations
├── tests/                  # Test suite
├── docker-compose.yml      # Docker services
└── requirements.txt        # Dependencies
```

## 🔗 API Endpoints

### Health Check
- `GET /api/v1/health/` - Basic health check
- `GET /api/v1/health/db` - Database connectivity check

### Authentication
- `POST /api/v1/auth/register` - User registration
- `POST /api/v1/auth/login` - User login
- `POST /api/v1/auth/logout` - User logout

### Outfits
- `POST /api/v1/outfits/analyze` - Analyze outfit from image
- `GET /api/v1/outfits/` - List outfit analyses
- `GET /api/v1/outfits/{id}` - Get specific outfit
- `PUT /api/v1/outfits/{id}` - Update outfit
- `DELETE /api/v1/outfits/{id}` - Delete outfit

### Wardrobe
- `GET /api/v1/wardrobe/` - List wardrobe items
- `GET /api/v1/wardrobe/{id}` - Get wardrobe item
- `PUT /api/v1/wardrobe/{id}` - Update item
- `DELETE /api/v1/wardrobe/{id}` - Delete item
- `GET /api/v1/wardrobe/suggestions` - Get outfit suggestions

## 🧪 Testing

```bash
# Run tests
pytest

# Run tests with coverage
pytest --cov=app tests/

# Run specific test file
pytest tests/test_auth.py
```

## 🚀 Deployment

### Production with Docker

```bash
# Build production image
docker build -t fashion-insight-api .

# Run with environment
docker run -d \
  --name fashion-api \
  -p 8000:8000 \
  --env-file .env \
  fashion-insight-api
```

## 📈 Performance

- **Async Operations**: All database operations are async
- **Background Processing**: AI analysis runs in background
- **Caching**: Redis for frequently accessed data
- **Connection Pooling**: Optimized database connections

## 🔧 Development Commands

```bash
# Format code
black app/

# Sort imports
isort app/

# Lint code
flake8 app/

# Create migration
alembic revision --autogenerate -m "description"

# Apply migrations
alembic upgrade head

# Start Celery worker
celery -A app.tasks.celery_app worker --loglevel=info

# Start Celery flower
celery -A app.tasks.celery_app flower
```

## 📝 Migration Status

This is a migration from Laravel PHP to Python FastAPI. Current status:

✅ **Completed:**
- Project structure setup
- FastAPI application configuration
- Docker containerization
- Basic routing structure

🟡 **In Progress:**
- Database models
- Authentication system
- AI analysis service

⏳ **Pending:**
- Complete API endpoints
- Background task processing
- Data migration from Laravel

## 📞 Support

For development questions or issues:
- Check the API documentation at `/docs`
- Review the migration plan in `PYTHON_MIGRATION_PLAN.md`
- Check logs: `docker-compose logs api`
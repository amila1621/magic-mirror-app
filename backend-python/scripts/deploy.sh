#!/bin/bash
# Production deployment script for Fashion Insight API

set -e

echo "🚀 Starting Fashion Insight API Deployment"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Check if .env file exists
if [ ! -f .env ]; then
    echo -e "${RED}❌ Error: .env file not found${NC}"
    echo "Please create .env file from .env.example and configure it"
    exit 1
fi

# Check if required environment variables are set
if ! grep -q "CLAUDE_API_KEY=" .env || grep -q "CLAUDE_API_KEY=your-claude-api-key-here" .env; then
    echo -e "${RED}❌ Error: CLAUDE_API_KEY not configured in .env${NC}"
    exit 1
fi

if ! grep -q "SECRET_KEY=" .env || grep -q "SECRET_KEY=your-super-secret-key" .env; then
    echo -e "${RED}❌ Error: SECRET_KEY not configured in .env${NC}"
    exit 1
fi

# Create necessary directories
echo -e "${BLUE}📁 Creating directories...${NC}"
mkdir -p uploads logs ssl

# Set proper permissions
chmod +x docker-entrypoint.sh
chmod +x scripts/*.sh

# Pull latest images
echo -e "${BLUE}🐳 Pulling latest Docker images...${NC}"
docker-compose pull postgres redis

# Build the application
echo -e "${BLUE}🔨 Building Fashion Insight API...${NC}"
docker-compose build --no-cache

# Start the services
echo -e "${BLUE}🚀 Starting services...${NC}"
docker-compose up -d

# Wait for services to be ready
echo -e "${YELLOW}⏳ Waiting for services to start...${NC}"
sleep 30

# Check if API is responding
echo -e "${BLUE}🔍 Checking API health...${NC}"
if curl -f http://localhost:8000/health > /dev/null 2>&1; then
    echo -e "${GREEN}✅ API is healthy and responding${NC}"
else
    echo -e "${RED}❌ API health check failed${NC}"
    echo "Checking logs..."
    docker-compose logs api
    exit 1
fi

# Check if Celery worker is running
echo -e "${BLUE}🔍 Checking Celery worker...${NC}"
if docker-compose exec -T celery-worker celery -A app.core.celery inspect ping > /dev/null 2>&1; then
    echo -e "${GREEN}✅ Celery worker is running${NC}"
else
    echo -e "${YELLOW}⚠️  Celery worker check failed (this might be normal during startup)${NC}"
fi

# Show running services
echo -e "${BLUE}📋 Running services:${NC}"
docker-compose ps

# Show useful URLs
echo -e "${GREEN}🎉 Deployment completed successfully!${NC}"
echo ""
echo "📍 Service URLs:"
echo "   API:          http://localhost:8000"
echo "   API Docs:     http://localhost:8000/docs"
echo "   Health Check: http://localhost:8000/health"
echo "   Flower:       http://localhost:5555 (admin/admin)"
echo ""
echo "🔧 Management commands:"
echo "   View logs:    docker-compose logs -f"
echo "   Stop:         docker-compose down"
echo "   Restart:      docker-compose restart"
echo "   Shell:        docker-compose exec api bash"
echo ""
echo -e "${YELLOW}⚠️  Important:${NC}"
echo "   - Make sure to configure SSL certificates for production"
echo "   - Update CORS_ORIGINS in .env for your frontend domain"
echo "   - Change default passwords in .env"
echo "   - Consider setting up monitoring and backups"
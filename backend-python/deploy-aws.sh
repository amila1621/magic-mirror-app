#!/bin/bash

# AWS Deployment Script for Fashion Insight Backend
# This script helps deploy the Python backend to AWS Lightsail or EC2

set -e

echo "🚀 Fashion Insight Backend - AWS Deployment"
echo "=========================================="

# Configuration
IMAGE_NAME="fashion-insight-backend"
CONTAINER_NAME="fashion-insight-api"
AWS_DOMAIN=""  # Will be set after deployment

echo "✅ Step 1: Building Docker image..."
docker build -t $IMAGE_NAME .

echo "✅ Step 2: Testing image locally..."
docker run --rm -d --name test-container -p 8001:8000 \
    -e DATABASE_URL=sqlite+aiosqlite:///./fashion_insight.db \
    -e SECRET_KEY=test-key \
    -e DEBUG=false \
    $IMAGE_NAME

# Wait for container to start
sleep 10

# Test health endpoint
if curl -f http://localhost:8001/api/v1/health/ > /dev/null 2>&1; then
    echo "✅ Local test passed - container is healthy"
else
    echo "❌ Local test failed"
    exit 1
fi

# Stop test container
docker stop test-container

echo "✅ Step 3: Preparing for AWS deployment..."

# Create deployment package
echo "Creating deployment package..."
tar --exclude='venv' --exclude='__pycache__' --exclude='.git' --exclude='node_modules' \
    -czf fashion-insight-backend.tar.gz .

echo "📦 Deployment package created: fashion-insight-backend.tar.gz"
echo ""
echo "🎯 NEXT STEPS FOR AWS DEPLOYMENT:"
echo ""
echo "OPTION 1: AWS Lightsail (Recommended for simplicity)"
echo "1. Go to AWS Lightsail console"
echo "2. Create a new container service"
echo "3. Upload this deployment package"
echo "4. Set environment variables from .env.aws"
echo "5. Deploy and get the public URL"
echo ""
echo "OPTION 2: AWS EC2"
echo "1. Launch an EC2 instance (Ubuntu 22.04)"
echo "2. Copy this package to the server:"
echo "   scp fashion-insight-backend.tar.gz ubuntu@YOUR_SERVER_IP:~/"
echo "3. SSH into the server and run:"
echo "   tar -xzf fashion-insight-backend.tar.gz"
echo "   cd fashion-insight-backend"
echo "   sudo apt update && sudo apt install -y docker.io docker-compose"
echo "   sudo systemctl start docker"
echo "   sudo docker-compose -f docker-compose.aws.yml up -d"
echo ""
echo "OPTION 3: Manual deployment commands for EC2:"
echo "After copying files to server, run these commands:"

cat << 'EOF'

# Install Docker
sudo apt update
sudo apt install -y docker.io docker-compose
sudo systemctl start docker
sudo systemctl enable docker
sudo usermod -aG docker $USER

# Deploy the application
cd /path/to/backend-python
sudo docker-compose -f docker-compose.aws.yml up -d

# Check status
sudo docker ps
sudo docker logs fashion_insight_api

EOF

echo "✅ Deployment package ready!"
echo "📁 Package size: $(du -h fashion-insight-backend.tar.gz | cut -f1)"
echo ""
echo "Remember to:"
echo "- Update CORS_ORIGINS in .env.aws with your AWS domain"
echo "- Set a secure SECRET_KEY"
echo "- Configure your React Native app to use the new AWS URL"
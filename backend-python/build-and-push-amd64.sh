#!/bin/bash

# Build and Push AMD64 Docker Image
# Use this script to build your Python backend for AMD64 architecture
# and push it to Docker Hub

set -e

# Get the directory where this script is located
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$SCRIPT_DIR"

# Configuration
DOCKER_USERNAME="itintdoc"
IMAGE_NAME="fashion-insight-backend"
TAG="latest"
FULL_IMAGE="$DOCKER_USERNAME/$IMAGE_NAME:$TAG"

echo "🐳 Building and Pushing AMD64 Docker Image"
echo "📦 Image: $FULL_IMAGE"
echo "📁 Working directory: $SCRIPT_DIR"
echo ""

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker Desktop."
    exit 1
fi

# Check if buildx is available
if ! docker buildx version > /dev/null 2>&1; then
    echo "❌ Docker buildx is not available. Please update Docker Desktop."
    exit 1
fi

# Create buildx builder if it doesn't exist
echo "🔧 Setting up buildx builder..."
if ! docker buildx ls | grep -q multiplatform; then
    docker buildx create --name multiplatform --use
else
    docker buildx use multiplatform
fi

# Login to Docker Hub
echo "🔑 Logging into Docker Hub..."
if ! docker login; then
    echo "❌ Docker login failed"
    exit 1
fi

# Build for AMD64 (and optionally ARM64)
echo ""
echo "🏗️  Building Docker image for AMD64 architecture..."
echo "   This may take several minutes..."
echo ""

# Option 1: Build only for AMD64 (faster)
docker buildx build \
    --platform linux/amd64 \
    -t $FULL_IMAGE \
    --push \
    .

# Option 2: Build for both AMD64 and ARM64 (uncomment if needed)
# docker buildx build \
#     --platform linux/amd64,linux/arm64 \
#     -t $FULL_IMAGE \
#     --push \
#     .

echo ""
echo "✅ Build and push complete!"
echo "🐳 Image: $FULL_IMAGE"
echo ""
echo "🔍 Verify image:"
echo "   docker pull $FULL_IMAGE"
echo "   docker inspect $FULL_IMAGE | grep Architecture"
echo ""
echo "📤 Next steps:"
echo "   1. Run: ./deploy-to-lightsail.sh"
echo "   2. Or deploy manually to your AWS server"
echo ""
echo "🚀 Your image is ready for AMD64 deployment!"

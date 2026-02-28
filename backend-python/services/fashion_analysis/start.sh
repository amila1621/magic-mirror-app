#!/bin/bash

# Fashion Analysis Service Startup Script

set -e

echo "🚀 Starting Fashion Analysis Service..."

# Check if Python is available
if ! command -v python &> /dev/null; then
    echo "❌ Python is not installed"
    exit 1
fi

# Check if required packages are installed
echo "📦 Checking dependencies..."
python -c "import torch, torchvision, fastapi, uvicorn, ultralytics, clip, PIL" 2>/dev/null || {
    echo "❌ Missing dependencies. Installing..."
    pip install -r requirements.txt
}

# Create necessary directories
echo "📁 Creating directories..."
mkdir -p models/cache
mkdir -p logs
mkdir -p cache

# Check if CUDA is available
echo "🔍 Checking CUDA availability..."
CUDA_AVAILABLE=$(python -c "import torch; print('yes' if torch.cuda.is_available() else 'no')")
if [ "$CUDA_AVAILABLE" = "yes" ]; then
    echo "✅ CUDA is available"
    export DEVICE=cuda
else
    echo "ℹ️  CUDA not available, using CPU"
    export DEVICE=cpu
fi

# Set default environment variables if not set
export APP_NAME="${APP_NAME:-Fashion Analysis Service}"
export HOST="${HOST:-0.0.0.0}"
export PORT="${PORT:-8001}"
export DEBUG="${DEBUG:-false}"
export LOG_LEVEL="${LOG_LEVEL:-INFO}"
export MAX_WORKERS="${MAX_WORKERS:-4}"

echo "⚙️  Configuration:"
echo "   Device: $DEVICE"
echo "   Host: $HOST"
echo "   Port: $PORT"
echo "   Debug: $DEBUG"
echo "   Workers: $MAX_WORKERS"

# Download models if needed (will be done automatically on first request)
echo "📥 Models will be downloaded on first use..."

# Start the service
echo "🎯 Starting Fashion Analysis Service on $HOST:$PORT"

if [ "$DEBUG" = "true" ]; then
    echo "🔧 Running in debug mode with auto-reload"
    python -m uvicorn api.main:app \
        --host "$HOST" \
        --port "$PORT" \
        --reload \
        --log-level debug
else
    echo "🚀 Running in production mode"
    python -m uvicorn api.main:app \
        --host "$HOST" \
        --port "$PORT" \
        --workers "$MAX_WORKERS" \
        --log-level info
fi
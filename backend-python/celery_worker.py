#!/usr/bin/env python3
"""
Celery worker script for Fashion Insight API
"""

import sys
import os

# Add the app directory to Python path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.core.celery import celery_app

if __name__ == "__main__":
    # Start Celery worker
    celery_app.worker_main([
        'worker',
        '--loglevel=info',
        '--concurrency=4',
        '--queues=ai_processing,image_processing,notifications,celery',
        '--hostname=worker@fashion-insight'
    ])
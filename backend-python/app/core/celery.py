"""
Celery configuration for background task processing
"""

from celery import Celery
from celery.schedules import crontab
from app.core.config import get_settings

settings = get_settings()

# Create Celery instance
celery_app = Celery(
    "fashion_insight_app",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
    include=[
        "app.tasks.ai_analysis",
        "app.tasks.image_processing",
        "app.tasks.email_tasks",
        "app.tasks.cleanup",
        "app.tasks.style_profile",
        "app.tasks.push_tasks",
    ]
)

# Configure Celery
celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    result_expires=3600,  # Results expire after 1 hour
    task_track_started=True,
    task_time_limit=30 * 60,  # 30 minutes
    task_soft_time_limit=25 * 60,  # 25 minutes
    worker_prefetch_multiplier=1,
    worker_max_tasks_per_child=1000,
)

# Task routing
celery_app.conf.task_routes = {
    "app.tasks.ai_analysis.*": {"queue": "ai_processing"},
    "app.tasks.image_processing.*": {"queue": "image_processing"},
    "app.tasks.email_tasks.*": {"queue": "notifications"},
    "app.tasks.push_tasks.*": {"queue": "notifications"},
}

# Beat schedule for periodic tasks
celery_app.conf.beat_schedule = {
    "cleanup-expired-sessions": {
        "task": "app.tasks.cleanup.cleanup_expired_sessions",
        "schedule": 3600.0,  # Run every hour
    },
    "cleanup-old-images": {
        "task": "app.tasks.cleanup.cleanup_old_images",
        "schedule": 86400.0,  # Run daily
    },
    "daily-outfit-reminder": {
        "task": "push_tasks.send_daily_outfit_reminders",
        "schedule": crontab(hour=8, minute=0),
    },
    "weekly-style-summary": {
        "task": "push_tasks.send_weekly_style_summary",
        "schedule": crontab(hour=9, minute=0, day_of_week=0),
    },
    "send-activation-reminders": {
        "task": "email_tasks.send_activation_reminders_batch",
        "schedule": crontab(hour=10, minute=0),  # 10:00 UTC daily
    },
}

if __name__ == "__main__":
    celery_app.start()
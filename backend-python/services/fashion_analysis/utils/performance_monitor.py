"""
Performance monitoring utilities for fashion analysis service
"""
import time
import logging
import psutil
import threading
from typing import Dict, Any, List, Optional
from dataclasses import dataclass, field
from datetime import datetime, timedelta
import json

logger = logging.getLogger(__name__)

@dataclass
class PerformanceMetric:
    """Individual performance metric"""
    timestamp: datetime
    operation: str
    duration_ms: float
    memory_usage_mb: float
    cpu_percent: float
    success: bool
    error_message: Optional[str] = None
    additional_data: Dict[str, Any] = field(default_factory=dict)

class PerformanceMonitor:
    """Monitor and track performance metrics for the fashion analysis service"""
    
    def __init__(self, max_metrics: int = 1000):
        self.max_metrics = max_metrics
        self.metrics: List[PerformanceMetric] = []
        self._lock = threading.Lock()
        
        # Current session stats
        self.session_stats = {
            "start_time": datetime.now(),
            "total_requests": 0,
            "successful_requests": 0,
            "failed_requests": 0,
            "total_processing_time_ms": 0.0,
            "avg_processing_time_ms": 0.0,
            "peak_memory_mb": 0.0,
            "peak_cpu_percent": 0.0
        }
    
    def start_operation(self, operation_name: str) -> 'OperationContext':
        """Start monitoring an operation"""
        return OperationContext(self, operation_name)
    
    def record_metric(self, metric: PerformanceMetric):
        """Record a performance metric"""
        with self._lock:
            self.metrics.append(metric)
            
            # Trim old metrics if we exceed max
            if len(self.metrics) > self.max_metrics:
                self.metrics = self.metrics[-self.max_metrics:]
            
            # Update session stats
            self._update_session_stats(metric)
    
    def _update_session_stats(self, metric: PerformanceMetric):
        """Update session statistics with new metric"""
        self.session_stats["total_requests"] += 1
        
        if metric.success:
            self.session_stats["successful_requests"] += 1
        else:
            self.session_stats["failed_requests"] += 1
        
        self.session_stats["total_processing_time_ms"] += metric.duration_ms
        self.session_stats["avg_processing_time_ms"] = (
            self.session_stats["total_processing_time_ms"] / 
            self.session_stats["total_requests"]
        )
        
        # Update peaks
        self.session_stats["peak_memory_mb"] = max(
            self.session_stats["peak_memory_mb"],
            metric.memory_usage_mb
        )
        self.session_stats["peak_cpu_percent"] = max(
            self.session_stats["peak_cpu_percent"],
            metric.cpu_percent
        )
    
    def get_recent_metrics(self, minutes: int = 5) -> List[PerformanceMetric]:
        """Get metrics from the last N minutes"""
        cutoff_time = datetime.now() - timedelta(minutes=minutes)
        
        with self._lock:
            return [
                metric for metric in self.metrics 
                if metric.timestamp >= cutoff_time
            ]
    
    def get_performance_summary(self, minutes: int = 5) -> Dict[str, Any]:
        """Get performance summary for the specified time period"""
        recent_metrics = self.get_recent_metrics(minutes)
        
        if not recent_metrics:
            return {
                "time_period_minutes": minutes,
                "total_operations": 0,
                "avg_duration_ms": 0,
                "success_rate": 0,
                "avg_memory_mb": 0,
                "avg_cpu_percent": 0
            }
        
        successful_metrics = [m for m in recent_metrics if m.success]
        
        return {
            "time_period_minutes": minutes,
            "total_operations": len(recent_metrics),
            "successful_operations": len(successful_metrics),
            "failed_operations": len(recent_metrics) - len(successful_metrics),
            "success_rate": len(successful_metrics) / len(recent_metrics),
            "avg_duration_ms": sum(m.duration_ms for m in recent_metrics) / len(recent_metrics),
            "min_duration_ms": min(m.duration_ms for m in recent_metrics),
            "max_duration_ms": max(m.duration_ms for m in recent_metrics),
            "avg_memory_mb": sum(m.memory_usage_mb for m in recent_metrics) / len(recent_metrics),
            "avg_cpu_percent": sum(m.cpu_percent for m in recent_metrics) / len(recent_metrics),
            "operations_by_type": self._get_operations_breakdown(recent_metrics)
        }
    
    def _get_operations_breakdown(self, metrics: List[PerformanceMetric]) -> Dict[str, Dict[str, Any]]:
        """Get breakdown of operations by type"""
        operations = {}
        
        for metric in metrics:
            if metric.operation not in operations:
                operations[metric.operation] = {
                    "count": 0,
                    "total_duration_ms": 0,
                    "successes": 0,
                    "failures": 0
                }
            
            op_stats = operations[metric.operation]
            op_stats["count"] += 1
            op_stats["total_duration_ms"] += metric.duration_ms
            
            if metric.success:
                op_stats["successes"] += 1
            else:
                op_stats["failures"] += 1
        
        # Calculate averages
        for op_name, stats in operations.items():
            if stats["count"] > 0:
                stats["avg_duration_ms"] = stats["total_duration_ms"] / stats["count"]
                stats["success_rate"] = stats["successes"] / stats["count"]
        
        return operations
    
    def get_system_metrics(self) -> Dict[str, Any]:
        """Get current system resource metrics"""
        try:
            memory = psutil.virtual_memory()
            cpu_percent = psutil.cpu_percent(interval=0.1)
            
            return {
                "timestamp": datetime.now().isoformat(),
                "memory": {
                    "total_gb": memory.total / (1024**3),
                    "available_gb": memory.available / (1024**3),
                    "used_gb": memory.used / (1024**3),
                    "percent": memory.percent
                },
                "cpu": {
                    "percent": cpu_percent,
                    "count": psutil.cpu_count()
                },
                "process": self._get_process_metrics()
            }
        except Exception as e:
            logger.error(f"Error getting system metrics: {e}")
            return {}
    
    def _get_process_metrics(self) -> Dict[str, Any]:
        """Get metrics for current process"""
        try:
            process = psutil.Process()
            memory_info = process.memory_info()
            
            return {
                "memory_rss_mb": memory_info.rss / (1024**2),
                "memory_vms_mb": memory_info.vms / (1024**2),
                "cpu_percent": process.cpu_percent(),
                "num_threads": process.num_threads(),
                "create_time": datetime.fromtimestamp(process.create_time()).isoformat()
            }
        except Exception as e:
            logger.error(f"Error getting process metrics: {e}")
            return {}
    
    def get_session_stats(self) -> Dict[str, Any]:
        """Get comprehensive session statistics"""
        current_time = datetime.now()
        session_duration = current_time - self.session_stats["start_time"]
        
        stats = self.session_stats.copy()
        stats.update({
            "current_time": current_time.isoformat(),
            "session_duration_minutes": session_duration.total_seconds() / 60,
            "requests_per_minute": (
                stats["total_requests"] / max(session_duration.total_seconds() / 60, 1)
            ),
            "success_rate": (
                stats["successful_requests"] / max(stats["total_requests"], 1)
            ),
            "failure_rate": (
                stats["failed_requests"] / max(stats["total_requests"], 1)
            )
        })
        
        return stats
    
    def export_metrics(self, filepath: str, minutes: int = 60):
        """Export metrics to JSON file"""
        try:
            metrics = self.get_recent_metrics(minutes)
            
            export_data = {
                "export_time": datetime.now().isoformat(),
                "time_period_minutes": minutes,
                "session_stats": self.get_session_stats(),
                "performance_summary": self.get_performance_summary(minutes),
                "system_metrics": self.get_system_metrics(),
                "detailed_metrics": [
                    {
                        "timestamp": m.timestamp.isoformat(),
                        "operation": m.operation,
                        "duration_ms": m.duration_ms,
                        "memory_usage_mb": m.memory_usage_mb,
                        "cpu_percent": m.cpu_percent,
                        "success": m.success,
                        "error_message": m.error_message,
                        "additional_data": m.additional_data
                    }
                    for m in metrics
                ]
            }
            
            with open(filepath, 'w') as f:
                json.dump(export_data, f, indent=2)
            
            logger.info(f"Exported {len(metrics)} metrics to {filepath}")
            return True
            
        except Exception as e:
            logger.error(f"Error exporting metrics: {e}")
            return False
    
    def clear_old_metrics(self, hours: int = 24):
        """Clear metrics older than specified hours"""
        cutoff_time = datetime.now() - timedelta(hours=hours)
        
        with self._lock:
            initial_count = len(self.metrics)
            self.metrics = [
                metric for metric in self.metrics 
                if metric.timestamp >= cutoff_time
            ]
            
            cleared_count = initial_count - len(self.metrics)
            if cleared_count > 0:
                logger.info(f"Cleared {cleared_count} old metrics")
    
    def get_performance_alerts(self) -> List[Dict[str, Any]]:
        """Get performance alerts based on thresholds"""
        alerts = []
        recent_metrics = self.get_recent_metrics(5)  # Last 5 minutes
        
        if not recent_metrics:
            return alerts
        
        # Check for high latency
        avg_duration = sum(m.duration_ms for m in recent_metrics) / len(recent_metrics)
        if avg_duration > 2000:  # 2 seconds
            alerts.append({
                "type": "high_latency",
                "severity": "warning",
                "message": f"Average response time is {avg_duration:.0f}ms",
                "threshold": 2000,
                "current_value": avg_duration
            })
        
        # Check for high memory usage
        avg_memory = sum(m.memory_usage_mb for m in recent_metrics) / len(recent_metrics)
        if avg_memory > 512:  # 512MB
            alerts.append({
                "type": "high_memory",
                "severity": "warning", 
                "message": f"Average memory usage is {avg_memory:.0f}MB",
                "threshold": 512,
                "current_value": avg_memory
            })
        
        # Check for high error rate
        failed_count = sum(1 for m in recent_metrics if not m.success)
        error_rate = failed_count / len(recent_metrics)
        if error_rate > 0.1:  # 10% error rate
            alerts.append({
                "type": "high_error_rate",
                "severity": "error",
                "message": f"Error rate is {error_rate:.1%}",
                "threshold": 0.1,
                "current_value": error_rate
            })
        
        return alerts

class OperationContext:
    """Context manager for monitoring operations"""
    
    def __init__(self, monitor: PerformanceMonitor, operation_name: str):
        self.monitor = monitor
        self.operation_name = operation_name
        self.start_time = None
        self.start_memory = None
        self.start_cpu = None
        self.additional_data = {}
    
    def __enter__(self):
        self.start_time = time.time()
        
        try:
            process = psutil.Process()
            self.start_memory = process.memory_info().rss / (1024**2)  # MB
            self.start_cpu = process.cpu_percent()
        except Exception:
            self.start_memory = 0
            self.start_cpu = 0
        
        return self
    
    def __exit__(self, exc_type, exc_val, exc_tb):
        end_time = time.time()
        duration_ms = (end_time - self.start_time) * 1000
        
        # Get final resource usage
        try:
            process = psutil.Process()
            end_memory = process.memory_info().rss / (1024**2)  # MB
            end_cpu = process.cpu_percent()
        except Exception:
            end_memory = self.start_memory
            end_cpu = self.start_cpu
        
        # Create metric
        metric = PerformanceMetric(
            timestamp=datetime.now(),
            operation=self.operation_name,
            duration_ms=duration_ms,
            memory_usage_mb=end_memory,
            cpu_percent=end_cpu,
            success=exc_type is None,
            error_message=str(exc_val) if exc_val else None,
            additional_data=self.additional_data.copy()
        )
        
        self.monitor.record_metric(metric)
    
    def add_data(self, key: str, value: Any):
        """Add additional data to the metric"""
        self.additional_data[key] = value

# Global performance monitor instance
performance_monitor = PerformanceMonitor()
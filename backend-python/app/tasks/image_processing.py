"""
Image processing background tasks
"""

import asyncio
import logging
from typing import Dict, Any, List, Tuple
from pathlib import Path
from celery import current_task

from app.core.celery import celery_app
from app.services.image_service import ImageService

logger = logging.getLogger(__name__)


@celery_app.task(bind=True, name="image_processing.generate_thumbnails")
def generate_thumbnails(self, image_paths: List[str], sizes: List[Tuple[int, int]] = None):
    """
    Generate thumbnails for multiple images
    
    Args:
        image_paths: List of image file paths
        sizes: List of (width, height) tuples for thumbnail sizes
    """
    if sizes is None:
        sizes = [(150, 150), (300, 300), (600, 600)]
    
    try:
        self.update_state(
            state="PROGRESS",
            meta={"current": 0, "total": len(image_paths), "status": "Starting thumbnail generation..."}
        )
        
        results = []
        image_service = ImageService()
        
        for i, image_path in enumerate(image_paths):
            try:
                # Update progress
                self.update_state(
                    state="PROGRESS",
                    meta={
                        "current": i,
                        "total": len(image_paths),
                        "status": f"Processing {Path(image_path).name}..."
                    }
                )
                
                # Process image
                result = asyncio.run(_generate_image_thumbnails(image_path, sizes, image_service))
                results.append({
                    "image_path": image_path,
                    "success": True,
                    "thumbnails": result
                })
                
            except Exception as e:
                logger.error(f"Failed to generate thumbnails for {image_path}: {str(e)}")
                results.append({
                    "image_path": image_path,
                    "success": False,
                    "error": str(e)
                })
        
        self.update_state(
            state="PROGRESS",
            meta={
                "current": len(image_paths),
                "total": len(image_paths),
                "status": "Thumbnail generation completed!"
            }
        )
        
        return {
            "status": "completed",
            "total_processed": len(image_paths),
            "successful": len([r for r in results if r["success"]]),
            "failed": len([r for r in results if not r["success"]]),
            "results": results
        }
        
    except Exception as exc:
        logger.error(f"Thumbnail generation batch failed: {str(exc)}", exc_info=True)
        self.update_state(
            state="FAILURE",
            meta={"status": f"Batch thumbnail generation failed: {str(exc)}"}
        )
        raise


async def _generate_image_thumbnails(
    image_path: str, 
    sizes: List[Tuple[int, int]], 
    image_service: ImageService
) -> List[Dict[str, Any]]:
    """Generate thumbnails for a single image"""
    
    # Load original image
    image_data = await image_service.get_image(image_path)
    if not image_data:
        raise ValueError(f"Image not found: {image_path}")
    
    thumbnails = []
    base_path = Path(image_path)
    
    for width, height in sizes:
        try:
            # Generate thumbnail
            thumb_data = await image_service.generate_thumbnail(image_data, (width, height))
            
            # Save thumbnail
            thumb_filename = f"{base_path.stem}_{width}x{height}{base_path.suffix}"
            thumb_path = base_path.parent / "thumbnails" / thumb_filename
            
            # Ensure thumbnails directory exists
            thumb_path.parent.mkdir(exist_ok=True)
            
            # Write thumbnail file
            with open(thumb_path, 'wb') as f:
                f.write(thumb_data)
            
            thumbnails.append({
                "size": f"{width}x{height}",
                "path": str(thumb_path),
                "file_size": len(thumb_data)
            })
            
        except Exception as e:
            logger.error(f"Failed to generate {width}x{height} thumbnail for {image_path}: {str(e)}")
            thumbnails.append({
                "size": f"{width}x{height}",
                "error": str(e)
            })
    
    return thumbnails


@celery_app.task(name="image_processing.optimize_images")
def optimize_images(image_paths: List[str], quality: int = 85):
    """
    Optimize multiple images for web delivery
    
    Args:
        image_paths: List of image file paths to optimize
        quality: JPEG quality (1-100)
    """
    results = []
    image_service = ImageService()
    
    for image_path in image_paths:
        try:
            result = asyncio.run(_optimize_single_image(image_path, quality, image_service))
            results.append({
                "image_path": image_path,
                "success": True,
                "optimization": result
            })
            
        except Exception as e:
            logger.error(f"Failed to optimize {image_path}: {str(e)}")
            results.append({
                "image_path": image_path,
                "success": False,
                "error": str(e)
            })
    
    return {
        "total_processed": len(image_paths),
        "successful": len([r for r in results if r["success"]]),
        "failed": len([r for r in results if not r["success"]]),
        "results": results
    }


async def _optimize_single_image(image_path: str, quality: int, image_service: ImageService) -> Dict[str, Any]:
    """Optimize a single image"""
    
    # Load original image
    with open(image_path, 'rb') as f:
        original_data = f.read()
    
    # Process and optimize
    processed_data, image_info = await image_service._process_image(original_data)
    
    # Save optimized version
    optimized_path = Path(image_path).with_suffix('.optimized.jpg')
    with open(optimized_path, 'wb') as f:
        f.write(processed_data)
    
    return {
        "original_size": len(original_data),
        "optimized_size": len(processed_data),
        "compression_ratio": len(processed_data) / len(original_data),
        "optimized_path": str(optimized_path),
        "image_info": image_info
    }


@celery_app.task(name="image_processing.extract_metadata")
def extract_metadata(image_paths: List[str]):
    """
    Extract metadata from multiple images
    
    Args:
        image_paths: List of image file paths
    """
    results = []
    image_service = ImageService()
    
    for image_path in image_paths:
        try:
            # Load image
            with open(image_path, 'rb') as f:
                image_data = f.read()
            
            # Extract metadata
            metadata = asyncio.run(image_service.extract_image_metadata(image_data))
            metadata["file_path"] = image_path
            
            results.append({
                "image_path": image_path,
                "success": True,
                "metadata": metadata
            })
            
        except Exception as e:
            logger.error(f"Failed to extract metadata from {image_path}: {str(e)}")
            results.append({
                "image_path": image_path,
                "success": False,
                "error": str(e)
            })
    
    return {
        "total_processed": len(image_paths),
        "successful": len([r for r in results if r["success"]]),
        "failed": len([r for r in results if not r["success"]]),
        "results": results
    }


@celery_app.task(bind=True, name="image_processing.batch_convert_format")
def batch_convert_format(self, image_paths: List[str], target_format: str = "JPEG"):
    """
    Convert multiple images to a different format
    
    Args:
        image_paths: List of image file paths
        target_format: Target format (JPEG, PNG, WEBP)
    """
    try:
        self.update_state(
            state="PROGRESS",
            meta={"current": 0, "total": len(image_paths), "status": "Starting format conversion..."}
        )
        
        results = []
        image_service = ImageService()
        
        for i, image_path in enumerate(image_paths):
            try:
                # Update progress
                self.update_state(
                    state="PROGRESS",
                    meta={
                        "current": i,
                        "total": len(image_paths),
                        "status": f"Converting {Path(image_path).name}..."
                    }
                )
                
                result = asyncio.run(
                    _convert_image_format(image_path, target_format, image_service)
                )
                results.append({
                    "image_path": image_path,
                    "success": True,
                    "conversion": result
                })
                
            except Exception as e:
                logger.error(f"Failed to convert {image_path}: {str(e)}")
                results.append({
                    "image_path": image_path,
                    "success": False,
                    "error": str(e)
                })
        
        return {
            "status": "completed",
            "total_processed": len(image_paths),
            "successful": len([r for r in results if r["success"]]),
            "failed": len([r for r in results if not r["success"]]),
            "results": results
        }
        
    except Exception as exc:
        logger.error(f"Batch format conversion failed: {str(exc)}", exc_info=True)
        raise


async def _convert_image_format(
    image_path: str, 
    target_format: str, 
    image_service: ImageService
) -> Dict[str, Any]:
    """Convert a single image to target format"""
    
    from PIL import Image
    from io import BytesIO
    
    # Load original image
    with open(image_path, 'rb') as f:
        image_data = f.read()
    
    # Open with PIL
    image = Image.open(BytesIO(image_data))
    original_format = image.format
    
    # Convert format if needed
    if target_format.upper() == "JPEG" and image.mode in ('RGBA', 'P'):
        image = image.convert('RGB')
    
    # Save in new format
    output_buffer = BytesIO()
    save_kwargs = {"format": target_format.upper()}
    
    if target_format.upper() == "JPEG":
        save_kwargs["quality"] = 90
        save_kwargs["optimize"] = True
    elif target_format.upper() == "PNG":
        save_kwargs["optimize"] = True
    elif target_format.upper() == "WEBP":
        save_kwargs["quality"] = 90
        save_kwargs["method"] = 6
    
    image.save(output_buffer, **save_kwargs)
    converted_data = output_buffer.getvalue()
    
    # Save converted file
    original_path = Path(image_path)
    if target_format.upper() == "JPEG":
        ext = ".jpg"
    else:
        ext = f".{target_format.lower()}"
    
    converted_path = original_path.with_suffix(ext)
    with open(converted_path, 'wb') as f:
        f.write(converted_data)
    
    return {
        "original_format": original_format,
        "target_format": target_format.upper(),
        "original_size": len(image_data),
        "converted_size": len(converted_data),
        "compression_ratio": len(converted_data) / len(image_data),
        "converted_path": str(converted_path)
    }
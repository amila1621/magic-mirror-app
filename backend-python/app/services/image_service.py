"""
Image processing and storage service
"""

import asyncio
import hashlib
import mimetypes
import os
import uuid
from io import BytesIO
from pathlib import Path
from typing import Tuple, Optional, Dict, Any
from PIL import Image, ImageOps
import aiofiles

from app.core.config import get_settings

settings = get_settings()

class ImageService:
    """Service for image processing, validation, and storage"""
    
    def __init__(self):
        self.upload_dir = Path("uploads")
        self.upload_dir.mkdir(exist_ok=True)
        
        self.max_file_size = settings.MAX_IMAGE_SIZE_MB * 1024 * 1024  # Convert to bytes
        self.allowed_formats = set(fmt.lower() for fmt in settings.SUPPORTED_IMAGE_FORMATS)
        
    async def process_upload(self, file_data: bytes, filename: str) -> Dict[str, Any]:
        """
        Process uploaded image file
        
        Args:
            file_data: Raw file bytes
            filename: Original filename
            
        Returns:
            Processing results with file info and storage path
        """
        try:
            # Validate file
            await self._validate_image(file_data, filename)
            
            # Generate unique filename
            file_id = str(uuid.uuid4())
            file_extension = self._get_file_extension(filename)
            new_filename = f"{file_id}{file_extension}"
            
            # Create storage path
            storage_path = self.upload_dir / new_filename
            
            # Process and optimize image
            processed_data, image_info = await self._process_image(file_data)
            
            # Save processed image
            async with aiofiles.open(storage_path, 'wb') as f:
                await f.write(processed_data)
            
            # Generate file hash for deduplication
            file_hash = hashlib.sha256(file_data).hexdigest()[:16]
            
            return {
                'success': True,
                'file_id': file_id,
                'filename': new_filename,
                'storage_path': str(storage_path),
                'relative_path': f"uploads/{new_filename}",
                'file_hash': file_hash,
                'file_size': len(processed_data),
                'original_size': len(file_data),
                'image_info': image_info,
                'mime_type': f"image/{file_extension[1:]}",
            }
            
        except ValueError as e:
            return {
                'success': False,
                'error': 'validation_error',
                'message': str(e)
            }
        except Exception as e:
            return {
                'success': False,
                'error': 'processing_error',
                'message': f"Image processing failed: {str(e)}"
            }
    
    async def _validate_image(self, file_data: bytes, filename: str):
        """Validate uploaded image file"""
        
        # Check file size
        if len(file_data) > self.max_file_size:
            max_mb = self.max_file_size / 1024 / 1024
            raise ValueError(f"File too large. Maximum size: {max_mb}MB")
        
        # Check file extension
        file_ext = self._get_file_extension(filename).lower()
        if file_ext[1:] not in self.allowed_formats:  # Remove the dot
            raise ValueError(f"Unsupported file format. Allowed: {', '.join(self.allowed_formats)}")
        
        # Validate image content
        try:
            image = Image.open(BytesIO(file_data))
            image.verify()  # Verify it's a valid image
        except Exception as e:
            raise ValueError(f"Invalid image file: {str(e)}")
    
    async def _process_image(self, file_data: bytes) -> Tuple[bytes, Dict[str, Any]]:
        """Process and optimize image"""
        
        # Open image
        image = Image.open(BytesIO(file_data))
        original_size = image.size
        original_format = image.format
        
        # Convert to RGB if necessary
        if image.mode in ('RGBA', 'P'):
            image = image.convert('RGB')
        
        # Auto-orient based on EXIF data
        image = ImageOps.exif_transpose(image)
        
        # Optimize size while maintaining quality
        if max(image.size) > 1200:
            image.thumbnail((1200, 1200), Image.Resampling.LANCZOS)
        
        # Save optimized image
        output_buffer = BytesIO()
        image.save(output_buffer, format='JPEG', quality=90, optimize=True)
        processed_data = output_buffer.getvalue()
        
        image_info = {
            'original_size': original_size,
            'processed_size': image.size,
            'original_format': original_format,
            'processed_format': 'JPEG',
            'compression_ratio': len(processed_data) / len(file_data),
        }
        
        return processed_data, image_info
    
    def _get_file_extension(self, filename: str) -> str:
        """Get file extension from filename"""
        return Path(filename).suffix.lower() or '.jpg'
    
    async def get_image(self, file_path: str) -> Optional[bytes]:
        """Retrieve image file by path"""
        try:
            full_path = Path(file_path)
            if not full_path.exists():
                return None
                
            async with aiofiles.open(full_path, 'rb') as f:
                return await f.read()
                
        except Exception:
            return None
    
    async def delete_image(self, file_path: str) -> bool:
        """Delete image file"""
        try:
            full_path = Path(file_path)
            if full_path.exists():
                full_path.unlink()
            return True
        except Exception:
            return False
    
    def get_image_url(self, relative_path: str) -> str:
        """Generate URL for image access"""
        # In production, this might be a CDN URL
        return f"/static/{relative_path}"
    
    async def generate_thumbnail(self, image_data: bytes, size: Tuple[int, int] = (150, 150)) -> bytes:
        """Generate thumbnail from image data"""
        try:
            image = Image.open(BytesIO(image_data))
            
            # Convert to RGB if necessary
            if image.mode in ('RGBA', 'P'):
                image = image.convert('RGB')
            
            # Create thumbnail
            image.thumbnail(size, Image.Resampling.LANCZOS)
            
            # Save as JPEG
            output_buffer = BytesIO()
            image.save(output_buffer, format='JPEG', quality=85)
            
            return output_buffer.getvalue()
            
        except Exception as e:
            raise ValueError(f"Thumbnail generation failed: {str(e)}")
    
    async def extract_image_metadata(self, file_data: bytes) -> Dict[str, Any]:
        """Extract metadata from image"""
        try:
            image = Image.open(BytesIO(file_data))
            
            # Get EXIF data
            exif_data = {}
            if hasattr(image, '_getexif') and image._getexif():
                exif_data = image._getexif() or {}
            
            metadata = {
                'format': image.format,
                'mode': image.mode,
                'size': image.size,
                'has_transparency': image.mode in ('RGBA', 'LA') or 'transparency' in image.info,
                'exif_data_present': bool(exif_data),
                'file_size_bytes': len(file_data),
            }
            
            # Try to extract camera info if available
            if exif_data:
                metadata.update({
                    'camera_make': exif_data.get(271, 'Unknown'),
                    'camera_model': exif_data.get(272, 'Unknown'),
                })
            
            return metadata
            
        except Exception as e:
            return {'error': f"Metadata extraction failed: {str(e)}"}
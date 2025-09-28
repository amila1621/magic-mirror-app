<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Outfit extends Model
{
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var array<int, string>
     */
    protected $fillable = [
        'user_id',
        'image_path',
        'occasion',
        'is_favorite',
        'insights',
        'suggestions',
        'uses_local_storage',
        'local_photo_reference',
        'privacy_note',
    ];

    /**
     * The attributes that should be cast.
     *
     * @var array<string, string>
     */
    protected $casts = [
        'is_favorite' => 'boolean',
        'insights' => 'array',
        'suggestions' => 'array',
        'uses_local_storage' => 'boolean',
    ];

    /**
     * The accessors to append to the model's array form.
     *
     * @var array
     */
    protected $appends = ['image_url'];

    /**
     * Get the user that owns the outfit.
     */
    public function user()
    {
        return $this->belongsTo(User::class);
    }

    /**
     * The tags that belong to the outfit.
     */
    public function tags()
    {
        return $this->belongsToMany(Tag::class);
    }

    /**
     * Get the feedback for the outfit.
     */
    public function feedback()
    {
        return $this->hasMany(Feedback::class);
    }

    /**
     * Get the full URL for the outfit image.
     */
    public function getImageUrlAttribute()
    {
        if (!$this->image_path) {
            return null;
        }
        
        // If the image_path already contains the full URL, return it
        if (strpos($this->image_path, 'http') === 0) {
            return $this->image_path;
        }
        
        // Otherwise, construct the full URL using Laravel's storage URL helper
        return \Illuminate\Support\Facades\Storage::disk('public')->url($this->image_path);
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class StylePreference extends Model
{
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var array<int, string>
     */
    protected $fillable = [
        'user_id',
        'preferred_styles',
        'preferred_colors',
        'disliked_styles',
        'disliked_colors',
        'occasions',
    ];

    /**
     * The attributes that should be cast.
     *
     * @var array<string, string>
     */
    protected $casts = [
        'preferred_styles' => 'array',
        'preferred_colors' => 'array',
        'disliked_styles' => 'array',
        'disliked_colors' => 'array',
        'occasions' => 'array',
    ];

    /**
     * Get the user that owns the style preference.
     */
    public function user()
    {
        return $this->belongsTo(User::class);
    }
}

<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Laravel\Sanctum\HasApiTokens;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Cashier\Billable;

class User extends Authenticatable
{
    /** @use HasFactory<\Database\Factories\UserFactory> */
    use HasApiTokens, HasFactory, Notifiable, Billable;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'email',
        'password',
        'subscription_type',
        'last_analysis_date',
        'daily_analysis_count',
        'subscription_ends_at',
        'gender',
        'google_id',
        'avatar',
        'email_verified_at',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
        'stripe_id',
        'pm_type',
        'pm_last_four',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'last_analysis_date' => 'datetime',
            'subscription_ends_at' => 'datetime',
        ];
    }

    /**
     * Get the outfits for the user.
     */
    public function outfits()
    {
        return $this->hasMany(Outfit::class);
    }

    /**
     * Get the wardrobe items for the user.
     */
    public function wardrobeItems()
    {
        return $this->hasMany(WardrobeItem::class);
    }

    /**
     * Get the style preferences for the user.
     */
    public function stylePreference()
    {
        return $this->hasOne(StylePreference::class);
    }

    /**
     * Get the feedback provided by the user.
     */
    public function feedback()
    {
        return $this->hasMany(Feedback::class);
    }

    /**
     * Check if user has reached their daily analysis limit.
     */
    public function hasReachedDailyLimit()
    {
        // If user is premium, they have unlimited analyses
        if ($this->subscription_type === 'premium') {
            return false;
        }

        // For free users, check if they've used their daily analysis
        if ($this->last_analysis_date && $this->last_analysis_date->isToday()) {
            return $this->daily_analysis_count >= 20;
        }

        // Reset counter if it's a new day
        $this->daily_analysis_count = 0;
        return false;
    }

    /**
     * Increment the daily analysis count.
     */
    public function incrementAnalysisCount()
    {
        $this->last_analysis_date = now();
        $this->daily_analysis_count += 1;
        $this->save();
    }
}

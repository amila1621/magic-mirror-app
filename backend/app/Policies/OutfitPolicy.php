<?php

namespace App\Policies;

use App\Models\Outfit;
use App\Models\User;
use Illuminate\Auth\Access\HandlesAuthorization;

class OutfitPolicy
{
    use HandlesAuthorization;

    /**
     * Determine whether the user can view any outfits.
     */
    public function viewAny(User $user): bool
    {
        return true;
    }

    /**
     * Determine whether the user can view the outfit.
     */
    public function view(User $user, Outfit $outfit): bool
    {
        return $user->id === $outfit->user_id;
    }

    /**
     * Determine whether the user can create outfits.
     */
    public function create(User $user): bool
    {
        return true;
    }

    /**
     * Determine whether the user can update the outfit.
     */
    public function update(User $user, Outfit $outfit): bool
    {
        return $user->id === $outfit->user_id;
    }

    /**
     * Determine whether the user can delete the outfit.
     */
    public function delete(User $user, Outfit $outfit): bool
    {
        return $user->id === $outfit->user_id;
    }

    /**
     * Determine whether the user can restore the outfit.
     */
    public function restore(User $user, Outfit $outfit): bool
    {
        return $user->id === $outfit->user_id;
    }

    /**
     * Determine whether the user can permanently delete the outfit.
     */
    public function forceDelete(User $user, Outfit $outfit): bool
    {
        return $user->id === $outfit->user_id;
    }
}
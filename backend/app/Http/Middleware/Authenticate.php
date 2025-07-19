<?php

namespace App\Http\Middleware;

use Illuminate\Auth\Middleware\Authenticate as Middleware;
use Illuminate\Http\Request;

class Authenticate extends Middleware
{
    /**
     * Get the path the user should be redirected to when they are not authenticated.
     */
    protected function redirectTo(Request $request): ?string
    {
        // For API requests, return null to avoid redirect attempts
        if ($request->expectsJson() || $request->is('api/*')) {
            return null;
        }

        // For web requests, you can redirect to a login page if needed
        return route('login');
    }

    /**
     * Handle an unauthenticated user.
     */
    protected function unauthenticated($request, array $guards)
    {
        if ($request->expectsJson() || $request->is('api/*')) {
            throw new \Illuminate\Auth\AuthenticationException(
                'Unauthenticated.', $guards, null
            );
        }

        parent::unauthenticated($request, $guards);
    }
}
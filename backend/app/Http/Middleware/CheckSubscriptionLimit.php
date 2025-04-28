<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class CheckSubscriptionLimit
{
    /**
     * Handle an incoming request.
     *
     * @param  \Illuminate\Http\Request  $request
     * @param  \Closure  $next
     * @return mixed
     */
    public function handle(Request $request, Closure $next): Response
    {
        // Example logic: Check if the user has exceeded their subscription limit
        $user = $request->user();

        if ($user && $user->subscription_limit_exceeded) {
            return response()->json([
                'error' => 'Subscription limit exceeded. Please upgrade your plan.'
            ], 403);
        }

        return $next($request);
    }
}

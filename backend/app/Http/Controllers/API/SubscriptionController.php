<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Laravel\Cashier\Exceptions\IncompletePayment;
use Stripe\Exception\CardException;

class SubscriptionController extends Controller
{
    /**
     * Get current subscription status.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function status(Request $request)
    {
        // Simplified response for debugging
        return response()->json([
            'success' => true,
            'message' => 'Subscription status retrieved',
            'user_id' => $request->user()->id,
            'subscription_type' => $request->user()->subscription_type
        ]);
    }

    /**
     * Subscribe user to premium plan.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function subscribe(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'payment_method' => 'required|string',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation error',
                'errors' => $validator->errors()
            ], 422);
        }

        $user = $request->user();
        
        // If user is already premium, return success
        if ($user->subscription_type === 'premium') {
            return response()->json([
                'success' => true,
                'message' => 'User is already subscribed to premium plan',
                'data' => [
                    'subscription_type' => 'premium',
                    'is_premium' => true,
                    'subscription_ends_at' => $user->subscription_ends_at,
                ]
            ]);
        }

        try {
            // Attach the payment method to the user
            $user->createOrGetStripeCustomer();
            $user->updateDefaultPaymentMethod($request->payment_method);
            
            // For demo purposes, we're just updating the user subscription type
            // In a real app, this would use Laravel Cashier to create a Stripe subscription
            $user->subscription_type = 'premium';
            $user->subscription_ends_at = now()->addMonth();
            $user->save();

            return response()->json([
                'success' => true,
                'message' => 'Subscription created successfully',
                'data' => [
                    'subscription_type' => 'premium',
                    'is_premium' => true,
                    'subscription_ends_at' => $user->subscription_ends_at,
                ]
            ]);
        } catch (CardException $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage()
            ], 422);
        } catch (IncompletePayment $e) {
            return response()->json([
                'success' => false,
                'message' => 'Incomplete payment',
                'payment_intent' => $e->payment->id
            ], 400);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'An error occurred: ' . $e->getMessage()
            ], 500);
        }
    }

    /**
     * Cancel user subscription.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function cancel(Request $request)
    {
        $user = $request->user();
        
        // If user is not premium, return error
        if ($user->subscription_type !== 'premium') {
            return response()->json([
                'success' => false,
                'message' => 'User does not have an active premium subscription'
            ], 400);
        }

        // For demo purposes, we're just updating the user subscription type
        // In a real app, this would use Laravel Cashier to cancel the Stripe subscription
        $user->subscription_type = 'free';
        $user->subscription_ends_at = null;
        $user->save();

        return response()->json([
            'success' => true,
            'message' => 'Subscription cancelled successfully',
            'data' => [
                'subscription_type' => 'free',
                'is_premium' => false,
            ]
        ]);
    }
}

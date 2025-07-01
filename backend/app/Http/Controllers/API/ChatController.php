<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use App\Services\AIChatService;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Illuminate\Support\Facades\Log;

class ChatController extends Controller
{
    protected $chatService;

    public function __construct(AIChatService $chatService)
    {
        $this->chatService = $chatService;
    }

    /**
     * Discuss outfit analysis with AI
     *
     * @param Request $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function discussOutfit(Request $request)
    {
        try {
            $validated = $request->validate([
                'outfit_id' => 'required',  // Accept both string and numeric IDs
                'message' => 'required|string|max:1000',
                'conversation_history' => 'array|max:20',
                'conversation_history.*.role' => 'required|in:user,assistant',
                'conversation_history.*.content' => 'required|string',
                'outfit_data' => 'sometimes|array'
            ]);

            // Try to find the outfit, but allow chat even if not found in database
            $outfit = null;
            $outfitId = (string) $validated['outfit_id']; // Ensure outfit_id is string
            
            try {
                $outfit = auth()->user()->outfits()
                    ->with('tags')
                    ->findOrFail($outfitId);
            } catch (\Exception $e) {
                // If outfit not found in database, we'll use the provided outfit data
                Log::info('Outfit not found in database, using provided data', [
                    'outfit_id' => $outfitId,
                    'user_id' => auth()->id()
                ]);
            }

            // Prepare outfit data for context
            $outfitData = [];
            if ($outfit) {
                // Use database outfit data
                if (!$outfit->insights) {
                    return response()->json([
                        'success' => false,
                        'message' => 'This outfit hasn\'t been analyzed yet. Please analyze the outfit first before starting a discussion.'
                    ], 400);
                }
                
                $outfitData = [
                    'insights' => $outfit->insights,
                    'suggestions' => $outfit->suggestions,
                    'tags' => $outfit->tags->pluck('name')->toArray(),
                    'occasion' => $outfit->occasion,
                    'is_favorite' => $outfit->is_favorite
                ];
            } else {
                // Use the outfit data from the request
                $outfitData = $validated['outfit_data'] ?? [];
                
                if (empty($outfitData)) {
                    // Create minimal outfit data for basic chat functionality
                    $outfitData = [
                        'insights' => [
                            'style' => ['category' => 'casual', 'formality' => 'informal'],
                            'colors' => ['primary' => 'unknown', 'secondary' => []],
                            'fit' => ['overall_assessment' => 'not analyzed']
                        ],
                        'suggestions' => ['Please analyze your outfit first for detailed insights.']
                    ];
                    
                    Log::info('Using minimal outfit data for chat', [
                        'outfit_id' => $outfitId,
                        'user_id' => auth()->id()
                    ]);
                }
            }

            Log::info('Chat discussion initiated', [
                'user_id' => auth()->id(),
                'outfit_id' => $outfitId,
                'message_length' => strlen($validated['message']),
                'conversation_history_length' => count($validated['conversation_history'] ?? []),
                'outfit_data_keys' => array_keys($outfitData),
                'has_insights' => !empty($outfitData['insights']) ? 'yes' : 'no'
            ]);

            $result = $this->chatService->discussAnalysis(
                $outfitData,
                $validated['message'],
                $validated['conversation_history'] ?? []
            );

            Log::info('AI Chat service result', [
                'success' => $result['success'] ?? false,
                'has_message' => !empty($result['message']),
                'message_length' => isset($result['message']) ? strlen($result['message']) : 0
            ]);

            if ($result['success']) {
                return response()->json([
                    'success' => true,
                    'response' => $result['message'],
                    'suggestions' => $this->chatService->generateQuickSuggestions($outfitData),
                    'usage' => $result['usage'] ?? null
                ]);
            }

            return response()->json([
                'success' => false,
                'message' => $result['message'] ?? 'Unknown error occurred'
            ], 500);

        } catch (ValidationException $e) {
            Log::warning('Chat validation error', [
                'errors' => $e->errors(),
                'user_id' => auth()->id()
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'Invalid input provided',
                'errors' => $e->errors()
            ], 422);
        } catch (\Exception $e) {
            Log::error('Chat discussion error', [
                'error' => $e->getMessage(),
                'user_id' => auth()->id(),
                'file' => $e->getFile(),
                'line' => $e->getLine()
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'An error occurred while processing your request'
            ], 500);
        }
    }

    /**
     * Get quick suggestion prompts for an outfit
     *
     * @param Request $request
     * @param string $outfit_id
     * @return \Illuminate\Http\JsonResponse
     */
    public function getQuickSuggestions(Request $request, $outfit_id)
    {
        try {
            $outfit = auth()->user()->outfits()->findOrFail($outfit_id);
            
            if (!$outfit->insights) {
                return response()->json([
                    'success' => false,
                    'message' => 'This outfit hasn\'t been analyzed yet.',
                    'suggestions' => []
                ], 400);
            }
            
            $outfitData = [
                'insights' => $outfit->insights,
                'suggestions' => $outfit->suggestions,
                'tags' => $outfit->tags()->pluck('name')->toArray(),
                'occasion' => $outfit->occasion,
                'is_favorite' => $outfit->is_favorite
            ];

            return response()->json([
                'success' => true,
                'suggestions' => $this->chatService->generateQuickSuggestions($outfitData),
                'conversation_starter' => $this->chatService->generateConversationStarter($outfitData)
            ]);

        } catch (\Exception $e) {
            Log::error('Quick suggestions error', [
                'error' => $e->getMessage(),
                'user_id' => auth()->id(),
                'outfit_id' => $outfit_id
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'An error occurred while loading suggestions'
            ], 500);
        }
    }

    /**
     * Get chat conversation starter
     *
     * @param Request $request
     * @param string $outfit_id
     * @return \Illuminate\Http\JsonResponse
     */
    public function getConversationStarter(Request $request, $outfit_id)
    {
        try {
            $outfit = auth()->user()->outfits()->findOrFail($outfit_id);
            
            if (!$outfit->insights) {
                return response()->json([
                    'success' => true,
                    'message' => 'Hi! Please analyze this outfit first, then I\'ll be able to discuss it with you in detail.'
                ]);
            }

            $outfitData = [
                'insights' => $outfit->insights,
                'suggestions' => $outfit->suggestions,
                'occasion' => $outfit->occasion,
                'is_favorite' => $outfit->is_favorite
            ];

            return response()->json([
                'success' => true,
                'message' => $this->chatService->generateConversationStarter($outfitData)
            ]);

        } catch (\Exception $e) {
            Log::error('Conversation starter error', [
                'error' => $e->getMessage(),
                'user_id' => auth()->id(),
                'outfit_id' => $outfit_id
            ]);
            
            return response()->json([
                'success' => true,
                'message' => 'Hi! I\'m here to help you discuss your outfit analysis. What would you like to know?'
            ]);
        }
    }
}

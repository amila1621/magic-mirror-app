/**
 * Test file to verify outfit data transformation works correctly
 * Run this to see how the transformer handles different data formats
 */

import { transformOutfitData } from '../src/utils/outfitDataTransformer.js';

// Test data from InsightsScreen (simplified format)
const insightsScreenData = {
  "colors": {
    "harmony_assessment": "Cohesive sportswear color scheme with complementary contrast from red gloves",
    "harmony_rating": 0.8,
    "palette": "Cool-toned with warm red accents",
    "primary": "blue",
    "secondary": ["gray", "navy", "red"]
  },
  "id": 74,
  "image_url": "https://mirror.dubaigulfwork.com/storage/outfits/683c5bb6d50b6.jpg",
  "occasion": "casual",
  "style": "activewear/sporty casual",
  "suggestions": [
    "The outfit has an appropriate fit for the activity, but consider adjusting pant length if they bunch at the ankles for a cleaner silhouette",
    "The color scheme works well for active wear, but could be enhanced with consistent accent colors - consider matching future footwear to the red gloves",
    "A sporty watch or fitness tracker would complement this active look while adding functionality",
    "For a more cohesive look, try swapping the gray joggers for navy ones to create a more streamlined color scheme with the jacket and beanie"
  ]
};

// Test data from OutfitDetailsScreen (full format)
const outfitDetailsData = {
  "created_at": "2025-06-01T13:55:13.000000Z",
  "id": 74,
  "image_path": "https://mirror.dubaigulfwork.com/storage/outfits/683c5bb6d50b6.jpg",
  "insights": {
    "colors": {
      "harmony_assessment": "Cohesive sportswear color scheme with complementary contrast from red gloves",
      "harmony_rating": 0.8,
      "palette": "Cool-toned with warm red accents",
      "primary": "blue",
      "secondary": ["gray", "navy", "red"]
    },
    "fit": {
      "details": ["Appropriate length for athletic pants", "Jacket fits well across shoulders"],
      "overall_assessment": "Good functional fit for outdoor activity"
    },
    "style": {
      "category": "activewear/sporty casual",
      "elements": ["athletic jacket", "joggers", "beanie"],
      "formality": "casual",
      "occasion": "outdoor recreation, everyday activities"
    },
    "trends": [
      {
        "name": "athleisure",
        "match": 0.85,
        "seasonality": "year-round"
      },
      {
        "name": "sporty casual",
        "match": 0.90,
        "seasonality": "all seasons"
      }
    ]
  },
  "is_favorite": true,
  "occasion": "casual",
  "suggestions": [
    {
      "text": "The outfit has an appropriate fit for the activity, but consider adjusting pant length if they bunch at the ankles for a cleaner silhouette",
      "type": "fit_improvement"
    },
    {
      "text": "The color scheme works well for active wear, but could be enhanced with consistent accent colors - consider matching future footwear to the red gloves",
      "type": "color_improvement"
    },
    {
      "text": "A sporty watch or fitness tracker would complement this active look while adding functionality",
      "type": "accessory_recommendation"
    },
    {
      "text": "For a more cohesive look, try swapping the gray joggers for navy ones to create a more streamlined color scheme with the jacket and beanie",
      "type": "alternative_styling"
    }
  ],
  "tags": [
    {
      "created_at": "2025-04-27T11:39:52.000000Z",
      "id": 3,
      "name": "gray",
      "type": "auto-generated"
    },
    {
      "created_at": "2025-05-04T03:15:58.000000Z",
      "id": 20,
      "name": "blue",
      "type": "auto-generated"
    }
  ]
};

console.log('=== TESTING OUTFIT DATA TRANSFORMER ===\n');

console.log('1. Testing InsightsScreen data transformation:');
const transformedInsights = transformOutfitData(insightsScreenData, { source: 'insights' });
console.log('Original:', JSON.stringify(insightsScreenData, null, 2));
console.log('Transformed:', JSON.stringify(transformedInsights, null, 2));
console.log('\n');

console.log('2. Testing OutfitDetailsScreen data transformation:');
const transformedDetails = transformOutfitData(outfitDetailsData, { source: 'details' });
console.log('Original:', JSON.stringify(outfitDetailsData, null, 2));
console.log('Transformed:', JSON.stringify(transformedDetails, null, 2));
console.log('\n');

console.log('3. Comparing results:');
console.log('Both should have the same structure now...');
console.log('Insights colors:', transformedInsights?.colors);
console.log('Details colors:', transformedDetails?.colors);
console.log('Match:', JSON.stringify(transformedInsights?.colors) === JSON.stringify(transformedDetails?.colors));

console.log('\nInsights suggestions count:', transformedInsights?.suggestions?.length);
console.log('Details suggestions count:', transformedDetails?.suggestions?.length);

console.log('\n=== TEST COMPLETE ===');

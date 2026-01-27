#!/usr/bin/env python3
"""
Script to fix route ordering in wardrobe.py
Moves /{item_id} routes to the end of the file
"""

import re

# Read the file
with open('app/api/routes/wardrobe.py', 'r') as f:
    content = f.read()

# Split into lines for analysis
lines = content.split('\n')

# Find the routes to move (/{item_id} GET, PUT, DELETE)
# These should be between lines ~127-228

# Find the line indices
get_item_start = None
delete_item_end = None

for i, line in enumerate(lines):
    if '@router.get(' in line and i > 100:  # After search route
        # Check if next few lines contain /{item_id}
        context = '\n'.join(lines[i:i+5])
        if '/{item_id}' in context and 'Get specific wardrobe item' in context:
            get_item_start = i
    
    if '@router.delete(' in line:
        context = '\n'.join(lines[i:i+20])
        if '/{item_id}' in context and 'delete_wardrobe_item' in context:
            # Find the end of this function
            for j in range(i, min(i+50, len(lines))):
                if lines[j].strip() == 'return {"message": "Wardrobe item deleted successfully"}':
                    delete_item_end = j + 1
                    break

if get_item_start is None or delete_item_end is None:
    print(f"Could not find routes to move: start={get_item_start}, end={delete_item_end}")
    exit(1)

print(f"Found item_id routes from line {get_item_start} to {delete_item_end}")

# Extract the routes to move
routes_to_move = lines[get_item_start:delete_item_end]

# Remove them from original location
new_lines = lines[:get_item_start] + lines[delete_item_end:]

# Find the end of file (before any trailing newlines)
end_pos = len(new_lines)
while end_pos > 0 and new_lines[end_pos-1].strip() == '':
    end_pos -= 1

# Insert the routes at the end
result_lines = new_lines[:end_pos] + [''] + routes_to_move + new_lines[end_pos:]

# Write back
with open('app/api/routes/wardrobe.py', 'w') as f:
    f.write('\n'.join(result_lines))

print("✅ Successfully reordered routes!")
print(f"✅ Moved {len(routes_to_move)} lines")
print("✅ Item ID routes are now at the end of the file")

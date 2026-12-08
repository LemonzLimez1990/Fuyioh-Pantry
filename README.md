FUYIOH PANTRY | HELL'S KITCHEN INVENTORY INFERNO

WHAT'S INCLUDED
- index.html: website structure
- style.css: external stylesheet
- script.js: page behavior and JavaScript array logic
- data/ingredients.csv: 1,250 distinct ingredient records

HOW TO RUN
1. Extract this folder.
2. Open the folder in Visual Studio Code.
3. Run index.html with the Live Server extension.
4. The browser loads data/ingredients.csv into a JavaScript array.

NOTES
- Dashboard scene cards follow the nine scenes and their programming concepts.
- Inventory supports name/ID search, category filtering, and pagination.
- No Add Ingredient feature is included in this version.
- Requests and History are placeholders for later scenes.
- Sidebar can be collapsed using the menu button.
- Sidebar navigation uses text only, without menu icons.
- The display font is set to Lovello and the body font to Sanchez.
- Place the actual Lovello font file at assets/fonts/Lovello_Red_Normal.ttf.
  Until that font file is supplied, the browser uses the Georgia fallback.
- Inventory is loaded from CSV when served through Live Server. Browser localStorage
  keeps a copy of the loaded records for this prototype.

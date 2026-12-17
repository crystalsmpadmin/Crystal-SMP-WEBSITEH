# Template packs and themes

A **template** is the wording of the home page (headline, tagline, three steps, buttons) plus a site name and a starting theme. A **pack** is one JSON file that carries a template and, optionally, a theme. Use **Admin > Templates** to make, download, import and switch templates.

## Pack format (version 1)

```json
{
  "format": "novavault-template",
  "version": 1,
  "template": {
    "label": "Pixel Pals", "about": "For friends", "siteName": "Pixel Pals", "eyebrow": "Pixel Pals",
    "words": ["Play.", "Earn.", "Spend."],
    "tagline": "Earn 1 token every {every}.",
    "coin": "P", "primary": "Join", "secondary": "Shop",
    "steps": [["Play", "..."], ["Earn", "..."], ["Spend", "..."]]
  },
  "theme": {
    "name": "Pixel",
    "colors": { "bg": "#101820", "card": "#1b2733", "line": "#33475b", "text": "#f2f7fb", "muted": "#8fa3b5", "accent": "#ffcc00" },
    "fx": "stars", "fx1": "#ffcc00", "fx2": "#ffffff"
  }
}
```

- `theme` is optional. `fx` is one of: none, gradient, shift, stars, snow, petals, rain, grid, glow. `{every}` in the wording becomes the real earning time.
- Limits: label 40, about 120, site name 40, eyebrow 40, headline words 16, tagline 300, coin 3, buttons 30, step title 30, step text 220 characters; no line breaks or control characters. The whole file may be at most 30,000 characters.
- Packs are **data only**: unknown keys are ignored, and there is no place for CSS text, scripts, links or pictures.

## What installing does

- The theme (if any) becomes one of the site's own themes (`c-<name>`). The template is stored as `t-<name>`.
- Nothing existing is replaced: if the id is taken by something different, the new one gets `-2`, `-3`, and so on. The same pack installed again updates its own entry.
- Theme text must be readable on the page background (contrast of at least 3), or the pack is refused and nothing is changed.
- Exporting a built-in animated theme gives its colours only; themes made in Admin > Themes keep their animation.

## Visitor colour codes

Theme menu > My own colours shows a code like `ts1-0b1020-131a33-2c3a6b-eef1ff-9aa5cc-a78bfa` (bg, card, line, text, muted, accent). Pasting a friend's code sets your own colours; unreadable text is fixed automatically. Codes are colours only and stay in the visitor's own browser.

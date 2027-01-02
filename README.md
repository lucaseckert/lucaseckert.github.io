# lucaseckert.ca

Source for my website, built with [Quarto](https://quarto.org).

Each page has its own folder holding its text, photos, styles and scripts.

| Where | What |
|---|---|
| `index.qmd` | Homepage text (has to stay at the top level) |
| `404.qmd` | Page shown when an address doesn't exist (has to stay at the top level) |
| `home/` | Homepage photos and styles, the animated lake in `scripts.html`, plus the research preview cards (not shown for now) |
| `research/` | Research page: text in `index.qmd`, project photos in `photos/`, collaborator portraits in `collaborators/` |
| `highlights/` | Highlights page: text in `index.qmd`, figures in `images/` |
| `publications/` | Publications page: the papers and their tags are listed in `publications.yml`, filters are in `scripts.html`. `pdf.qmd` is the page that shows a paper's PDF from Google Drive |
| `interests/` | Interests page: text in `index.qmd`, pictures in `photos/` |
| `photos/` | Photos page: captions and order are in `photos.yml`, with a folder of photos for each category |
| `fieldwork-map/` | Stickleback Introductions map (not in the menu): lakes, introductions and timeline are spreadsheets in `data/`, the fish video shown for Hope Lake is in `header/` |
| `pond/` | Hidden stickleback game, opened by clicking the red-throated male that swims across the homepage lake (and the error page) about once a minute: page in `index.html`, controls and camera in `game.js`, fish in `fish.js`, plants and rocks in `scenery.js`, minnow trap in `trap.js`, light and water in `water.js`. Drawn with the three.js library |
| `shared/` | Used on every page: logo, footer icons, main styles and scripts |
| `CNAME` | The site's address, lucaseckert.ca, for GitHub Pages (has to stay at the top level) |
| `_quarto.yml` | Site settings: menu, footer |

`fieldwork-map/maplibre/` is the [MapLibre](https://maplibre.org) map library and shouldn't need editing. Files starting with `_` aren't turned into pages.

## Common jobs

- **Preview:** run `quarto preview` in this folder.
- **Add a publication:** copy an entry in `publications/publications.yml` and fill it in.
- **Add a photo:** put it in its category folder in `photos/` and copy an entry in `photos/photos.yml`.
- **Add a lake or fish photo to the map:** put a small web version (about 1000 pixels wide) in `fieldwork-map/photos/` and write its path, such as `photos/lakes/tern-lake.jpg`, in the `photo` or `fish_photo` column of `fieldwork-map/data/lakes.csv`. Use `photo_caption` to add a caption.
- **Change colours or fonts:** edit the top of `shared/styles.scss`.
- **Change the menu:** edit `_quarto.yml`.
- **Change a page's description in search results:** edit `description-meta` at the top of its `index.qmd`.
- **Add a page:** make a folder with an `index.qmd` in it, then add it to the menu in `_quarto.yml`. If it needs its own styles, add a `.scss` file and list it under `theme`.

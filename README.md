# lucaseckert.ca

Source for my website, built with [Quarto](https://quarto.org).

Each page has its own folder holding its text, photos, styles and scripts.

| Where | What |
|---|---|
| `index.qmd` | Homepage text (has to stay at the top level) |
| `home/` | Homepage photos, styles and script, plus the research preview cards (not shown for now) |
| `research/` | Research page: text in `index.qmd`, project photos in `photos/`, collaborator portraits in `collaborators/` |
| `highlights/` | Highlights page: text in `index.qmd`, figures in `images/` |
| `fieldwork-map/` | Evolution in Nature map (not in the menu): lakes, introductions and timeline are spreadsheets in `data/`, header video is in `header/` |
| `shared/` | Used on every page: logo, footer icons, main styles and scripts |
| `_quarto.yml` | Site settings: menu, announcement banner, footer |

`fieldwork-map/maplibre/` is the [MapLibre](https://maplibre.org) map library and shouldn't need editing. Files starting with `_` aren't turned into pages.

## Common jobs

- **Preview:** run `quarto preview` in this folder.
- **Change colours or fonts:** edit the top of `shared/styles.scss`.
- **Change the announcement banner or menu:** edit `_quarto.yml`.
- **Add a page:** make a folder with an `index.qmd` in it, then add it to the menu in `_quarto.yml`. If it needs its own styles, add a `.scss` file and list it under `theme`.

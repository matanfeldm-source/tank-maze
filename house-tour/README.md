# 3D Home Tour

A walkable, browser-based 3D model of the apartment, built with three.js from
the listing photos. It needs no build step and no external services; every file
it uses is in this folder.

**Rooms:** living room, dining area, kitchen, entrance, hallway with built-in
wardrobes, and the top of the staircase. The bedrooms off the hallway and the
lower floor were not photographed, so their doors are closed and the stairs are
blocked at the landing.

## Controls

| Desktop | Phone / tablet |
| --- | --- |
| Drag to look around | Drag to look around |
| Click the floor to walk there | Tap the floor to walk there |
| `W A S D` / arrow keys to walk, `Shift` to go faster | On-screen joystick to walk |
| `Q` `E` / `←` `→` to turn, scroll to step | |
| Room buttons, or click the floor plan to jump | Room buttons, or tap the floor plan |

## Run it locally

Browsers block ES modules on `file://`, so serve the folder:

```sh
cd house-tour
python3 -m http.server 8000
# open http://localhost:8000
```

## Put it on the real-estate website

Upload the whole `house-tour/` folder to any static host (the site's own
server, Netlify, Vercel, GitHub Pages, S3, …). Then either link to
`index.html` or embed it on the listing page:

```html
<iframe
  src="https://your-site.example/house-tour/"
  title="3D tour of the home"
  style="width:100%; aspect-ratio:16/10; border:0; border-radius:12px"
  allow="fullscreen"
  allowfullscreen
  loading="lazy"></iframe>
```

To open the tour in a particular room, add a hash, e.g. `…/house-tour/#kitchen`
(also `#living`, `#dining`, `#entry`, `#hall`, `#stairs`).

## Customise

- **Listing text, call-to-action button and disclaimer:** `config.js`.
- **Layout, furniture and finishes:** `world.js`. Units are metres; the main
  room spans x 0–11 (west→east) and z 0–10 (north→south).
- **Room buttons and starting views:** `VIEWPOINTS` at the bottom of `world.js`.

## Files

```
index.html        page shell and UI
style.css         UI styles (responsive, safe-area aware)
main.js           renderer, movement, collision, minimap, touch controls
world.js          the apartment geometry, materials and lights
config.js         listing text
textures/         the two paintings, cropped from the photos
vendor/           three.js r170 (MIT, see THREE-LICENSE)
```

## Caveats

This is a hand-built approximation, not a photogrammetry scan: proportions
are estimated from the photos and small personal items were simplified or
left out. The on-screen disclaimer says so; keep it unless the layout has
been checked against real measurements.

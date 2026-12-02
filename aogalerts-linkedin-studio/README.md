# AOG Alerts LinkedIn Publishing Studio

A browser-only page that builds branded AOG Alerts corporate LinkedIn images. It is for announcements, statistics, insights, aviation stories, explainers, video thumbnails, and quotes. It is not for alert posts.

## Open Locally

From this folder, start a static server and open the page:

```sh
python3 -m http.server 8080
```

Then visit http://localhost:8080/. A local server is required so the canvas can export PNG files. Opening the HTML file directly will load the page, but the browser will block the download.

## How To Use

1. Pick a format. Each one loads its sample copy and layout.
2. Pick a size: 1200x628, 1080x1080, or 1080x1350.
3. Edit the series label, headline, and the fields for that format. Wrap one phrase in `*asterisks*` to paint it red.
4. Move the size sliders, the Layout spacing sliders, background, photo crop, and fade only where the format allows them.
5. Download PNG, or Download JPEG. The JPEG quality slider runs from 0.50 to 0.95 and starts at 0.85. The line under the buttons shows the PNG and JPEG file sizes. Filenames share one base, such as `aogalerts_announcement_1200x628_20261124.png` and `.jpg`.
6. Save a named design in this browser, or export and import a JSON file. The caption box is for the LinkedIn post text. It has a 3,000 character counter and a copy button. Nothing is sent to a server.

Default photos need a photographer credit if you post them. See CREDITS.md. The statistic sample ships with an Example Data badge. Turn that off when the figure is real, and keep a source line. An empty source shows a warning.

## Logo To Label Spacing

The Layout section sets the distance, in pixels, from the bottom of the fixed logo to the top of the red series label. The logo does not move. The series label and the text under it (headline, supporting text, figure, cards) move together.

The control starts at the designed gap for the current format and size, so the sample layouts do not change until you move it. Each size stores its own pixel value. Download PNG uses the open size. Export all 3 sizes uses each size's own value, and a size you have not changed keeps its designed gap. One number scaled across sizes does not fit, because the designed gap is different on every format and size, and the aviation story and the tall announcement layouts are not a scale of the landscape gap.

The gap stays clear of the logo and will not push text past the signature or the red rail. Long lines still shrink, and the shrink warning still appears. Saved designs and the JSON file store the three sizes. A JSON file from before this control loads with the designed gaps. Restore sample copy clears the spacing too.

## Object Spacing

The Layout section also sets the vertical space between the objects stacked under the logo. The logo stays put. Changing a gap moves the objects below it. Each format shows only its own gaps:

- Announcement: Label To Headline, Headline To Supporting, Supporting To CTA Line.
- Statistic: Label To Figure, Figure To Statement (square and portrait), Statement To Context, Context To Source.
- Insight, Aviation Story, Video, and Image: Label To Headline, Headline To Supporting.
- Educational: Label To Headline, Headline To Steps, Step Spacing (square and portrait), Step Line Spacing.

## Video

Format 06 Video builds a branded card for a YouTube link. The copy stays in the left column. The thumbnail is a separate 16:9 image on the right, with the play button and the optional duration badge on that image. It is never stretched to fill the post. Watch, youtu.be, Shorts, and embed links are accepted. The page reads the 11-character video id and loads the thumbnail from this site at `GET /yt-thumb/{id}/maxresdefault.jpg`, then `hqdefault.jpg` if that file is missing or is YouTube's 120 pixel placeholder. Letterbox bars on the smaller thumbnail are cropped off. The browser never requests img.youtube.com, because that host would taint the canvas and block the PNG download. Upload a photo to replace the thumbnail. The fade, zoom, and position controls still apply inside the 16:9 frame.

A valid link is added to the caption on its own line. If that link is already in the caption, it is not added again. The character counter includes it. Show duration adds a small text badge, such as 1:58, when you turn it on.

## Image

Format 07 Image puts an uploaded picture in a card on the right, in the same rounded frame as the video thumbnail, without a play button or a duration badge. The card uses the picture's own shape. Image size is a slider for each canvas size, from 180 px up to the room that is left. That room stops at the signature and the red rail, and it leaves at least 300 px for the text. Zoom and position crop inside the card. The file stays in this browser. Older saved designs load with the designed card width.

## YouTube thumbnail

Format 08 YouTube locks the canvas at 3840 × 2160, the size YouTube recommends for a custom video thumbnail. The LinkedIn sizes come back when you pick another format. The headline is large enough to read at a small preview. An optional photo can sit behind it. The logo stays in the top left, and the signature stays in the bottom left, clear of the corner where YouTube draws the duration badge.

YouTube Help currently allows a 50 MB thumbnail from a phone or a computer ([Add custom thumbnails](https://support.google.com/youtube/answer/72431)). Download JPEG uses the same quality slider as the other formats. If that file is over 50 MB, the quality steps down until it fits. Download PNG keeps the full image. The line under the buttons shows both file sizes.

`worker.js` serves the thumbnail route for local Wrangler. The live asset proxy has to allow the same route before its static allowlist. If the route is missing, the studio keeps the card and tells you to upload a photo. Opening this folder with `python3 -m http.server` does not proxy YouTube, so use Wrangler when you want the thumbnail loaded locally.

Each slider starts at the designed gap for the open format and size, so the sample layouts do not change until you move it. Each size stores its own pixel value. A size left at the designed gap stays there, including when you export all 3 sizes. The gap will not let objects overlap or pass the signature or the red rail. Long lines still shrink, and the shrink warning still appears.

Saved designs and the JSON file store these gaps beside the logo spacing. A JSON file from before these controls loads with the designed gaps. Reset Spacing clears every gap on every size. Restore sample copy clears them too.

## Quote

Format 09 Quote is a solid navy field, the same navy as the other dark formats. The only brand mark is the logo, in the same place and at the same size as the other formats. There is no photo background, gradient, pattern, or accent bar.

The quote wraps inside each paragraph. Enter starts a new line, and Enter twice leaves a blank line. More than two blank lines in a row are drawn as two. Only the space at the very start and end of the quote is removed. Quote Size stops at the largest size that still fits the safe margins, counting those lines. An optional attribution line sits under the quote in a lighter tint. Leave it blank and it is not drawn. Quotation marks in the brand red are on by default. The opening mark hangs in the left margin on the first line, so every line of the quote starts at the same place. If that mark would cross the canvas edge, the first line is indented instead. The closing mark sits just after the last word, or on the next line at the left if it does not fit. Logo To Quote and Quote To Attribution use the same spacing sliders as the other formats.

Headshot is optional. Upload a photo and it is cropped to a circle with a thin white ring, on the left of the attribution. Headshot Size runs from 80 to 220 px on the 1200x628 canvas, and scales up with the logo on the square and portrait canvases. Until a photo is uploaded, the circle is not drawn and the layout matches the quote without it. The file stays in this browser. Download PNG and Download JPEG both include it.

## Change Brand Tokens

Open `studio.js`. The commented SETTINGS block at the top holds the palette, type sizes, margins, logo rules, and sample copy. Change it there and reload. `worker.js`, `tests/verify.mjs`, and `scripts/make-logo-variants.py` each have their own SETTINGS block for the values they own.

Fonts are `fonts/Inter-Medium.woff2` and `fonts/Inter-ExtraBold.woff2`. Logos are in `logos/`.

## Deploy Later

This folder includes a Worker that serves the static files. It has no account id and no token. From this folder, with a Cloudflare API token in the environment:

```sh
npx wrangler deploy
```

Do not deploy until you mean to. The Worker name is `aogalerts-linkedin-studio`.

## Run The Checks

```sh
npm install
npm run check
```

The check opens the studio in headless Chrome, renders every format at all three sizes, and writes `samples/`.

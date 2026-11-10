# Violet Mini Running Sprite — Web-ready Assets

Transparent-background mini 2D running character with flying letters.

| File | Dimensions | Frames | Alpha | Duration |
| --- | --- | --- | --- | --- |
| `violet_mini_run_alpha.webp` | 108 x 156 px | 8 | Yes | 100 ms/frame; looping |
| `violet_mini_run_alpha.png` (APNG) | 108 x 156 px | 8 | Yes | 100 ms/frame; looping |
| `violet_mini_run_spritesheet_864x156.png` | 864 x 156 px | 8 horizontal cells | Yes | Static; animate via CSS/JS |
| `frames/violet_run_frame_00.png` ... `_07.png` | 108 x 156 px | 1 each | Yes | Individual RGBA frames |

**Transparent background**: All PNGs use RGBA. Both animated formats preserve alpha.

To preview all 3 variants, open `demo.html` in your browser.
The sprite sheet uses 8 cells, each exactly 108 x 156 px.

CSS:
```css
.violet-run {
  width: 108px;
  height: 156px;
  background: url("./violet_mini_run_spritesheet_864x156.png") 0 0 no-repeat;
  animation: violet-run .8s steps(8) infinite;
}
@keyframes violet-run {
  to { background-position-x: -864px; }
}
@media (prefers-reduced-motion: reduce) {
  .violet-run { animation: none; }
}
```

Animated formats can be used directly:
```html
<img src="./violet_mini_run_alpha.webp" width="108" height="156" alt="running character">
```

Note: APNG is an animated PNG file with a `.png` extension. Configure the
server's Content-Type as `image/png` or `image/apng` as supported.

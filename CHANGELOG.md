# Changelog

Notable changes to Meshsmith. Versions follow the app's `package.json`.

## [1.0.0]

- First release: a photo becomes a mesh gradient, entirely on the device.
- Colour points placed by drag or arrow keys, one per colour, add and remove
  under the photo.
- Gradient styles: Sharp Bezier (default), Soft Bezier, Mesh Static, Mesh Grid,
  Simple.
- Warp shapes: Simplex, Circular, Value, Worley, FBM, Voronoi, Domain Warping,
  Waves, Smooth, Oval, Rows (default), Columns, Flat, Gravity.
- Palette editor for 1 to 10 colours, hex per row, drag or Alt+Arrow to reorder,
  four presets, one picked at random on load.
- Export dialog with width and height up to 10000 and a 1x to 4x scale, saved as
  `image-mesh-gradient.png`.
- Light, dark and system themes; phone layout with 376x812 defaults at 768px and
  under.
- A server-side six-digit gate in front of the static files.

# Widget fonts — 27 October 2026

Widget font choices are available under Layout Editor → Title & text → Fonts. Layout-wide choices are under the toolbar's Widget appearance → Fonts. Title, primary value and supporting text have independent families and weights; resetting an override restores inheritance. Existing layouts do not acquire new font styles automatically.

## Included choices

- Inter, including Black (900), exposed as High Visibility.
- Barlow Condensed, Regular (400), Bold (700) and Black (900).
- Roboto Mono, variable weights 100–700.
- Original/theme lettering and installed font families.

Normal and italic binaries are bundled for all three families. The unmodified font files and OFL licenses are in `renderer/fonts/`. `sources.json` records download sources and SHA-256 hashes. No runtime connection to a font service is needed. The existing `renderer/**` packaging rule includes these assets.

High Visibility fonts selects Inter Black for titles and primary values, with Inter Bold supporting text. This shortcut changes fonts only: manual/automatic sizing, minimum size, spacing and contrast remain independent controls. Explicit font weights override the old Bold switch; the editor disables that switch and explains where to change the weight.

## Rendering and persistence

`WidgetFonts` sanitizes stored references and resolves `layout.widgetFonts` with `widget.fonts`. The same roles reach ordinary widgets and Builder content. Title-only changes do not override value lettering. Artwork keeps its existing design. Primary numbers use tabular digits where supported.

Font loading triggers another fitting pass after fonts and layout settle. The live canvas defers resize fitting until the next animation frame to avoid ResizeObserver delivery loops. This is presentation work only; timing, sensors, race calculations and scoring are unchanged.

Local Font Access enumerates installed families only after the user requests it. Permission failures, unsupported browsers and non-responsive enumeration leave bundled choices available. Only the family name and requested weight are saved, not local font files. Missing local fonts use bundled Inter while retaining the original selection; the settings display availability on the current device. Native font matching chooses the nearest installed weight. Layout transfers and live-view snapshots already carry these plain settings.

## Verification

`tests/widgetfonts.test.ts` covers sanitization, inheritance, available weights, reset, persistence, appearance-copy isolation, safe HTML and the font-file hashes and licenses.

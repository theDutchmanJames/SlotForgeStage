SlotForge Stage application icon

Design: the flat red rounded tile of the SlotForge apps (#e5484d) with the two lanes of a
drag tree in white: two columns, each with its staging bulbs (two pairs), two amber rings
and the lit green bulb. The transparent outer margin and rounded corners match the
SlotForge family; the drawing is optically centred with even margins.

icon.svg is the editable vector master (256 x 256 viewBox).
icon-small.svg is the simplified drawing for 16 and 24 pixels (heavier columns, one amber
and the green bulb per lane: the staging bulbs and the rings would run together that small).
icon.png is the transparent 1024 x 1024 export of icon.svg.
icon.ico contains PNG images at 16, 24 (both from icon-small.svg), 32, 48, 64, 128 and 256 pixels.

Windows packaging uses icon.ico for the installer, portable app and shortcuts.
icons/ has a PNG per size, 16 to 512 pixels: Linux packaging uses it for the AppImage,
.deb and menu entry (its icon theme has no 1024 pixel size).
macOS packaging converts icon.png for the application and disk image.
The PNG is also included in the packaged application and assigned to the main
and Live Race windows, so source builds use the same design.

When changing the design, edit icon.svg (and icon-small.svg) and run: npx electron tools/build-icon.cts
It writes icon.png, icon.ico and icons/ with transparent corners. Copy icon.png to
renderer/assets/brand/stage-icon.png (the logo inside the app) and run
npx electron tools/build-startup-splash.cts for the installer's startup picture.
Inspect the small sizes before committing.

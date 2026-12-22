# Pretext 1.0.0 (vendored)

`@chenglou/pretext` 1.0.0 (MIT, https://github.com/chenglou/pretext): the `dist/` ES modules from the
npm tarball (sha256 `f1d9ac427846d40d3500854f4ff935272abe657d898e70ec75077065633c060a`).

Two places use it, always with the same open fonts a portable DesignCraft build embeds:

- `../../pretext-fit.js` measures headlines for the classic planner's live headline bands.
- `../../compiler/live-layout.js` sets whole pages (body copy, columns, continuations) for the Live pages view.

Pretext results are a preview. The DesignCraft engine still verifies every layout before export.

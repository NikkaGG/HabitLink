---
name: habitlink-reference-fidelity
description: Check any Tandem Mini App UI change against the HabitLink mobile screenshots and record visual and behavioral evidence.
---
1. Match the state in REFERENCE.md. Record crop, scale, safe areas, locale, fixtures and theme. Flag missing evidence UNVERIFIED.
2. Measure spacing, bounds, colors, icons, typography and radii. Update DESIGN.md and CSS tokens from observations.
3. Use image-to-code and frontend-design for functional components. Use ui-ux-pro-max to check WebView ergonomics.
4. Capture with Playwright after fonts and transitions settle on the same fixture and viewport.
5. Use design-qa on side-by-side images, overlays and pixel diffs in artifacts/visual. Check keyframes if video exists.
6. Correct issues and repeat until the 95% target on high-quality sources or a documented limitation. Never claim an exact match without evidence.
7. Test actions and mobile widths. Update the matrix, design-qa.md and PROGRESS.md.

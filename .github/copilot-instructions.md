# Repository instructions

- Use TypeScript and keep the architecture in `DESIGN.md` as the source of truth.
- Keep `src/core/` pure: no Phaser, React, DOM, browser APIs, or browser-only imports.
- Resolve core rules with pure `(state, action, rng) -> { state, events }` functions.
- Never let animation timing affect core rules.
- Use Zod for authored data validation.
- Use Vitest for core and data tests.
- Use placeholder art until the M5 art pass.
- Preserve the 8-way direction model and the E-direction mirroring convention.

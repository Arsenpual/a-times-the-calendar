---
name: match-existing-ui-pattern
description: >-
  Use this skill whenever styling, theming, extending, or adapting a UI component
  or mockup to match an existing component in the codebase (such as applying an
  existing card's theme, layout, or visual hierarchy to a new, hybrid, or expanded
  variant). Enforces full source-code forensic analysis before writing CSS/JSX.
---

# Match Existing UI Pattern

When asked to make a new or adapted UI component look like an existing component in the codebase, do **not** improvise colors, borders, or button weights from a quick glance. Perform a full source-code analysis of the reference component first and replicate its exact token roles and structural patterns.

## Step-by-Step Procedure

1. **Read the Complete Reference Source Code**
   - Read the entire JSX component and its full CSS file (not just the top 30 lines).
   - Search sibling stylesheets (e.g., `*-material.css`, `*-foundation.css`, `*-list-cards.css`, `index.css`) for any selectors, cascade overrides, or `html[data-theme="dark"]` blocks that affect the reference component.

2. **Audit Every Visual Role Before Writing Code**
   Extract and write down (in your reasoning) the exact mapping from the reference CSS:
   - **Outer container**: `background`, `border` (e.g., `0` vs `1px`), `border-radius`, `height`, `box-shadow`, and `:hover` shadow/transform.
   - **Surface hierarchy**: What is the base card background vs elevated inner surface (`--*-surface-2`, `#ffffff`) vs soft inset box (`--*-box-bg`)?
   - **Typography colors & sizes**: Exact primary text color, secondary text color, muted/done text color, font sizes, and weights (e.g., colored purple ink on white/pastel surface, not arbitrary gray).
   - **Button & badge weight split**: Separate **soft tint controls** (boxes, chips, idle/secondary buttons) from **strong accent controls** (active status pills, primary CTA, active switches, type icon badges). Never flood large areas with heavy accent fills if the reference uses them sparingly.
   - **Micro-patterns & dimensions**: Exact widths/heights/paddings (e.g., ticket stub width & dashed border, notch size/color, hollow vs filled progress dots, plain borderless `⋮` menu icon vs boxed icon buttons).
   - **State variants**: `.active`, `.is-paused` (opacity), `.is-completed` / `[data-phase="completed"]` token overrides, and dark-mode behavior.

3. **Reuse the Reference Token System Directly**
   - Adopt the reference component's exact CSS custom property names and values (e.g., `--ro-*` from `reminder-once-card.css`, `--rr-*` from `reminder-routine-card.css`) so the new variant transitions seamlessly when switching or expanding from the original component.
   - Map every element in the new component to one of the audited roles rather than inventing new hex values or extra borders.

4. **Verify Consistency & Build**
   - Double-check that shared measurements (card height, border-radius, stub width, menu button style, typography scale, and color proportions) match the reference component.
   - Run the frontend build (`npm --prefix frontend run build`) and relevant tests to confirm there are no regressions or boundary violations.

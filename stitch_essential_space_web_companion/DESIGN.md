---
name: Essential Monochrome
colors:
  surface: '#131313'
  surface-dim: '#131313'
  surface-bright: '#393939'
  surface-container-lowest: '#0e0e0e'
  surface-container-low: '#1b1b1b'
  surface-container: '#1f1f1f'
  surface-container-high: '#2a2a2a'
  surface-container-highest: '#353535'
  on-surface: '#e2e2e2'
  on-surface-variant: '#c4c7c8'
  inverse-surface: '#e2e2e2'
  inverse-on-surface: '#303030'
  outline: '#8e9192'
  outline-variant: '#444748'
  surface-tint: '#c6c6c7'
  primary: '#ffffff'
  on-primary: '#2f3131'
  primary-container: '#e2e2e2'
  on-primary-container: '#636565'
  inverse-primary: '#5d5f5f'
  secondary: '#c6c6cb'
  on-secondary: '#2f3034'
  secondary-container: '#46464b'
  on-secondary-container: '#b5b4ba'
  tertiary: '#ffffff'
  on-tertiary: '#303032'
  tertiary-container: '#e4e2e4'
  on-tertiary-container: '#656466'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#e2e2e2'
  primary-fixed-dim: '#c6c6c7'
  on-primary-fixed: '#1a1c1c'
  on-primary-fixed-variant: '#454747'
  secondary-fixed: '#e3e2e7'
  secondary-fixed-dim: '#c6c6cb'
  on-secondary-fixed: '#1a1b1f'
  on-secondary-fixed-variant: '#46464b'
  tertiary-fixed: '#e4e2e4'
  tertiary-fixed-dim: '#c8c6c8'
  on-tertiary-fixed: '#1b1b1d'
  on-tertiary-fixed-variant: '#474649'
  background: '#131313'
  on-background: '#e2e2e2'
  surface-variant: '#353535'
  accent-red: '#E5252A'
  surface-card: '#1C1C1E'
  surface-subtle: '#2C2C2E'
  text-primary: '#F4F4F4'
  text-secondary: '#8E8E93'
  text-tertiary: '#636366'
typography:
  headline-xl:
    fontFamily: Space Grotesk
    fontSize: 48px
    fontWeight: '300'
    lineHeight: 56px
    letterSpacing: -0.03em
  headline-xl-mobile:
    fontFamily: Space Grotesk
    fontSize: 32px
    fontWeight: '300'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Space Grotesk
    fontSize: 36px
    fontWeight: '300'
    lineHeight: 44px
    letterSpacing: -0.02em
  display-serif:
    fontFamily: Newsreader
    fontSize: 26px
    fontWeight: '400'
    lineHeight: 34px
    letterSpacing: -0.01em
  section-label:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.15em
  body-lg:
    fontFamily: Inter
    fontSize: 17px
    fontWeight: '400'
    lineHeight: 24px
  body-md:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 22px
  body-sm:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
  meta-mono:
    fontFamily: Space Mono
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
    letterSpacing: 0.02em
  badge-mono:
    fontFamily: Space Mono
    fontSize: 10px
    fontWeight: '700'
    lineHeight: 12px
  label-btn:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 18px
rounded:
  sm: 0.5rem
  DEFAULT: 1rem
  md: 1.5rem
  lg: 2rem
  xl: 3rem
  full: 9999px
spacing:
  gutter: 1.5rem
  margin: 3rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.25rem
---

## Brand & Style

This design system translates the distinctive industrial minimalism of Nothing OS into a focused, tranquil desktop web experience. Built around an uncompromising OLED-black canvas, it prioritizes clarity, spaciousness, and breathing room over visual ornamentation. It strips away conventional desktop artifacts—there are no elevation drops, no border outlines, no atmospheric blurs, and no synthetic gradients. Hierarchy is established purely through surface tonality, scale contrast, typographic weight, and intentional negative space.

The emotional tone is meditative, disciplined, and technologically refined. It serves users seeking cognitive calm amidst information overload, treating captured content, notes, and tasks as isolated artifacts suspended in pure black. The design balances raw utilitarian technology (dot-matrix glyphs, technical monospace metadata tags) with humanistic craft (subtle editorial serif display titles and soft pill geometry).

## Colors

The palette operates under strict chromatic discipline:
- **Base Canvas (`#000000`)**: Pure OLED black across the entire root viewport and modal backdrops.
- **Card & Component Surfaces (`#1C1C1E`)**: Dark charcoal tone used for interactive cards, structural grouping containers, and row items.
- **Elevated Interactive Tone (`#2C2C2E`)**: Reserved for nested interactive tags, inner chips, progress tracks, and hovered row highlights.
- **Text Primary (`#F4F4F4`)**: Soft off-white to eliminate high-contrast glare against the pure black background while maintaining AAA accessibility.
- **Text Secondary (`#8E8E93`) & Tertiary (`#636366`)**: Balanced mid-grays used for metadata, section titles, timestamps, and chevrons.
- **Accent Red (`#E5252A`)**: The single chromatic signal in the interface. Used strictly for critical time-sensitive information (due dates, task deadlines, and tiny status indicators). It must never be applied decoratively or as generic button fills.

## Typography

The typographic system relies on three distinct voices working in counterpoint:
1. **Geometric Humanist Sans (`Space Grotesk` & `Inter`)**: Used for page headlines, navigation items, row headers, and default body text. Page-level headlines employ an ultra-light weight (`300`) with critical focal words selectively emphasized using bold weight (`700`), e.g., "You have **1 event.**".
2. **Editorial Display Serif (`Newsreader`)**: Evoking the signature Nothing aesthetic, this typeface is reserved for note card titles, summary headlines, and the user profile name. It grounds technical captures with editorial warmth.
3. **Technical Monospace (`Space Mono`)**: Used for contextual metadata chips (dates, flight numbers, locations, camera capture ratios) and tiny numerical badges. Section labels (`section-label`) are rendered in pure uppercase sans with deliberate tracking (`0.15em`) accompanied by a subtle right chevron (`>`).

## Layout & Spacing

The desktop application adapts the mobile app's focused single-column cadence to a 1440px canvas. Layouts center within a structured maximum container width of 840px for single-stream pages (For You, Settings, Profile, Language Picker) or an asymmetrical 1280px split container for detail inspection views (Note Detail: screenshot preview on the left, stacked AI summary cards on the right).

Spacing is governed by an 8px modular baseline (`0.5rem` = 8px, `1rem` = 16px, `1.5rem` = 24px, `2.25rem` = 36px, `3rem` = 48px). Deep vertical margins (`margin: 3rem`) separate thematic blocks to ensure visual calm. Bottom padding across every scrollable view accommodates the persistent floating navigation dock with at least `120px` of clearance.

## Elevation & Depth

This design system completely eliminates box shadows, elevation blurs, outer borders, and simulated Z-axis skeuomorphism. Depth is achieved exclusively through flat surface juxtaposition against the infinite black floor:
- **Ground Floor (`#000000`)**: The default root environment.
- **Tier 1 Containers (`#1C1C1E`)**: Elevated cards, task list groupings, settings modules, and text inputs resting directly on `#000000`.
- **Tier 2 Inset Modules (`#2C2C2E`)**: Interactive metadata pills, action chips, and nested sub-elements embedded within Tier 1 containers.
- **Persistent Overlay Dock**: The floating bottom navigation bar floats directly above content, rendered in `#1C1C1E` without drop shadows, using crisp shape contours to distinguish itself from scrolling content.

## Shapes

The geometric system is composed of two primary radius classes:
1. **Large Spatial Modules (28px - 32px)**: Primary structural cards, capture previews, split-screen media views, and settings blocks.
2. **Pill Enclosures (9999px)**: Buttons, metadata badges, list row items, toggles, filter tags, and the central navigation dock.

Inner thumbnails and media embeds nested within cards adopt a proportional `16px - 20px` radius to maintain concentricity with the parent card's `30px` outer curvature.

## Components

### Floating Navigation Bar
- **Architecture**: A centered horizontal pill dock pinned `28px` above the bottom viewport edge.
- **Left Element**: Circular icon button (`48px x 48px`, background `#1C1C1E`) containing the user glyph / dot-matrix avatar.
- **Center Capsule**: Dark pill container (`#1C1C1E`, height `56px`, padding `4px`) housing segments. The active tab morphs into a lighter capsule (`#2C2C2E` or off-white) displaying a dot-pattern icon alongside label text; inactive tabs reveal minimal icon glyphs.
- **Right Element**: Circular search button (`48px x 48px`, background `#1C1C1E`) with a fine-line search glyph.

### Cards & Groupings
- **Event & Content Cards**: Large charcoal cards (`#1C1C1E`, border-radius `30px`, padding `24px`). Left content aligns headline and metadata tags; right section nests media thumbnails with `16px` radius.
- **Stacked Settings Blocks**: Continuous `#1C1C1E` cards segmenting rows via hairline dividers (`#2C2C2E`) without breaking outer perimeter radius.

### Buttons & Chips
- **Primary Pill Button**: Off-white fill (`#F4F4F4`), black text (`#000000`), font weight `500`, radius `9999px`, height `48px`.
- **Filter Chips**: Inactive chips styled with `#1C1C1E` surface, `#8E8E93` label, and superscript numeric count. Active chip shifts to solid `#F4F4F4` with `#000000` text.
- **Metadata Chips**: Small inline capsules (`#2C2C2E`, height `28px`, padding `0 12px`, radius `9999px`) utilizing `Space Mono` typography with leading icons for dates and locations.

### Form Inputs, Checkboxes & Toggles
- **Inputs**: Full pill contours (`#1C1C1E`, height `52px`, padding `0 24px`, radius `9999px`, placeholder text `#636366`).
- **Checkboxes**: Rounded squares (`20px x 20px`, border-radius `6px`, 1.5px stroke `#636366`, transparent fill). On check, fills with `#F4F4F4` sporting a black tick.
- **Radio Buttons**: Concentric circles (`22px x 22px`). Selected state features a filled white dot centered inside the circle.
- **Toggles**: Dark charcoal track (`#2C2C2E`, width `48px`, height `28px`, pill-shaped) paired with a solid circular white knob (`22px`).

### Due Dates & Accents
- **Task Row Deadlines**: Styled in `Space Mono`, size `11px`, colored strictly in `accent-red` (`#E5252A`), positioned directly beneath task title strings.
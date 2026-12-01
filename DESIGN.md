---
name: Bufunfa
description: Private personal-finance PWA for one owner on iPhone; a lavender ground, white cards and one deep violet that carries the shell.
colors:
  violet: "#5b47d6"
  violet-deep: "#3e2fa6"
  violet-mist: "#e9e5fd"
  lavender-ground: "#eeeff9"
  card-white: "#ffffff"
  well: "#f4f4fb"
  well-deep: "#e8e7f4"
  hairline: "#ebeaf4"
  frame: "#d8d6ea"
  ink: "#1c1a3a"
  ink-muted: "#625f80"
  ink-faint: "#6a6788"
  teal-text: "#0b8a68"
  teal: "#0f9e75"
  teal-mist: "#ddf5ec"
  coral-text: "#c93e25"
  coral: "#e5573a"
  coral-mist: "#fde9e4"
  amber-text: "#9a5b00"
  amber: "#f0a81c"
  amber-mist: "#fdf1d8"
  sky-text: "#2f6fd8"
  sky-mist: "#e2ecfd"
  mint-on-violet: "#9ff3d2"
  peach-on-violet: "#ffc4b6"
  gold-on-violet: "#ffd98a"
  cat-coral: "#e5573a"
  cat-green: "#0f9e75"
  cat-blue: "#3d82f0"
  cat-purple: "#8b5cf6"
  cat-rose: "#e8559a"
  cat-teal: "#14a3a0"
  cat-red: "#ef4f5f"
  cat-amber: "#f0a81c"
  cat-pink: "#f27cb8"
  cat-indigo: "#6366f1"
  cat-cyan: "#22a6e0"
  cat-ochre: "#c98a2b"
  cat-slate: "#64748b"
  cat-taupe: "#8b8197"
  bank-inter: "#ff8f3f"
  bank-nubank: "#b07de6"
  bank-mercadopago: "#4fc3f7"
  bank-other: "#a89a8a"
typography:
  display:
    fontFamily: "Manrope Variable, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "42px"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.035em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Manrope Variable, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(24px, 7.2vw, 30px)"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  figure-lg:
    fontFamily: "Manrope Variable, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 800
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  greeting:
    fontFamily: "Manrope Variable, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Manrope Variable, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Manrope Variable, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.4
  body-strong:
    fontFamily: "Manrope Variable, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.3
  figure:
    fontFamily: "Manrope Variable, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 800
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  label-lg:
    fontFamily: "Manrope Variable, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.3
  summary:
    fontFamily: "Manrope Variable, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 600
    lineHeight: 1.4
  caption:
    fontFamily: "Manrope Variable, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.3
  label:
    fontFamily: "Manrope Variable, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 700
    lineHeight: 1.15
rounded:
  mark: "2px"
  bar: "3px"
  split: "4px"
  tail: "6px"
  tile-sm: "8px"
  sm: "12px"
  tile: "13px"
  md: "14px"
  lg: "16px"
  nav-tile: "18px"
  card: "20px"
  logo: "22px"
  bar-top: "24px"
  hero: "26px"
  sheet: "28px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  row: "14px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.card-white}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.lg}"
    height: "50px"
  button-secondary:
    backgroundColor: "{colors.well}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    height: "50px"
  button-danger:
    backgroundColor: "{colors.coral-mist}"
    textColor: "{colors.coral-text}"
    rounded: "{rounded.lg}"
    height: "50px"
  button-small:
    rounded: "{rounded.sm}"
    height: "38px"
    padding: "0 14px"
  disclosure-button:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.violet}"
    rounded: "{rounded.lg}"
    height: "46px"
  round-button:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.violet}"
    rounded: "{rounded.full}"
    size: "42px"
  round-button-pressed:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.card-white}"
  tool:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.violet}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    size: "56px"
  tool-violet:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.card-white}"
  tool-teal:
    backgroundColor: "{colors.teal}"
    textColor: "{colors.card-white}"
  tool-coral:
    backgroundColor: "{colors.coral}"
    textColor: "{colors.card-white}"
  card:
    backgroundColor: "{colors.card-white}"
    rounded: "{rounded.card}"
    padding: "16px"
  balance-card:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.card-white}"
    typography: "{typography.display}"
    rounded: "{rounded.hero}"
    padding: "20px 20px 18px"
  free-chip:
    textColor: "{colors.card-white}"
    typography: "{typography.figure-lg}"
    rounded: "{rounded.lg}"
    padding: "10px 12px"
  month-line:
    textColor: "{colors.ink-muted}"
    typography: "{typography.summary}"
  retro-card:
    backgroundColor: "{colors.violet-mist}"
    textColor: "{colors.violet-deep}"
    rounded: "{rounded.card}"
    padding: "12px 14px"
  retro-icon:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.card-white}"
    rounded: "{rounded.tile}"
    size: "40px"
  credit-tile:
    backgroundColor: "{colors.card-white}"
    rounded: "{rounded.card}"
    padding: "14px"
  input:
    backgroundColor: "{colors.well}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "46px"
    padding: "0 14px"
  input-focus:
    backgroundColor: "{colors.card-white}"
  chip:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.full}"
    height: "36px"
    padding: "0 14px"
  chip-active:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.card-white}"
  pill-warn:
    backgroundColor: "{colors.amber-mist}"
    textColor: "{colors.amber-text}"
    rounded: "{rounded.full}"
    padding: "8px 13px"
  pill-bad:
    backgroundColor: "{colors.coral-mist}"
    textColor: "{colors.coral-text}"
  pill-info:
    backgroundColor: "{colors.sky-mist}"
    textColor: "{colors.sky-text}"
  category-tile:
    rounded: "{rounded.tile}"
    size: "40px"
  category-tile-legend:
    rounded: "{rounded.tile-sm}"
    size: "26px"
  bank-tile:
    textColor: "{colors.ink}"
    rounded: "{rounded.tile}"
    size: "40px"
  plan-nav-tile:
    backgroundColor: "{colors.card-white}"
    rounded: "{rounded.nav-tile}"
    size: "52px"
  tab:
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.full}"
    size: "48px"
  tab-active:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.card-white}"
  tab-add:
    backgroundColor: "{colors.violet}"
    textColor: "{colors.card-white}"
    rounded: "{rounded.full}"
    size: "58px"
  sheet:
    backgroundColor: "{colors.card-white}"
    rounded: "{rounded.sheet}"
---

# Design System: Bufunfa

## Overview

**Creative North Star: "The Violet Toolbox"**

Bufunfa is a finance app you operate by touching round, colored tools. One deep violet carries the whole shell: the balance card, the active tab, the raised + button and every primary action. Everything else sits on a cool lavender ground as white, softly lifted cards. Every job is one tap from a labeled circle, and every money line wears a solid colored tile. The app answers "quanto posso gastar?" in the violet card before it asks anything else.

The density is low and the scale is generous. It is built for one hand on an iPhone in short visits: large round targets (42 to 58px), one column no wider than 560px, and a fixed icon-only tab bar at the thumb. Color does the sorting work: teal is money in, coral is money out, amber asks for attention, each category keeps its own vivid hue across tiles, rings and bars, and each bank keeps its own hue on its tile. Manrope at heavy weights with tabular figures gives the amounts a friendly, confident voice instead of a ledger's.

The system rejects the dense dark statement list and the generic grey fintech. The earlier dark "cédula" look is retired and is not part of this system.

**Key Characteristics:**
- Lavender ground, white 20px cards, one violet that owns the shell.
- Round controls everywhere a thumb lands: tools, tabs, header buttons.
- Solid colored square tiles with line icons for every category, bank and feature entry.
- Teal in, coral out, amber attention; on the violet card these become mint, peach and gold.
- Manrope Variable, weights 600 to 800, tabular figures on every amount.
- Soft violet-tinted shadows for lift; colored glows only under filled round controls.

## Colors

A cool lavender-and-white field with one saturated violet in charge, three semantic hues for money, and vivid category and bank palettes that only ever appear as filled tiles, dots, ring segments and bars.

### Primary
- **Bufunfa Violet** (violet): the shell's single voice. Fills the balance card's gradient midpoint, the active tab, the raised + button, the "Lançar" tool, the retrospective's icon tile, primary buttons, active chips and segments, switches, focus outlines, chart lines and the forecast area. Icons on white round buttons and the "Mais do mês" disclosure text are violet too.
- **Deep Violet** (violet-deep): the gradient's dark end on the balance card and the stories view, text on violet-mist (retrospective card, installment preview), and the pressed state of the eye toggle.
- **Violet Mist** (violet-mist): selection highlight, the retrospective card, installment preview, "info" badges, the spinner track and keypad press.

### Secondary
- **Money-In Teal** (teal for fills, teal-text for text, teal-mist for washes): incoming amounts (including "Entrou" in the month line), refunds, the "Posso comprar?" tool, goal and cofrinho progress, positive callouts.
- **Money-Out Coral** (coral for fills, coral-text for text, coral-mist for washes): outgoing amounts ("Saiu", and "Faltou" when negative), the "Faturas" tool, overspend pills, negative forecast area, errors, count badges on tabs.
- **Attention Amber** (amber for fills, amber-text for text, amber-mist for washes): warning pills ("para categorizar", "% do limite"), closed-invoice notes, alert dots.
- **Sky** (sky-text, sky-mist): informational pills and alert dots ("notificações novas"), and the invoice history bars.

### Tertiary
- **On-Violet Mint / Peach / Gold** (mint-on-violet, peach-on-violet, gold-on-violet): the light versions of teal, coral and amber used only on top of the violet card and the stories gradient, where the normal semantic text colors would disappear. Mint also marks the cofrinhos share of the balance split bar and the Cofrinhos chip's legend square; peach marks a negative "Livre para gastar".
- **Category palette** (cat-coral through cat-taupe, 14 hues): the only colors a category may wear. A category's color fills its tile, its ring segment and its spending bar; it is never used as text. Uncategorized money falls back to ink-faint.
- **Bank palette** (bank-inter, bank-nubank, bank-mercadopago, bank-other): each bank's tile in "Saldo por banco" and the dot before its name on credit-card tiles. Bank tiles always carry an ink icon.

### Neutral
- **Lavender Ground** (lavender-ground): the page behind everything, and the 6px ring that separates the raised + button from the tab bar.
- **Card White** (card-white): cards, lists, sheets, round buttons, tools at rest, chips at rest, the disclosure button.
- **Well** (well): the recessed fill for inputs, secondary buttons, keypad keys, segmented tracks and chips inside cards and sheets.
- **Deep Well** (well-deep): empty progress tracks, neutral badges, the uncategorized tile, swipe actions.
- **Hairline** (hairline): 1px dividers between list rows and under the sheet header; also the chart track color.
- **Frame** (frame): tab outlines at rest, the sheet grabber, the empty amount placeholder.
- **Ink** (ink): all primary text, the toast background, and the dark icon ink on bank tiles and light category tiles.
- **Muted Ink** (ink-muted): secondary text, the month line, section asides, inactive plan sections and tabs.
- **Faint Ink** (ink-faint): chart axes and captions, and the uncategorized ring segment and bar. It holds 4.5:1 or better on white and on the ground.

### Named Rules
**The One Violet Rule.** Violet is the only brand color and it marks what is active or actionable: the current tab, the chosen chip, the primary button, the tool you most want tapped. A second accent never competes with it for that job.

**The Money Has a Side Rule.** Teal means money came in and coral means money went out, everywhere: amounts, tools, chart areas, callouts. Never use teal or coral decoratively.

**The Tile Carries the Color Rule.** A category's or bank's hue lives in its filled square tile, dot, ring segment and bar, and nowhere else. Icon ink on a category tile is white when it reaches 3:1 against the fill, otherwise ink; bank tiles always use ink.

### Night mode

`:root[data-theme='dark']` swaps the same token names; components never branch on theme. The choice lives in Ajustes › Aparência (Automático follows the iPhone, Claro, Noturno), stored in `localStorage` key `financas:tema`, applied by `src/lib/theme.ts` and by an inline script in `index.html` before first paint (no white flash). Ground `#121120`, cards `#1c1a30`, text `#ecebfa`, muted `#a9a6c6`, faint `#9592b5`.

- **Fill vs. ink violet.** `--accent` is the fill under white text (`#6c5ae6` at night, 4.95:1). Violet as text or icon on a card uses `--accent-fg` (`#5b47d6` by day, `#a99dff` at night). Never set `color: var(--accent)`.
- Money in/out text brightens to `#3fd3a0` / `#ff8a70`; their fills stay the same. Soft washes become dark tints of their hue.
- Callout and note ink, the glass tab bar, the sheet scrim and the day bars are tokens (`--callout-ink`, `--callout-bad-ink`, `--note-ink`, `--glass`, `--backdrop`, `--daybar`) so both themes stay in one place.
- The violet balance card and the stories keep their gradient; the card deepens slightly at night. Planejar section icons mix their hue with white at night to keep 3:1.
- Charts read theme colors through CSS variables in `Charts.tsx`; no hex in chart code.

## Typography

**Display Font:** Manrope Variable (with -apple-system, BlinkMacSystemFont, Segoe UI, system-ui)
**Body Font:** Manrope Variable (same stack)

**Character:** One rounded geometric sans used across the full weight axis. Heavy 800 headings and amounts make money feel friendly and sure of itself; 600 and 700 carry the labels so nothing reads thin on a small screen.

### Hierarchy
- **Display** (800, 42px, 1.05, -0.035em, tabular): the balance on the violet card. The "R$" is set at 0.45em, weight 700, raised and slightly faded, so the number leads.
- **Headline** (800, clamp(24px, 7.2vw, 30px), 1.1, -0.03em): screen titles ("Planejar", "Lançamentos").
- **Figure Large** (800, 20px, -0.02em, tabular): "Livre para gastar" in the balance card's free row, the second number the owner reads.
- **Greeting** (800, 19px, -0.02em): the owner's name in the greeting row.
- **Title** (800, 17px, -0.015em): section heads and the month row, in sentence case and ink color; also the Cofrinhos amount beside "Livre para gastar". Sheet titles use 800 too.
- **Body** (400, 16px, 1.4): running text and buttons. Inputs stay at 16px so iOS does not zoom on focus.
- **Body Strong** (700, 15px): transaction and category names in list rows.
- **Figure** (800, 15px, tabular, -0.01em): every amount in list rows and stats. Amounts always use tabular figures.
- **Label Large** (600, 14px): the balance card's label and chip text; bank names on credit-card tiles use it at 800.
- **Summary** (600, 13.5px, values at 800): the single month line under "Este mês" (Entrou, Saiu, Sobrou or Faltou), with values in ink, teal or coral.
- **Caption** (600, 13px): section asides, the greeting's "Bom dia", field labels, row sublines.
- **Label** (700, 12.5px, 1.15): labels under round tools, the free-row chip labels (650) and the hero month line.

### Named Rules
**The Tabular Money Rule.** Every number that is money uses tabular figures, so columns of amounts line up and do not jitter when values change or hide.

**The Sentence-Case Heads Rule.** Section heads are 17px, 800, sentence case, in ink. They are titles, not small-caps labels.

## Layout

A single column, max 560px, centered, with a 16px gutter; the tab bar is held to the same 560px column. The top padding respects the iPhone safe area plus 8px; the bottom reserves the 74px tab bar, the home-indicator inset and 24px more. Sections are spaced 24px apart; cards pad 16px (panels 16px 16px 18px); list rows pad 11px 14px with 12px between tile, text and amount.

The Resumo first viewport is a fixed sequence: greeting row (avatar initial, name, eye toggle, IA button); the violet balance card (total, split bar, then a two-chip free row with "Livre para gastar" wider than Cofrinhos at 1.25 to 1); a four-up grid of round quick tools with labels; the "Este mês" row with its month switch and one month line beneath it; status pills; then content cards. Secondary month analysis sits behind a "Mais do mês" disclosure at the end. Planejar opens with a five-up grid of icon section tiles.

Quick-action and section grids use equal columns with 4 to 6px gaps so labels can wrap to two lines. Credit-card tiles sit in an auto-fit grid with a 150px minimum, so they wrap instead of scrolling. Horizontal chip strips scroll, and their right edge fades out (mask from 88%) to show there is more.

Overlays are bottom sheets that rise from the tab bar edge, max 560px wide, capped at the viewport height minus the safe area. There are no breakpoints: the layout is one phone column that simply centers on wider screens.

### Desktop (1000px and wider)

The phone layout stays the source; wide screens get their own arrangement, never a stretched phone column.
- The tab bar becomes a fixed left sidebar (248px): logo and name, a full-width violet "+ Lançar", then each tab as icon plus visible label; the active tab is a violet pill and the review badge sits at the row's end.
- Content fills the rest of the window, capped at 1400px. Resumo splits into a sticky left column (balance card, tools, month line, pills, retrospective) and a right column of panels; from 1400px the right side becomes two columns (forecast and "Para onde foi" side by side, cards and "Mais do mês" full width). Lançamentos keeps search, day bars and filters in a sticky left column with the list on the right. Planejar, Ajustes and Revisar flow their cards into 2 or 3 columns.
- Sheets become centered dialogs (580px, all corners rounded, no grab handle), rendered in a portal, and close with Esc. Line charts stop growing at 520px so their labels keep their size.

## Elevation & Depth

Hybrid: the ground is flat lavender, and every white surface sits on it with one soft, violet-tinted ambient shadow. Filled round controls (violet, teal, coral) get a colored glow in their own hue underneath, which is what makes them read as buttons to press. Inside a card, nested lists, chips and buttons drop their shadows and go flat on well fills. The violet card is the most lifted object on the screen; inside it, depth comes from translucent white layers (18% for the free chip, 10% for Cofrinhos, 13% for stat tiles), not shadows. The retrospective card is a flat violet-mist surface without a shadow.

### Shadow Vocabulary
- **Ambient lift** (`box-shadow: 0 1px 2px rgba(38, 30, 110, 0.05), 0 10px 28px -16px rgba(38, 30, 110, 0.22)`): cards, lists, panels, round buttons, tools at rest, plan tiles, search, credit-card tiles, the month switch, the "Mais do mês" disclosure.
- **Balance glow** (`box-shadow: 0 18px 34px -18px rgba(62, 47, 166, 0.75)`): the violet balance card only.
- **Colored tool glow** (`box-shadow: 0 10px 20px -10px <fill color at 0.8>`): filled tools and the active plan tile, in the fill's own hue.
- **Raised add** (`box-shadow: 0 0 0 6px var(--bg), 0 14px 26px -10px rgba(91, 71, 214, 0.85)`): the center + button, which lifts 26px above the tab bar with a ground-colored ring.
- **Tab bar** (`box-shadow: 0 -8px 24px -18px rgba(38, 30, 110, 0.35)`) over 94% white with an 18px backdrop blur.
- **Sheet** (`box-shadow: 0 -20px 40px -20px rgba(28, 26, 58, 0.4)`) over a 45% ink backdrop.

### Named Rules
**The Glow Matches the Fill Rule.** A colored shadow only appears under a filled colored control, and it is always that control's own hue. White surfaces use the ambient lift and nothing else.

**The Flat Inside Rule.** Anything nested in a card or sheet loses its shadow and sits on the well fill; anything nested in the violet card sits on a translucent white layer.

## Shapes

Soft and round throughout, with radius growing with the size of the object: 8px for 26px legend tiles, 12px small buttons, 13px for 40px tiles (category, bank, retrospective icon), 14px inputs, inner lists and stat tiles, 16px buttons, callouts, search, the free-row chips and the disclosure button, 18px plan section tiles, 20px cards, lists, credit-card tiles and the retrospective card, 22px for the app logo, 24px tab bar top corners, 26px balance card and 28px sheet tops. Bars are 6px tall with 3px ends; the balance split bar is 8px with 4px ends; legend squares and the sheet grabber use 2px. Anything a thumb taps alone (tools, tabs, header buttons, the + button, month arrows) is a full circle; chips, pills, segmented controls and badges are full capsules. There are no visible borders on cards; separation comes from shadow and the ground. The one outline in the system is the 1.6px frame ring on inactive tabs. Chat bubbles keep one tight 6px corner on the speaker's side.

## Components

### Buttons
Soft, chunky and full-width by default.
- **Shape:** gently rounded (16px), 50px tall; small buttons are 38px with 12px corners and auto width.
- **Primary:** violet fill, white 750-weight text, a violet glow beneath (`0 10px 20px -12px rgba(91, 71, 214, 0.9)`).
- **Secondary:** well fill with ink text; this is also the default inside cards and panels.
- **Danger:** coral-mist fill with coral-text.
- **Disabled:** 45% opacity.
- **Focus:** a 2.5px violet outline, offset 2px, on every focusable element.

### Disclosure ("Mais do mês")
A native details/summary that looks like a white button: 46px tall, 16px corners, the ambient lift, violet 800-weight text and a chevron that rotates 180° when open (0.2s, `cubic-bezier(0.2, 0.8, 0.2, 1)`). Inline disclosures inside sheets use the same violet text and rotating chevron without the button shape.

### Round Buttons and Quick Tools
The signature control. Header buttons are 42px white circles with violet icons and the ambient lift; when pressed or toggled they fill violet with a white icon. Quick tools are 56px circles with a 12.5px, 700-weight label under them. They come white (violet icon) or filled violet, teal or coral with a white icon and a glow in their own hue. On press the circle scales to 0.92 over 0.18s (`cubic-bezier(0.2, 0.8, 0.2, 1)`). Each tool's color matches the money it touches: Lançar violet, Posso comprar teal, Faturas coral.

### Chips and Pills
- **Filter chips:** 36px capsules, white with muted 700-weight text and a faint shadow on the ground; well fill and no shadow inside cards and sheets; violet fill with white text when chosen. Strips scroll sideways with a right-edge fade.
- **Status pills:** capsules (8px 13px) that act as shortcuts: amber-mist/amber-text for to-do items, coral-mist/coral-text when over the limit, sky-mist/sky-text for new notifications.
- **Badges:** small capsules (1px 7px) in the matching mist and text pair; neutral badges use deep well and muted ink.

### Cards / Containers
- **Corner Style:** 20px.
- **Background:** card white on the lavender ground.
- **Shadow Strategy:** ambient lift (see Elevation & Depth).
- **Border:** none; list rows are split by 1px hairlines.
- **Internal Padding:** 16px; list rows 11px 14px.
- **Credit-card tiles:** 20px white tiles in an auto-fit grid, with a 10px dot in the bank's color before the name, a large tabular amount and a 6px limit bar.
- **Callouts:** 16px corners on teal-mist (or coral-mist when bad) with dark text and 800-weight emphasis; amounts inside never wrap.

### Balance Card (signature)
The violet card that answers the app's first question. A 140° gradient from a lighter violet through Bufunfa Violet to Deep Violet, 26px corners, 20px padding, the balance glow, and one soft white radial highlight escaping off the top right. Text is white, labels at 82% white; the display amount leads with a small raised "R$". Below it, on the current month: an 8px split bar (white for livre, mint for cofrinhos), then the free row of two translucent chips with 16px corners. "Livre para gastar" is the wider, brighter chip (18% white, amount at 20px/800); Cofrinhos is quieter (10% white, amount at 17px/800). Each chip label has an 8px legend square in its bar color. For past months the card shows what was left over, with two translucent stat tiles (13% white, 14px corners) for Entrou and Saiu. Semantic colors on the card switch to their on-violet versions.

### Month Line
One wrapped line under the "Este mês" row (13.5px, 600, muted) that holds the month's Entrou, Saiu and Sobrou or Faltou. Values are 800-weight and tabular: teal for Entrou, coral for Saiu and for Faltou, ink for Sobrou.

### Retrospective Card
A full-width violet-mist button card with 20px corners: a 40px violet icon tile (13px corners, white sparkles icon), a deep-violet 800-weight title and a trailing chevron. No eyebrow or label above the title.

### Category and Bank Tiles
Category tiles are solid squares (40px default, 13px corners) filled with the category's vivid hue, holding a Lucide line icon at half the tile size with a 2.1 stroke. The icon is white when it reaches 3:1 against the fill, otherwise ink. In the ring legend they shrink to 26px with 8px corners, followed by the name and a tabular percentage. Uncategorized items get a deep-well tile with a muted question-mark icon. Bank tiles in "Saldo por banco" are the same 40px, 13px-corner squares in the bank's color with an ink icon.

### Inputs / Fields
- **Style:** well fill, 1.5px transparent border, 14px corners, 46px tall, 14px side padding, 16px text; textareas grow from 84px.
- **Focus:** border turns violet and the fill turns white.
- **Labels:** 13px, 600 weight, muted, above the field.
- **Error:** a coral-mist block with coral-text.
- **Search:** a 46px white field with 16px corners, the ambient lift and a violet search icon.

### Segmented Control and Switch
The segmented control is a well-colored capsule with 4px padding; the chosen segment fills violet with white 700-weight text and a small violet glow. Switches fill violet when on, with a white knob.

### Navigation
- **Tab bar:** fixed to the bottom of the 560px column, 74px tall plus the safe area, 94% white with blur, 24px top corners and a soft upward shadow. Five equal slots, icons only (labels are screen-reader text and a title tooltip).
- **Tabs:** 48px circles with a 1.6px frame outline and a muted Lucide icon (1.9 stroke). The current tab fills violet with a white icon at a 2.3 stroke. Count badges sit at the top right in coral with white text and a white ring.
- **Add:** the center slot is a 58px violet circle with a 2.4-stroke plus, raised 26px above the bar inside a lavender ring.
- **Plan sections:** a five-up grid of 52px tiles with 18px corners, each section with its own hue (Orçamento violet, Faturas coral, Fixos teal, Metas rose, Evolução blue). At rest the tile is white with the icon in that hue; when chosen it fills with the hue, the icon turns white and a matching glow appears.
- **Month switch:** 34px white circles with violet chevrons around a 750-weight month label that turns violet when you are not on the current month.

### Sheets
Bottom sheets with 28px top corners, a 38px frame-colored grabber, a Cancelar / title / action header split by a hairline, and the action in violet 800 weight.

### Charts
Hand-drawn SVG in the same palette: violet lines (2.2 to 2.4 stroke) over a violet area fading from 28% to 2%, coral for the part below zero, a dashed faint line for the previous period or zero mark, and event dots (teal for money in) with a white 1.5px stroke. Category rings are 15px strokes on a hairline track with small gaps between segments; progress rings are 5px with round caps and default to teal. Day bars are a light violet and the selected day is violet.

## Do's and Don'ts

### Do:
- **Do** put the most important action of a screen in a round control that a thumb can reach, with a short label under it.
- **Do** use violet for exactly what is active or primary, and keep it the only brand color on screen.
- **Do** show money in with teal and money out with coral, and switch to mint, peach and gold on the violet card.
- **Do** give every category a filled square tile from the 14-hue category palette, and every bank a tile in its bank color, with a Lucide line icon.
- **Do** keep white icons only on fills that reach 3:1; use ink otherwise.
- **Do** set every amount in Manrope with tabular figures, and shrink the "R$" so the number leads.
- **Do** lift white surfaces with the single ambient violet-tinted shadow, and drop shadows for anything nested inside a card or sheet.
- **Do** keep the shell to one 560px column with 16px gutters and a 24px rhythm between sections, and tuck secondary analysis behind a disclosure.
- **Do** honor reduced motion: presses and transitions collapse to near zero.

### Don't:
- **Don't** build a dense dark statement list or a generic grey fintech screen; this world is lavender, white and violet.
- **Don't** bring back the retired dark "cédula" look, its dark surfaces or its green accent.
- **Don't** add a second brand accent or use teal and coral for decoration.
- **Don't** color category names or amounts with the category hue; the hue lives in the tile, ring and bar.
- **Don't** use small uppercase tracked labels for section heads or put eyebrow labels above card titles; heads are 17px, 800, sentence case.
- **Don't** put borders on cards; separation comes from the ground and the ambient lift.
- **Don't** put text labels on the tab bar; tabs are icon-only circles with screen-reader labels.

# MARC Gold — Design System & Layout Invariants

Domain Context: Interactive XAU/USD Gold Macro Monitor & Research Console watching 10-Year TIPS real yields (`DFII10`), US Dollar Index (`DXY`), Fed hike probabilities, CFTC COT positioning, and macro news wires with Tier 1–4 alerts.

## 1. Locked Color Palette Tokens
- Primary Canvas: `#f8fafc` (`bg-slate-50`, `--bg-canvas`)
- Card / Panel Surface: `#ffffff` (`bg-white`, `--bg-surface`)
- Subtle Control Surface: `#f1f5f9` (`bg-slate-100`, `--bg-subtle`)
- Primary Ink / Dark Action: `#0f172a` (`text-slate-900` / `bg-slate-900`, `--text-primary`)
- Secondary / Muted Ink (WCAG AA on white): `#475569` / `#64748b` (`text-slate-600` / `text-slate-500`)
- Hairline Border: `1px solid #e2e8f0` (`border-slate-200`, `--border-hairline`)
- Gold Desk Brand Accent: `#b45309` (`text-amber-700` / `bg-amber-700`, `--accent-gold`)
- Gold Soft Highlight: `#fef3c7` (`bg-amber-50` / `bg-amber-100`, `--accent-gold-soft`)
- Unread / Critical Status: `#ef4444` (`bg-red-500` badge, `text-red-700` Tier 1), `#047857` (`text-emerald-700` live/supportive)

## 2. Typography & Geometry
- Display / Headings: `"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif` (`.font-display`)
- Body Copy: `"Public Sans", ui-sans-serif, system-ui, sans-serif`
- Financial Telemetry & Code: `"JetBrains Mono", ui-monospace, SFMono-Regular, monospace` (`.font-mono`, `.tabular-nums`)
- Surface Geometry: `rounded-lg` (`8px`) outer cards, `rounded-md` (`6px`) buttons/inputs, `1px` crisp neutral borders (`border-slate-200`)

## 3. Skeleton Layout Grid
- Root Shell: `min-h-screen flex overflow-x-hidden` with skip-to-content anchor (`#main-content`)
- Left Navigation (`SidebarNav`):
  - Desktop (`>= 1024px` / `lg`): Sticky `w-64` (`256px`) rail (`MARC Gold`, 8 primary views, gold bullion reference footer)
  - Mobile (`< 1024px`): Slide-in left `role="dialog"` drawer (`w-72 max-w-[85vw]`) with backdrop tap-outside, horizontal swipe-left dismissal, Escape close, and `>= 44x44px` touch targets
- Top Header (`TopBar`): Sticky `h-16` bar with `lg:hidden` drawer trigger, breadcrumb + live timestamp, `TopNotificationBell` (with `bg-red-500` unread badge and mobile-framed `inset-x-3` popover), and `Run Check` action
- Main Content Canvas: `flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto min-w-0`
- Right Utility Rail & Desk Guide (`RightGuidanceDock`):
  - `lg+` slim `w-14` right utility icon rail
  - Responsive `Desk Guide` drawer (`w-[360px]`, slide-over below `2xl`, sticky inline column at `2xl+`)

## 4. Invariant Preservation & Negative Constraints
- Never replace realistic macro/gold terminology or live feed data with placeholder ("Lorem Ipsum") copy.
- Keep raw JSON payloads and CLI text blocks collapsed behind explicit inspect toggles (`showRawJson`, `showCliOutput`, `showCliPanel`).
- Never mark fallback Tier 4 data as verified live output.
- Maintain `>= 44x44px` touch targets on mobile triggers/close buttons and `text-slate-500` or darker on light backgrounds for WCAG AA readability.

---
name: Indexer console
colors:
  light:
    background: "#fafafa"
    card: "#ffffff"
    foreground: "#18181b"
    muted-foreground: "#71717a"
    border: "#e4e4e7"
    primary: "#4f46e5"
    on-primary: "#ffffff"
    success: "#059669"
    warning: "#d97706"
    destructive: "#dc2626"
  dark:
    background: "#0b0b0d"
    card: "#141417"
    foreground: "#f4f4f5"
    muted-foreground: "#a1a1aa"
    border: "#2a2a2f"
    primary: "#818cf8"
    on-primary: "#111129"
    success: "#34d399"
    warning: "#fbbf24"
    destructive: "#f87171"
typography:
  body:
    fontFamily: Geist Variable
    fontSize: 14px
    lineHeight: 1.5
  page-title:
    fontSize: 24px
    fontWeight: 600
rounded:
  control: 8px
  card: 12px
---
# Indexer console

A neutral console for one kind of object, the indexer, whatever it indexes. Nothing in the chrome refers to music or to BitTorrent; an indexer's type shows only as its icon (sound wave for music, globe for public, lock for private) and an outline badge.

Components come from shadcn/ui (base-nova) and every value from the tokens above, carried by the CSS variables in `src/app/theme.css`. The theme follows the system's light or dark preference.

Pages use a centered column up to 1024px wide with a sticky top bar holding the mark, the five page links and the account menu. Below 640px the page links move to a second, scrollable row under the mark. A page starts with its title and one line saying what it is for. Lists sit in a single bordered card with dividers, one row per item, the primary text first and its facts in small muted text below.

Indigo marks primary actions, focus and switched-on switches. State uses a dot plus words: green for working, amber for needing the administrator, red for an exit that no longer exists, grey for switched off. Red buttons are reserved for destructive actions. Durations and counts use tabular numerals.

Dialogs hold every form. Fields stack vertically with their label above, and the primary action sits last in the footer.

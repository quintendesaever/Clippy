# Decisions

## 2026-11-28 — Discord-facing text is Dutch; one embed style

**Decision**
- All text users see in Discord is Dutch, informal "je": replies, embeds, buttons, modals, audit log, and command/option descriptions. Console logs, code identifiers and docs stay English.
- Slash command, subcommand and option names and choice *values* stay English (`/timetable`, `/clear count:`, `predictions_open`). Only descriptions and choice display names are Dutch.
- Every embed goes through `src/embeds.ts` (`brandEmbed`): brand colour `0x5865f2` (dashboard accent), footer `Clippy · <area>`, `STATUS_COLORS` for severities. F1 embeds keep F1 red (`F1_EMBED_COLOR`).
- Times in Discord use Discord timestamps (`formatDiscordDateTime`, or discord.js `time()`), so each reader sees their own timezone. No host-timezone strings.
- Users never see raw error text (Supabase/Discord `err.message`). Log it with `console.error`. The admin-only audit channel may show sanitized error detail.

**Why:** the bot mixed Dutch and English and every feature had its own colours and footers. The group is Flemish and the dashboard was already Dutch.

**Alternatives considered**
- Renaming commands to Dutch (`/rooster`): rejected. It breaks muscle memory and splits the `command.<name>` analytics history.
- English base with Dutch `setNameLocalizations`: rejected. It doubles every string, and Dutch users with an English Discord client would still see English.

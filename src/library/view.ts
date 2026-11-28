import { format } from "date-fns";
import { nl } from "date-fns/locale";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  LabelBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  time,
  TimestampStyles,
} from "discord.js";
import { resolveMemberDisplayName } from "../../shared/memberName.js";
import type { MemberLabel } from "../dashboard/memberLabels.js";
import { brandEmbed } from "../embeds.js";
import { zonedDateFromDayAndMinutes } from "./time.js";
import {
  LIBRARY_CLEAR_BUTTON_ID,
  LIBRARY_END_HOUR_FIELD,
  LIBRARY_END_MINUTE_FIELD,
  LIBRARY_PLAN_BUTTON_ID,
  LIBRARY_START_HOUR_FIELD,
  LIBRARY_START_MINUTE_FIELD,
  LIBRARY_VISIT_MODAL_ID,
  type LibraryVisit,
} from "./types.js";

const DESCRIPTION_LIMIT = 3900;

export type LibraryMessagePayload = {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
};

function libraryVisitDisplayName(
  userId: string,
  labels: Map<string, MemberLabel>
): string {
  const label = labels.get(userId);
  return resolveMemberDisplayName({
    userId,
    displayName: label?.displayName,
    username: label?.username,
  });
}

function formatLibraryDayLabel(dayKey: string): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12, 0, 0);
  return format(date, "EEEE d MMMM", { locale: nl });
}

export function buildLibraryDescription(input: {
  dayKey: string;
  timezone: string;
  openMinutes: number;
  closeMinutes: number;
  visits: Array<{ userId: string; startAt: string; endAt: string; displayName: string }>;
}): string {
  const openDate = zonedDateFromDayAndMinutes(input.dayKey, input.openMinutes, input.timezone);
  const closeDate = zonedDateFromDayAndMinutes(input.dayKey, input.closeMinutes, input.timezone);
  const hours = `${time(openDate, TimestampStyles.ShortTime)}–${time(closeDate, TimestampStyles.ShortTime)}`;
  const header = [
    `Open ${hours}`,
    "",
    "**Bezoeken vandaag**",
  ];

  const sorted = [...input.visits].sort((a, b) => a.startAt.localeCompare(b.startAt));
  const lines =
    sorted.length === 0
      ? ["Nog geen bezoeken gepland."]
      : sorted.map((visit) => {
          const start = time(new Date(visit.startAt), TimestampStyles.ShortTime);
          const end = time(new Date(visit.endAt), TimestampStyles.ShortTime);
          return `${start}–${end}  ${visit.displayName}`;
        });

  let body = lines.join("\n");
  if (header.join("\n").length + 1 + body.length > DESCRIPTION_LIMIT) {
    const kept: string[] = [];
    let omitted = 0;
    for (const line of lines) {
      const next = [...kept, line].join("\n");
      const suffix = `\n…en nog ${omitted + (lines.length - kept.length - 1) + 1}`;
      if (header.join("\n").length + 1 + next.length + suffix.length > DESCRIPTION_LIMIT) {
        break;
      }
      kept.push(line);
    }
    omitted = lines.length - kept.length;
    body = `${kept.join("\n")}\n…en nog ${omitted}`;
  }

  return `${header.join("\n")}\n${body}`;
}

export function buildLibraryPayload(input: {
  dayKey: string;
  timezone: string;
  openMinutes: number;
  closeMinutes: number;
  visits: LibraryVisit[];
  labels: Map<string, MemberLabel>;
}): LibraryMessagePayload {
  const description = buildLibraryDescription({
    dayKey: input.dayKey,
    timezone: input.timezone,
    openMinutes: input.openMinutes,
    closeMinutes: input.closeMinutes,
    visits: input.visits.map((visit) => ({
      userId: visit.user_id,
      startAt: visit.start_at,
      endAt: visit.end_at,
      displayName: libraryVisitDisplayName(visit.user_id, input.labels),
    })),
  });

  const embed = brandEmbed({
    title: `📚 Bibliotheek — ${formatLibraryDayLabel(input.dayKey)}`,
    description,
    footer: "Bibliotheek",
  });

  const components = [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(LIBRARY_PLAN_BUTTON_ID)
        .setStyle(ButtonStyle.Primary)
        .setLabel("📚 Plan mijn bezoek"),
      new ButtonBuilder()
        .setCustomId(LIBRARY_CLEAR_BUTTON_ID)
        .setStyle(ButtonStyle.Secondary)
        .setLabel("🗑️ Wis mijn bezoek")
    ),
  ];

  return { embeds: [embed], components };
}

export function buildDisabledLibraryPayload(): LibraryMessagePayload {
  const embed = brandEmbed({
    title: "📚 Bibliotheek",
    description: "De bibliotheekplanning staat uit.",
    footer: "Bibliotheek",
  });
  return { embeds: [embed], components: [] };
}

export function isLibraryButtonId(customId: string): boolean {
  return customId === LIBRARY_PLAN_BUTTON_ID || customId === LIBRARY_CLEAR_BUTTON_ID;
}

export function isLibraryModalId(customId: string): boolean {
  return customId === LIBRARY_VISIT_MODAL_ID;
}

export function buildVisitModal(): ModalBuilder {
  const options = (count: number, step = 1) =>
    Array.from({ length: count }, (_, index) => {
      const value = String(index * step).padStart(2, "0");
      return { label: value, value };
    });
  const select = (customId: string, placeholder: string, values: { label: string; value: string }[]) =>
    new StringSelectMenuBuilder()
      .setCustomId(customId)
      .setPlaceholder(placeholder)
      .setMinValues(1)
      .setMaxValues(1)
      .addOptions(values);
  const hours = options(24);
  const minutes = options(12, 5);

  return new ModalBuilder()
    .setCustomId(LIBRARY_VISIT_MODAL_ID)
    .setTitle("Bibliotheekbezoek plannen")
    .addLabelComponents(
      new LabelBuilder()
        .setLabel("Startuur")
        .setStringSelectMenuComponent(select(LIBRARY_START_HOUR_FIELD, "Uur", hours)),
      new LabelBuilder()
        .setLabel("Startminuut")
        .setStringSelectMenuComponent(select(LIBRARY_START_MINUTE_FIELD, "Minuut", minutes)),
      new LabelBuilder()
        .setLabel("Einduur")
        .setStringSelectMenuComponent(select(LIBRARY_END_HOUR_FIELD, "Uur", hours)),
      new LabelBuilder()
        .setLabel("Eindminuut")
        .setStringSelectMenuComponent(select(LIBRARY_END_MINUTE_FIELD, "Minuut", minutes))
    );
}

import type { EmbedBuilder } from "discord.js";
import type { BotSettingsPayload } from "../dashboard/botSettings.js";
import { botSettingsLink, brandEmbed, formatDiscordDateTime, STATUS_COLORS } from "../embeds.js";
import { F1_EMBED_COLOR } from "../f1/config.js";
import type { F1ReminderStage } from "../f1/types.js";
import { formatMinutesAsHhmm } from "../library/time.js";

export const F1_STAGE_LABELS: Record<F1ReminderStage | "idle", string> = {
  predictions_open: "Voorspellingen open",
  final_prediction: "Laatste herinnering",
  race_soon: "Race begint bijna",
  results: "Uitslag",
  idle: "Niets gepland",
};

const NOT_SET = "niet ingesteld";

function onOff(value: boolean): string {
  return value ? "✅ Aan" : "❌ Uit";
}

function yesNo(value: boolean): string {
  return value ? "ja" : "nee";
}

function channelMention(id: string | null): string {
  return id ? `<#${id}>` : NOT_SET;
}

function roleMention(id: string | null): string {
  return id ? `<@&${id}>` : NOT_SET;
}

function maybeDate(date: Date | null | undefined): string {
  return date ? formatDiscordDateTime(date) : "onbekend";
}

export function buildConfigEmbed(settings: BotSettingsPayload): EmbedBuilder {
  const log = settings.logging;
  const library = settings.library;
  const hours = `${formatMinutesAsHhmm(library.openMinutes)}–${formatMinutesAsHhmm(library.closeMinutes)}`;
  const libraryStatus = onOff(library.enabled);
  const loggingStatus = onOff(log.enabled);
  const categories: [string, boolean][] = [
    ["Leden", log.logMembers],
    ["Rollen", log.logRoles],
    ["Kanalen", log.logChannels],
    ["Bot-instellingen", log.logBotConfig],
    ["Commandofouten", log.logCommandErrors],
  ];

  return brandEmbed({ title: "Clippy-instellingen", footer: "Instellingen" }).addFields(
    { name: "Tijdzone", value: settings.timezone, inline: true },
    {
      name: "Bibliotheek",
      value: `${libraryStatus}\nKanaal: ${channelMention(library.channelId)}\nUren: ${hours}`,
      inline: true,
    },
    {
      name: "Logging",
      value: `${loggingStatus}\nLogkanaal: ${channelMention(log.channelId)}`,
      inline: true,
    },
    {
      name: "Logcategorieën",
      value: categories.map(([name, on]) => `${on ? "✅" : "❌"} ${name}`).join("\n"),
    },
    {
      name: "F1-herinneringen",
      value: `\`/f1-reminder status\` of ${botSettingsLink()}`,
    }
  );
}

export type F1StatusMeeting = {
  id: string;
  name: string;
  qualifyingAt: Date | null;
  predictionDeadline: Date | null;
  sprintAt: Date | null;
  raceAt: Date | null;
  latestStage: F1ReminderStage | null;
  next: { stage: F1ReminderStage | "idle"; at: Date | null; waitingForResults: boolean };
  /** Deadline for checking published results, when available. */
  resultsGiveUpAt: Date | null;
  /** Only set while the results check still lies in the future. */
  resultsCheckStartsAt: Date | null;
};

export type F1StatusInput = {
  enabled: boolean;
  channelId: string | null;
  roleId: string | null;
  hasPredictionUrl: boolean;
  timezone: string;
  testMode: boolean;
  lastStageSent: F1ReminderStage | null;
  storedMeetingId: string | null;
  activeMessageId: string | null;
  meeting: F1StatusMeeting | null;
};

export function buildF1StatusEmbed(input: F1StatusInput): EmbedBuilder {
  const isOn = yesNo(input.enabled);
  const embed = brandEmbed({
    title: "F1-herinneringen",
    description: `Stel kanaal, rol en voorspellingslink in via ${botSettingsLink()}.`,
    color: F1_EMBED_COLOR,
    footer: "F1",
  }).addFields({
    name: "Instellingen",
    value: [
      `Ingeschakeld: **${isOn}**`,
      `Kanaal: ${channelMention(input.channelId)}`,
      `Rol: ${roleMention(input.roleId)}`,
      `Voorspellingslink ingesteld: **${yesNo(input.hasPredictionUrl)}**`,
      `Tijdzone: **${input.timezone}**`,
    ].join("\n"),
  });

  const meeting = input.meeting;
  if (meeting) {
    const gp = [
      `**${meeting.name}**`,
      `Kwalificatie: ${maybeDate(meeting.qualifyingAt)}`,
      `Deadline voorspellingen: ${maybeDate(meeting.predictionDeadline)}`,
    ];
    if (meeting.sprintAt) gp.push(`Sprint: ${formatDiscordDateTime(meeting.sprintAt)}`);
    gp.push(`Race: ${maybeDate(meeting.raceAt)}`);
    embed.addFields({ name: "Volgende Grand Prix", value: gp.join("\n") });

    const plan = [
      `Huidige fase: **${meeting.latestStage ? F1_STAGE_LABELS[meeting.latestStage] : "geen"}**`,
      `Volgende fase: **${F1_STAGE_LABELS[meeting.next.stage]}**`,
    ];
    if (meeting.next.at) plan.push(`Volgende actie: ${formatDiscordDateTime(meeting.next.at)}`);
    if (meeting.next.waitingForResults && meeting.resultsGiveUpAt) {
      plan.push(`Wachten op de uitslag tot ${formatDiscordDateTime(meeting.resultsGiveUpAt)}`);
    } else if (meeting.resultsCheckStartsAt) {
      plan.push(`Uitslagcontrole start ${formatDiscordDateTime(meeting.resultsCheckStartsAt)}`);
    }
    embed.addFields({ name: "Planning", value: plan.join("\n") });
  } else {
    embed.addFields({ name: "Volgende Grand Prix", value: "Geen Grand Prix gepland." });
  }

  const lastSent = input.lastStageSent ? F1_STAGE_LABELS[input.lastStageSent] : "geen";
  const storedId = input.storedMeetingId ? `\`${input.storedMeetingId}\`` : "geen";
  const activeId = input.activeMessageId ? `\`${input.activeMessageId}\`` : "geen";
  embed.addFields({
    name: "Diagnose",
    value: [
      `Testmodus: ${yesNo(input.testMode)}`,
      `Laatst verstuurd: ${lastSent}`,
      `Huidige Grand Prix: ${meeting ? `\`${meeting.id}\`` : "geen"}`,
      `Opgeslagen Grand Prix: ${storedId}`,
      `Actief bericht: ${activeId}`,
    ].join("\n"),
  });

  return embed;
}

export function buildChannelSyncEmbed(input: { synced: number; removed: number }): EmbedBuilder {
  const lines = [`**${input.synced}** ${input.synced === 1 ? "kanaal" : "kanalen"} gesynchroniseerd.`];
  if (input.removed > 0) lines.push(`**${input.removed}** ${input.removed === 1 ? "verwijderd kanaal" : "verwijderde kanalen"} opgeruimd.`);
  return brandEmbed({
    title: "Kanalen gesynchroniseerd",
    description: lines.join("\n"),
    color: STATUS_COLORS.success,
    footer: "Statistieken",
  });
}

export function buildMemberSyncEmbed(input: { humans: number; bots: number }): EmbedBuilder {
  const lines = [`**${input.humans}** ${input.humans === 1 ? "lid" : "leden"} gesynchroniseerd.`];
  if (input.bots > 0) {
    lines.push(`**${input.bots}** ${input.bots === 1 ? "bot" : "bots"} opgeslagen, maar uitgesloten van de statistieken.`);
  }
  return brandEmbed({
    title: "Leden gesynchroniseerd",
    description: lines.join("\n"),
    color: STATUS_COLORS.success,
    footer: "Statistieken",
  });
}

export function buildBackfillEmbed(input: {
  processed: number;
  channels: number;
  failedChannels: string[];
}): EmbedBuilder {
  const lines = [`**${input.processed}** ${input.processed === 1 ? "bericht" : "berichten"} verwerkt in **${input.channels}** ${input.channels === 1 ? "kanaal" : "kanalen"}.`];
  const failed = input.failedChannels.length > 0;
  if (failed) {
    const shown = input.failedChannels.slice(0, 10).map((name) => `#${name}`);
    const extra = input.failedChannels.length - shown.length;
    lines.push(
      "",
      `Deze kanalen konden niet (volledig) worden ingelezen: ${shown.join(", ")}${extra > 0 ? ` en nog ${extra} andere` : ""}.`,
      "Details staan in de botlogs."
    );
  }
  return brandEmbed({
    title: "Berichtgeschiedenis ingelezen",
    description: lines.join("\n"),
    color: failed ? STATUS_COLORS.warn : STATUS_COLORS.success,
    footer: "Statistieken",
  });
}

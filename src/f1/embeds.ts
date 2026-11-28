import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type EmbedBuilder,
  time,
  TimestampStyles,
} from "discord.js";
import { brandEmbed, formatDiscordDateTime } from "../embeds.js";
import { F1_EMBED_COLOR, F1_STATS_CUSTOM_ID_PREFIX, F1_STATS_PREVIEW_CUSTOM_ID } from "./config.js";
import { usableSprint } from "./schedule.js";
import type { F1Meeting, F1RaceResults, F1ReminderStage, F1StageSchedule } from "./types.js";

const COUNTRY_TO_ISO: Record<string, string> = {
  Australia: "AU",
  Austria: "AT",
  Azerbaijan: "AZ",
  Bahrain: "BH",
  Belgium: "BE",
  Brazil: "BR",
  Canada: "CA",
  China: "CN",
  Hungary: "HU",
  Italy: "IT",
  Japan: "JP",
  Mexico: "MX",
  Monaco: "MC",
  Netherlands: "NL",
  Qatar: "QA",
  "Saudi Arabia": "SA",
  Singapore: "SG",
  Spain: "ES",
  UAE: "AE",
  "United Arab Emirates": "AE",
  UK: "GB",
  "United Kingdom": "GB",
  USA: "US",
  "United States": "US",
};

export type F1MessagePayload = {
  content: string;
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
};

function countryIso(countryName: string, countryCode: string | null): string | null {
  const mapped = COUNTRY_TO_ISO[countryName];
  if (mapped) return mapped.toLowerCase();
  if (countryCode && countryCode.length === 2) return countryCode.toLowerCase();
  return null;
}

function applyFlag(embed: EmbedBuilder, meeting: F1Meeting): void {
  const iso = countryIso(meeting.country, meeting.countryCode);
  if (iso) embed.setThumbnail(`https://flagcdn.com/w160/${iso}.png`);
}

function predictionButton(predictionUrl: string | null): ActionRowBuilder<ButtonBuilder>[] {
  if (!predictionUrl) return [];
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel("🏁 Voorspellingen invullen")
        .setURL(predictionUrl)
    ),
  ];
}

function statsButton(meetingKey: number, preview: boolean): ActionRowBuilder<ButtonBuilder>[] {
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(preview ? F1_STATS_PREVIEW_CUSTOM_ID : `${F1_STATS_CUSTOM_ID_PREFIX}${meetingKey}`)
        .setStyle(ButtonStyle.Secondary)
        .setLabel("📊 Meer statistieken")
    ),
  ];
}

function reminderFields(schedule: F1StageSchedule, meeting: F1Meeting) {
  const fields: { name: string; value: string; inline: boolean }[] = [];
  if (schedule.predictionDeadline) {
    fields.push({
      name: "Deadline voorspellingen",
      value: formatDiscordDateTime(schedule.predictionDeadline),
      inline: false,
    });
  }
  if (meeting.qualifying && !meeting.qualifying.cancelled) {
    fields.push({
      name: "Kwalificatie",
      value: formatDiscordDateTime(meeting.qualifying.dateStart),
      inline: true,
    });
  }
  if (meeting.race && !meeting.race.cancelled) {
    fields.push({
      name: "Race",
      value: formatDiscordDateTime(meeting.race.dateStart),
      inline: true,
    });
  }
  const sprint = usableSprint(meeting);
  if (sprint) {
    fields.push({
      name: "Sprint",
      value: formatDiscordDateTime(sprint.dateStart),
      inline: true,
    });
  }
  return fields;
}

export function buildReminderPayload(options: {
  stage: Exclude<F1ReminderStage, "results">;
  meeting: F1Meeting;
  schedule: F1StageSchedule;
  roleId: string;
  predictionUrl: string | null;
  now?: Date;
  test?: boolean;
}): F1MessagePayload {
  const { stage, meeting, schedule, roleId, predictionUrl, test } = options;
  const now = options.now ?? new Date();
  const embed = brandEmbed({ color: F1_EMBED_COLOR, footer: "F1", timestamp: true });
  applyFlag(embed, meeting);

  const roleMention = `<@&${roleId}>`;
  const prefix = test ? "(test) " : "";
  let content: string;
  let title: string;
  let description: string;

  if (stage === "predictions_open") {
    content = `${roleMention} ${prefix}De voorspellingen voor de **${meeting.name}** zijn open.`;
    title = `${meeting.name} — voorspellingen zijn open`;
    description = "Vul je voorspellingen in vóór de kwalificatie.";
  } else if (stage === "final_prediction") {
    content = `${roleMention} ${prefix}Niet vergeten: de voorspellingen voor de **${meeting.name}** sluiten bijna.`;
    title = `${meeting.name} — voorspellingen sluiten bijna`;
    description = schedule.predictionDeadline
      ? `Deadline: ${formatDiscordDateTime(schedule.predictionDeadline)}`
      : "De voorspellingen sluiten zo.";
  } else {
    content = `${roleMention} ${prefix}De race van de **${meeting.name}** begint over 1 uur.`;
    title = `${meeting.name} — race begint over 1 uur`;
    const deadlinePassed =
      !schedule.predictionDeadline || now.getTime() >= schedule.predictionDeadline.getTime();
    description = deadlinePassed
      ? "Voorspellingen zijn gesloten."
      : "Laatste kans als je nog niet voorspeld hebt.";
  }

  embed.setTitle(title).setDescription(description).addFields(reminderFields(schedule, meeting));

  const url = predictionUrl;
  if (!url && (stage === "predictions_open" || stage === "final_prediction")) {
    console.warn("f1 reminder: prediction URL is not configured; set it in dashboard bot settings or F1_PREDICTION_URL.");
  }

  return {
    content,
    embeds: [embed],
    components: predictionButton(url),
  };
}

function line(position: number, name: string, team: string | null, extra?: string): string {
  const teamBit = team ? ` — ${team}` : "";
  const extraBit = extra ? ` (${extra})` : "";
  return `**P${position}** ${name}${teamBit}${extraBit}`;
}

export function buildResultsPayload(options: {
  meeting: F1Meeting;
  results: F1RaceResults;
  preview?: boolean;
}): F1MessagePayload {
  const { meeting, results, preview } = options;
  const embed = brandEmbed({
    color: F1_EMBED_COLOR,
    title: preview ? `${meeting.name} — TEST: voorbeelduitslag` : `${meeting.name} — uitslag`,
    footer: preview ? "F1 · TEST — voorbeelddata, geen officiële uitslag" : "F1",
    timestamp: true,
  });
  if (meeting.race && !meeting.race.cancelled) {
    embed.setDescription(`Race verreden op ${time(meeting.race.dateStart, TimestampStyles.LongDate)}`);
  }
  applyFlag(embed, meeting);

  const top5 = results.classification.filter((row) => row.position != null).slice(0, 5);
  if (top5.length > 0) {
    embed.addFields({
      name: "Uitslag",
      value: top5
        .map((row) => line(row.position!, row.name, row.team))
        .join("\n")
        .slice(0, 1024),
      inline: false,
    });
  }

  const stats: string[] = [];
  if (results.fastestLap) {
    const team = results.fastestLap.team ? ` (${results.fastestLap.team})` : "";
    stats.push(`Snelste ronde: **${results.fastestLap.name}**${team} — ${results.fastestLap.timeLabel}`);
  }
  if (results.biggestGain) {
    stats.push(
      `Grootste winst: **${results.biggestGain.driver}** P${results.biggestGain.grid} → P${results.biggestGain.finish} (+${results.biggestGain.places})`
    );
  }
  if (results.biggestLoss) {
    stats.push(
      `Grootste verlies: **${results.biggestLoss.driver}** P${results.biggestLoss.grid} → P${results.biggestLoss.finish} (${results.biggestLoss.places})`
    );
  }
  if (results.dnfs.length > 0) {
    const names = results.dnfs.map((row) => row.name).join(", ");
    stats.push(`DNF/DNS/DSQ: ${names}`);
  }
  if (stats.length > 0) {
    embed.addFields({ name: "Hoogtepunten", value: stats.join("\n").slice(0, 1024), inline: false });
  }

  const drivers = results.driverStandings.slice(0, 5);
  if (drivers.length > 0) {
    embed.addFields({
      name: "Rijderskampioenschap",
      value: drivers
        .map((row) => `**P${row.position}** ${row.name} — ${row.points} ptn`)
        .join("\n")
        .slice(0, 1024),
      inline: false,
    });
  }

  const teams = results.constructorStandings.slice(0, 3);
  if (teams.length > 0) {
    embed.addFields({
      name: "Constructeurskampioenschap",
      value: teams
        .map((row) => `**P${row.position}** ${row.name} — ${row.points} ptn`)
        .join("\n")
        .slice(0, 1024),
      inline: false,
    });
  }

  return {
    content: "",
    embeds: [embed],
    components: statsButton(meeting.meetingKey, Boolean(preview)),
  };
}

export function buildExtraStatsEmbed(results: F1RaceResults): EmbedBuilder {
  const embed = brandEmbed({
    color: F1_EMBED_COLOR,
    title: `${results.meetingName} — meer statistieken`,
    footer: "F1",
    timestamp: true,
  });

  if (results.classification.length > 0) {
    const order = results.classification
      .map((row) => {
        const pos = row.position != null ? `P${row.position}` : "—";
        const grid = row.grid != null ? ` (start P${row.grid})` : "";
        const status = row.statusText ? ` ${row.statusText}` : "";
        const team = row.team ? ` — ${row.team}` : "";
        return `${pos} ${row.name}${team}${grid}${status}`;
      })
      .join("\n")
      .slice(0, 1024);
    embed.addFields({ name: "Volledige uitslag", value: order || "niet beschikbaar", inline: false });
  }

  if (results.fastestLap) {
    const lap = results.fastestLap.lapNumber != null ? ` (ronde ${results.fastestLap.lapNumber})` : "";
    embed.addFields({
      name: "Snelste ronde",
      value: `${results.fastestLap.name} — ${results.fastestLap.timeLabel}${lap}`,
      inline: false,
    });
  }

  if (results.pitStops.length > 0) {
    embed.addFields({
      name: "Pitstops",
      value: results.pitStops
        .map((row) => `${row.driver}: ${row.stops}`)
        .join("\n")
        .slice(0, 1024),
      inline: false,
    });
  }

  if (results.dnfs.length > 0) {
    embed.addFields({
      name: "Uitgevallen",
      value: results.dnfs
        .map((row) => `${row.name}${row.statusText ? ` (${row.statusText})` : ""}`)
        .join("\n")
        .slice(0, 1024),
      inline: false,
    });
  }

  return embed;
}

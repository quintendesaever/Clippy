import {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { Command } from "../types/command.js";
import { getGuildTimezone } from "../stats/helpers.js";
import { botSettingsLink, formatDiscordDateTime } from "../embeds.js";
import { buildF1StatusEmbed, F1_STAGE_LABELS, type F1StatusMeeting } from "../admin/replyEmbeds.js";
import { getF1Timing, isF1TestMode, TEST_F1_TIMING } from "../f1/config.js";
import { resolvePredictionUrl } from "../f1/predictionUrl.js";
import { getF1ReminderSettings } from "../f1/reminderStorage.js";
import { fetchSeasonMeetings, findActiveMeeting, usableQualifying, usableRace } from "../f1/schedule.js";
import {
  buildStageSchedule,
  latestRelevantStage,
  nextScheduledAction,
} from "../f1/stages.js";
import {
  F1_TEST_STAGES,
  isF1TestStage,
  resolveMeetingForPreview,
  sendF1TestPreview,
} from "../f1/testPreview.js";

function fmt(date: Date | null | undefined): string {
  return date ? formatDiscordDateTime(date) : "onbekend";
}

async function handleStatus(interaction: ChatInputCommandInteraction) {
  const guildId = interaction.guildId!;
  const settings = await getF1ReminderSettings(guildId);
  const timing = getF1Timing();
  const now = new Date();
  const meetings = await fetchSeasonMeetings(now);
  const meeting = findActiveMeeting(meetings, now, timing);
  const timezone = await getGuildTimezone(guildId);
  const predictionUrl = resolvePredictionUrl(settings?.prediction_url, process.env.F1_PREDICTION_URL);

  let statusMeeting: F1StatusMeeting | null = null;
  if (meeting) {
    const schedule = buildStageSchedule(meeting, timing);
    const next = nextScheduledAction(
      now,
      schedule,
      settings?.last_stage_sent ?? null,
      settings?.current_meeting_id ?? null
    );
    statusMeeting = {
      id: meeting.id,
      name: meeting.name,
      qualifyingAt: usableQualifying(meeting)?.dateStart ?? null,
      predictionDeadline: schedule.predictionDeadline,
      sprintAt: meeting.sprint && !meeting.sprint.cancelled ? meeting.sprint.dateStart : null,
      raceAt: usableRace(meeting)?.dateStart ?? null,
      latestStage: latestRelevantStage(now, schedule),
      next: { stage: next.stage, at: next.at, waitingForResults: next.waitingForResults },
      resultsGiveUpAt: schedule.resultsGiveUpAt,
      resultsCheckStartsAt:
        schedule.resultsCheckAt && now.getTime() < schedule.resultsCheckAt.getTime()
          ? schedule.resultsCheckAt
          : null,
    };
  }

  const embed = buildF1StatusEmbed({
    enabled: Boolean(settings?.enabled),
    channelId: settings?.channel_id ?? null,
    roleId: settings?.role_id ?? null,
    hasPredictionUrl: Boolean(predictionUrl),
    timezone,
    testMode: isF1TestMode(),
    lastStageSent: settings?.last_stage_sent ?? null,
    storedMeetingId: settings?.current_meeting_id ?? null,
    activeMessageId: settings?.active_message_id ?? null,
    meeting: statusMeeting,
  });
  await interaction.editReply({ embeds: [embed] });
}

async function handleTestSchedule(interaction: ChatInputCommandInteraction) {
  const guildId = interaction.guildId!;
  const timezone = await getGuildTimezone(guildId);
  const now = new Date();
  const meeting = await resolveMeetingForPreview(now);
  if (!meeting) {
    await interaction.editReply("Er is geen Grand Prix gevonden om te beschrijven.");
    return;
  }

  const real = buildStageSchedule(meeting);
  const compressed = buildStageSchedule(meeting, TEST_F1_TIMING);
  const parts = [
    `**${meeting.name}** — zo test je zonder op het echte raceweekend te wachten`,
    "",
    "Direct een voorbeeld in Discord (aanbevolen):",
    "`/f1-reminder test-send stage:predictions_open`",
    "`/f1-reminder test-send stage:final_prediction`",
    "`/f1-reminder test-send stage:race_soon`",
    "`/f1-reminder test-send stage:results`",
    "Deze gebruiken de echte cyclus (oud bericht verwijderen, nieuw versturen, opslaan), vermelden de rol bij herinneringen en markeren de echte planning **niet** als verstuurd.",
    "",
    `Echte planning (tijdzone ${timezone}):`,
    `• Voorspellingen open: ${fmt(real.predictionsOpenAt)}`,
    `• Laatste herinnering: ${fmt(real.finalPredictionAt)}`,
    `• Deadline voorspellingen: ${fmt(real.predictionDeadline)}`,
    `• Race begint bijna: ${fmt(real.raceSoonAt)}`,
    `• Uitslagcontrole: ${fmt(real.resultsCheckAt)}`,
    "",
    "`F1_REMINDER_TEST=1` verkort alleen de wacht- en offsettijden. Het verplaatst deze Grand Prix **niet** naar vandaag, dus de job wacht nog steeds op de echte sessietijden. Zet het niet aan in productie als je de echte vensters van 3 dagen en 3 uur wilt houden.",
    "",
    `Verkorte offsets op dezelfde datums (niet verschoven): open ${fmt(compressed.predictionsOpenAt)}, laatste herinnering ${fmt(compressed.finalPredictionAt)}.`,
  ];
  await interaction.editReply({ content: parts.join("\n") });
}

const f1Reminder: Command = {
  data: new SlashCommandBuilder()
    .setName("f1-reminder")
    .setDescription("Bekijk en test de F1-herinneringen (instellingen staan in het dashboard).")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub.setName("status").setDescription("Toon de F1-instellingen en de status van de planning.")
    )
    .addSubcommand((sub) =>
      sub
        .setName("test-schedule")
        .setDescription("Leg uit hoe je elke F1-fase test zonder op een raceweekend te wachten.")
    )
    .addSubcommand((sub) =>
      sub
        .setName("test-send")
        .setDescription("Toon een voorbeeld van een herinnering in het F1-kanaal zonder de planning te wijzigen.")
        .addStringOption((opt) =>
          opt
            .setName("stage")
            .setDescription("Welke fase je wilt testen (standaard: voorspellingen open)")
            .addChoices(
              { name: F1_STAGE_LABELS.predictions_open, value: "predictions_open" },
              { name: F1_STAGE_LABELS.final_prediction, value: "final_prediction" },
              { name: F1_STAGE_LABELS.race_soon, value: "race_soon" },
              { name: F1_STAGE_LABELS.results, value: "results" }
            )
        )
    ),
  async execute(interaction) {
    if (!interaction.isChatInputCommand() || !interaction.guild || !interaction.guildId) {
      await interaction.reply({
        content: "Dit commando werkt alleen in een server.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guildId;

    if (sub === "status") {
      await handleStatus(interaction);
      return;
    }

    if (sub === "test-schedule") {
      await handleTestSchedule(interaction);
      return;
    }

    if (sub === "test-send") {
      const rawStage = interaction.options.getString("stage") ?? "predictions_open";
      if (!isF1TestStage(rawStage)) {
        await interaction.editReply(`Onbekende fase. Kies er één uit: ${F1_TEST_STAGES.join(", ")}.`);
        return;
      }

      const result = await sendF1TestPreview({
        client: interaction.client,
        guildId,
        stage: rawStage,
      });
      if (!result.ok) {
        const hints: Record<string, string> = {
          channel_and_role_required: `Stel eerst een kanaal en een rol in via ${botSettingsLink()}.`,
          no_meeting: "Er is geen Grand Prix gevonden om te previewen.",
        };
        const hint = hints[result.reason];
        if (!hint) console.error("f1-reminder: test-send failed", result.reason);
        await interaction.editReply(hint ?? "Het testbericht kon niet worden verstuurd. Probeer het later opnieuw.");
        return;
      }

      const labels: Record<string, string> = F1_STAGE_LABELS;
      const previous = result.previousStage ? (labels[result.previousStage] ?? result.previousStage) : "geen";
      await interaction.editReply(
        `Voorbeeld van **${F1_STAGE_LABELS[rawStage]}** verstuurd voor **${result.meetingName}** in het F1-kanaal (bericht \`${result.messageId}\`). De echte planning blijft ongewijzigd (laatste fase: ${previous}).`
      );
      return;
    }

    await interaction.editReply("Onbekend subcommando. Kies het commando opnieuw uit de lijst.");
  },
};

export default f1Reminder;

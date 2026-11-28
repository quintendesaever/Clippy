import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BotSettingsPayload } from "../dashboard/botSettings.js";
import { STATUS_COLORS } from "../embeds.js";
import { F1_EMBED_COLOR } from "../f1/config.js";
import {
  buildBackfillEmbed,
  buildChannelSyncEmbed,
  buildConfigEmbed,
  buildF1StatusEmbed,
  buildMemberSyncEmbed,
  type F1StatusInput,
} from "./replyEmbeds.js";

function fieldValue(embed: { data: { fields?: { name: string; value: string }[] } }, name: string): string {
  const field = embed.data.fields?.find((f) => f.name === name);
  assert.ok(field, `missing field ${name}`);
  return field.value;
}

const settings: BotSettingsPayload = {
  timezone: "Europe/Brussels",
  f1: { enabled: true, channelId: "1", roleId: "2", predictionUrl: null },
  library: { enabled: true, channelId: "111", openMinutes: 480, closeMinutes: 1320 },
  logging: {
    enabled: false,
    channelId: null,
    logMembers: true,
    logRoles: false,
    logChannels: true,
    logBotConfig: false,
    logCommandErrors: true,
  },
  channels: [],
  roles: [],
};

const f1Base: F1StatusInput = {
  enabled: true,
  channelId: "10",
  roleId: "20",
  hasPredictionUrl: true,
  timezone: "Europe/Brussels",
  testMode: false,
  lastStageSent: "predictions_open",
  storedMeetingId: "meeting-1",
  activeMessageId: null,
  meeting: null,
};

describe("reply embeds", () => {
  it("config embed uses Dutch labels, Aan/Uit marks and a Beheer → Bot link", () => {
    const embed = buildConfigEmbed(settings);
    assert.equal(embed.data.title, "Clippy-instellingen");
    assert.equal(embed.data.footer?.text, "Clippy · Instellingen");
    assert.equal(fieldValue(embed, "Tijdzone"), "Europe/Brussels");
    assert.equal(fieldValue(embed, "Bibliotheek"), "✅ Aan\nKanaal: <#111>\nUren: 08:00–22:00");
    assert.equal(fieldValue(embed, "Logging"), "❌ Uit\nLogkanaal: niet ingesteld");
    assert.equal(
      fieldValue(embed, "Logcategorieën"),
      "✅ Leden\n❌ Rollen\n✅ Kanalen\n❌ Bot-instellingen\n✅ Commandofouten"
    );
    const f1 = fieldValue(embed, "F1-herinneringen");
    assert.match(f1, /`\/f1-reminder status` of \[Beheer → Bot\]\(.+\/admin\/bot\)/);
  });

  it("f1 status embed groups settings, next Grand Prix and planning with Discord timestamps", () => {
    const at = new Date("2026-05-01T12:00:00Z");
    const embed = buildF1StatusEmbed({
      ...f1Base,
      meeting: {
        id: "meeting-1",
        name: "Monaco Grand Prix",
        qualifyingAt: at,
        predictionDeadline: at,
        sprintAt: at,
        raceAt: at,
        latestStage: "final_prediction",
        next: { stage: "race_soon", at, waitingForResults: false },
        resultsGiveUpAt: null,
        resultsCheckStartsAt: at,
      },
    });
    const unix = Math.floor(at.getTime() / 1000);
    assert.equal(embed.data.color, F1_EMBED_COLOR);
    assert.equal(embed.data.footer?.text, "Clippy · F1");
    assert.match(embed.data.description ?? "", /^Stel kanaal, rol en voorspellingslink in via \[Beheer → Bot\]/);

    const settingsField = fieldValue(embed, "Instellingen");
    assert.match(settingsField, /Ingeschakeld: \*\*ja\*\*/);
    assert.match(settingsField, /Kanaal: <#10>/);
    assert.match(settingsField, /Rol: <@&20>/);
    assert.match(settingsField, /Voorspellingslink ingesteld: \*\*ja\*\*/);

    const gp = fieldValue(embed, "Volgende Grand Prix");
    assert.match(gp, /\*\*Monaco Grand Prix\*\*/);
    assert.match(gp, new RegExp(`Kwalificatie: <t:${unix}:F> \\(<t:${unix}:R>\\)`));
    assert.match(gp, /Deadline voorspellingen: <t:/);
    assert.match(gp, /Sprint: <t:/);
    assert.match(gp, /Race: <t:/);

    const plan = fieldValue(embed, "Planning");
    assert.match(plan, /Huidige fase: \*\*Laatste herinnering\*\*/);
    assert.match(plan, /Volgende fase: \*\*Race begint bijna\*\*/);
    assert.match(plan, /Volgende actie: <t:/);
    assert.match(plan, /Uitslagcontrole start <t:/);

    const diag = fieldValue(embed, "Diagnose");
    assert.match(diag, /Testmodus: nee/);
    assert.match(diag, /Laatst verstuurd: Voorspellingen open/);
    assert.match(diag, /Opgeslagen Grand Prix: `meeting-1`/);
    assert.match(diag, /Huidige Grand Prix: `meeting-1`/);
    const waiting = buildF1StatusEmbed({
      ...f1Base,
      meeting: { id: "meeting-2", name: "GP", qualifyingAt: null, predictionDeadline: null, sprintAt: null,
        raceAt: null, latestStage: null, next: { stage: "idle", at: null, waitingForResults: true },
        resultsGiveUpAt: at, resultsCheckStartsAt: null },
    });
    assert.match(fieldValue(waiting, "Planning"), /Volgende fase: \*\*Niets gepland\*\*/);
    assert.match(fieldValue(waiting, "Planning"), new RegExp(`Wachten op de uitslag tot <t:${unix}:F>`));
    assert.match(fieldValue(waiting, "Diagnose"), /Huidige Grand Prix: `meeting-2`/);
  });

  it("f1 status embed says when no Grand Prix is planned", () => {
    const embed = buildF1StatusEmbed({ ...f1Base, enabled: false, channelId: null, roleId: null, hasPredictionUrl: false });
    assert.equal(fieldValue(embed, "Volgende Grand Prix"), "Geen Grand Prix gepland.");
    assert.equal(embed.data.fields?.some((f) => f.name === "Planning"), false);
    const settingsField = fieldValue(embed, "Instellingen");
    assert.match(settingsField, /Ingeschakeld: \*\*nee\*\*/);
    assert.match(settingsField, /Kanaal: niet ingesteld/);
    assert.match(settingsField, /Voorspellingslink ingesteld: \*\*nee\*\*/);
  });

  it("channel sync embed reports synced and removed channels", () => {
    const embed = buildChannelSyncEmbed({ synced: 12, removed: 2 });
    assert.equal(embed.data.footer?.text, "Clippy · Statistieken");
    assert.equal(embed.data.color, STATUS_COLORS.success);
    assert.match(embed.data.description ?? "", /\*\*12\*\* kanalen gesynchroniseerd/);
    assert.match(embed.data.description ?? "", /\*\*2\*\* verwijderde kanalen opgeruimd/);
    assert.doesNotMatch(buildChannelSyncEmbed({ synced: 3, removed: 0 }).data.description ?? "", /opgeruimd/);
    assert.equal(buildChannelSyncEmbed({ synced: 1, removed: 1 }).data.description, "**1** kanaal gesynchroniseerd.\n**1** verwijderd kanaal opgeruimd.");
  });

  it("member sync embed mentions bots excluded from stats", () => {
    const embed = buildMemberSyncEmbed({ humans: 40, bots: 3 });
    assert.equal(embed.data.footer?.text, "Clippy · Statistieken");
    assert.match(embed.data.description ?? "", /\*\*40\*\* leden gesynchroniseerd/);
    assert.match(embed.data.description ?? "", /\*\*3\*\* bots opgeslagen, maar uitgesloten van de statistieken/);
    assert.doesNotMatch(buildMemberSyncEmbed({ humans: 5, bots: 0 }).data.description ?? "", /bots/);
    assert.equal(buildMemberSyncEmbed({ humans: 1, bots: 1 }).data.description, "**1** lid gesynchroniseerd.\n**1** bot opgeslagen, maar uitgesloten van de statistieken.");
  });

  it("backfill embed lists failed channels without raw error text", () => {
    const ok = buildBackfillEmbed({ processed: 1500, channels: 8, failedChannels: [] });
    assert.equal(ok.data.color, STATUS_COLORS.success);
    assert.match(ok.data.description ?? "", /\*\*1500\*\* berichten verwerkt in \*\*8\*\* kanalen/);

    const warn = buildBackfillEmbed({ processed: 10, channels: 8, failedChannels: ["algemeen", "memes"] });
    assert.equal(warn.data.color, STATUS_COLORS.warn);
    assert.equal(warn.data.footer?.text, "Clippy · Statistieken");
    const description = warn.data.description ?? "";
    assert.match(description, /#algemeen, #memes/);
    assert.match(description, /Details staan in de botlogs\./);
    assert.equal(description, "**10** berichten verwerkt in **8** kanalen.\n\nDeze kanalen konden niet (volledig) worden ingelezen: #algemeen, #memes.\nDetails staan in de botlogs.");
    const many = buildBackfillEmbed({ processed: 1, channels: 1, failedChannels: Array.from({ length: 12 }, (_, i) => `kanaal${i + 1}`) });
    assert.match(many.data.description ?? "", /^\*\*1\*\* bericht verwerkt in \*\*1\*\* kanaal\./);
    assert.match(many.data.description ?? "", /#kanaal10 en nog 2 andere\./);
    assert.doesNotMatch(many.data.description ?? "", /#kanaal11/);
  });
});

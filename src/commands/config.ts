import {
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { Command } from "../types/command.js";
import {
  applyBotSettingsPatch,
  loadBotSettingsPayload,
  type BotSettingsLogging,
  type BotSettingsPatch,
} from "../dashboard/botSettings.js";
import {
  formatDiscordApiError,
  hasRequiredPermissions,
  missingUserPermissionMessage,
  replyEphemeral,
  requireGuild,
  resolveGuildMember,
} from "../admin/discordPerms.js";
import { buildConfigEmbed } from "../admin/replyEmbeds.js";

const LOGGING_CATEGORY_PATCH: Record<
  string,
  keyof Pick<
    BotSettingsLogging,
    "logMembers" | "logRoles" | "logChannels" | "logBotConfig" | "logCommandErrors"
  >
> = {
  members: "logMembers",
  roles: "logRoles",
  channels: "logChannels",
  bot_config: "logBotConfig",
  command_errors: "logCommandErrors",
};

function actorOf(interaction: ChatInputCommandInteraction) {
  return { id: interaction.user.id, tag: interaction.user.tag };
}

async function applyPatch(
  interaction: ChatInputCommandInteraction,
  guildId: string,
  patch: BotSettingsPatch
): Promise<void> {
  const result = await applyBotSettingsPatch(guildId, interaction.client, patch, {
    actor: actorOf(interaction),
  });
  if (!result.ok) {
    await interaction.editReply(result.error);
    return;
  }
  await interaction.editReply({ embeds: [buildConfigEmbed(result.settings)] });
}

const config: Command = {
  data: new SlashCommandBuilder()
    .setName("config")
    .setDescription("Bekijk of wijzig de instellingen van Clippy.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addSubcommand((sub) => sub.setName("show").setDescription("Toon de huidige instellingen van Clippy."))
    .addSubcommand((sub) =>
      sub
        .setName("timezone")
        .setDescription("Stel de tijdzone van de server in.")
        .addStringOption((opt) =>
          opt
            .setName("iana")
            .setDescription("IANA-tijdzone, bijvoorbeeld Europe/Brussels")
            .setRequired(true)
        )
    )
    .addSubcommandGroup((group) =>
      group
        .setName("logging")
        .setDescription("Beheer de logging van serveractiviteit.")
        .addSubcommand((sub) => sub.setName("enable").setDescription("Zet de logging aan."))
        .addSubcommand((sub) => sub.setName("disable").setDescription("Zet de logging uit."))
        .addSubcommand((sub) =>
          sub
            .setName("channel")
            .setDescription("Kies het kanaal waar de logs worden geplaatst.")
            .addChannelOption((opt) =>
              opt
                .setName("channel")
                .setDescription("Tekst- of aankondigingskanaal voor de logs")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setRequired(true)
            )
        )
        .addSubcommand((sub) =>
          sub
            .setName("category")
            .setDescription("Zet één logcategorie aan of uit.")
            .addStringOption((opt) =>
              opt
                .setName("name")
                .setDescription("Welke categorie je wilt wijzigen")
                .setRequired(true)
                .addChoices(
                  { name: "Leden", value: "members" },
                  { name: "Rollen", value: "roles" },
                  { name: "Kanalen", value: "channels" },
                  { name: "Bot-instellingen", value: "bot_config" },
                  { name: "Commandofouten", value: "command_errors" }
                )
            )
            .addStringOption((opt) =>
              opt
                .setName("state")
                .setDescription("Aan of uit")
                .setRequired(true)
                .addChoices({ name: "Aan", value: "on" }, { name: "Uit", value: "off" })
            )
        )
    ),
  async execute(interaction) {
    const guild = requireGuild(interaction);
    if (!guild.ok) {
      await replyEphemeral(interaction, guild.message);
      return;
    }

    const member = await resolveGuildMember(interaction);
    const userPerms = member?.permissions ?? interaction.memberPermissions;
    if (!hasRequiredPermissions(userPerms, [PermissionFlagsBits.ManageGuild])) {
      await replyEphemeral(interaction, missingUserPermissionMessage("Server beheren"));
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const group = interaction.options.getSubcommandGroup(false);
      const sub = interaction.options.getSubcommand();

      if (group === "logging") {
        if (sub === "enable") {
          await applyPatch(interaction, guild.guildId, { logging: { enabled: true } });
          return;
        }
        if (sub === "disable") {
          await applyPatch(interaction, guild.guildId, { logging: { enabled: false } });
          return;
        }
        if (sub === "channel") {
          const logChannel = interaction.options.getChannel("channel", true);
          await applyPatch(interaction, guild.guildId, { logging: { channelId: logChannel.id } });
          return;
        }
        if (sub === "category") {
          const name = interaction.options.getString("name", true);
          const state = interaction.options.getString("state", true);
          const key = LOGGING_CATEGORY_PATCH[name];
          if (!key) {
            await interaction.editReply("Onbekende logcategorie.");
            return;
          }
          await applyPatch(interaction, guild.guildId, { logging: { [key]: state === "on" } });
          return;
        }
      }

      if (sub === "show") {
        const settings = await loadBotSettingsPayload(guild.guildId, interaction.client);
        await interaction.editReply({ embeds: [buildConfigEmbed(settings)] });
        return;
      }

      if (sub === "timezone") {
        const iana = interaction.options.getString("iana", true);
        await applyPatch(interaction, guild.guildId, { timezone: iana });
        return;
      }

      await interaction.editReply("Onbekend subcommando. Kies het commando opnieuw uit de lijst.");
    } catch (err) {
      console.error("config: command failed", err);
      const mapped = formatDiscordApiError(err);
      await interaction.editReply(mapped ?? "Instellingen bijwerken mislukt. Probeer het later opnieuw.");
    }
  },
};

export default config;

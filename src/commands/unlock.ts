import { PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import type { Command } from "../types/command.js";
import { logBotAction } from "../audit/events.js";
import {
  checkBotChannelPermission,
  checkUserChannelPermission,
  formatDiscordApiError,
  isLockableTextChannel,
  NOT_TEXT_CHANNEL_REPLY,
  PERM_MODE_ANY,
  replyEphemeral,
  requireGuild,
  resolveInteractionChannel,
} from "../admin/discordPerms.js";

const unlock: Command = {
  data: new SlashCommandBuilder()
    .setName("unlock")
    .setDescription("Herstel berichten versturen voor @everyone in dit kanaal.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .setDMPermission(false),
  async execute(interaction) {
    const guild = requireGuild(interaction);
    if (!guild.ok) {
      await replyEphemeral(interaction, guild.message);
      return;
    }

    const channel = await resolveInteractionChannel(interaction);
    if (!isLockableTextChannel(channel)) {
      await replyEphemeral(interaction, NOT_TEXT_CHANNEL_REPLY);
      return;
    }

    const userPerm = await checkUserChannelPermission(
      interaction,
      channel,
      [PermissionFlagsBits.ManageChannels],
      "Kanalen beheren"
    );
    if (!userPerm.ok) {
      await replyEphemeral(interaction, userPerm.message);
      return;
    }

    const botPerm = checkBotChannelPermission(
      channel,
      interaction.client.user?.id,
      [PermissionFlagsBits.ManageRoles, PermissionFlagsBits.ManageChannels],
      "Rollen beheren of Kanalen beheren",
      PERM_MODE_ANY
    );
    if (!botPerm.ok) {
      await replyEphemeral(interaction, botPerm.message);
      return;
    }

    try {
      await channel.permissionOverwrites.edit(
        guild.guild.roles.everyone,
        { SendMessages: null },
        { reason: `Ontgrendeld door ${interaction.user.tag} via /unlock` }
      );
    } catch (err) {
      const mapped = formatDiscordApiError(err);
      await replyEphemeral(
        interaction,
        mapped ?? "Kon dit kanaal niet ontgrendelen. Probeer het later opnieuw."
      );
      return;
    }

    await interaction.reply({
      content: "Dit kanaal is ontgrendeld. Leden kunnen weer berichten versturen.",
    });

    void logBotAction(interaction.client, {
      guildId: guild.guildId,
      title: "Kanaal ontgrendeld",
      actor: { id: interaction.user.id, tag: interaction.user.tag },
      target: `#${channel.name}`,
      details: "Berichten versturen voor @everyone hersteld naar standaard.",
    }).catch(() => {});
  },
};

export default unlock;

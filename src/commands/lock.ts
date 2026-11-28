import { PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import type { Command } from "../types/command.js";
import { logBotAction } from "../audit/events.js";
import {
  checkBotChannelPermission,
  checkUserChannelPermission,
  formatDiscordApiError,
  isLockableTextChannel,
  NOT_TEXT_CHANNEL_REPLY,
  replyEphemeral,
  requireGuild,
  resolveInteractionChannel,
} from "../admin/discordPerms.js";

const lock: Command = {
  data: new SlashCommandBuilder()
    .setName("lock")
    .setDescription("Voorkom dat @everyone berichten verstuurt in dit kanaal.")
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
      "any"
    );
    if (!botPerm.ok) {
      await replyEphemeral(interaction, botPerm.message);
      return;
    }

    try {
      await channel.permissionOverwrites.edit(
        guild.guild.roles.everyone,
        { SendMessages: false },
        { reason: `Vergrendeld door ${interaction.user.tag} via /lock` }
      );
    } catch (err) {
      console.error("lock: command failed", err);
      const mapped = formatDiscordApiError(err);
      await replyEphemeral(interaction, mapped ?? "Kon dit kanaal niet vergrendelen. Probeer het later opnieuw.");
      return;
    }

    await interaction.reply({
      content:
        "Dit kanaal is vergrendeld. Leden zonder eigen kanaalpermissie kunnen geen berichten meer versturen.",
    });

    void logBotAction(interaction.client, {
      guildId: guild.guildId,
      title: "Kanaal vergrendeld",
      actor: { id: interaction.user.id, tag: interaction.user.tag },
      target: `#${channel.name}`,
      details: "Berichten versturen voor @everyone op weigeren gezet.",
    }).catch(() => {});
  },
};

export default lock;

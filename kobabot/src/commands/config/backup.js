import { SlashCommandStringOption, SlashCommandSubcommandBuilder, AttachmentBuilder } from 'discord.js';
import { exportGuild, importGuild } from '../../services/backup-service.js';
import { assertPlanFeature } from '../../services/plan-service.js';
import { latestAutoBackup } from '../../services/auto-backup-service.js';
import { ValidationError } from '../../core/errors.js';

export default {
  name: 'backup',
  description: 'Export or restore server settings and Discord structure.',
  access: 'restricted',
  defer: 'ephemeral',
  configure(sub) {
    sub.addStringOption(
      new SlashCommandStringOption()
        .setName('restore')
        .setDescription('Paste an exported configuration JSON, or type latest for the newest automatic backup.')
        .setRequired(false)
        .setMaxLength(6000),
    );
  },
  async execute(ctx) {
    const restore = ctx.option('restore');

    if (restore) {
      assertPlanFeature(ctx.guildId, 'backupRestore', 'Backup restore');
      // "latest" restores the newest automatic backup (Max).
      let source = restore;
      if (restore.trim().toLowerCase() === 'latest') {
        const last = latestAutoBackup(ctx.guildId);
        if (!last) throw new ValidationError('There is no automatic backup yet. Max servers save one on a schedule.');
        source = last.data;
      }
      const result = importGuild(ctx.guildId, source, { actorId: ctx.userId });
      await ctx.edit({
        content: `Configuration restored${result.exportedAt ? ` from backup exported ${result.exportedAt}` : ''}.`,
        embeds: [],
        components: [],
      });
      return;
    }

    const data = exportGuild(ctx.guildId);
    const file = new AttachmentBuilder(Buffer.from(JSON.stringify(data, null, 2)), {
      name: `kobabot-config-${ctx.guildId}.json`,
    });

    await ctx.edit({
      content: 'Server configuration export. Keep this file safe — it contains channel and role IDs, not WebRCON passwords.',
      files: [file],
    });
  },
};

export { SlashCommandSubcommandBuilder };

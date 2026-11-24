import { ValidationError } from '../core/errors.js';
import { listServers } from '../db/repositories/servers.js';
import { customId, modal } from '../ui/components.js';
import { parseIntStrict } from '../utils/parse.js';
import { probeRcon } from '../services/rcon/probe.js';
import { applySetup, assertStaffRole, layoutById, resetSetup, saveGameServer, setupState, styleById, undoSettings } from '../services/setup-service.js';
import { SETUP_STEPS } from '../panels/setup.js';

const serverModal = (ctx, serverId, back) => {
  const current = serverId === 'new' ? null : listServers(ctx.guildId).find((entry) => entry.id === serverId);
  if (serverId !== 'new' && !current) throw new ValidationError('That game server is no longer in this Discord.');
  return modal({
    id: customId('wizard', 'server', serverId, back),
    title: current ? 'Edit game server' : 'Add game server',
    fields: [
      { id: 'label', label: 'Display name', required: true, maxLength: 40, value: current?.label },
      { id: 'host', label: 'Host or IP', placeholder: '123.45.67.89', required: true, maxLength: 120, value: current?.host },
      { id: 'port', label: 'RCON port', placeholder: '28016', required: true, maxLength: 5, value: current?.port },
      { id: 'password', label: 'RCON password', required: true, maxLength: 120 },
    ],
  });
};

const connectedNotice = (label, result) => `${label} works${result.players !== null ? `: ${result.players}${result.maxPlayers ? ` of ${result.maxPlayers}` : ''} online` : ''}. Saved.`;

/** /setup wizard controls. */
export default {
  id: 'wizard',
  access: 'admin',
  async execute(ctx) {
    const [action, arg, backTo] = ctx.args;
    const state = setupState(ctx.guildId, ctx.userId);
    const back = backTo === 'doctor' ? 'doctor' : 'setup';
    const show = (step, notice = null) => ctx.panel('setup', { step, notice });

    if (action === 'step') {
      if (!SETUP_STEPS.includes(arg)) return show('start');
      // The password of a server that failed its test is kept only while that step is open.
      if (arg !== 'server') state.tested = null;
      return show(arg);
    }
    if (action === 'restart') {
      resetSetup(ctx.guildId, ctx.userId);
      return show('start');
    }
    if (action === 'layout') {
      if (!layoutById(ctx.values?.[0])) throw new ValidationError('Choose a layout from the list.');
      state.layout = ctx.values[0];
      return show('layout', `${layoutById(state.layout).label} chosen.`);
    }
    if (action === 'style') {
      if (!styleById(ctx.values?.[0])) throw new ValidationError('Choose a play style from the list.');
      state.style = ctx.values[0];
      return show('style', `${styleById(state.style).label} chosen.`);
    }
    if (action === 'staff') {
      state.staffRoleId = assertStaffRole(ctx.guild, ctx.values?.[0]).id;
      return show('staff');
    }
    if (action === 'staffclear') {
      state.staffRoleId = null;
      return show('staff');
    }

    if (action === 'server') {
      const serverId = String(arg ?? 'new');
      if (!ctx.isModal) return ctx.modal(serverModal(ctx, serverId, back));
      const details = {
        serverId: serverId === 'new' ? null : serverId,
        label: String(ctx.option('label') ?? '').trim(),
        host: String(ctx.option('host') ?? '').trim(),
        port: parseIntStrict(ctx.option('port'), { min: 1, max: 65_535, label: 'RCON port' }),
        password: String(ctx.option('password') ?? ''),
      };
      if (!details.label) throw new ValidationError('Give the server a display name.');
      await ctx.deferUpdate();
      const result = await probeRcon(details);
      if (!result.ok) {
        state.tested = details;
        return show('server', `Not saved yet. ${result.text}`);
      }
      state.tested = null;
      saveGameServer(ctx.guildId, details);
      return back === 'doctor' ? ctx.panel('doctor', { notice: connectedNotice(details.label, result) }) : show('server', connectedNotice(details.label, result));
    }
    if (action === 'saveanyway') {
      if (!state.tested) throw new ValidationError('That test has expired. Enter the details again.');
      const details = state.tested;
      state.tested = null;
      saveGameServer(ctx.guildId, details);
      return show('server', `${details.label} is saved. I will keep trying to connect; \`/doctor\` shows how it is going.`);
    }

    if (action === 'apply') {
      await ctx.deferUpdate();
      state.result = await applySetup(ctx.guild, { layout: state.layout, style: state.style, staffRoleId: state.staffRoleId, actorId: ctx.userId });
      return show('done');
    }
    if (action === 'undo') {
      const restored = undoSettings(ctx.guildId, state.result?.changes, { actorId: ctx.userId });
      if (state.result) state.result.changes = [];
      return show('done', restored > 0 ? `Put back ${restored} setting${restored === 1 ? '' : 's'}. Channels and roles were kept.` : 'There was nothing to put back.');
    }
    return show('start');
  },
};

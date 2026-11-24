import { HUB_KOBA_DESTINATIONS } from '../config/panel-hub.js';
import { hubView } from '../ui/hub-view.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';

/** KOBA staff hub for the official guild. */
export default {
  id: 'koba-hub',
  async render({ ctx, params = {} }) {
    if (!ctx.grants?.has?.('official') && !ctx.grants?.has?.('admin')) {
      return {
        embeds: [
          buildEmbed({
            title: 'KOBA Staff Panel',
            color: COLORS.warning,
            description: 'This hub is only available to KOBA staff in the official guild.',
            footer: 'KOBAbot panel · KOBA staff',
          }),
        ],
        components: [],
      };
    }

    return hubView({
      id: 'koba-hub',
      title: 'KOBA Staff Panel',
      description:
        params.notice ??
        'KOBA platform staff tools: licenses, fleet status, platform analytics, campaign giveaways, polls and official announcements.',
      destinations: HUB_KOBA_DESTINATIONS,
      highlights: 'Licenses · fleet status · platform analytics · marketplace · campaigns · polls · announcements · templates',
      footer: 'KOBAbot panel · KOBA staff',
      color: COLORS.info,
      buttons: [
        { panel: 'license', label: 'Licenses' },
        { panel: 'status', label: 'Status' },
        { panel: 'analytics', label: 'Analytics' },
        { panel: 'announcements', label: 'Announcements' },
      ],
    });
  },
};

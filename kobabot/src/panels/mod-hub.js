import { HUB_MOD_DESTINATIONS } from '../config/panel-hub.js';
import { hubView } from '../ui/hub-view.js';
import { COLORS } from '../config/constants.js';

/** Moderator hub: cases, staff tools, wipes and live server state. */
export default {
  id: 'mod-hub',
  async render({ params = {} }) {
    return hubView({
      id: 'mod-hub',
      title: 'Moderator Panel',
      description:
        params.notice ??
        'Moderator tools: moderation cases, appeals, staff reports, wipe countdowns and the live WebRCON fleet state.',
      destinations: HUB_MOD_DESTINATIONS,
      highlights: 'Moderation cases · appeals · staff reports · wipes · server status',
      footer: 'KOBAbot panel · moderator',
      color: COLORS.info,
      buttons: [
        { panel: 'mod', label: 'Moderation' },
        { panel: 'staff', label: 'Staff' },
        { panel: 'wipe', label: 'Wipes' },
        { panel: 'status', label: 'Status' },
      ],
    });
  },
};

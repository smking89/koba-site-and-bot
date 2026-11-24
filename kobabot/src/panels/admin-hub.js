import { HUB_ADMIN_DESTINATIONS } from '../config/panel-hub.js';
import { hubView } from '../ui/hub-view.js';

/** Admin master hub: every administrator tool behind one menu. */
export default {
  id: 'admin-hub',
  async render({ params = {} }) {
    return hubView({
      id: 'admin-hub',
      title: 'Admin Panel',
      description:
        params.notice ??
        'Administrator tools: scheduled announcements, giveaways, polls, configuration, shop and server operations. Every destination re-checks your role before opening.',
      destinations: HUB_ADMIN_DESTINATIONS,
      highlights:
        'Announcements · giveaways · polls & analytics · portal · config · shop · kits · templates · game setup · licenses · analytics · wipes · status',
      footer: 'KOBAbot panel · admin',
      buttons: [
        { panel: 'announcements', label: 'Announcements' },
        { panel: 'giveaways', label: 'Giveaways' },
        { panel: 'polls', label: 'Polls' },
        { panel: 'config', label: 'Config' },
      ],
    });
  },
};

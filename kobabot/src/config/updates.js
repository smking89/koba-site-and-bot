/**
 * KOBA release notes for the official guild's updates channel.
 *
 * Add an entry when KOBAbot or the website ships something. The bot posts
 * every entry it has not posted yet, once, in date order. Entries from the
 * website can also be pushed live through the bridge (POST /v1/official-updates)
 * or `npm run post-update`.
 *
 * source: 'kobabot' | 'website' | 'community'
 */
export const OFFICIAL_UPDATES = Object.freeze([
  {
    id: '2026-11-10-templates-panels',
    date: '2026-11-10',
    source: 'kobabot',
    title: 'Templates now deploy every panel',
    body: 'Applying a layout now posts **all** KOBAbot panels. Panels with no matching channel get their own in a kobabot category, and `/deploy-panels` does the same. No channel ids needed, ever.',
  },
  {
    id: '2026-11-10-manual-layout',
    date: '2026-11-10',
    source: 'kobabot',
    title: 'Manual layout: green is on, red is off',
    body: 'On the template confirm page press **Customize layout** to switch any category, channel or panel **on** or **off**, and choose which channel each panel is posted in.',
  },
  {
    id: '2026-11-10-official-channels',
    date: '2026-11-10',
    source: 'kobabot',
    title: 'New: updates feed and recommendations forum',
    body: 'This channel now posts KOBAbot and website updates automatically. Share ideas in **recommendations**, open to everyone.',
  },
  {
    id: '2026-11-10-community-link-wars',
    date: '2026-11-10',
    source: 'kobabot',
    title: 'Community category, link and wars panels',
    body: 'The KOBA network and rivals sections now live together under **Community**. **link-account** and **wars** have their own panels with buttons.',
  },
]);

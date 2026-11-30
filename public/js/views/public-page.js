import { esc, icon, initials, toast, confirmDialog } from "../ui.js";
import { getPublicPage, savePublicPage } from "../api.js";
import { cropImage } from "../crop.js";
import { SOCIALS, pageMarkup, groupClans } from "../public-page-view.js";

export const title = "Public page";
export const subtitle = "Build the page players see when they visit your server link";

const SPECS = {
  avatar: { aspect: 1, width: 512, height: 512, title: "Crop avatar" },
  banner: { aspect: 2.5, width: 1600, height: 640, title: "Crop banner" },
  mapImage: { aspect: 1, width: 1200, height: 1200, title: "Crop map" },
};

function prettyUrl(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return url || "";
  }
}

function socialBadge(social) {
  return `<span class="pp-social-badge pp-social-badge--${esc(social.key)}" aria-hidden="true">${esc(social.mark)}</span>`;
}

export function render(state, ctx) {
  if (ctx.session?.role !== "owner") {
    return `<section class="card">
      <div class="card-head"><div><h3>Business access only</h3><p>Only the Business account can edit the public page.</p></div></div>
      <p class="hint">Return to your <a href="#/player">player dashboard</a>.</p>
    </section>`;
  }
  return `<div class="public-page-editor" data-page-editor>
    <div class="card"><div class="row" style="gap:9px"><span class="sk" style="width:16px;height:16px;border-radius:50%"></span><span class="hint">Loading your public page…</span></div></div>
  </div>`;
}

export function mount(root, ctx) {
  if (ctx.session?.role !== "owner") return;
  const shell = root.querySelector("[data-page-editor]");
  if (!shell) return;
  let draft = null;
  let published = false;
  let publishedPage = null;
  let publishedAt = null;
  let publicUrl = "";
  let draftUrl = "";
  let dirty = false;
  let saving = false;

  const load = async () => {
    const res = await getPublicPage();
    if (!res.ok) {
      shell.innerHTML = `<section class="card">
        <div class="card-head"><div><h3>Public page unavailable</h3><p>${esc(res.error || "Could not load your page settings.")}</p></div></div>
        <button class="btn btn--sm btn--ghost" type="button" data-page-retry>Try again</button>
      </section>`;
      shell.querySelector("[data-page-retry]")?.addEventListener("click", load);
      return;
    }
    draft = { ...res.page, socials: { ...(res.page.socials ?? {}) }, show: { ...(res.page.show ?? {}) }, rivals: { listed: false, family: "console", region: "na", gather: "2x", wipeSchedule: "Weekly", nextWipeAt: 0, maxPlayers: 100, mapSize: 3500, connect: "", hashtags: [], ...(res.page.rivals ?? {}) } };
    published = Boolean(res.published);
    publishedPage = res.publishedPage ?? null;
    publishedAt = res.publishedAt ?? null;
    publicUrl = res.publicUrl ?? "";
    draftUrl = res.draftUrl ?? "";
    dirty = false;
    paint();
  };

  const previewData = () => ({
    page: draft,
    server: ctx.state?.server ?? {},
    live: { online: ctx.state?.derived?.online ?? 0, tracked: ctx.state?.derived?.tracked ?? 0 },
    marketplace: {
      open: Boolean(ctx.state?.store?.open),
      items: (ctx.state?.store?.items ?? []).filter((item) => item.active).slice(0, 6),
    },
    clans: groupClans(ctx.state?.players ?? []),
  });

  const updatePreview = () => {
    const preview = shell.querySelector("[data-page-preview]");
    if (preview) preview.innerHTML = pageMarkup(previewData(), { preview: true });
  };

  const updateSave = () => {
    const saveState = shell.querySelector("[data-page-save-state]");
    if (saveState) saveState.textContent = saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved.";
    shell.querySelectorAll("[data-page-save]").forEach((button) => {
      button.disabled = saving;
    });
  };

  const publishIsPending = () => published && publishedPage && JSON.stringify(draft) !== JSON.stringify(publishedPage);

  const updatePublish = () => {
    const titleEl = shell.querySelector("[data-page-publish-title]");
    const urlEl = shell.querySelector("[data-page-publish-url]");
    const copy = shell.querySelector("[data-page-copy]");
    const open = shell.querySelector("[data-page-open]");
    const unpublish = shell.querySelector("[data-page-unpublish]");
    if (!titleEl || !urlEl) return;
    titleEl.textContent = published ? "Published" : "Not published yet";
    if (published) {
      urlEl.innerHTML = `<a href="${esc(publicUrl)}" target="_blank" rel="noreferrer">${esc(prettyUrl(publicUrl))}</a>${publishIsPending() ? ' <span class="tag tag--amber">draft changes</span>' : ""}`;
      copy.disabled = false;
      open.href = publicUrl;
      open.hidden = false;
    } else {
      urlEl.textContent = "Save and publish to make your page visible to players.";
      copy.disabled = true;
      open.hidden = true;
      open.removeAttribute("href");
    }
    if (unpublish) unpublish.hidden = !published;
  };

  const updatePictures = () => {
    const avatar = shell.querySelector("[data-page-avatar]");
    const banner = shell.querySelector("[data-page-banner]");
    if (avatar) avatar.innerHTML = draft.avatar ? `<img src="${esc(draft.avatar)}" alt="">` : '<img class="logo-placeholder" src="/assets/koba-mark-placeholder.png" alt="">';
    const map = shell.querySelector("[data-page-map]");
    if (map) {
      map.style.backgroundImage = draft.mapImage ? `url('${draft.mapImage.replace(/'/g, "%27")}')` : "";
      map.classList.toggle("has-image", Boolean(draft.mapImage));
    }
    if (banner) {
      banner.style.backgroundImage = draft.banner
        ? `url('${draft.banner.replace(/'/g, "%27")}')`
        : "";
      banner.classList.toggle("has-image", Boolean(draft.banner));
    }
  };

  const paint = () => {
    const host = (() => {
      try {
        return new URL(draftUrl).host;
      } catch {
        return location.host;
      }
    })();
    shell.innerHTML = `<div class="public-page-editor__main">
      <section class="card pp-publish">
        <div class="pp-publish__copy">
          <span class="pp-publish__icon">${icon("external")}</span>
          <div><strong data-page-publish-title>Not published yet</strong><p class="hint" data-page-publish-url>Save and publish to make your page visible to players.</p></div>
        </div>
        <div class="row row--wrap" style="gap:6px">
          <button class="btn btn--sm btn--ghost" type="button" data-page-copy disabled>Copy link</button>
          <a class="btn btn--sm btn--ghost" data-page-open target="_blank" rel="noreferrer" hidden>Open ${icon("external")}</a>
        </div>
      </section>

      <form class="stack" data-page-form>
        <section class="card">
          <div class="card-head"><div><h3>Details</h3><p>The name, address and introduction on your public page</p></div><span class="tag">Page details</span></div>
          <div class="stack">
            <div class="field">
              <label for="pp-slug">Page address</label>
              <div class="pp-slug-field"><span>${esc(host)}/</span><input id="pp-slug" name="slug" maxlength="32" value="${esc(draft.slug)}" autocomplete="off" spellcheck="false" required></div>
              <span class="hint">Lowercase letters, numbers and hyphens. This becomes your public link.</span>
            </div>
            <div class="field"><label for="pp-name">Page name</label><input id="pp-name" name="name" maxlength="60" value="${esc(draft.name)}" required></div>
            <div class="field"><label for="pp-about">About</label><textarea id="pp-about" name="about" maxlength="600" rows="4" placeholder="Tell people what your community is about.">${esc(draft.about)}</textarea><span class="hint"><span data-page-about-count>${draft.about.length}</span>/600 characters</span></div>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><div><h3>Pictures</h3><p>Make the page feel like your server</p></div><span class="tag">Images</span></div>
          <div class="pp-picture">
            <span class="pp-picture__label">Avatar</span>
            <div class="pp-picture__row">
              <div class="pp-upload-thumb pp-upload-thumb--avatar" data-page-avatar></div>
              <div class="pp-picture__copy"><input type="file" accept="image/png,image/jpeg,image/webp" data-page-upload="avatar" data-dz-label="Upload a new picture" data-dz-max="2 MB"><div class="row row--between" style="gap:6px;margin-top:8px"><p class="hint">Square images work best. We crop automatically.</p><button class="btn btn--xs btn--ghost" type="button" data-page-clear="avatar">Remove</button></div></div>
            </div>
            <span class="pp-picture__label">Banner</span>
            <div class="pp-picture__row pp-picture__row--banner">
              <div class="pp-upload-thumb pp-upload-thumb--banner" data-page-banner><span>${icon("image")} Wide image</span></div>
              <div class="pp-picture__copy"><input type="file" accept="image/png,image/jpeg,image/webp" data-page-upload="banner" data-dz-label="Upload a new banner" data-dz-max="2 MB"><div class="row row--between" style="gap:6px;margin-top:8px"><p class="hint">Wide images work best. We crop automatically.</p><button class="btn btn--xs btn--ghost" type="button" data-page-clear="banner">Remove</button></div></div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><div><h3>KOBA Rivals listing</h3><p>The server card players swipe on KOBA Rivals</p></div><span class="tag">Rivals</span></div>
          <label class="toggle-row"><span class="toggle-row__text"><strong>List on KOBA Rivals</strong><span>Shows once this page is published</span></span><span class="switch"><input type="checkbox" name="rv.listed" ${draft.rivals.listed ? "checked" : ""}><span></span></span></label>
          <div class="grid2" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px">
            <div class="field"><label for="rv-family">Platform</label><select id="rv-family" name="rv.family">${[["console", "Console (PS & Xbox)"], ["pc", "PC (Steam)"]].map(([v, l]) => `<option value="${v}" ${draft.rivals.family === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
            <div class="field"><label for="rv-region">Region</label><select id="rv-region" name="rv.region">${[["na", "NA"], ["eu", "EU"], ["oce", "OCE"], ["asia-sa", "Asia / SA"]].map(([v, l]) => `<option value="${v}" ${draft.rivals.region === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
            <div class="field"><label for="rv-gather">Gather rate</label><input id="rv-gather" name="rv.gather" value="${esc(draft.rivals.gather)}" placeholder="2x"></div>
            <div class="field"><label for="rv-wipes">Wipes</label><select id="rv-wipes" name="rv.wipeSchedule">${["Weekly", "Biweekly", "Monthly"].map((v) => `<option ${draft.rivals.wipeSchedule === v ? "selected" : ""}>${v}</option>`).join("")}</select></div>
            <div class="field"><label for="rv-next">Next wipe</label><input id="rv-next" type="datetime-local" name="rv.nextWipeAt" value="${draft.rivals.nextWipeAt ? new Date(draft.rivals.nextWipeAt - new Date(draft.rivals.nextWipeAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ""}"></div>
            <div class="field"><label for="rv-max">Max players</label><input id="rv-max" type="number" min="1" max="1000" name="rv.maxPlayers" value="${esc(String(draft.rivals.maxPlayers || ""))}"></div>
            <div class="field"><label for="rv-size">Map size</label><input id="rv-size" type="number" min="1000" max="6000" step="250" name="rv.mapSize" value="${esc(String(draft.rivals.mapSize || ""))}"></div>
            <div class="field"><label for="rv-tags">Hashtags</label><input id="rv-tags" name="rv.hashtags" value="${esc((draft.rivals.hashtags ?? []).join(" "))}" placeholder="2x trio weekly"></div>
          </div>
          <div class="field" style="margin-top:10px"><label for="rv-connect">How to join</label><input id="rv-connect" name="rv.connect" value="${esc(draft.rivals.connect)}" placeholder="PC: play.yourserver.gg:28015 · Console: name to search in Play → Community"><span class="hint">Shown when a player taps Join Server. Live players and queue appear once your server is connected.</span></div>
        </section>

        <section class="card">
          <div class="card-head"><div><h3>Map</h3><p>Shown on your server's KOBA Rivals card</p></div><span class="tag">Rivals</span></div>
          <div class="pp-picture">
            <span class="pp-picture__label">Map picture</span>
            <div class="pp-picture__row">
              <div class="pp-upload-thumb pp-upload-thumb--map" data-page-map><span>${icon("image")} Map</span></div>
              <div class="pp-picture__copy"><input type="file" accept="image/png,image/jpeg,image/webp" data-page-upload="mapImage" data-dz-label="Upload your map" data-dz-max="2 MB"><div class="row row--between" style="gap:6px;margin-top:8px"><p class="hint">A screenshot of your current map. Square works best.</p><button class="btn btn--xs btn--ghost" type="button" data-page-clear="mapImage">Remove</button></div></div>
            </div>
          </div>
          <div class="field" style="margin-top:12px"><label for="pp-map-url">Map link</label><input id="pp-map-url" name="mapUrl" value="${esc(draft.mapUrl ?? "")}" placeholder="https://rcemaps.com/… or https://just-wiped.net/…" autocomplete="off" spellcheck="false"><span class="hint">Console servers: your map on RCE Maps. PC servers: your map on Just Wiped. Players get a "View map" link.</span></div>
        </section>

        <section class="card">
          <div class="card-head"><div><h3>Social links</h3><p>Visitors see an icon for every link you add</p></div><span class="tag">${SOCIALS.filter((social) => draft.socials[social.key]).length} linked</span></div>
          <p class="hint" style="margin-bottom:10px">Paste a link or your @name. Every link is checked before it is saved.</p>
          <div class="pp-social-fields">${SOCIALS.map((social) => `<label class="pp-social-field">${socialBadge(social)}<input name="social.${esc(social.key)}" value="${esc(draft.socials[social.key] ?? "")}" placeholder="${esc(social.placeholder)}" autocomplete="off" spellcheck="false" aria-label="${esc(social.label)} link"></label>`).join("")}</div>
        </section>

        <section class="card">
          <div class="card-head"><div><h3>What to show</h3><p>Choose the sections visitors can see</p></div><span class="tag">${Object.values(draft.show).filter(Boolean).length} / 3 on</span></div>
          <div class="stack" style="gap:0">
            ${[
              ["shop", "My shop", "Send visitors to your server store"],
              ["marketplace", "My marketplace store", "Show a preview of live listings"],
              ["clans", "Clans", "Show the clans tracked on your server"],
            ].map(([key, label, desc]) => `<label class="toggle-row"><span class="toggle-row__text"><strong>${label}</strong><span>${desc}</span></span><span class="switch"><input type="checkbox" name="show.${key}" ${draft.show[key] ? "checked" : ""}><span></span></span></label>`).join("")}
          </div>
        </section>
      </form>

      <div class="pp-savebar">
        <span class="pp-save-state" data-page-save-state>All changes saved.</span>
        <div class="row row--wrap" style="gap:6px">
          <button class="btn btn--sm btn--ghost" type="button" data-page-save="draft">Save draft</button>
          <button class="btn btn--sm btn--primary" type="button" data-page-save="publish">Save and publish</button>
          <button class="btn btn--sm btn--danger" type="button" data-page-unpublish hidden>Unpublish</button>
        </div>
      </div>
    </div>

    <aside class="public-page-editor__preview">
      <div class="pp-preview-head"><span>Preview · what visitors will see</span><span class="tag">Live</span></div>
      <div class="pp-preview" data-page-preview></div>
      <p class="hint" style="margin-top:8px">This preview uses your live server data. Save and publish to share it.</p>
    </aside>`;

    updatePictures();
    updatePublish();
    updateSave();
    updatePreview();
    bind();
  };

  const bind = () => {
    const form = shell.querySelector("[data-page-form]");
    if (!form) return;
    form.addEventListener("input", (event) => {
      const input = event.target;
      const name = input.name;
      if (!name) return;
      if (name.startsWith("social.")) draft.socials[name.slice(7)] = input.value;
      else if (name.startsWith("show.")) draft.show[name.slice(5)] = input.checked;
      else if (name === "slug" || name === "name" || name === "about" || name === "mapUrl") draft[name] = input.value;
      else if (name.startsWith("rv.")) {
        const key = name.slice(3);
        draft.rivals[key] =
          key === "listed" ? input.checked
          : key === "nextWipeAt" ? (input.value ? new Date(input.value).getTime() : 0)
          : key === "maxPlayers" || key === "mapSize" ? Number(input.value) || 0
          : key === "hashtags" ? input.value.split(/[\s,]+/).map((t) => t.replace(/^#/, "")).filter(Boolean)
          : input.value;
      }
      else return;
      dirty = true;
      if (name === "about") {
        const count = shell.querySelector("[data-page-about-count]");
        if (count) count.textContent = String(draft.about.length);
      }
      updatePreview();
      updatePublish();
      updateSave();
    });
    form.addEventListener("submit", (event) => event.preventDefault());

    shell.querySelectorAll("[data-page-upload]").forEach((input) => input.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      const kind = input.dataset.pageUpload;
      const spec = SPECS[kind];
      if (!spec) return;
      const dataUrl = await cropImage(file, spec);
      if (!dataUrl) return;
      draft[kind] = dataUrl;
      dirty = true;
      updatePictures();
      updatePreview();
      updateSave();
      updatePublish();
    }));

    shell.querySelectorAll("[data-page-clear]").forEach((button) => button.addEventListener("click", () => {
      draft[button.dataset.pageClear] = "";
      dirty = true;
      updatePictures();
      updatePreview();
      updateSave();
      updatePublish();
    }));

    shell.querySelectorAll("[data-page-save]").forEach((button) => button.addEventListener("click", () => save(button.dataset.pageSave)));
    shell.querySelector("[data-page-unpublish]")?.addEventListener("click", async () => {
      const yes = await confirmDialog({
        title: "Unpublish this page?",
        message: "Your draft stays here, but the public link stops working until you publish again.",
        confirmLabel: "Unpublish page",
        danger: true,
      });
      if (yes) await save("unpublish");
    });
    shell.querySelector("[data-page-copy]")?.addEventListener("click", async () => {
      if (!publicUrl) return;
      try {
        await navigator.clipboard.writeText(publicUrl);
        toast("Public page link copied.", "ok");
      } catch {
        toast("Could not copy the link. Open the page and copy its address.", "error");
      }
    });
  };

  const save = async (mode) => {
    if (saving) return;
    saving = true;
    updateSave();
    const payload = {
      mode,
      slug: draft.slug,
      name: draft.name,
      about: draft.about,
      avatar: draft.avatar ?? "",
      banner: draft.banner ?? "",
      mapImage: draft.mapImage ?? "",
      mapUrl: draft.mapUrl ?? "",
      rivals: draft.rivals,
      socials: draft.socials,
      show: draft.show,
    };
    const res = await savePublicPage(payload);
    saving = false;
    if (!res.ok) {
      updateSave();
      toast(res.error || "Could not save the page.", "error");
      return;
    }
    draft = { ...res.page, socials: { ...(res.page.socials ?? {}) }, show: { ...(res.page.show ?? {}) }, rivals: { listed: false, family: "console", region: "na", gather: "2x", wipeSchedule: "Weekly", nextWipeAt: 0, maxPlayers: 100, mapSize: 3500, connect: "", hashtags: [], ...(res.page.rivals ?? {}) } };
    published = Boolean(res.published);
    publishedPage = res.publishedPage ?? null;
    publishedAt = res.publishedAt ?? null;
    publicUrl = res.publicUrl ?? "";
    draftUrl = res.draftUrl ?? "";
    dirty = false;
    paint();
    toast(mode === "publish" ? "Public page published." : mode === "unpublish" ? "Public page unpublished." : published ? "Draft saved. Your published page is unchanged." : "Draft saved.", "ok");
  };

  load();
}
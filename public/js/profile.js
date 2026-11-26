// Profile hero + avatar/banner uploads, shared by the player and Business dashboards.
import { esc, initials, toast } from "./ui.js";
import { saveProfile } from "./api.js";
import { cropImage } from "./crop.js";

export function profileHero({ session, displayName, subtitle = "", tags = "", actions = "", compact = false }) {
  const profile = session?.profile ?? {};
  const avatar = profile.avatar ? esc(profile.avatar) : "";
  const banner = profile.banner ? esc(profile.banner) : "";
  return `
  <section class="profile-card${compact ? " profile-card--compact" : ""}" data-profile-card>
    <div class="profile-banner${banner ? " has-image" : ""}"${banner ? ` style="background-image:url('${banner}')"` : ""}>
      <label class="btn btn--sm btn--ghost profile-upload">Upload banner<input type="file" accept="image/png,image/jpeg,image/webp" data-upload="banner" hidden></label>
      ${banner ? '<button class="btn btn--sm btn--ghost" type="button" data-clear="banner">Remove</button>' : ""}
    </div>
    <div class="profile-body">
      <div class="profile-avatar${avatar ? " has-image" : ""}">${avatar ? `<img src="${avatar}" alt="${esc(displayName)} avatar">` : '<img class="logo-placeholder" src="/assets/koba-mark-placeholder.png" alt="">'}</div>
      <div class="profile-id">
        <div class="row row--wrap" style="gap:8px">
          <h2>${esc(displayName)}</h2>
          ${tags}
        </div>
        ${subtitle ? `<p class="hint" style="margin-top:4px">${subtitle}</p>` : ""}
      </div>
      <div class="profile-actions">
        <label class="btn btn--sm btn--ghost profile-upload">Upload avatar<input type="file" accept="image/png,image/jpeg,image/webp" data-upload="avatar" hidden></label>
        ${avatar ? '<button class="btn btn--sm btn--ghost" type="button" data-clear="avatar">Remove</button>' : ""}
        ${actions}
      </div>
    </div>
  </section>`;
}

const SPECS = {
  avatar: { aspect: 1, width: 512, height: 512, title: "Crop avatar" },
  banner: { aspect: 2.5, width: 1600, height: 640, title: "Crop banner" },
};

export function mountProfile(root, ctx) {
  root.querySelectorAll("[data-upload]").forEach((input) =>
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      const kind = input.dataset.upload;
      const spec = SPECS[kind];
      if (!spec) return;
      const dataUrl = await cropImage(file, spec);
      if (!dataUrl) return;
      const label = input.closest("label");
      label?.classList.add("is-busy");
      try {
        const res = await saveProfile({ [kind]: dataUrl });
        if (!res.ok) return toast(res.error || "Upload failed.", "error");
        if (ctx.session) ctx.session.profile = res.profile;
        toast(`${kind === "avatar" ? "Avatar" : "Banner"} updated.`, "ok");
        ctx.refresh();
      } finally {
        label?.classList.remove("is-busy");
      }
    }),
  );

  root.querySelectorAll("[data-clear]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const kind = btn.dataset.clear;
      const res = await saveProfile({ [kind]: "" });
      if (!res.ok) return toast(res.error || "Could not remove that image.", "error");
      if (ctx.session) ctx.session.profile = res.profile;
      toast(`${kind === "avatar" ? "Avatar" : "Banner"} removed.`, "ok");
      ctx.refresh();
    }),
  );
}

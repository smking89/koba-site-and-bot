import { esc } from "./js/ui.js";
import { getPublicPageBySlug } from "./js/api.js";
import { pageMarkup } from "./js/public-page-view.js";

const root = document.getElementById("public-page");
const parts = location.pathname.split("/").filter(Boolean);
const rawSlug = parts[0] === "s" ? parts[1] : parts[0];
let slug = "";
try {
  slug = rawSlug ? decodeURIComponent(rawSlug) : "";
} catch {
  slug = "";
}

function showNotFound(message) {
  root.innerHTML = `<section class="pp-not-found">
    <h1>Server page not found</h1>
    <p>${esc(message || "This page has not been published yet.")}</p>
    <a class="pp-cta pp-cta--primary" href="/">Back to KOBA</a>
  </section>`;
}

if (!slug) {
  showNotFound("This link is missing a page address.");
} else {
  (async () => {
    try {
      const res = await getPublicPageBySlug(slug);
      if (!res.ok) {
        showNotFound(res.error || "This page is not published.");
        return;
      }
      root.innerHTML = pageMarkup(res);
    } catch {
      showNotFound("The server page could not be loaded. Try again in a moment.");
    }
  })();
}
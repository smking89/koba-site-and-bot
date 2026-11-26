(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Footer year */
  var year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());

  /* Header state */
  var header = document.getElementById("site-header");
  var hero = document.querySelector(".hero");
  var backToTop = document.getElementById("back-to-top");
  var ticking = false;
  var heroThreshold = 620;

  function measureHero() {
    if (!hero) return;
    heroThreshold = hero.offsetTop + hero.offsetHeight - 120;
  }

  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      if (header) header.classList.toggle("is-scrolled", window.scrollY > 8);
      if (backToTop) backToTop.classList.toggle("is-visible", window.scrollY > heroThreshold);
      ticking = false;
    });
  }

  measureHero();
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", measureHero);

  if (backToTop) {
    backToTop.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    });
  }

  /* Mobile navigation */
  var navToggle = document.getElementById("nav-toggle");
  var navLinks = document.getElementById("site-nav");

  function closeMenu() {
    if (!navToggle || !navLinks) return;
    navToggle.setAttribute("aria-expanded", "false");
    navToggle.setAttribute("aria-label", "Open menu");
    navLinks.classList.remove("is-open");
    document.body.classList.remove("menu-open");
  }

  function openMenu() {
    if (!navToggle || !navLinks) return;
    navToggle.setAttribute("aria-expanded", "true");
    navToggle.setAttribute("aria-label", "Close menu");
    navLinks.classList.add("is-open");
    document.body.classList.add("menu-open");
  }

  if (navToggle && navLinks) {
    navToggle.addEventListener("click", function () {
      if (navToggle.getAttribute("aria-expanded") === "true") closeMenu();
      else openMenu();
    });

    navLinks.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", closeMenu);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeMenu();
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth > 767) closeMenu();
    });

    document.addEventListener("click", function (event) {
      if (!navLinks.classList.contains("is-open")) return;
      if (header && header.contains(event.target)) return;
      closeMenu();
    });
  }

  /* Scroll-triggered entrance animations */
  var revealItems = document.querySelectorAll(".reveal");

  if (reduceMotion || !("IntersectionObserver" in window)) {
    revealItems.forEach(function (item) { item.classList.add("is-visible"); });
  } else {
    var revealObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );

    revealItems.forEach(function (item) { revealObserver.observe(item); });
  }

  /* Feature tabs */
  var tabs = Array.prototype.slice.call(document.querySelectorAll(".feature-tab"));
  var panels = Array.prototype.slice.call(document.querySelectorAll(".feature-panel"));

  function activateTab(nextTab, moveFocus) {
    if (!nextTab) return;
    var target = nextTab.getAttribute("aria-controls");

    tabs.forEach(function (tab) {
      var selected = tab === nextTab;
      tab.classList.toggle("is-active", selected);
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.tabIndex = selected ? 0 : -1;
    });

    panels.forEach(function (panel) {
      var active = panel.id === target;
      panel.classList.toggle("is-active", active);
      panel.setAttribute("aria-hidden", active ? "false" : "true");
      if (active) panel.removeAttribute("inert");
      else panel.setAttribute("inert", "");
    });

    if (moveFocus) nextTab.focus();
  }

  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () { activateTab(tab, false); });

    tab.addEventListener("keydown", function (event) {
      var nextIndex = null;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = (index + 1) % tabs.length;
      if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = (index - 1 + tabs.length) % tabs.length;
      if (event.key === "Home") nextIndex = 0;
      if (event.key === "End") nextIndex = tabs.length - 1;

      if (nextIndex === null) return;
      event.preventDefault();
      activateTab(tabs[nextIndex], true);
    });
  });

  /* Live terminal commands */
  var commands = {
    "server.info": {
      lines: [
        "Server online · 84/100 players",
        "Next wipe in 8 days, 12 hours",
        "Region: Europe · 60 FPS"
      ]
    },
    "server.save": {
      lines: [
        "Saving world...",
        "World saved in 42ms",
        "Nobody was interrupted"
      ]
    },
    playerlist: {
      lines: [
        "84 players online · 14 in queue",
        "Kraven, Mako, Rook, Nova, Ghost +79",
        "Longest session today: 4h 12m"
      ]
    },
    "ctz.start": {
      lines: [
        "Starting Capture the Zone...",
        "24 players queued · round one in 60s",
        "Discord announcement sent"
      ]
    }
  };

  var commandPills = Array.prototype.slice.call(document.querySelectorAll(".command-pill"));
  var terminalOutput = document.querySelector("[data-terminal-output]");
  var terminalText = terminalOutput ? terminalOutput.querySelector(".terminal-text") : null;

  function runCommand(commandName) {
    var command = commands[commandName];
    if (!command || !terminalOutput || !terminalText) return;

    commandPills.forEach(function (pill) {
      pill.classList.toggle("is-active", pill.getAttribute("data-command") === commandName);
    });

    terminalOutput.classList.add("is-updating");
    window.setTimeout(function () {
      terminalText.textContent = command.lines.join("\n");
      terminalOutput.classList.remove("is-updating");
    }, reduceMotion ? 0 : 100);
  }

  commandPills.forEach(function (pill) {
    pill.addEventListener("click", function () {
      runCommand(pill.getAttribute("data-command"));
    });
  });

  /* Bulk quote form: stored on the site first, emailed to business@ after */
  var quotePanel = document.getElementById("bulk-quote");
  var quoteOpen = document.querySelector("[data-quote-open]");
  if (quotePanel && quoteOpen) {
    quoteOpen.addEventListener("click", function () {
      quotePanel.open = true;
      var first = quotePanel.querySelector('input[name="name"]');
      if (first) window.setTimeout(function () { first.focus(); }, 0);
    });
  }

  var quoteForm = document.getElementById("quote-form");
  if (quoteForm) {
    quoteForm.addEventListener("submit", function (event) {
      event.preventDefault();
      var status = quoteForm.querySelector("[data-quote-status]");
      var submit = quoteForm.querySelector('button[type="submit"]');
      var data = new FormData(quoteForm);
      var payload = {
        name: String(data.get("name") || "").trim(),
        email: String(data.get("email") || "").trim(),
        network: String(data.get("network") || "").trim(),
        note: String(data.get("note") || "").trim(),
        servers: Number(data.get("servers") || 0),
        company: String(data.get("company") || "")
      };

      function say(message, state) {
        if (!status) return;
        status.textContent = message;
        status.setAttribute("data-state", state || "");
      }

      if (payload.name.length < 2) return say("Add the name we should reply to.", "error");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(payload.email)) return say("That email address does not look right.", "error");
      if (!(payload.servers >= 10)) return say("Bulk rates start at 10 game servers.", "error");

      if (submit) submit.disabled = true;
      say("Sending…", "");
      fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })
        .then(function (response) {
          return response.json().catch(function () { return { ok: false }; });
        })
        .then(function (result) {
          if (!result.ok) throw new Error(result.error || "Could not send that request.");
          quoteForm.reset();
          say("Thanks — we'll reply by email within one business day.", "ok");
        })
        .catch(function (error) {
          say((error && error.message) || "Could not send that request. Email business@koba.games instead.", "error");
        })
        .then(function () {
          if (submit) submit.disabled = false;
        });
    });
  }
})();

// Founder lifetime: show how many slots are left, or that it is sold out.
(async () => {
  const offer = document.querySelector("[data-founder-offer]");
  const left = offer?.querySelector("[data-founder-left]");
  if (!offer || !left) return;
  try {
    const res = await fetch("/api/founder-slots", { headers: { Accept: "application/json" } });
    const data = await res.json();
    if (!data.ok) return;
    if (!data.open) left.textContent = `limited to ${data.slots} owners · opening soon`;
    else if (data.left > 0) left.textContent = `${data.left} of ${data.slots} left`;
    else {
      left.textContent = "sold out";
      offer.classList.add("is-sold-out");
    }
  } catch {
    /* the static wording stays */
  }
})();

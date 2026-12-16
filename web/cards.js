// Highlight haul: every highlight Jarvis has cut, collected as hologram cards on their own page.
(() => {
  "use strict";

  const screen = $("haul");
  if (!screen) return;

  const PAGE = 6;  // cards in the wallet at once
  const RANK = { legendary: "Legendary", epic: "Epic", rare: "Rare", highlight: "Highlight" };
  const FILTERS = [
    ["all", "All", () => true],
    ["legendary", "Legendary", (card) => card.rarity === "legendary"],
    ["epic", "Epic", (card) => card.rarity === "epic"],
    ["rare", "Rare", (card) => card.rarity === "rare"],
    ["highlight", "Highlight", (card) => card.rarity === "highlight"],
    ["waiting", "Not posted", (card) => !card.posted],
  ];
  const box = $("haulBody"), stats = $("haulStats"), chips = $("haulChips"), note = $("haulNote");
  let cards = [], filter = "all", page = 0, picked = "";

  const words = (tag, text, className = "") => element(tag, { textContent: text, className });
  const day = (stamp) => new Date(stamp + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const weekAgo = () => new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);

  function paintStats() {
    const rare = cards.filter((card) => card.rarity === "legendary" || card.rarity === "epic").length;
    const week = cards.filter((card) => card.date >= weekAgo()).length;
    const best = cards.find((card) => card.rarity === "legendary") || cards.find((card) => card.rarity === "epic");
    const tile = (number, label) => element("div", { className: "haul-stat glass" }, words("b", String(number)), words("span", label, "money-copy"));
    stats.replaceChildren(tile(cards.length, "cards in the haul"), tile(week, "cut this week"),
      tile(rare, "epic or better"), tile(cards.filter((card) => card.posted).length, "posted"));
    note.textContent = best ? `Best play so far: ${best.title}` : "";
  }

  function paintChips() {
    chips.replaceChildren(...FILTERS.map(([id, label, keep]) => {
      const count = cards.filter(keep).length;
      const button = element("button", { type: "button", textContent: `${label} ${count}`, className: id === filter ? "on" : "" });
      button.setAttribute("aria-pressed", String(id === filter));
      button.disabled = !count && id !== "all";
      button.onclick = () => { filter = id; page = 0; paint(); };
      return button;
    }));
  }

  function paint() {
    paintStats();
    paintChips();
    const keep = FILTERS.find(([id]) => id === filter)[2];
    const list = cards.filter(keep);
    if (!list.length) {
      box.replaceChildren(words("p", cards.length ? "Nothing matches that filter." : "No cards yet. Every highlight Jarvis cuts from your recordings becomes one.", "money-copy"));
      return;
    }
    const pages = Math.ceil(list.length / PAGE);
    page = Math.min(page, pages - 1);
    const shown = list.slice(page * PAGE, (page + 1) * PAGE);
    if (!shown.some((card) => card.id === picked)) picked = shown[0].id;

    const detail = element("div", { className: "money-wallet-detail" });
    detail.id = "clipCardDetail";
    const show = (id) => {
      picked = id;
      const card = list.find((one) => one.id === id);
      const video = card.video ? element("video", { src: card.video, controls: true, preload: "metadata", playsInline: true }) : "";
      if (video) video.setAttribute("aria-label", card.title);
      detail.replaceChildren(
        words("h3", card.title),
        words("p", `Card ${card.number} · ${RANK[card.rarity]} · ${card.game || "Gameplay"} · ${card.seconds}s · ${day(card.date)}`, "money-copy"),
        words("p", card.why),
        words("p", card.posted ? "Checked off and posted." : "Not posted yet.", "money-copy"),
        video,
        hologram.picker(id));
    };
    const hologram = window.holoWallet({
      cards: shown.map((card) => ({
        id: card.id, name: card.title, value: "#" + card.number, kind: card.rarity,
        label: `${RANK[card.rarity]} · ${card.seconds}s`, focus: "card-" + card.id,
      })),
      front: [
        words("strong", `${list.length} card${list.length === 1 ? "" : "s"}`, "holo-count"),
        words("p", filter === "all" ? "Newest on top" : (FILTERS.find(([id]) => id === filter)[1]), "money-copy"),
      ],
      selected: picked, controls: detail.id, onSelect: show,
    });
    show(picked);

    const turn = (by, label) => {
      const button = element("button", { type: "button", textContent: label, onclick: () => { page += by; paint(); } });
      button.disabled = page + by < 0 || page + by >= pages;
      return button;
    };
    box.replaceChildren(
      element("div", { className: "money-wallet-layout" }, hologram.stage, detail),
      pages > 1 ? element("div", { className: "money-actions" }, turn(-1, "Newer"),
        words("span", `${page + 1} of ${pages}`, "money-copy"), turn(1, "Older")) : "");
  }

  function load() {
    api("/api/cards").then((data) => { cards = data.cards; paint(); })
      .catch((error) => box.replaceChildren(words("p", error.message, "money-error")));
  }

  document.addEventListener("jarvis:page", ({ detail }) => { if (detail === "haul") load(); });
  if (currentPage === "haul") load();  // this script loads after the first page event
})();

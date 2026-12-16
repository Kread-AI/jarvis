// The hologram wallet on My Money: cards poke out of a floating 3D wallet. money.js says what is in it.
(() => {
  "use strict";

  const TONES = {
    theme: "Theme", ice: "Ice blue", violet: "Violet", magenta: "Magenta",
    gold: "Gold", rose: "Rose", silver: "Silver",
  };
  // What a card is coloured until the owner picks something else.
  const BY_KIND = {
    checking: "ice", savings: "violet", cash: "gold", investment: "theme",
    card: "rose", loan: "rose", crypto: "magenta", goal: "silver",
    legendary: "gold", epic: "magenta", rare: "violet", highlight: "ice",  // clip cards, by rarity
  };
  const STORE = "jarvis.wallet.colours";

  // Colours are a look, not money, so they stay in this browser.
  const saved = () => {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
  };
  const keep = (key, tone) => {
    try { localStorage.setItem(STORE, JSON.stringify({ ...saved(), [key]: tone })); } catch { /* private window */ }
  };
  const toneOf = (key, fallback) => TONES[saved()[key]] ? saved()[key] : fallback;

  function swatches(title, key, fallback, apply) {
    const row = element("div", { className: "holo-swatches" });
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", title);
    row.append(element("span", { textContent: title }));
    for (const [tone, name] of Object.entries(TONES)) {
      const dot = element("button", { type: "button", className: "holo-swatch", title: name });
      dot.dataset.tone = tone;
      dot.setAttribute("aria-label", name);
      dot.setAttribute("aria-pressed", String(tone === toneOf(key, fallback)));
      dot.onclick = () => {
        keep(key, tone);
        for (const other of row.querySelectorAll("button")) other.setAttribute("aria-pressed", String(other === dot));
        apply(tone);
      };
      row.append(dot);
    }
    return row;
  }

  // Leaning toward the pointer is what sells the depth. Touch screens just get the slow float.
  function follow(stage, wallet) {
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const lean = (x, y) => {
      wallet.style.setProperty("--lean-x", x + "deg");
      wallet.style.setProperty("--lean-y", y + "deg");
    };
    stage.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse" || still.matches) return;
      const box = stage.getBoundingClientRect();
      lean(((box.top + box.height / 2 - event.clientY) / box.height * 10).toFixed(2),
        ((event.clientX - box.left - box.width / 2) / box.width * 18).toFixed(2));
    });
    stage.addEventListener("pointerleave", () => lean(0, 0));
  }

  /**
   * cards: [{ id, name, value, kind, label, focus }]. front: what is printed on the pocket.
   * Returns the stage to show, and a colour picker for any one card.
   */
  window.holoWallet = ({ cards, front, selected, controls, onSelect }) => {
    const stage = element("div", { className: "holo-stage" });
    stage.dataset.tone = toneOf("wallet", "theme");

    const buttons = new Map();
    const lift = (id) => {
      const at = cards.findIndex((card) => card.id === id);
      cards.forEach((card, index) => {
        const button = buttons.get(card.id);
        button.classList.toggle("is-up", index <= at);  // cards behind rise with it, so none is covered
        button.setAttribute("aria-pressed", String(card.id === id));
      });
    };

    const wallet = element("div", { className: "holo-wallet" });
    // Many cards sit closer together, so the wallet keeps a sensible height.
    wallet.style.setProperty("--count", cards.length);
    wallet.style.setProperty("--step", Math.max(38, Math.min(48, Math.floor(260 / Math.max(1, cards.length)))) + "px");
    const back = element("div", { className: "holo-back" });
    back.setAttribute("aria-hidden", "true");
    wallet.append(back);
    cards.forEach((card, index) => {
      const button = element("button", { type: "button", className: "holo-card" },
        element("span", { className: "holo-card-top" },
          element("span", { className: "holo-card-name", textContent: card.name }),
          element("strong", { textContent: card.value })),
        element("span", { className: "holo-card-more" },
          element("span", { className: "holo-chip" }),
          element("span", { textContent: card.label })));
      button.style.setProperty("--i", index);
      button.dataset.tone = toneOf(card.id, BY_KIND[card.kind] || "theme");
      button.dataset.kind = card.kind;
      button.dataset.moneyFocus = card.focus;
      button.setAttribute("aria-controls", controls);
      button.onclick = () => { lift(card.id); onSelect(card.id); };
      buttons.set(card.id, button);
      wallet.append(button);
    });
    wallet.append(element("div", { className: "holo-pocket" }, ...front));
    lift(selected);

    const light = element("div", { className: "holo-light" });
    light.setAttribute("aria-hidden", "true");
    const floor = element("div", { className: "holo-floor" });
    floor.setAttribute("aria-hidden", "true");
    stage.append(
      element("div", { className: "holo-scene" }, light, element("div", { className: "holo-float" }, wallet), floor),
      swatches("Hologram colour", "wallet", "theme", (tone) => { stage.dataset.tone = tone; }));
    follow(stage, wallet);

    return {
      stage,
      picker(id) {
        const card = cards.find((one) => one.id === id);
        return card ? swatches("Card colour", id, BY_KIND[card.kind] || "theme",
          (tone) => { buttons.get(id).dataset.tone = tone; }) : "";
      },
    };
  };
})();

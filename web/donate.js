/* Donate tab. Load as a deferred classic script after app.js. */
(() => {
  "use strict";

  const page = $("donate");
  if (!page) return;

  function show(v) {
    const open = $("donateOpen");
    open.hidden = !v.set;
    if (v.set) open.href = v.link;
    $("donateState").textContent = v.set ? `The button opens ${v.host}.` : "No link yet. Paste your donate page below and the button appears here.";
    if (!$("donateForm").contains(document.activeElement)) $("donateLink").value = v.link;
    $("donateClear").hidden = !v.set;
  }

  async function save(link, done) {
    $("donateMsg").textContent = "";
    try { show(await api("/api/donate", { link })); $("donateMsg").textContent = done; } catch (e) { $("donateMsg").textContent = e.message; }
  }

  $("donateForm").addEventListener("submit", (e) => { e.preventDefault(); save($("donateLink").value, "Saved."); });
  $("donateClear").addEventListener("click", () => { $("donateLink").value = ""; save("", "Removed."); });

  const load = async () => { try { show(await api("/api/donate")); } catch { $("donateState").textContent = "Couldn’t load the Donate tab."; } };
  document.addEventListener("jarvis:page", (e) => { if (e.detail === "donate") load(); });
  if (currentPage === "donate") load();
})();

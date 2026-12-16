// Loads the extensions folder's pages. Gives them jarvis.addPage and jarvis.api. Load after groups.js.
(() => {
  "use strict";

  window.jarvis = {
    // A call to the extension's own .py file: jarvis.api("name") reads, jarvis.api("name", {...}) writes.
    api: (name, body) => api(`/api/ext/${encodeURIComponent(name)}`, body),
    // Make a new screen and add its tab to a group. Returns the empty box to fill.
    addPage({ id, label, group = "you", title = label, intro = "" }) {
      const body = element("div", { className: "ext-body" });
      const section = element("section", { id, className: "utility-screen", hidden: true },
        element("header", { className: "page-heading" }, element("div", {},
          element("h1", { textContent: title }), element("p", { className: "page-intro", textContent: intro }))),
        body);
      $("main").append(section);
      pages.set(id, section);
      window.jarvisGroups.add(group, id, label);
      return body;
    },
  };

  (async () => {
    let found = [];
    try { found = (await api("/api/ext")).extensions; } catch { return; }   // phone or older server: nothing to load
    for (const ext of found) {
      if (ext.error) { console.warn(`Extension ${ext.name} did not load: ${ext.error}`); continue; }
      if (ext.css) document.head.append(element("link", { rel: "stylesheet", href: `/ext/${ext.name}.css` }));
      if (ext.js) document.body.append(element("script", { src: `/ext/${ext.name}.js` }));
    }
  })();
})();

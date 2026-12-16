// Example extension page. jarvis.addPage makes the screen and its tab; jarvis.api talks to hello.py.
(async () => {
  const box = jarvis.addPage({ id: "x-hello", label: "Hello", group: "you", title: "Hello, extension", intro: "A page added from the extensions folder." });
  const field = element("input", { type: "text", maxLength: 500, placeholder: "Type a note", className: "ext-hello" });
  const status = element("p", {});
  const save = element("button", { type: "button", textContent: "Save note" });
  box.append(field, save, status);
  field.value = (await jarvis.api("hello")).note;
  save.addEventListener("click", async () => { status.textContent = "Saved: " + (await jarvis.api("hello", { note: field.value })).note; });
})();

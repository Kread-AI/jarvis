/* The passcode screen a phone sees before anything else. */
(() => {
  "use strict";

  const form = document.getElementById("unlock");
  const code = document.getElementById("code");
  const said = document.getElementById("said");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const send = form.querySelector("button");
    send.disabled = true;
    said.textContent = "";
    try {
      const response = await fetch("/api/unlock", {
        method: "POST",
        headers: { "X-Jarvis": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.value }),
      });
      if (response.ok) return location.replace("/");
      said.textContent = (await response.json()).error || "That did not work.";
    } catch {
      said.textContent = "Your PC could not be reached.";
    }
    code.value = "";
    send.disabled = false;
  });
})();

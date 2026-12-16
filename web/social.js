(() => {
  "use strict";

  const endpoint = "/api/social";
  const section = $("social");
  const heading = $("socialHeading");
  const add = $("socialAdd");
  const refreshAll = $("socialRefresh");
  const status = $("socialStatus");
  const retry = $("socialRetry");
  const overview = $("socialOverview");
  const accounts = $("socialAccounts");
  const drafts = $("socialDraftList");
  const dialog = $("socialDialog");
  const queue = $("postQueue");
  const queueFilters = $("postQueueFilters");
  const queueList = $("postQueueList");
  const queueStatus = $("postQueueStatus");
  const queueRetry = $("postQueueRetry");
  const addVideo = $("postAddForm");
  const addedReview = $("postAddedReview");
  const svgNamespace = "http://www.w3.org/2000/svg";
  const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  const signed = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero" });
  const days = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
  const updatedTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });
  const platforms = { youtube: "YouTube", tiktok: "TikTok", other: "Other" };
  const platformIcons = { youtube: "social", tiktok: "social-tiktok", other: "social-at" };
  const sources = { public: "Public tracking", signed_in: "Signed in", typed: "Manual count" };
  const sendLabels = { approved: "Checked off", sending: "Sending", scheduled: "Scheduled", posted: "Posted",
    in_inbox: "In your TikTok inbox", failed: "Couldn’t send" };
  const postCategories = ["Gaming", "IRL", "AI shorts", "Other"];
  const reviewCards = new Map();
  const completedHere = new Set();
  let selectedCategory = "All", focusedLink;
  let data, reading = false, writing = false, revision = 0, refreshTimer, dialogTrigger;

  const words = (tag, text, className = "") => element(tag, { className, textContent: text });
  const group = (className, ...children) => element("div", { className }, ...children);
  const actions = (...children) => group("social-actions", ...children);
  const copy = (text) => words("p", text, "social-copy");
  const value = (number) => number == null ? "—" : numbers.format(number);
  const change = (period) => period == null ? "—" : signed.format(period);
  const day = (date) => days.format(new Date(`${date}T12:00:00`));
  const key = (...parts) => JSON.stringify(parts);

  function focusKey(node, id) {
    if (id) node.dataset.socialFocus = id;
    return node;
  }

  function button(text, onclick, { id, primary, symbol, className = "" } = {}) {
    const control = element("button", { type: "button", onclick, className: primary ? "primary" : className });
    if (symbol) control.append(icon(symbol));
    control.append(text);
    return focusKey(control, id);
  }

  function svg(tag, attributes = {}) {
    const node = document.createElementNS(svgNamespace, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  function icon(name) {
    const node = svg("svg", { class: "icon", "aria-hidden": "true", focusable: "false" });
    node.append(svg("use", { href: `#i-${name}` }));
    return node;
  }

  function external(text, address, id) {
    let url;
    try { url = new URL(address); } catch { return null; }
    if (!["https:", "http:"].includes(url.protocol)) return null;
    return focusKey(element("a", { textContent: text, href: url.href, target: "_blank", rel: "noopener noreferrer" }), id);
  }

  function metric(label, amount, note = "") {
    return group("social-metric", words("dt", label),
      element("dd", { textContent: amount, title: note }));
  }

  function metrics(className, ...items) {
    return element("dl", { className: `social-metrics ${className}` }, ...items);
  }

  function tile(symbol) { return group("social-tile", icon(symbol)); }

  function followerChart(history) {
    const rows = history.filter(({ followers }) => Number.isFinite(followers));
    const figure = element("figure", { className: "social-chart" });
    if (!rows.length) {
      figure.append(words("figcaption", "No follower readings yet.", "social-chart-empty"));
      return figure;
    }

    const first = rows[0];
    const last = rows.at(-1);
    const low = Math.min(...rows.map(({ followers }) => followers));
    const high = Math.max(...rows.map(({ followers }) => followers));
    const start = Date.parse(first.date);
    const span = Date.parse(last.date) - start;
    const points = rows.map(({ date, followers }) => [
      span ? 5 + ((Date.parse(date) - start) / span) * 350 : 180,
      high === low ? 34 : 55 - ((followers - low) / (high - low)) * 46,
    ]);
    const line = points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
    const [lastX, lastY] = points.at(-1);
    const graph = svg("svg", { viewBox: "0 0 360 64", preserveAspectRatio: "none", role: "img",
      "aria-label": rows.length === 1 ? `${value(first.followers)} followers on ${day(first.date)}` :
        `${value(first.followers)} followers on ${day(first.date)} and ${value(last.followers)} on ${day(last.date)}. Low ${value(low)}, high ${value(high)}.` });
    graph.append(svg("path", { class: "social-chart-grid", d: "M0 10H360M0 32H360M0 54H360" }));
    if (rows.length > 1) graph.append(
      svg("polygon", { class: "social-chart-fill", points: `5,64 ${line} 355,64` }),
      svg("polyline", { class: "social-chart-line", points: line })
    );
    graph.append(svg("line", { class: "social-chart-dot", x1: lastX, x2: lastX + 0.01, y1: lastY, y2: lastY }));
    const caption = rows.length === 1 ? words("span", `First reading · ${day(first.date)}`) :
      group("social-chart-dates", words("span", day(first.date)), words("span", day(last.date)));
    figure.append(graph, element("figcaption", {}, caption));
    return figure;
  }

  function growth(account) {
    const periods = [["Today", account.new.day], ["7 days", account.new.week], ["28 days", account.new.month]];
    const starting = periods.every(([, period]) => period == null);
    return element("section", { className: "social-growth" },
      element("header", { className: "social-line" }, words("h3", "New followers"),
        ...(starting ? [copy("Counting starts today")] : [])),
      metrics("social-changes", ...periods.map(([label, period]) =>
        metric(label, change(period?.change), period ? `Since ${day(period.since)}` : "Needs readings from two days"))),
      followerChart(account.history));
  }

  function fold(title, id, body, detail = "") {
    const summary = element("summary", {}, words("strong", title));
    if (detail) summary.append(words("span", detail));
    return element("details", { className: "social-fold" }, focusKey(summary, id), group("social-fold-body", body));
  }

  function postTitle(post, id) {
    return external(post.title, post.url, id) || words("span", post.title);
  }

  function recentPosts(account) {
    const list = element("ul", { className: "social-posts" }, ...account.posts.map((post, index) => {
      const stats = [[post.views, "views"], [post.likes, "likes"], [post.comments, "comments"], [post.shares, "shares"]]
        .filter(([number]) => number != null).map(([number, label]) => `${value(number)} ${label}`);
      if (post.date) stats.unshift(day(post.date));
      return element("li", {}, element("strong", {}, postTitle(post, key("account", account.id, "post", index))),
        copy(stats.join(" · ")));
    }));
    return fold("Recent posts", key("account", account.id, "posts"),
      account.posts.length ? list : copy("No posts to show yet."), value(account.posts.length));
  }

  function insights(account) {
    const { avg_views, best, posts_28d, engagement_pct } = account.insights;
    const items = [metric("Average views", value(avg_views))];
    if (posts_28d != null) items.push(metric("Posts in 28 days", value(posts_28d)));
    if (engagement_pct != null) items.push(metric("Engagement", `${value(engagement_pct)}%`));
    return fold("Post insights", key("account", account.id, "insights"), group("social-insights",
      metrics("social-detail-metrics", ...items),
      group("social-best", copy("Most viewed recent post"), element("strong", {}, postTitle(best, key("account", account.id, "best"))),
        copy(`${value(best.views)} views`))));
  }

  function analytics(account) {
    const { views, minutes_watched, avg_view_seconds, likes, followers_gained, followers_lost } = account.analytics;
    return fold("YouTube analytics", key("account", account.id, "analytics"), metrics("social-detail-metrics",
      metric("Views", value(views)), metric("Minutes watched", value(minutes_watched)),
      metric("Avg. watch time", avg_view_seconds == null ? "—" : `${value(avg_view_seconds)} sec`),
      metric("Likes", value(likes)), metric("Subscribers gained", value(followers_gained)),
      metric("Subscribers lost", value(followers_lost))), "Last 28 days");
  }

  function accountCard(account) {
    const { id, platform, name, source, stats, refreshing } = account;
    const actionId = (verb) => key("account", id, verb);
    const label = platform === "other" ? "" : platforms[platform];
    const handle = account.handle ? `@${account.handle}` : "";
    const subtitle = [label === name ? "" : label, handle === name ? "" : handle].filter(Boolean).join(" · ");
    const viewLabel = account.updated || stats.views == null ? `Views · ${account.views_scope}` : "Last saved views";
    const profile = external("Open profile", account.url, actionId("profile"));
    if (profile) profile.append(icon("arrow"));

    const secondaryStats = [[stats.following, "following"], [stats.likes, "likes"], [stats.videos, "videos"]]
      .filter(([amount]) => amount != null).map(([amount, label]) => `${value(amount)} ${label}`);
    const card = element("article", { className: "glass social-panel social-account" },
      element("header", { className: "social-account-head" }, tile(platformIcons[platform]),
        group("social-account-name", words("h2", name), ...(subtitle ? [copy(subtitle)] : [])),
        words("span", account.can_post ? "Posting on" : sources[source], "social-chip")),
      metrics("social-account-metrics", metric(platform === "youtube" ? "Subscribers" : "Followers", value(stats.followers)),
        ...(platform === "other" ? [] : [metric(viewLabel, value(stats.views))])),
      ...(secondaryStats.length ? [copy(secondaryStats.join(" · "))] : []), growth(account));

    if (platform !== "other") card.append(group("social-folds", recentPosts(account),
      ...(account.insights ? [insights(account)] : []), ...(account.analytics ? [analytics(account)] : [])));

    const update = platform === "other" ? button("Update count", () => updateCount(account), { id: actionId("count") }) :
      button(refreshing ? "Refreshing…" : "Refresh", () => { if (!refreshing) refresh(id); },
        { id: actionId("refresh"), symbol: "social-refresh" });
    if (refreshing) update.setAttribute("aria-disabled", "true");
    const tools = actions(update);
    if (source === "public") tools.append(button("Sign in for more detail", () => startSignIn(platform, id), { id: actionId("connect") }));
    if (platform !== "other" && !account.can_post) {
      const label = source === "signed_in" ? "Turn on posting" : "Sign in with posting";
      tools.append(button(label, () => startSignIn(platform, id, true), { id: actionId("posting") }));
    }
    if (source === "signed_in") tools.append(button("Sign out", () => confirmAccount(account, "sign_out"), { id: actionId("sign_out") }));
    tools.append(button("Remove", () => confirmAccount(account, "remove"), { id: actionId("remove"), className: "link" }));
    const time = account.updated ? `Last updated ${updatedTime.format(new Date(account.updated))}` : "No update yet";
    const footer = element("footer", { className: "social-card-foot" },
      group("social-card-meta social-line", copy(time), ...(profile ? [profile] : [])), tools);
    if (account.error) footer.prepend(words("p", account.error, "social-error social-account-error"));
    card.append(footer);
    return card;
  }

  function draftRow(draft, allAccounts) {
    const actionId = (verb) => key("draft", draft.id, verb);
    const info = draft.platforms.map((platform) => platforms[platform] || platform);
    if (draft.added) info.push(day(draft.added.slice(0, 10)));
    const tools = actions();
    const feedback = words("p", "", "social-draft-feedback");
    feedback.setAttribute("role", "status");
    if (draft.caption) tools.append(button("Copy caption", () => copyText(draft.caption, "Caption copied.", feedback), { id: actionId("copy") }));
    if (draft.file) tools.append(button("Show file", () => act({ action: "show_draft", id: draft.id }, "Showing the file on your PC.", feedback), { id: actionId("show") }));
    if (needsReview(draft) || remainingPlatforms(draft).length) tools.prepend(reviewLink(draft.id, "Review in Needs you", actionId("review")));
    if (!inProgress(draft)) {
      if (draft.status !== "posted") tools.append(button("Mark posted", () => act({ action: "posted_draft", id: draft.id }, "Marked as posted."), { id: actionId("posted") }));
      tools.append(button("Remove", () => act({ action: "remove_draft", id: draft.id }, "Draft removed."), { id: actionId("remove"), className: "link" }));
    }
    return element("li", { className: "social-draft" },
      group("social-draft-head", tile("social"), group("social-draft-name", words("h3", draft.title), copy(info.join(" · "))),
        ...(draft.waiting || !Object.keys(draft.sends).length ? [words("span", draft.waiting ? "Needs review" : "Posted", "social-chip")] : [])),
      ...sendRows(draft, allAccounts), ...(draft.caption ? [words("blockquote", draft.caption, "social-caption")] : []), tools, feedback);
  }

  function sendState(draft, platform) {
    const state = draft.sends[platform]?.state;
    return platform === "tiktok" && state === "in_inbox" && draft.status === "posted" ? "posted" : state;
  }

  function inProgress(draft) {
    return Object.values(draft.sends).some(({ state }) => state === "approved" || state === "sending");
  }

  function needsReview(draft) {
    return draft.waiting || inProgress(draft) ||
      (draft.status !== "posted" && (sendState(draft, "tiktok") === "in_inbox" ||
        Object.values(draft.sends).some(({ state }) => state === "failed")));
  }

  function remainingPlatforms(draft) {
    return draft.status === "posted" ? [] :
      draft.platforms.filter((platform) => ["youtube", "tiktok"].includes(platform) &&
        (!draft.sends[platform] || draft.sends[platform].state === "failed"));
  }

  const reviewHash = (id) => `#needs/draft/${encodeURIComponent(id)}`;

  function reviewLink(id, label, focusId) {
    return focusKey(element("a", { href: reviewHash(id), textContent: label }), focusId);
  }

  function sendRows(draft, allAccounts, inboxActions = false) {
    return ["youtube", "tiktok"].filter((platform) => draft.sends[platform]).map((platform) => {
      const send = draft.sends[platform];
      const state = sendState(draft, platform);
      const account = allAccounts.find(({ id }) => id === send.account);
      const when = new Date(send.publish_at);
      const scheduled = state === "scheduled" && !Number.isNaN(when.valueOf());
      const link = platform === "youtube" && external("Open on YouTube", send.url, key("draft", draft.id, "youtube"));
      const row = element("div", { className: "post-result" },
        group("post-result-head", icon(platformIcons[platform]), words("strong", platforms[platform]),
          words("span", sendLabels[state] || state, state === "failed" ? "post-state post-error" : "post-state")));
      if (account) row.append(copy(account.name));
      if (scheduled) row.append(words("p", updatedTime.format(when), "post-result-time"));
      if (link?.origin === "https://youtu.be") row.append(link);
      if (state === "failed" && send.error) row.append(words("p", send.error, "post-error"));
      if (state === "in_inbox" && inboxActions) {
        const feedback = words("p", "", "post-notice");
        feedback.setAttribute("role", "status");
        const tools = actions();
        if (draft.caption) tools.append(button("Copy caption", () => copyText(draft.caption, "Caption copied.", feedback),
          { id: key("inbox", draft.id, "copy") }));
        if (!inProgress(draft)) tools.append(button("Mark posted", () => act({ action: "posted_draft", id: draft.id, platform: "tiktok" },
          "Marked as posted.", queueStatus), { id: key("inbox", draft.id, "mark") }));
        row.append(copy(`Open TikTok, tap the inbox notification, ${draft.caption ? "paste the caption, " : ""}turn on the AI-generated label, then tap Post.`),
          ...(draft.caption ? [words("blockquote", draft.caption, "social-caption")] : []), tools, feedback);
      }
      return row;
    });
  }

  function choice(label, name, value, props = {}) {
    const control = input(name, { type: "checkbox", value, required: false, ...props });
    return element("label", { className: "post-choice" }, control, words("span", label));
  }

  function choices(label, ...items) {
    return element("fieldset", { className: "post-choices" }, words("legend", label), ...items);
  }

  function youtubeFields(draft) {
    const privacy = element("select", { name: "privacy" },
      ...["Public", "Unlisted", "Private"].map((label) => new Option(label, label.toLowerCase())));
    const schedule = input("publish_at", { type: "datetime-local", required: false });
    const time = field("Schedule (optional)", schedule);
    time.append(words("small", "Uses the time on Jarvis’s PC.", "social-copy"));
    privacy.addEventListener("change", () => {
      time.hidden = schedule.disabled = privacy.value !== "public";
      if (schedule.disabled) schedule.value = "";
    });
    return element("fieldset", { className: "post-settings", hidden: true, disabled: true },
      words("legend", "YouTube settings"),
      group("post-youtube-copy", field("Title", input("title", { value: draft.title, maxLength: 100 })),
        field("Description", element("textarea", { name: "description", rows: 2, value: draft.caption, maxLength: 4900 }))),
      group("post-visibility", field("Visibility", privacy), time),
      group("post-youtube-labels", choices("Made for kids?", group("post-options",
        choice("Yes", "made_for_kids", "yes", { type: "radio", required: true }),
        choice("No", "made_for_kids", "no", { type: "radio", required: true }))),
      choice("AI-generated content label", "ai_label", "yes", { checked: true })));
  }

  function postingAccounts(draft, allAccounts) {
    return remainingPlatforms(draft).map((platform) => ({
      platform, accounts: allAccounts.filter((a) => a.platform === platform && a.can_post)
        .map(({ id, name, handle }) => ({ id, name: handle && name !== `@${handle}` ? `${name} (@${handle})` : name })),
    }));
  }

  function approvalForm(draft, destinations) {
    if (!destinations.length) return null;
    const info = words("ul", "", "post-plan");
    info.setAttribute("aria-live", "polite");
    const notice = words("p", "", "post-notice");
    notice.setAttribute("role", "status");
    const submitLabel = words("span", "Check off and post");
    const submit = button(submitLabel, approve, { primary: true, symbol: "check" });
    const youtube = destinations.some(({ platform, accounts }) => platform === "youtube" && accounts.length) ? youtubeFields(draft) : null;
    const checks = group("post-options");
    const pickers = group("post-pickers");
    const available = [];
    const form = element("form", { className: "post-approve", onsubmit: (event) => event.preventDefault() });

    for (const { platform, accounts } of destinations) {
      const label = platforms[platform];
      const option = choice(label, "platforms", platform, { disabled: !accounts.length || !draft.video });
      checks.append(option);
      const control = option.querySelector("input");
      if (!accounts.length) {
        pickers.append(element("p", { className: "social-copy" }, `${label} posting is off. `,
          element("a", { href: "#social", textContent: "Open Social accounts" }), "."));
        continue;
      }
      const select = accounts.length > 1 ? element("select", { name: platform, required: true, disabled: true },
        new Option("Choose an account", ""), ...accounts.map((account) => new Option(account.name, account.id))) : null;
      const picker = select ? field(`${label} account`, select) : null;
      if (picker) {
        picker.hidden = true;
        pickers.append(picker);
      }
      available.push({ platform, accounts, control, select, picker });
    }

    const waiting = words("p", "Choose where this video should go.", "social-copy");
    function update() {
      const selected = available.filter(({ control }) => control.checked);
      if (youtube) youtube.disabled = youtube.hidden = !selected.some(({ platform }) => platform === "youtube");
      for (const { picker, select, control } of available) {
        if (picker) picker.hidden = select.disabled = !control.checked;
      }
      waiting.hidden = selected.length > 0 || !available.length || !draft.video;
      submit.disabled = !selected.length;
      const retrying = (selected.length ? selected : available)
        .every(({ platform }) => draft.sends[platform]?.state === "failed");
      submitLabel.textContent = retrying && available.length ? "Check off and retry" : "Check off and post";
      const plan = selected.map(({ platform, accounts, select }) => {
        const account = select ? accounts.find(({ id }) => id === select.value) : accounts[0];
        const name = account ? ` (${account.name})` : "";
        if (platform === "tiktok") return `Jarvis will send this to your TikTok inbox${name}. You tap Post in TikTok.`;
        const settings = new FormData(form);
        const date = new Date(settings.get("publish_at") || NaN);
        const outcome = !Number.isNaN(date.valueOf()) ? `schedule it for ${updatedTime.format(date)}` :
          `upload it as ${settings.get("privacy")}`;
        return `Jarvis will send this to YouTube${name} and ${outcome}.`;
      });
      if (plan.join("") !== info.textContent) info.replaceChildren(...plan.map((line) => words("li", line)));
    }

    async function approve() {
      if (writing || !form.reportValidity()) return;
      const entries = new FormData(form);
      const selected = entries.getAll("platforms");
      if (!selected.length) return;
      const body = { action: "approve", id: draft.id, platforms: selected };
      const accounts = Object.fromEntries(selected.filter((platform) => entries.has(platform))
        .map((platform) => [platform, entries.get(platform)]));
      if (Object.keys(accounts).length) body.accounts = accounts;
      if (selected.includes("youtube")) {
        body.youtube = { title: entries.get("title"), description: entries.get("description"), privacy: entries.get("privacy"),
          made_for_kids: entries.get("made_for_kids") === "yes", ai_label: entries.has("ai_label"),
          publish_at: entries.get("publish_at") || "" };
      }
      await write(async () => {
        submit.setAttribute("aria-disabled", "true");
        announce("Checking off…", { target: notice });
        try {
          const next = await api(endpoint, body);
          completedHere.add(draft.id);
          render(next);
          announce("Checked off.", { target: queueStatus });
        } catch (error) { announce(error.message, { error: true, target: notice }); }
        finally { submit.removeAttribute("aria-disabled"); }
      });
    }

    form.append(group("post-destinations", choices("Send to", checks), pickers), ...(youtube ? [youtube] : []),
      waiting, info, submit, notice);
    form.addEventListener("change", update);
    update();
    return form;
  }

  function videoPreview(draft) {
    let url;
    try { if (draft.video) url = new URL(draft.video, location.href); } catch { /* file is unavailable */ }
    if (!url || url.origin !== location.origin || !url.pathname.startsWith("/media/draft/")) {
      return group("post-media post-media-missing", icon("social"), copy("Video file is missing."));
    }
    const video = element("video", { controls: true, playsInline: true, preload: "none", src: url.href });
    video.setAttribute("aria-label", `Preview ${draft.title}`);
    const problem = copy("Jarvis couldn’t play this file here.");
    problem.hidden = true;
    video.addEventListener("error", () => { problem.hidden = false; });
    return group("post-media", video, problem);
  }

  const queueCategories = new Map(postCategories.map((category) => {
    const node = group("post-queue-category");
    queueList.append(node);
    return [category, { node, groups: new Map() }];
  }));
  const categoryFilters = new Map(["All", ...postCategories].map((category) => {
    const count = words("span", "", "post-filter-count");
    const control = button(`${category} `, () => {
      selectedCategory = category;
      renderQueue(data);
    });
    control.setAttribute("aria-controls", queueList.id);
    control.append(count);
    queueFilters.append(control);
    return [category, { control, count }];
  }));

  const categoryOf = (draft) => queueCategories.has(draft.category) ? draft.category : "Other";

  function updateQueueFilters(queued) {
    const counts = new Map([["All", queued.size]]);
    for (const draft of queued.values()) {
      const category = categoryOf(draft);
      counts.set(category, (counts.get(category) || 0) + 1);
    }
    if (!counts.get(selectedCategory)) selectedCategory = "All";
    for (const [category, { control, count }] of categoryFilters) {
      const total = counts.get(category) || 0;
      control.hidden = !total;
      control.setAttribute("aria-pressed", String(category === selectedCategory));
      if (count.textContent !== value(total)) count.textContent = value(total);
    }
    queueFilters.hidden = !queued.size;
  }

  function queueGroup(category, name) {
    const { node, groups } = queueCategories.get(category);
    if (!groups.has(name)) {
      const label = name ? `${category} · ${name}` : category;
      const section = element("section", { className: "post-queue-group" }, words("h3", label));
      groups.set(name, section);
      node.append(section);
    }
    return groups.get(name);
  }

  function renderQueue(next) {
    const active = document.activeElement;
    const focusInQueue = queue.contains(active);
    const focusedCard = queueList.contains(active) ? active.closest(".post-card") : null;
    const linkedDraft = draftIdFromHash();
    for (const draft of next.drafts) {
      if (reviewCards.has(draft.id) && Object.values(draft.sends).some(({ state }) => state === "posted" || state === "scheduled" ||
        (state === "in_inbox" && draft.status === "posted"))) completedHere.add(draft.id);
    }
    const queued = new Map(next.drafts.filter((draft) => needsReview(draft) || completedHere.has(draft.id) || linkedDraft === draft.id)
      .map((draft) => [draft.id, draft]));
    queue.hidden = !queued.size;
    updateQueueFilters(queued);
    for (const [id, card] of reviewCards) {
      if (queued.has(id)) continue;
      card.node.remove();
      reviewCards.delete(id);
      completedHere.delete(id);
    }
    const groupsShown = new Map();
    for (const draft of queued.values()) {
      const category = categoryOf(draft);
      const section = queueGroup(category, draft.group || "");
      const show = selectedCategory === "All" || selectedCategory === category ||
        inProgress(draft) || completedHere.has(draft.id) || linkedDraft === draft.id;
      groupsShown.set(section, groupsShown.get(section) || show);
      let card = reviewCards.get(draft.id);
      if (!card) {
        const title = element("h4", { tabIndex: -1 });
        const note = words("p", "", "post-card-note");
        const media = group("post-media-slot");
        const results = group("post-results");
        results.setAttribute("aria-live", "polite");
        const approval = group("post-approval-slot");
        const node = element("article", { className: "glass post-card" }, group("post-card-head", title, note), media,
          group("post-body", results, approval));
        card = { node, title, note, media, results, approval };
        reviewCards.set(draft.id, card);
      }
      if (card.node.parentElement !== section) section.append(card.node);
      card.node.hidden = !show;
      if (card.title.textContent !== draft.title) {
        card.title.textContent = draft.title;
        card.media.querySelector("video")?.setAttribute("aria-label", `Preview ${draft.title}`);
      }
      const note = draft.note || "";
      if (card.note.textContent !== note) card.note.textContent = note;
      const video = draft.video || "";
      if (card.video !== video) {
        card.media.replaceChildren(videoPreview(draft));
        card.video = video;
      }
      const rows = JSON.stringify([draft.sends, draft.status, draft.caption,
        next.accounts.filter(({ id }) => Object.values(draft.sends).some((send) => send.account === id))
          .map(({ id, name }) => [id, name])]);
      if (rows !== card.rows) {
        card.results.replaceChildren(...sendRows(draft, next.accounts, true));
        card.rows = rows;
      }
      const destinations = inProgress(draft) ? [] : postingAccounts(draft, next.accounts);
      const form = JSON.stringify([destinations, draft.video]);
      if (form !== card.form) {
        const approval = approvalForm(draft, destinations);
        card.approval.replaceChildren(...(approval ? [approval] : []));
        card.form = form;
      }
    }
    for (const { node, groups } of queueCategories.values()) {
      let showCategory = false;
      for (const [name, section] of groups) {
        if (!groupsShown.has(section)) {
          section.remove();
          groups.delete(name);
          continue;
        }
        section.hidden = !groupsShown.get(section);
        showCategory ||= !section.hidden;
      }
      node.hidden = !showCategory;
    }

    if ($("needs").hidden) return;
    if (!linkedDraft) focusedLink = undefined;
    const target = reviewCards.get(linkedDraft);
    if (target && focusedLink !== linkedDraft) {
      focusedLink = linkedDraft;
      target.title.focus({ preventScroll: true });
      target.node.scrollIntoView({ block: "start" });
    } else if (queue.hidden && focusInQueue) {
      $("needsHeading").focus({ preventScroll: true });
    } else if ((focusedCard && (!focusedCard.isConnected || focusedCard.hidden)) || (queueFilters.contains(active) && active.hidden)) {
      categoryFilters.get(selectedCategory).control.focus({ preventScroll: true });
    } else if (focusedCard && document.activeElement !== active) {
      const replacement = active.isConnected ? active : [...focusedCard.querySelectorAll("[data-social-focus]")]
        .find((node) => node.dataset.socialFocus === active.dataset.socialFocus);
      (replacement || focusedCard.querySelector("h4")).focus({ preventScroll: true });
    }
  }

  function captureFocus(container) {
    return container.contains(document.activeElement) ? document.activeElement.dataset.socialFocus || "" : null;
  }

  function restoreFocus(id) {
    if (section.hidden || dialog.open || id == null) return;
    const target = [...section.querySelectorAll("[data-social-focus]")].find((node) => node.dataset.socialFocus === id);
    (target || (add.hidden ? heading : add)).focus({ preventScroll: true });
  }

  function render(next) {
    if (JSON.stringify(next.totals) !== JSON.stringify(data?.totals)) {
      overview.replaceChildren(element("div", { className: "glass social-panel social-overview" },
        metrics("social-totals", metric("Total followers", value(next.totals.followers)),
          metric("New this week", change(next.totals.new_week)), metric("Accounts", value(next.totals.accounts)))));
    }
    add.hidden = !next.accounts.length;
    refreshAll.hidden = !next.accounts.some((account) => account.platform !== "other");
    refreshAll.setAttribute("aria-disabled", String(next.accounts.some((account) => account.refreshing)));
    const accountsChanged = JSON.stringify(next.accounts) !== JSON.stringify(data?.accounts);
    if (accountsChanged) {
      const focused = captureFocus(accounts);
      const open = new Set([...accounts.querySelectorAll("details[open] > summary")].map((node) => node.dataset.socialFocus));
      accounts.replaceChildren(...(next.accounts.length ? next.accounts.map(accountCard) : [
        element("article", { className: "glass social-panel social-empty" }, tile("social-at"),
          group("social-empty-copy", words("h2", "Track your first account"),
            copy("Enter a YouTube or TikTok @handle, or type a follower count for another platform.")),
          button("Add account", openAdd, { id: "first-account", primary: true, symbol: "plus" }))
      ]));
      for (const summary of accounts.querySelectorAll("summary")) {
        if (open.has(summary.dataset.socialFocus)) summary.parentElement.open = true;
      }
      restoreFocus(focused);
    }
    if (accountsChanged || JSON.stringify(next.drafts) !== JSON.stringify(data?.drafts)) {
      const focused = captureFocus(drafts);
      drafts.replaceChildren(next.drafts.length ? element("ul", {}, ...next.drafts.map((draft) => draftRow(draft, next.accounts))) : copy("No drafts yet."));
      restoreFocus(focused);
    }
    $("socialDrafts").hidden = false;
    data = next;
    if (!queueRetry.hidden) announce("", { target: queueStatus });
    queueRetry.hidden = true;
    renderQueue(next);
    document.dispatchEvent(new CustomEvent("jarvis:waiting-videos",
      { detail: next.drafts.filter((draft) => needsReview(draft) && !inProgress(draft)).length }));
  }

  function announce(message, { error = false, canRetry = false, target = status } = {}) {
    target.classList.toggle("social-error", error);
    target.textContent = message;
    if (target === status) retry.hidden = !canRetry;
  }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    if (data?.drafts.some(inProgress) || (!section.hidden && data?.accounts.some((account) => account.refreshing))) {
      refreshTimer = setTimeout(load, 3000);
    }
  }

  async function load() {
    if (reading || writing) return;
    reading = true;
    const version = revision;
    if (!data) announce("Loading social accounts…");
    try {
      const next = await api(endpoint);
      if (version !== revision) return;
      const wasRefreshing = data?.accounts.some((account) => account.refreshing);
      if (!data || !retry.hidden) announce("");
      render(next);
      if (wasRefreshing && !next.accounts.some((account) => account.refreshing)) announce("Refresh finished.");
    } catch (error) {
      if (version === revision) {
        announce(error.message, { error: true, canRetry: true });
        if (!$("needs").hidden) {
          queue.hidden = queueRetry.hidden = false;
          announce(error.message, { error: true, target: queueStatus });
        }
      }
    } finally {
      reading = false;
      scheduleRefresh();
    }
  }

  async function write(work) {
    if (writing) return;
    writing = true;
    revision++;
    try { await work(); }
    finally {
      writing = false;
      scheduleRefresh();
    }
  }

  async function act(body, message, target = status) {
    await write(async () => {
      announce(body.action === "refresh" ? "Starting refresh…" : "Working…", { target });
      try {
        const next = await api(endpoint, body);
        render(next);
        announce(typeof message === "function" ? message(next) : message, { target });
      } catch (error) { announce(error.message, { error: true, target }); }
    });
  }

  function refresh(id) {
    act(id ? { action: "refresh", id } : { action: "refresh" },
      (next) => next.accounts.some((account) => account.refreshing) ? "Refreshing accounts…" : "Refresh finished.");
  }

  function copyFromField(text) {
    const active = document.activeElement;
    const field = element("textarea", { value: text, readOnly: true, className: "social-copy-field" });
    (dialog.open ? dialog : section.hidden ? queue : section).append(field);
    try {
      field.select();
      if (!document.execCommand("copy")) throw new Error("Copy unavailable");
    } finally {
      field.remove();
      active?.focus({ preventScroll: true });
    }
  }

  async function copyText(text, message, target = dialog.open ? dialog.querySelector(".social-dialog-status") : status) {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else copyFromField(text);
      announce(message, { target });
    } catch {
      announce("Couldn’t copy. Select the text and copy it from here.", { error: true, target });
    }
  }

  function showDialog(title, ...children) {
    if (!dialog.open) dialogTrigger = document.activeElement;
    const titleNode = element("h2", { id: "socialDialogTitle", textContent: title, tabIndex: -1 });
    dialog.replaceChildren(titleNode, ...children);
    if (!dialog.open) dialog.showModal();
    (dialog.querySelector("[data-social-initial]") || titleNode).focus();
    dialog.scrollTop = 0;
  }

  function closeButton(text = "Cancel") { return button(text, () => dialog.close()); }

  function field(label, control) {
    return element("label", { className: "social-field" }, words("span", label), control);
  }

  function input(name, props = {}) {
    return element("input", { name, required: true, autocomplete: "off", ...props });
  }

  function followerField(followers) {
    return field("Followers", input("followers", { inputMode: "numeric", pattern: "[0-9,]+", value: followers ?? "" }));
  }

  function dialogForm(fields, label, onSave, { pending = "Saving…", extra = [] } = {}) {
    const notice = words("p", "", "social-dialog-status");
    notice.setAttribute("role", "status");
    const submit = words("button", label, "primary");
    submit.type = "submit";
    const form = element("form", { className: "social-form", autocomplete: "off" }, ...fields,
      notice, actions(submit, closeButton()), ...extra);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      write(async () => {
        const entries = Object.fromEntries(new FormData(form));
        const active = document.activeElement;
        const controls = [...form.elements].filter((control) => !control.disabled);
        for (const control of controls) control.disabled = true;
        notice.classList.remove("social-error");
        notice.textContent = pending;
        try { await onSave(entries, form); }
        catch (error) {
          notice.classList.add("social-error");
          notice.textContent = error.message;
        } finally {
          for (const control of controls) control.disabled = false;
          if (dialog.open && section.hidden) dialog.close();
          else if (dialog.open && form.isConnected) active?.focus();
        }
      });
    });
    return form;
  }

  function saved(next, message) {
    render(next);
    dialog.close();
    announce(message);
  }

  function openAdd() {
    if (writing) return;
    const platform = element("select", { name: "platform" }, ...Object.entries(platforms).map(([id, name]) => new Option(name, id)));
    const handle = field("@handle or profile link", input("handle", { placeholder: "@yourhandle", autocapitalize: "none", spellcheck: false, maxLength: 500 }));
    const optionalHandle = field("@handle (optional)", input("handle", { required: false, placeholder: "@yourhandle", autocapitalize: "none", maxLength: 60 }));
    const name = field("Platform name", input("name", { placeholder: "e.g. Instagram", maxLength: 40 }));
    const followers = followerField();
    const platformFields = group("social-form-fields", handle);
    const signIn = button("Sign in for more detail", () => startSignIn(platform.value), { className: "link" });
    const signInPosting = button("Sign in with posting", () => startSignIn(platform.value, undefined, true), { className: "link" });
    const more = group("social-more-detail", copy("Public tracking is enough to get started."), actions(signIn, signInPosting));
    platform.addEventListener("change", () => {
      const manual = platform.value === "other";
      platformFields.replaceChildren(...(manual ? [name, optionalHandle, followers] : [handle]));
      more.hidden = manual;
    });
    const form = dialogForm([field("Platform", platform), platformFields], "Track account", async (fields) => {
      saved(await api(endpoint, { action: "add", ...fields }), "Account added.");
    }, { pending: "Adding your account… Public tracking can take a minute.", extra: [more] });
    handle.querySelector("input").setAttribute("data-social-initial", "");
    showDialog("Add account", form);
  }

  function updateCount(account) {
    if (writing) return;
    const followers = followerField(account.stats.followers);
    followers.querySelector("input").setAttribute("data-social-initial", "");
    showDialog("Update followers", copy(account.name), dialogForm([followers], "Save count", async (fields) => {
      saved(await api(endpoint, { action: "count", id: account.id, ...fields }), "Follower count saved.");
    }));
  }

  function confirmAccount(account, action) {
    if (writing) return;
    const removing = action === "remove";
    const title = removing ? "Remove account?" : "Sign out?";
    const detail = removing || !account.handle ? "This removes the account and its follower history from Jarvis." :
      "Jarvis will keep tracking the public numbers for this account.";
    showDialog(title, words("p", account.name, "social-confirm-name"), copy(detail),
      dialogForm([], removing ? "Remove account" : "Sign out", async () => {
        saved(await api(endpoint, { action, id: account.id }), removing ? "Account removed." : "Signed out.");
      }));
  }

  function setupSteps(platform) {
    if (platform === "youtube") return element("ol", { className: "social-steps" },
      element("li", {}, "Create a project in ", external("Google Cloud Console", "https://console.cloud.google.com/"), "."),
      words("li", "Under APIs & Services → Library, enable YouTube Data API v3 and YouTube Analytics API."),
      words("li", "Set up the consent screen in Google Auth Platform. Under Audience, pick Personal if offered. Otherwise pick External, then Publish app so sign-in doesn’t expire every week."),
      words("li", "Under Clients → Create client, choose Desktop app. Copy the Client ID and Client secret below."));
    const redirect = data.platforms.tiktok.redirect;
    const redirectCopy = button("Copy URI", () => copyText(redirect, "Redirect URI copied."));
    return element("ol", { className: "social-steps" },
      element("li", {}, "At ", external("TikTok for Developers", "https://developers.tiktok.com/"), ", open Manage apps → Connect an app."),
      words("li", "Create a Sandbox and add your TikTok account as a target user."),
      words("li", "Add Login Kit with scopes user.info.basic, user.info.stats and video.list."),
      words("li", "For posting, add Content Posting API with the video.upload scope. This sends videos to your TikTok inbox. Jarvis hasn’t confirmed whether TikTok’s free sandbox allows inbox uploads."),
      element("li", {}, "Add this Desktop redirect URI.", group("social-redirect", words("code", redirect), redirectCopy)),
      words("li", "Copy the Client key and Client secret below."));
  }

  function startSignIn(platform, id, posting = false) {
    if (writing) return;
    const name = platforms[platform];
    const signInLabel = posting ? "Sign in with posting" : "Sign in";
    if (!data.platforms[platform].keys_saved) {
      const fields = [setupSteps(platform)];
      if (platform === "youtube") fields.push(copy("Google may say the app is unverified. It’s the app you just created."));
      fields.push(field(platform === "youtube" ? "Client ID" : "Client key", input("client_id", { maxLength: 200, spellcheck: false, autocapitalize: "none" })),
        field("Client secret", input("client_secret", { type: "password", maxLength: 200, spellcheck: false })));
      showDialog(`Set up ${name} sign-in`, dialogForm(fields, "Save and continue", async (values, form) => {
        if (!data.platforms[platform].keys_saved) {
          render(await api(endpoint, { action: "save_keys", platform, ...values }));
          form.reset();
          for (const field of form.querySelectorAll("label")) field.hidden = true;
          for (const input of form.querySelectorAll("input")) input.required = false;
          form.querySelector('[type="submit"]').textContent = signInLabel;
        }
        await connect(platform, id, posting);
      }, { pending: "Preparing sign-in…" }));
      return;
    }
    const fields = [copy(posting ? `Continue on ${name}’s page and allow uploads.` : `Continue on ${name}’s own page.`)];
    if (posting && platform === "tiktok") fields.push(copy("Enable Content Posting API with video.upload for inbox uploads. Jarvis hasn’t confirmed whether TikTok’s free sandbox allows them."));
    showDialog(`Sign in to ${name}`, dialogForm(fields, signInLabel, () => connect(platform, id, posting), { pending: "Opening sign-in…" }));
  }

  async function connect(platform, id, posting) {
    const next = await api(endpoint, { action: "connect", platform, ...(id ? { id } : {}), ...(posting ? { posting: true } : {}) });
    render(next);
    const link = external(`Open ${platforms[platform]} sign-in`, next.result?.open);
    if (!link || link.protocol !== "https:") throw new Error("Jarvis couldn’t open the sign-in page. Try again.");
    showDialog(`Sign in to ${platforms[platform]}`,
      copy("Finish signing in on the new tab, then return to Jarvis. If it didn’t open, use the link below."),
      actions(link, button("Done", () => { dialog.close(); load(); })));
    window.open(link.href, "_blank", "noopener,noreferrer");
  }

  const addStatus = $("postAddStatus");
  addVideo.addEventListener("input", () => {
    if (addStatus.classList.contains("social-error")) announce("", { target: addStatus });
  });
  addVideo.addEventListener("submit", (event) => {
    event.preventDefault();
    const fields = new FormData(addVideo);
    const platforms = fields.getAll("platforms");
    if (!platforms.length) {
      announce("Choose YouTube, TikTok or both.", { error: true, target: addStatus });
      addVideo.elements.namedItem("platforms")[0].focus();
      return;
    }
    write(async () => {
      const submit = addVideo.querySelector("button");
      submit.setAttribute("aria-disabled", "true");
      addedReview.hidden = true;
      announce("Adding video…", { target: addStatus });
      try {
        const next = await api(endpoint, { action: "add_draft", file: fields.get("file"), title: fields.get("title"),
          caption: fields.get("caption"), platforms });
        const newDraft = next.drafts.at(-1);
        render(next);
        addVideo.reset();
        if (newDraft) {
          addedReview.href = reviewHash(newDraft.id);
          addedReview.hidden = false;
        }
        announce("Added to Needs you.", { target: addStatus });
      } catch (error) { announce(error.message, { error: true, target: addStatus }); }
      finally { submit.removeAttribute("aria-disabled"); }
    });
  });

  add.addEventListener("click", openAdd);
  refreshAll.addEventListener("click", () => { if (refreshAll.getAttribute("aria-disabled") !== "true") refresh(); });
  retry.addEventListener("click", load);
  queueRetry.addEventListener("click", load);
  dialog.addEventListener("cancel", (event) => { if (writing) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    dialog.replaceChildren();
    if (section.hidden) return;
    if (dialogTrigger?.isConnected && dialogTrigger.getClientRects().length) dialogTrigger.focus({ preventScroll: true });
    else restoreFocus(dialogTrigger?.dataset.socialFocus || "");
  });
  document.addEventListener("jarvis:page", ({ detail }) => {
    if (detail === "social" || detail === "needs") load();
    if (detail !== "social" && dialog.open && !writing) dialog.close();
    if (detail !== "needs") focusedLink = undefined;
  });
  const syncQueueLink = () => { if (data && !$("needs").hidden) renderQueue(data); };
  window.addEventListener("popstate", syncQueueLink);
  window.addEventListener("hashchange", syncQueueLink);
  window.addEventListener("focus", load);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
  load();
})();

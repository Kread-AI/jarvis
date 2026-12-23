(() => {
  "use strict";

  const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  const months = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });
  const days = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
  const cash = (cents) => currency.format(cents / 100);
  const dollars = (cents) => cents == null ? "" : (cents / 100).toFixed(2);
  const monthName = (month) => months.format(new Date(month + "-01T12:00:00"));
  const dateName = (date) => days.format(new Date(date + "T12:00:00"));
  const labelCase = (key) => key[0].toUpperCase() + key.slice(1);
  const words = (tag, text, className = "") => element(tag, { textContent: text, className });
  const copy = (text) => words("p", text, "money-copy");
  const group = (className, ...children) => element("div", { className }, ...children);
  const actions = (...children) => group("money-actions", ...children);
  const grid = (...children) => group("money-grid", ...children);
  const items = (...children) => element("ul", { className: "money-rows" }, ...children);
  const errorLine = () => {
    const node = words("p", "", "money-error");
    node.setAttribute("role", "alert");
    return node;
  };
  const button = (text, onclick, key = "", primary = false) => {
    const node = words("button", text, primary ? "primary" : "");
    Object.assign(node, { type: "button", onclick });
    if (key) node.dataset.moneyFocus = key;
    return node;
  };
  const submit = (text) => element("button", { type: "submit", className: "primary", textContent: text });
  const panel = (title, detail = "", tools = "", ...children) =>
    element("article", { className: "glass money-panel" },
      group("money-panel-head", group("", words("h2", title), detail ? copy(detail) : ""), tools), ...children);
  const fold = (title, ...body) => element("details", { className: "money-fold" }, words("summary", title), ...body);
  const empty = (text, action) => group("money-empty", copy(text), action);
  const row = (title, detail, value, ...tools) => element("li", { className: "money-row" },
    group("money-row-copy", words("strong", title), detail ? copy(detail) : ""),
    value == null ? "" : words("strong", cash(value), "money-value"),
    tools.length ? actions(...tools) : "");
  const metrics = (...entries) => element("dl", { className: "money-metrics" }, ...entries.map(([name, value]) =>
    group("", words("dt", name), words("dd", value == null ? "—" : cash(value)))));
  const cashFlow = (total, income = "income", expense = "spending") =>
    metrics(["Money in", total[income]], ["Money out", total[expense]], ["Net", total.net]);

  function meter(label, amount, target) {
    const progress = element("progress", { max: Math.max(1, target), value: Math.min(Math.max(0, amount), target) });
    progress.setAttribute("aria-label", label);
    return progress;
  }

  const input = (name, value = "", extra = {}) => element("input", { name, value, ...extra });
  const amount = (name, cents, extra = {}) => input(name, dollars(cents),
    { type: "number", step: "0.01", min: "0", inputMode: "decimal", ...extra });
  const select = (name, current, choices) => element("select", { name },
    ...choices.map((choice) => {
      const [value, label] = typeof choice === "string" ? [choice, labelCase(choice)] : choice;
      return new Option(label, value, false, value === current);
    }));
  const field = (label, control, hint = "") => element("label", { className: "money-field" },
    words("span", label), control, hint ? words("small", hint, "money-copy") : "");
  const check = (label, name, checked, value = "on") =>
    element("label", { className: "money-check" }, input(name, value, { type: "checkbox", checked }), words("span", label));
  const textArea = (name, value = "", extra = {}) => element("textarea", { name, value, ...extra });
  const dataOf = (form) => Object.fromEntries(new FormData(form));
  const accountOptions = (accounts) => [["", "No account"], ...accounts.map(({ id, name }) => [id, name])];

  function ledger(id, paint) {
    const section = $(id);
    const month = $(id + "Month");
    const content = $(id + "Panes");
    const tools = $(id + "Tools");
    const status = $(id + "Feedback");
    const dialog = $(id + "Dialog");
    const endpoint = "/api/" + id;
    let data, loading = false, saving = false;

    const busy = () => {
      month.disabled = loading || saving;
      content.inert = loading;
      for (const control of tools.querySelectorAll("button")) control.disabled = loading || saving;
    };

    async function load(value = month.value) {
      if (loading || saving) return;
      const focused = document.activeElement === month;
      loading = true;
      busy();
      status.textContent = "Loading ledger…";
      try {
        data = await api(value ? endpoint + "?month=" + encodeURIComponent(value) : endpoint);
        month.value = data.month;
        tools.hidden = false;
        paint(data);
        status.replaceChildren();
      } catch (error) {
        month.value = data?.month || "";
        status.replaceChildren(words("span", error.message), " ", button("Try again", () => load(value)));
      } finally {
        loading = false;
        busy();
        if (focused && !section.hidden && document.activeElement === document.body) month.focus();
      }
    }

    month.onchange = () => {
      if (/^(?!000[01])\d{4}-(0[1-9]|1[0-2])$/.test(month.value)) {
        month.setCustomValidity("");
        load();
      } else {
        month.setCustomValidity("Enter a month as YYYY-MM.");
        month.reportValidity();
      }
    };
    month.oninput = () => month.setCustomValidity("");
    dialog.addEventListener("cancel", (event) => { if (saving) event.preventDefault(); });

    function restoreFocus(initiator) {
      if (section.hidden) return;
      if (initiator?.isConnected && initiator.getClientRects().length) return initiator.focus();
      const key = initiator?.dataset.moneyFocus;
      const target = [...content.querySelectorAll("[data-money-focus]")].find((node) =>
        node.dataset.moneyFocus === key && node.getClientRects().length);
      (target || section.querySelector('[role="tab"][aria-selected="true"]') || section.querySelector("h1")).focus();
    }

    function formAction(form, error, build, done) {
      form.onsubmit = async (event) => {
        event.preventDefault();
        if (saving || loading) return;
        const initiator = dialog.contains(form) ? trigger : document.activeElement;
        error.textContent = "";
        saving = true;
        busy();
        const controls = [...form.elements].filter((control) => !control.disabled);
        try {
          const body = build(dataOf(form));
          for (const control of controls) control.disabled = true;
          data = await api(endpoint, { ...await body, month: data.month });
          if (dialog.contains(form)) dialog.close();
          done(data, error);
          if (!form.isConnected || dialog.contains(form)) restoreFocus(initiator);
        } catch (errorValue) {
          error.textContent = errorValue.message;
        } finally {
          for (const control of controls) control.disabled = false;
          saving = false;
          busy();
          if (!section.hidden && document.activeElement === document.body && form.isConnected) {
            (dialog.open ? form.querySelector('[type="submit"]') : initiator)?.focus();
          }
        }
      };
      return form;
    }

    let trigger;
    function modal(title, fields, verb, build, success) {
      if (saving || loading) return;
      trigger = document.activeElement;
      const error = errorLine();
      const cancel = button("Cancel", () => dialog.close());
      const form = element("form", { className: "money-form" },
        element("h2", { id: id + "DialogTitle", textContent: title }), ...fields,
        error, actions(submit(verb), cancel));
      formAction(form, error, build, (next) => {
        paint(next);
        status.textContent = typeof success === "function" ? success(next) : success;
      });
      dialog.replaceChildren(form);
      dialog.showModal();
    }

    document.addEventListener("jarvis:page", ({ detail }) => {
      if (detail === id) load();
      else if (dialog.open && !saving) dialog.close();
    });
    return { modal, formAction, load, status };
  }

  const moneyRoutes = [
    ["overview", "Wallet"], ["income", "Income"], ["spending", "Spending"], ["budgets", "Budgets"],
    ["savings", "Savings goals"], ["bills", "Bills due"], ["worth", "Net worth"],
    ["review", "Month-end review"], ["taxes", "Taxes"],
  ];
  const incomeNames = { job: "Job pay", tips: "Tips", self: "Self-employment", payout: "Payout", gift: "Gift", other: "Other income" };
  const accountNames = {
    checking: "Checking", savings: "Savings", cash: "Cash", investment: "Investment",
    other: "Other", card: "Credit card", loan: "Loan",
  };
  let money, moneyView, active = "overview", walletSelected;
  const moneyTabs = $("moneyTabs");
  const moneyPanes = $("moneyPanes");
  const moneyPages = {};
  const entryType = (entry) => entry.kind === "income" ? incomeNames[entry.type] : entry.category;
  // An entry dated in another month leaves the screen when saved, so say where it went.
  const savedNote = (date, month, normal) => !date || date.startsWith(month) ? normal
    : "Saved under " + monthName(date.slice(0, 7)) + ". Change Ledger month to see it.";
  const entryDate = (view) => view.today.startsWith(view.month) ? view.today : view.month + "-01";
  const dateField = (value) => field("Date", input("date", value, { type: "date", required: true }));
  const nameField = (name) => field("Name", input("name", name, { required: true, maxLength: 60 }));
  const positive = { required: true, min: "0.01" };

  function moneyForm(kind, old = {}, entryKind) {
    const view = moneyView;
    const category = () => field("Category", select("category", old.category || "Other", view.categories));
    const options = {
      account: () => [
        nameField(old.name),
        field("Account type", select("type", old.type, view.account_types.map((id) => [id, accountNames[id]]))),
        field("Balance in dollars", amount("balance", old.balance_cents ?? 0, { required: true, min: "" }),
          "For a credit card or loan, enter the amount you owe. Use a name only and leave out account numbers."),
      ],
      entry: () => [
        grid(dateField(old.date || entryDate(view)),
          field(entryKind === "income" ? "Amount received" : "Amount spent", amount("amount", old.amount_cents, positive))),
        field("Description (optional)", input("label", old.label, { maxLength: 80 })),
        field("Account (optional)", select("account_id", old.account_id || "", accountOptions(view.accounts)),
          "Linking an account updates its recorded balance."),
        ...(entryKind === "income" ? [
          field("Income type", select("type", old.type, view.income_types.map((id) => [id, incomeNames[id]]))),
          grid(field("Pay before taxes (optional)", amount("gross", old.gross_cents)),
            field("Federal tax withheld (optional)", amount("withheld", old.withheld_cents))),
        ] : [
          category(), check("Count this as a business expense", "business", !!old.business),
        ]),
      ],
      budget: () => [category(), field("Monthly limit", amount("limit", old.limit_cents, positive))],
      goal: () => [nameField(old.name), field("Savings target", amount("target", old.target_cents, positive)),
        field("Saved so far (optional)", amount("saved", old.saved_cents))],
      bill: () => [nameField(old.name), field("Amount", amount("amount", old.amount_cents, positive)),
        field("Day of the month it is due", input("due_day", old.due_day, { type: "number", min: 1, max: 31, required: true })),
        check("This bill is a subscription", "subscription", !!old.subscription)],
      wallet: () => [
        copy("Watch only. Paste the public receiving address. Never type a recovery phrase or private key here or anywhere in Jarvis; it does not need them."),
        nameField(old.name),
        field("Coin", select("chain", old.chain || "btc", view.coins.map(({ id, name }) => [id, name]))),
        field("Public receiving address", input("address", old.address, {
          required: true, autocomplete: "off", spellcheck: false, autocapitalize: "off",
        })),
        copy("To read the balance, only this address is sent to a public blockchain service. The coin price comes from Coinbase."),
      ],
    };
    const name = kind === "entry" ? (entryKind === "income" ? "income entry" : "spending entry")
      : kind === "wallet" ? "crypto wallet" : kind;
    let savedDate;
    money.modal((old.id ? "Edit " : "Add ") + name, options[kind](), "Save", (item) => {
      savedDate = item.date;
      if (kind === "entry") {
        item.kind = entryKind;
        if (entryKind === "spending") item.business = !!item.business;
      }
      if (kind === "bill") item.subscription = !!item.subscription;
      return { action: old.id ? "update" : "add", kind, id: old.id, item };
    }, (next) => savedNote(savedDate, next.month, labelCase(name) + " saved."));
  }

  function removeMoney(kind, item) {
    const removeCopy = {
      account: "The entries linked to this account stay in your ledger. Their account link will be cleared.",
      entry: "If this entry is linked to an account, its effect on the recorded balance will be reversed.",
      wallet: "Jarvis stops watching this address. Your wallet and coins are not touched.",
    };
    const verb = kind === "wallet" ? "Unlink" : "Delete";
    money.modal(verb + " " + kind + "?", [copy(removeCopy[kind] || "This removes it from your ledger.")],
      verb, () => ({ action: "delete", kind, id: item.id }), labelCase(kind) + " " + verb.toLowerCase() + "ed.");
  }
  const moneyEdits = (kind, item) => [
    button("Edit", () => moneyForm(kind, item, item.kind), "edit-" + item.id),
    button("Delete", () => removeMoney(kind, item), "delete-" + item.id),
  ];
  const addMoney = (kind, entryKind) => button("Add " + (entryKind || kind),
    () => moneyForm(kind, {}, entryKind), "add-" + (entryKind || kind), true);

  function moneyEntryRow(entry, editable = true) {
    const account = moneyView.accounts.find(({ id }) => id === entry.account_id);
    const sign = entry.kind === "income" ? 1 : -1;
    return row(entry.label || entryType(entry), [dateName(entry.date), entry.label && entryType(entry), account?.name,
      entry.business && "Business expense"].filter(Boolean).join(" · "),
    sign * entry.amount_cents, ...(editable ? moneyEdits("entry", entry) : []));
  }

  const linkWallet = () => button("Link crypto wallet", () => moneyForm("wallet"), "add-wallet");
  const coinOf = (item) => moneyView.coins.find(({ id }) => id === item.chain);

  function cryptoDetail(item) {
    const coin = coinOf(item);
    const error = errorLine();
    const refresh = element("form", { className: "money-form" }, error, actions(submit("Refresh balance"),
      ...moneyEdits("wallet", item)));
    money.formAction(refresh, error, () => ({ action: "refresh_wallets" }), (next) => paintMoney(next));
    const checked = item.checked && new Date(item.checked).toLocaleString("en-US",
      { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    return [words("h3", item.name), copy(coin.name + " · watch only"),
      metrics(["Value", item.value_cents ?? null]),
      item.amount == null ? "" : copy(item.amount + " " + coin.symbol + " at " + cash(item.price * 100) + " each · checked " + checked),
      copy("Address " + item.address.slice(0, 6) + "…" + item.address.slice(-6)),
      item.error ? words("p", item.error, "money-error") : "",
      refresh];
  }

  function wallet(view) {
    const { accounts, wallet: totals } = view;
    const walletItems = [...accounts, ...view.wallets, ...view.goals];
    const tracked = accounts.length || view.wallets.length;
    const current = walletItems.find(({ id }) => id === walletSelected) || walletItems[0];
    walletSelected = current?.id;
    const detail = group("money-wallet-detail");
    detail.id = "moneyWalletDetail";
    const render = (account) => {
      if (account.address) return detail.replaceChildren(...cryptoDetail(account));
      if (account.target_cents != null) {
        detail.replaceChildren(words("h3", account.name), copy("Savings goal"),
          metrics(["Saved", account.saved_cents], ["Target", account.target_cents]),
          meter(account.name + " savings progress", account.saved_cents, account.target_cents),
          actions(button("Open savings goals", () => showMoneyTab("savings", true))));
        return;
      }
      const recent = view.entries.filter(({ account_id }) => account_id === account.id).slice(0, 4);
      detail.replaceChildren(words("h3", account.name), copy("Recent entries · " + monthName(view.month)),
        recent.length ? items(...recent.map((entry) => moneyEntryRow(entry, false))) :
          empty("Add income or spending and link it to this account to see it here.",
            actions(addMoney("entry", "income"), addMoney("entry", "spending"))));
    };
    const show = (account) => {
      render(account);
      detail.append(hologram.picker(account.id));
    };
    const cards = walletItems.map((item) => {
      const goal = item.target_cents != null;
      const value = goal ? item.saved_cents : item.address ? item.value_cents : item.balance_cents;
      return {
        id: item.id, name: item.name, value: value == null ? "—" : cash(value), focus: "wallet-" + item.id,
        kind: goal ? "goal" : item.address ? "crypto" : item.type,
        label: goal ? "Goal of " + cash(item.target_cents)
          : item.address ? coinOf(item).symbol + " · watch only" : accountNames[item.type],
      };
    });
    const front = [
      metrics(["Total balance", tracked ? totals.balance : null], ["Free to spend", accounts.length ? totals.free : null]),
      group("money-split", words("span", "Set aside for goals and bills"), words("strong", cash(totals.set_aside))),
      meter("Set aside compared with recorded balance", totals.set_aside, Math.max(0, totals.balance)),
      copy(cash(totals.saved) + " saved toward goals · " + cash(totals.bills_due) + " in unpaid bills."),
      view.wallets.length ? copy("Total includes " + cash(totals.crypto) + " in crypto. Free to spend leaves it out.") : "",
    ];
    const hologram = window.holoWallet({
      cards, front, selected: current?.id, controls: detail.id,
      onSelect: (id) => {
        walletSelected = id;
        show(walletItems.find((item) => item.id === id));
      },
    });
    const walletBody = group("money-wallet-layout", hologram.stage, detail);
    if (current) show(current);
    else detail.append(words("h3", "Add your first account"),
      empty("Start with an account balance you want to track, or link a crypto wallet.", addMoney("account")));
    return panel("Wallet", "Free to spend is checking and cash minus this month’s unpaid bills.",
      actions(linkWallet(), walletItems.length ? addMoney("account") : ""), walletBody);
  }

  function overview(view) {
    return [wallet(view), grid(
      panel("Cash flow", monthName(view.month), "",
        view.totals.count ? cashFlow(view.totals) :
          empty("Add income or spending to see this month’s cash flow.", actions(addMoney("entry", "income"), addMoney("entry", "spending")))),
      panel("Account balances", "Current recorded balances", "",
        view.accounts.length ? items(...view.accounts.map((account) =>
          row(account.name, accountNames[account.type], account.balance_cents, ...moneyEdits("account", account)))) :
          empty("Add an account to list its balance here.", addMoney("account"))))];
  }

  function entries(view, kind) {
    const list = view.entries.filter((entry) => entry.kind === kind);
    const title = kind === "income" ? "Money in" : "Spending entries";
    const entryPanel = panel(title, monthName(view.month), list.length ? addMoney("entry", kind) : "",
      list.length ? items(...list.map((entry) => moneyEntryRow(entry))) :
        empty("Add " + kind + " to start this month’s records.", addMoney("entry", kind)));
    if (kind === "income") return [entryPanel];
    const categories = new Map();
    for (const entry of list) categories.set(entry.category, (categories.get(entry.category) || 0) + entry.amount_cents);
    const summary = [...categories].sort((a, b) => b[1] - a[1]);
    const subscriptions = view.bills.filter((bill) => bill.subscription);
    return [grid(
      panel("Spending by category", monthName(view.month), "", summary.length ?
        items(...summary.map(([category, value]) => row(category, "", value))) :
        empty("Add a spending entry with a category to see the breakdown.", addMoney("entry", "spending"))),
      panel("Recurring subscriptions", "Current month", "", subscriptions.length ?
        items(...subscriptions.map((bill) => row(bill.name, "Due " + dateName(bill.due), bill.amount_cents))) :
        empty("Add a bill and mark it as a subscription to track it here.", addMoney("bill")))), entryPanel];
  }

  function budgets(view) {
    return [panel("Category caps", monthName(view.month), view.budgets.length ? addMoney("budget") : "",
      view.budgets.length ? items(...view.budgets.map((item) => element("li", { className: "money-meter-row" },
        group("money-split", words("h3", item.category), actions(...moneyEdits("budget", item))),
        meter(item.category + " budget", item.spent_cents, item.limit_cents),
        copy(cash(item.spent_cents) + " spent of " + cash(item.limit_cents) + " · " +
          cash(Math.abs(item.limit_cents - item.spent_cents)) + (item.spent_cents > item.limit_cents ? " over" : " left"))))) :
          empty("Add a monthly limit for a spending category to see how much is left.", addMoney("budget")))];
  }

  function changeGoal(goal, take) {
    const verb = take ? "Take from goal" : "Add to goal";
    money.modal(verb, [copy(goal.name + " has " + cash(goal.saved_cents) + " saved."),
      field("Amount", amount("amount", null, { ...positive, max: take ? dollars(goal.saved_cents) : "" }))],
    verb, ({ amount }) => ({ action: "save_to_goal", id: goal.id, amount: take ? "-" + amount : amount }), "Goal updated.");
  }

  function goals(view) {
    if (!view.goals.length) return [panel("Savings goals", "", "",
      empty("Add a goal with a target amount and track what you set aside.", addMoney("goal")))];
    return [group("money-goals-head", copy("Balances you track toward a target."), addMoney("goal")),
      group("money-grid money-grid-three", ...view.goals.map((goal) => {
        const take = button("Take out", () => changeGoal(goal, true), "take-" + goal.id);
        take.disabled = !goal.saved_cents;
        return panel(goal.name, cash(goal.saved_cents) + " saved of " + cash(goal.target_cents), "",
          meter(goal.name + " savings progress", goal.saved_cents, goal.target_cents),
          copy(goal.saved_cents >= goal.target_cents ? "Target reached." : cash(goal.target_cents - goal.saved_cents) + " to go."),
          actions(button("Add savings", () => changeGoal(goal, false), "add-to-" + goal.id, true), take, ...moneyEdits("goal", goal)));
      }))];
  }

  // ---- recurring bills found in the owner's mail

  const EVERY = { month: "a month", year: "a year", week: "a week", unknown: "" };
  const addable = (bill) => !bill.tracked && !bill.ended && bill.every === "month" && bill.amount;
  const price = (bill) => (bill.amount ? cash(Math.round(bill.amount * 100)) : "amount not shown")
    + (EVERY[bill.every] ? " " + EVERY[bill.every] : "");

  // The search takes minutes, so it runs on its own and the page checks back.
  let billPoll = 0;
  function watchBillScan(view) {
    clearTimeout(billPoll);
    if (!view.found?.running) return;
    billPoll = setTimeout(async () => {
      let next = view;
      try { next = await api("/api/money"); } catch { /* Jarvis may be busy; look again */ }
      if (next.found.running) return watchBillScan(next);
      money.load();
    }, 5000);
  }

  async function searchBills() {
    money.status.textContent = "";
    try {
      await api("/api/money", { action: "find_bills" });
      money.load();
    } catch (error) {
      money.status.textContent = error.message;
    }
  }

  function reviewBills(found) {
    const fresh = found.items.filter(addable);
    const others = found.items.filter((bill) => !addable(bill));
    const note = (bill) => bill.tracked ? "already tracked" : bill.ended ? "looks cancelled"
      : bill.every !== "month" ? "not monthly, so not added" : "no amount, add it by hand";
    money.modal("Bills found in your email", [
      copy("Read " + (found.accounts.join(", ") || "your Gmail") + " on " + found.at
        + ". Check the amounts before you add them. Nothing is added until you press Add."),
      ...fresh.map((bill) => element("div", {},
        check(bill.name + " · " + price(bill) + (bill.due_day ? " · day " + bill.due_day : ""), "bill-" + bill.id, true),
        copy([bill.why, bill.account].filter(Boolean).join(" · ")))),
      fresh.length ? "" : copy("There is nothing new to add."),
      others.length ? element("div", {}, words("h3", "Also found"),
        ...others.map((bill) => copy(bill.name + " · " + price(bill) + " · " + note(bill)))) : "",
      ...found.problems.map((problem) => copy("Could not read: " + problem)),
    ], "Add ticked bills", (values) => ({ action: "add_found",
      ids: Object.keys(values).filter((key) => key.startsWith("bill-")).map((key) => key.slice(5)) }),
    (next) => next.result.added + " bills added.");
  }

  function billFinder(view) {
    const found = view.found;
    const searching = found.running;
    return panel("Find bills in your email",
      searching ? "Reading a year of mail. This takes a few minutes; you can leave this page."
        : "Jarvis reads receipts and statements in the Gmail accounts connected to Claude. Read only, and it uses your Claude plan.",
      actions(
        found.at && !searching ? button(found.items.some(addable) ? "Review " + found.items.filter(addable).length + " found" : "See what was found", () => reviewBills(found), "review-bills", true) : "",
        searching ? words("span", "Searching…", "money-copy") : button(found.at ? "Search again" : "Find bills in email", searchBills, "find-bills", !found.at)),
      found.error ? words("p", found.error, "money-error") : "",
      found.at && !searching ? copy("Last searched " + found.at + ".") : "");
  }

  function bills(view) {
    watchBillScan(view);
    return [billFinder(view), panel("Bills this month", monthName(view.today.slice(0, 7)) + " · " + cash(view.wallet.bills_due) + " unpaid",
      view.bills.length ? addMoney("bill") : "",
      view.bills.length ? items(...view.bills.map((bill) => {
        const label = bill.paid ? "Mark unpaid" : "Mark paid";
        const due = bill.paid ? "Paid" : bill.days < 0 ? "Overdue" : bill.days === 0 ? "Due today" : "Upcoming";
        return row(bill.name, due + " · " + dateName(bill.due) + (bill.subscription ? " · Subscription" : ""), bill.amount_cents,
          button(label, () => money.modal(label + "?", [copy(bill.name + " · " + monthName(view.today.slice(0, 7))),
            copy("This updates your reminder.")], label,
          () => ({ action: "pay_bill", id: bill.id, paid: !bill.paid }), "Bill status saved."), "pay-" + bill.id),
          ...moneyEdits("bill", bill));
      })) : empty("Add a recurring bill with an amount and a due day.", addMoney("bill")))];
  }


  function worth(view) {
    if (!view.accounts.length && !view.wallets.length) return [panel("Net worth", "", "",
      empty("Add an account to start tracking what you own and owe.", addMoney("account")))];
    const history = view.history;
    const graphic = [];
    if (history.length) {
      const makeSVG = (tag, attributes) => {
        const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
        for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
        return node;
      };
      const svg = makeSVG("svg", { viewBox: "0 0 600 140", preserveAspectRatio: "none", "aria-hidden": "true" });
      const values = history.map(({ worth }) => worth);
      const min = Math.min(...values);
      const range = Math.max(...values) - min;
      const x = (index) => history.length === 1 ? 300 : 6 + index * 588 / (history.length - 1);
      const y = (value) => range ? 125 - 110 * (value - min) / range : 70;
      svg.append(makeSVG("path", { d: "M0 15H600 M0 70H600 M0 125H600" }));
      if (history.length === 1) svg.append(makeSVG("circle", { cx: x(0), cy: y(values[0]), r: 4 }));
      else svg.append(makeSVG("polyline", { points: values.map((value, i) => x(i) + "," + y(value)).join(" ") }));
      const first = history[0].month;
      const last = history.at(-1).month;
      graphic.push(element("figure", { className: "money-worth-chart" }, svg,
        element("figcaption", {}, first === last ? monthName(last) : monthName(first) + " – " + monthName(last))),
      fold("Monthly values", items(...history.map(({ month, worth }) => row(monthName(month), "", worth)))));
    }
    return [panel("Net worth over time", "Recorded balances minus what you owe.", "",
      metrics(["Net worth", view.wallet.worth], ["Owned", view.wallet.balance], ["Owed", view.wallet.owed]), ...graphic)];
  }

  function review(view) {
    const recap = view.review;
    const error = errorLine();
    const result = element("p", { className: "money-copy" });
    result.setAttribute("role", "status");
    const note = textArea("text", recap.note, { maxLength: 2000, rows: 4 });
    const form = element("form", { className: "money-form" }, field("Notes for " + monthName(view.month), note), error,
      actions(submit("Save note"), result));
    money.formAction(form, error, ({ text }) => ({ action: "note", text }), (next) => {
      moneyView = next;
      note.value = next.review.note;
      result.textContent = "Note saved.";
    });
    const top = recap.top.length ? items(...recap.top.map(({ category, spent_cents }) => row(category, "", spent_cents))) :
      empty("Add spending to see where the most went.", addMoney("entry", "spending"));
    const over = recap.over_budget.length ? items(...recap.over_budget.map((budget) =>
      row(budget.category, "Over its limit", budget.spent_cents - budget.limit_cents))) :
      view.budgets.length ? copy("No categories are over budget.") :
        empty("Add a budget to check your spending against it.", addMoney("budget"));
    return [panel("What changed this month", monthName(view.month), "",
      recap.totals.count || recap.previous.count ?
        grid(group("money-review-period", words("h3", "Selected month"), cashFlow(recap.totals)),
          group("money-review-period", words("h3", "Previous month"), cashFlow(recap.previous))) :
        empty("Add income or spending to compare it with the previous month.", actions(addMoney("entry", "income"), addMoney("entry", "spending")))),
    grid(panel("Top spending categories", "", "", top), panel("Over budget", "", "", over)),
    panel("Month note", "", "", form)];
  }

  const taxFields = [
    ["wages", "Job pay before taxes"], ["tips", "Tips"], ["self", "Self-employment and payouts"],
    ["other", "Other income"], ["withheld", "Federal tax withheld"], ["expenses", "Business expenses"],
  ];
  const filingChoices = [["", "Choose a filing status"], ["single", "Single"], ["married_joint", "Married filing jointly"],
    ["married_separate", "Married filing separately"], ["head", "Head of household"]];
  const taxDocs = [["w2", "Pay stubs and W-2 forms"], ["1099", "Any 1099 forms"],
    ["payouts", "Payout and self-employment records"], ["expenses", "Business expense receipts"]];
  const taxLines = [
    ["income", "Adjusted gross income", "Income the estimate counts after its adjustment for part of self-employment tax."],
    ["standard_deduction", "Standard deduction", "The amount this estimate subtracts based on your filing status and dependent answer."],
    ["tips_deduction", "Tips deduction", "Any amount this estimate subtracts for qualifying tips."],
    ["taxable", "Taxable income", "The amount left for the estimate to apply income tax to."],
    ["income_tax", "Federal income tax", "Estimated tax on taxable income."],
    ["self_employment_tax", "Self-employment tax", "The estimate for Social Security and Medicare on work for yourself."],
    ["total", "Total estimated federal tax", "Income tax and self-employment tax added together."],
    ["withheld", "Federal tax already withheld", "Federal income tax already taken from your pay."],
  ];
  const taxLink = (text, href) => element("a", { textContent: text, href, target: "_blank", rel: "noopener" });
  function estimate(tax) {
    if (!tax.estimate) return copy("Choose your filing status and answer the dependent question, then save to see an estimate.");
    const est = tax.estimate;
    const lead = est.balance > 0 ? "May owe" : est.balance < 0 ? "May get back" : "Estimated balance";
    return group("money-estimate",
      metrics([lead, Math.abs(est.balance)]), copy(est.filing),
      items(...taxLines.map(([key, title, detail]) => row(title, detail, est[key]))));
  }

  function taxes(view) {
    const tax = view.tax;
    const details = panel("1. Start with your situation", "", "",
      field("Filing status", select("filing_status", tax.filing_status, filingChoices)),
      field("Can someone claim you as a dependent?", select("dependent", tax.dependent,
        [["", "Choose yes or no"], ["yes", "Yes"], ["no", "No"]]),
      "If you’re unsure, check with the person who might claim you before choosing."),
      check("My tips come from a job on the IRS tipped-occupation list", "tipped_job", tax.tipped_job),
      field("State (optional)", input("state", tax.state, { maxLength: 30 }), "Saved for your reference."));
    const errors = errorLine();
    const fields = panel("2. Check the year’s figures",
      "Use pay stubs, your W-2, or other records for amounts you want to type over. Leave a field blank to use the ledger total.",
      "", grid(...taxFields.map(([key, label]) => {
        const source = Object.hasOwn(tax.overrides, key) ? "Typed over" : "Using ledger";
        return field(label, amount(key, tax.overrides[key]), "Recorded " + cash(tax.recorded[key]) +
          " · " + source + " " + cash(tax.used[key]));
      })), errors, actions(submit("Save and update estimate")));
    const figures = element("form", { className: "money-form" }, details, fields);
    const result = panel("3. Federal estimate", "Rough federal estimate only. It leaves out credits, kiddie tax and state tax.",
      "", estimate(tax));
    money.formAction(figures, errors, ({ filing_status, dependent, state, tipped_job, ...overrides }) =>
      ({ action: "tax", settings: { filing_status, dependent, state, tipped_job: !!tipped_job, overrides } }),
    (next) => { paintMoney(next); money.status.textContent = "Tax figures saved."; });
    figures.querySelector('button[type="submit"]').dataset.moneyFocus = "tax-save";

    const docsError = errorLine();
    const docsStatus = element("p", { className: "money-copy" });
    docsStatus.setAttribute("role", "status");
    const docs = element("form", { className: "money-form" },
      ...taxDocs.map(([id, label]) => check(label, id, tax.docs.includes(id))), docsError,
      actions(submit("Save checklist"), docsStatus));
    money.formAction(docs, docsError, (values) => ({
      action: "tax", settings: { docs: [...tax.docs.filter((id) => !taxDocs.some(([known]) => known === id)), ...Object.keys(values)] },
    }), (next) => { moneyView = next; docsStatus.textContent = "Checklist saved."; });
    const glossary = panel("Glossary", "", "",
      fold("Withholding", copy("Federal income tax already taken out of your pay.")),
      fold("Adjusted gross income (AGI)", copy("Income after certain adjustments. The estimate shows its AGI before deductions.")),
      fold("Deduction", copy("An amount subtracted when figuring how much income is taxable.")),
      fold("Self-employment tax", copy("It applies from $400 in net self-employment earnings.")));
    return [panel(tax.year + " tax walkthrough",
      "For planning only. This is not tax advice. Jarvis never files a return or pays tax."),
    figures, result,
    grid(panel("4. Documents to gather", "Check off what you have. Keep the documents themselves outside the ledger.", "", docs),
      glossary),
    panel("Dates and filing help", "", "", copy("The final 2026 estimated payment, if required, is due January 15, 2027."),
      copy("Filing day is April 15, 2027."),
      element("p", { className: "money-copy" }, "IRS Free File reopens in January 2027. Its guided software is for adjusted gross income of $95,000 or less. ",
        taxLink("IRS Free File", "https://www.irs.gov/filing/irs-free-file-do-your-taxes-for-free")))];
  }

  const moneyRender = {
    overview, income: (view) => entries(view, "income"), spending: (view) => entries(view, "spending"),
    budgets, savings: goals, bills, worth, review, taxes,
  };
  const paintedMoneyPages = new Map();
  function showMoneyTab(id, focus = false) {
    active = id;
    for (const [tabId] of moneyRoutes) {
      const current = id === tabId;
      const tab = $("money-tab-" + tabId);
      tab.setAttribute("aria-selected", String(current));
      tab.tabIndex = current ? 0 : -1;
      moneyPages[tabId].hidden = !current;
      if (current && focus) tab.focus();
    }
    if (moneyView && paintedMoneyPages.get(id) !== moneyView) {
      moneyPages[id].replaceChildren(...moneyRender[id](moneyView));
      paintedMoneyPages.set(id, moneyView);
    }
  }
  // Linked wallets are re-read when the page is opened and the last reading is over an hour old.
  let autoRead = 0;
  function readStaleWallets(view) {
    const old = view.wallets.some(({ checked }) => !checked || Date.now() - Date.parse(checked) > 3600000);
    if (!old || Date.now() - autoRead < 600000) return;
    autoRead = Date.now();
    api("/api/money", { action: "refresh_wallets", month: view.month }).then((next) => {
      if (moneyView.month === next.month) paintMoney(next);
    }).catch(() => {});  // the last reading stays on screen, and Refresh balance is still there
  }
  function paintMoney(view) {
    moneyView = view;
    moneyTabs.hidden = false;
    showMoneyTab(active);
    readStaleWallets(view);
  }
  moneyRoutes.forEach(([id, label], index) => {
    const tab = button(label, () => showMoneyTab(id));
    tab.id = "money-tab-" + id;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", "money-pane-" + id);
    tab.onkeydown = (event) => {
      const total = moneyRoutes.length;
      const next = {
        ArrowLeft: (index + total - 1) % total, ArrowRight: (index + 1) % total, Home: 0, End: total - 1,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      showMoneyTab(moneyRoutes[next][0], true);
    };
    moneyTabs.append(tab);
    const pane = group("money-pane");
    Object.assign(pane, { id: "money-pane-" + id, hidden: true, tabIndex: 0 });
    pane.setAttribute("role", "tabpanel");
    pane.setAttribute("aria-labelledby", tab.id);
    moneyPages[id] = pane;
    moneyPanes.append(pane);
  });
  money = ledger("money", paintMoney);
  // Other pages can open one tab of the wallet, such as the town opening the clip cards.
  document.addEventListener("jarvis:money-tab", (event) => showMoneyTab(event.detail));
  $("moneyImport").onclick = () => {
    const file = input("file", "", { type: "file", accept: ".csv,text/csv" });
    const pasted = textArea("csv");
    money.modal("Import CSV", [
      copy("Use date, type and amount columns. Type is income or spending. You can also include category and note."),
      copy("Duplicate rows are skipped. Imported entries are left unlinked to accounts."),
      field("Choose a CSV file", file), field("Or paste CSV text", pasted),
    ], "Import entries", async ({ csv }) => {
      if (!csv.trim() && file.files[0]) csv = await file.files[0].text();
      if (!csv.trim()) throw new Error("Choose a file or paste the CSV text.");
      return { action: "import", csv };
    }, ({ result }) => result.added + " added · " + result.skipped + " duplicates skipped.");
  };


  let funds, fundsView;
  const fundsPanes = $("fundsPanes");
  const missionName = (id) => fundsView.missions.find((mission) => mission.id === id)?.name || id;

  function fundsEntry(old = {}, mission = "") {
    let savedDate;
    funds.modal(old.id ? "Edit ledger entry" : "Log a mission entry", [
      grid(field("Type", select("kind", old.kind || "revenue", ["revenue", "expense"])),
        field("Mission", select("mission", old.mission || mission, fundsView.missions.map(({ id, name }) => [id, name])))),
      grid(dateField(old.date || entryDate(fundsView)), field("Amount", amount("amount", old.amount_cents, positive))),
      field("Description", input("note", old.note, { required: true, maxLength: 80 })),
      old.moved ? copy("This entry has a separate copy in My Money.") : "",
    ], "Save entry", (item) => {
      savedDate = item.date;
      return { action: old.id ? "update" : "add", id: old.id, item };
    }, (next) => savedNote(savedDate, next.month, "Entry saved."));
  }

  const addFunds = (mission = "") => button("Log an entry", () => fundsEntry({}, mission), "funds-add-" + mission, true);

  function cap(mission) {
    funds.modal("Monthly spending cap", [copy(mission.name),
      field("Cap in dollars", amount("amount", mission.cap_cents), "Clear the amount to remove the cap.")],
    "Save cap", ({ amount }) => ({ action: "set_cap", mission: mission.id, amount }), "Cap saved.");
  }

  function moveToMoney(entry) {
    const account = select("account_id", "", accountOptions([]));
    account.disabled = true;
    const help = copy("Loading personal accounts…");
    const ready = api("/api/money").then(({ accounts }) => {
      account.replaceChildren(...accountOptions(accounts).map(([value, label]) => new Option(label, value)));
      account.disabled = false;
      help.textContent = "Choose an account to update its recorded balance, or leave this payout unlinked.";
      return true;
    }).catch((error) => {
      help.textContent = error.message;
      return false;
    });
    funds.modal("Move to My Money", [
      copy(entry.note + " · " + cash(entry.amount_cents)),
      copy("This adds a payout to your personal ledger once and keeps this entry in Revenue."),
      field("Personal account", account), help,
    ], "Move to My Money", async ({ account_id }) => {
      if (!await ready) throw new Error("Couldn’t load your accounts. Reopen this form to try again.");
      return { action: "move", id: entry.id, account_id: account_id || "" };
    }, "Payout copied to My Money.");
  }

  function fundsRow(entry) {
    const remove = () => funds.modal("Delete ledger entry?", [copy(entry.note),
      copy(entry.moved ? "The copy in My Money will remain." : "This removes it from the mission ledger.")],
    "Delete", () => ({ action: "delete", id: entry.id }), "Entry deleted.");
    return row(entry.note, [dateName(entry.date), missionName(entry.mission), labelCase(entry.kind),
      entry.moved && "Copied to My Money on " + dateName(entry.moved)].filter(Boolean).join(" · "),
    (entry.kind === "expense" ? -1 : 1) * entry.amount_cents,
    button("Edit", () => fundsEntry(entry), "funds-edit-" + entry.id),
    button("Delete", remove, "funds-delete-" + entry.id),
    entry.kind === "revenue" && !entry.moved ?
      button("Move to My Money", () => moveToMoney(entry), "funds-move-" + entry.id) : "");
  }

  function historyBars(history) {
    const max = Math.max(1, ...history.flatMap(({ revenue, expense }) => [revenue, expense]));
    const chart = group("funds-bars", ...history.map(({ month, revenue, expense }) => {
      const bar = (value, className) => {
        const node = words("span", "", className);
        node.style.setProperty("--bar-height", (100 * value / max) + "%");
        return node;
      };
      return group("funds-month-group", group("funds-pair", bar(revenue, "funds-bar"), bar(expense, "funds-expense")),
        words("span", dateName(month + "-01").split(" ")[0]));
    }));
    chart.setAttribute("aria-hidden", "true");
    const table = element("table", { className: "funds-table" }, words("caption", "Six-month totals"),
      element("thead", {}, element("tr", {}, ...["Month", "Revenue", "Expenses", "Net"].map((text) =>
        element("th", { scope: "col", textContent: text })))),
      element("tbody", {}, ...history.map(({ month, revenue, expense, net }) => element("tr", {},
        element("th", { scope: "row", textContent: monthName(month) }),
        ...[revenue, expense, net].map((value) => words("td", cash(value)))))));
    return [element("figure", { className: "funds-chart" },
      chart, element("figcaption", { className: "funds-legend" },
        words("span", "Revenue", "funds-bar-key"), words("span", "Expenses", "funds-expense-key"))),
    fold("Monthly values", table)];
  }

  const revenueMetrics = (data) => metrics(["Revenue", data.revenue], ["Expenses", data.expense], ["Net", data.net]);

  function paintFunds(view) {
    fundsView = view;
    const current = view.history.at(-1);
    const currentMonth = view.month === current.month;
    const ever = view.all_time.revenue > 0 || view.all_time.expense > 0;
    const totals = grid(
      panel("This month", monthName(current.month), "", revenueMetrics(current)),
      panel("All time", "Across all missions", "", revenueMetrics(view.all_time)));
    const trend = panel("Revenue and expenses", "Last six calendar months", "",
      view.history.some(({ revenue, expense }) => revenue || expense) ? group("money-pane", ...historyBars(view.history)) :
        empty("Log revenue or an expense from the last six months to see it here.", addFunds()));
    const requests = panel("Waiting for your OK", "", "",
      view.requests.length ? items(...view.requests.map((request) => row(request.what,
        missionName(request.mission) + " · " + request.why, request.amount_cents,
        ...[["approve", "Approve"], ["not_now", "Not now"]].map(([decision, label]) =>
          button(label, () => funds.modal(label + "?", [copy(request.what), copy("This records your choice. You handle any purchase.")],
            label, () => ({ action: "decide", id: request.id, decision }), "Choice saved."), decision + "-" + request.id))))) :
        copy("No requests are waiting. Agents don’t send spend requests yet."));
    const missions = panel("By mission", monthName(view.month), "",
      group("money-grid money-grid-three", ...view.missions.map((mission) => {
        const capped = mission.cap_cents != null;
        const remaining = mission.cap_cents - mission.expense;
        return group("funds-mission",
          group("money-split", words("h3", mission.name),
            button(capped ? "Edit cap" : "Set cap", () => cap(mission), "cap-" + mission.id)),
          revenueMetrics(mission),
          copy("All-time revenue " + cash(mission.all_time.revenue)),
          capped ? group("money-meter-row funds-cap",
            meter(mission.name + " spending cap", mission.expense, mission.cap_cents),
            copy(cash(mission.expense) + " of " + cash(mission.cap_cents) + " cap · " +
              cash(Math.abs(remaining)) + (remaining < 0 ? " over" : " left"))) : "");
      })));
    const entries = panel("Ledger entries", monthName(view.month), view.entries.length ? addFunds() : "",
      currentMonth ? "" : revenueMetrics(view.totals),
      view.entries.length ? items(...view.entries.map(fundsRow)) :
        empty(ever ? "Log an entry dated in this month to add it here." : "Log your first mission payout or expense to start the ledger.", addFunds()));
    fundsPanes.replaceChildren(totals, group("money-grid funds-support", trend, requests), missions, entries);
  }

  if ($("funds")) {  // the mission ledger page is not part of this app
    funds = ledger("funds", paintFunds);
    $("fundsAdd").onclick = () => fundsEntry();
    $("fundsExport").onclick = () => funds.modal("Export CSV", [copy("Download all mission ledger entries as a CSV file.")],
      "Download CSV", () => ({ action: "export" }), ({ result }) => {
        const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
        const link = element("a", { href: url, download: "jarvis-mission-ledger.csv" });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return "Mission ledger exported.";
      });
  }
  if (!$("money").hidden) money.load();
  if (funds && !$("funds").hidden) funds.load();
})();


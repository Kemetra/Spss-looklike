"use strict";
(() => {
  const root = document.documentElement;
  const words = JSON.parse(document.getElementById("words").textContent);
  const all = (query, from = document) => [...from.querySelectorAll(query)];
  const make = (tag, props = {}, ...inside) => {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...inside);
    return element;
  };
  const button = (text, act, small = true) => {
    const b = make("button", { type: "button", className: small ? "btn small" : "btn", textContent: text });
    b.addEventListener("click", () => act(b));
    return b;
  };
  /** Some browsers refuse to remember anything for a file on the computer. */
  const kept = (name, value) => {
    try {
      if (value === undefined) return localStorage.getItem(name);
      localStorage.setItem(name, value);
    } catch {
      return null;
    }
  };
  root.classList.add("js");

  // Light or dark: the choice of the person, else that of the computer.
  const themeButton = button("", () => theme(root.dataset.theme === "dark" ? "light" : "dark", true), false);
  const theme = (name, chosen) => {
    root.dataset.theme = name;
    themeButton.textContent = name === "dark" ? words.light : words.dark;
    if (chosen) kept("report-theme", name);
  };
  theme(kept("report-theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"), false);

  const openMenu = button(words.menu, () => document.body.classList.add("menu-open"), false);
  openMenu.classList.add("open-menu");
  document.querySelector(".tools").append(openMenu, themeButton, button(words.print, () => print(), false));
  const closeMenu = () => document.body.classList.remove("menu-open");
  document.addEventListener("click", (e) => {
    if (e.target.closest(".menu a") || !(e.target.closest(".menu") || e.target === openMenu)) closeMenu();
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && closeMenu());

  // Tabs. What belongs to the one table of a tab, its search and its copy button, stands beside the tabs.
  const beside = new Map();
  const opened = [];
  for (const card of all(".card")) {
    const panes = all(":scope > .pane", card);
    if (panes.length < 2) continue;
    card.classList.add("has-tabs");
    const list = make("div", { className: "tab-list" });
    const bar = make("div", { className: "tabs" }, list);
    list.setAttribute("role", "tablist");
    list.setAttribute("aria-label", card.querySelector("h3").textContent);
    const tabs = panes.map((pane, i) => {
      const tab = make("button", { type: "button", id: `${pane.id}-tab`, textContent: pane.dataset.tab });
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-controls", pane.id);
      pane.setAttribute("role", "tabpanel");
      pane.setAttribute("aria-labelledby", tab.id);
      tab.addEventListener("click", () => show(i));
      return tab;
    });
    const show = (chosen, focus) => {
      tabs.forEach((tab, i) => {
        tab.setAttribute("aria-selected", String(i === chosen));
        tab.tabIndex = i === chosen ? 0 : -1;
        panes[i].hidden = i !== chosen;
      });
      bar.querySelector(":scope > .rows")?.remove();
      if (beside.has(panes[chosen])) bar.append(beside.get(panes[chosen]));
      if (focus) tabs[chosen].focus();
    };
    list.addEventListener("keydown", (e) => {
      const now = tabs.indexOf(document.activeElement);
      const next = getComputedStyle(bar).direction === "rtl" ? "ArrowLeft" : "ArrowRight";
      const back = next === "ArrowLeft" ? "ArrowRight" : "ArrowLeft";
      const to = { [next]: (now + 1) % tabs.length, [back]: (now + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
      if (now < 0 || to === undefined) return;
      e.preventDefault();
      show(to, true);
    });
    list.append(...tabs);
    panes[0].before(bar);
    opened.push(() => show(0));
  }

  // A search does not mind the shapes of letters or the marks over them.
  const plain = (text) =>
    text.normalize("NFKD").replace(/[\p{M}\u0640\u200e\u200f\u2066-\u2069]/gu, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").toLowerCase();

  // Tables: find a row, and copy.
  const copy = async (text, b) => {
    let done = false;
    try {
      await navigator.clipboard.writeText(text);
      done = true;
    } catch {
      const area = make("textarea", { value: text });
      document.body.append(area);
      area.select();
      done = document.execCommand("copy");
      area.remove();
      b.focus();
    }
    b.textContent = done ? words.copied : words.notCopied;
    setTimeout(() => (b.textContent = words.copy), 2000);
  };
  for (const holder of all(".scroll")) {
    const table = holder.querySelector("table");
    const tools = make("div", { className: "rows" });
    const rows = all("tbody tr:not(.group)", table);
    if (rows.length > 8) {
      const find = make("input", { type: "search", placeholder: words.rows });
      find.setAttribute("aria-label", words.rows);
      const count = make("span", { className: "note" });
      count.setAttribute("role", "status");
      find.addEventListener("input", () => {
        const wanted = plain(find.value.trim());
        for (const body of table.tBodies) {
          const head = body.querySelector(".group");
          const whole = head && plain(head.textContent).includes(wanted);
          let some = false;
          for (const row of all("tr:not(.group)", body)) {
            row.hidden = !whole && !plain(row.textContent).includes(wanted);
            some ||= !row.hidden;
          }
          body.hidden = !some;
        }
        count.textContent = wanted ? `${rows.filter((r) => !r.hidden).length} / ${rows.length}` : "";
      });
      tools.append(find, count);
    }
    tools.append(make("span", { className: "left" }));
    tools.append(
      button(words.copy, (b) => {
        const lines = all("tr", table).filter((r) => !r.hidden && !r.parentElement.hidden);
        copy(lines.map((r) => [...r.cells].flatMap((c) => [c.innerText.replace(/\s+/g, " ").replace(/[\u200e\u200f\u2066-\u2069▾▴]/g, "").trim(), ...Array(c.colSpan - 1).fill("")]).join("\t")).join("\n"), b);
      }),
    );
    // One table alone in a card: its button stands beside the name of the card.
    const figure = holder.parentElement;
    const title = figure.closest(".card")?.querySelector(":scope > h3");
    const pane = figure.parentElement;
    if (pane.matches(".has-tabs > .pane") && all(".scroll", pane).length === 1 && holder === figure.firstElementChild) {
      beside.set(pane, tools);
      continue;
    }
    const alone = title && figure.closest(".card").querySelectorAll("figure").length === 1 && figure.firstElementChild === holder && !figure.previousElementSibling;
    if (alone && rows.length <= 8) {
      const head = make("div", { className: "card-head" });
      title.before(head);
      head.append(title, tools);
    } else {
      holder.before(tools);
    }
  }
  for (const open of opened) open();
  for (const drawing of all(".drawing")) {
    const image = drawing.querySelector("img");
    const name = image.alt.replace(/[\\/:*?"<>|\n]+/g, " ").trim() || "drawing";
    const lines = image.src.startsWith("data:image/svg");
    const link = make("a", { className: "btn small", href: image.src, download: `${name}.${lines ? "svg" : "png"}`, textContent: lines ? `${words.save} SVG` : words.save });
    link.style.cssText = "color:inherit;text-decoration:none";
    const row = make("div", { className: "rows" }, link);
    // Older programs read only pictures made of dots.
    if (lines)
      row.prepend(
        button(`${words.save} PNG`, async () => {
          await image.decode();
          const canvas = make("canvas", { width: image.naturalWidth * 4, height: image.naturalHeight * 4 });
          canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
          make("a", { href: canvas.toDataURL("image/png"), download: `${name}.png` }).click();
        }),
      );
    drawing.querySelector(".paper").after(row);
  }

  // The menu: what stands on the screen now, and a search in everything.
  const links = new Map(all(".menu a").map((a) => [a.hash.slice(1), a]));
  const cards = all(".card[id]");
  let waiting = false;
  const follow = () => {
    waiting = false;
    const seen = cards.filter((c) => !c.hidden);
    const atEnd = innerHeight + scrollY >= document.body.scrollHeight - 4;
    const now = atEnd && scrollY > 0 ? seen.at(-1) : (seen.filter((c) => c.getBoundingClientRect().top < 140).at(-1) ?? seen[0]);
    for (const [id, a] of links) {
      if (id !== now?.id) {
        a.removeAttribute("aria-current");
      } else if (!a.hasAttribute("aria-current")) {
        a.setAttribute("aria-current", "true");
        const group = a.closest("details");
        if (group) group.open = true;
        const menu = a.closest(".menu");
        const [line, box] = [a.getBoundingClientRect(), menu.getBoundingClientRect()];
        if (line.top < box.top || line.bottom > box.bottom) menu.scrollTop += line.top - box.top - box.height / 2;
      }
    }
  };
  addEventListener("scroll", () => waiting || ((waiting = true), requestAnimationFrame(follow)), { passive: true });
  addEventListener("resize", follow);
  const search = make("input", { type: "search", placeholder: words.search });
  search.setAttribute("aria-label", words.search);
  const nothing = make("p", { className: "nothing", textContent: words.nothing, hidden: true });
  nothing.setAttribute("role", "status");
  const nav = document.querySelector(".menu nav");
  nav.before(search, nothing);
  let texts;
  search.addEventListener("input", () => {
    texts ??= new Map(cards.map((c) => [c.id, plain(c.textContent)]));
    const wanted = plain(search.value.trim());
    let found = 0;
    for (const [id, a] of links) {
      a.parentElement.hidden = !(texts.get(id) ?? "").includes(wanted);
      if (!a.parentElement.hidden) found++;
    }
    for (const list of all("ul", nav)) {
      list.hidden = all("li", list).every((li) => li.hidden);
      if (list.previousElementSibling) list.previousElementSibling.hidden = list.hidden;
    }
    for (const group of all("details", nav)) {
      group.hidden = all("li", group).every((li) => li.hidden);
      if (wanted && !group.hidden) group.open = true;
    }
    nothing.hidden = found > 0;
  });
  follow();
})();

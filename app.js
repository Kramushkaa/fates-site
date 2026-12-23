/* Might & Magic Fates card library — catalog, card pages and timeline. */
(function () {
  "use strict";

  const ROOT = window.SITE_ROOT || "";
  const PAGE = document.body.dataset.page || "catalog";
  const SLUG = document.body.dataset.slug || window.CARD_SLUG || "";
  const APP = document.getElementById("app");
  const PER_PAGE = 48;
  // Cards that are not obtainable yet stay out of the UI; the catalog and the
  // changelogs show them only with an explicit `?unreleased=1` (also accepted
  // as `?unavailable=1`) in the URL.
  const URL_FLAGS = new URLSearchParams(location.search);
  const SHOW_UNRELEASED = URL_FLAGS.get("unreleased") === "1"
    || URL_FLAGS.get("unavailable") === "1";

  const LANG_NAMES = {
    english: "English", russian: "Русский", french: "Français",
    german: "Deutsch", spanish: "Español", italian: "Italiano",
    polish: "Polski", brazilian: "Português (BR)", japanese: "日本語",
    korean: "한국어", turkish: "Türkçe", thai: "ไทย",
    simplified_chinese: "简体中文", traditional_chinese: "繁體中文",
  };

  // Windows has no flag emoji (Segoe UI Emoji ships the regional indicators but
  // cannot pair them), so the picker draws the shipped twemoji sprite instead.
  const LANG_FLAGS = {
    english: "gb", russian: "ru", french: "fr", german: "de",
    spanish: "es", italian: "it", polish: "pl", brazilian: "br",
    japanese: "jp", korean: "kr", turkish: "tr", thai: "th",
    simplified_chinese: "cn", traditional_chinese: "tw",
  };

  const RARITY_RANK = { Common: 0, Rare: 1, Epic: 2, Legendary: 3 };

  const LANG_ALIASES = {
    en: "english", ru: "russian", fr: "french", de: "german", es: "spanish",
    it: "italian", pl: "polish", pt: "brazilian", br: "brazilian",
    ja: "japanese", jp: "japanese", ko: "korean", kr: "korean",
    tr: "turkish", th: "thai",
    // The game spells the two Chinese languages with a space, so the ids carry
    // underscores; both bare and locale-style spellings are accepted here.
    zh: "simplified_chinese", cn: "simplified_chinese",
    zh_cn: "simplified_chinese", "zh-cn": "simplified_chinese",
    zh_tw: "traditional_chinese", "zh-tw": "traditional_chinese",
    tw: "traditional_chinese", hk: "traditional_chinese",
  };

  // The ids are not BCP-47 tags, but `localeCompare` wants one and throws a
  // RangeError otherwise, which kills every sorted list (filters and card
  // names).  `brazilian` is nine letters — over the eight-letter limit — and the
  // Chinese ids carry underscores; the remaining ids already are valid tags.
  const LANG_LOCALES = {
    simplified_chinese: "zh-Hans",
    traditional_chinese: "zh-Hant",
    brazilian: "pt-BR",
  };

  function locale() {
    return LANG_LOCALES[LANG] || LANG;
  }

  // Sorting must never take the page down: an id we failed to map falls back to
  // the default collation instead of throwing.
  function cmpText(a, b) {
    try {
      return a.localeCompare(b, locale());
    } catch (error) {
      return a.localeCompare(b);
    }
  }

  const FACTION_ICON = {
    faction_academy: "spr_ui_menu_icon_faction_academy.png",
    faction_haven: "spr_ui_menu_icon_faction_haven.png",
    faction_inferno: "spr_ui_menu_icon_faction_inferno.png",
    faction_necropolis: "spr_ui_menu_icon_faction_necro.png",
    faction_neutral: "spr_ui_menu_icon_faction_neutral.png",
    faction_sanctuary: "spr_ui_menu_icon_faction_sanctuary.png",
    faction_stronghold: "spr_ui_menu_icon_faction_stronghold.png",
    faction_sylvan: "spr_ui_menu_icon_faction_sylvan.png",
  };

  const SCHOOL_ICON = {
    air: "spr_ui_menu_icon_magic_schools_wind.png",
    darkness: "spr_ui_menu_icon_magic_schools_darkness.png",
    earth: "spr_ui_menu_icon_magic_schools_earth.png",
    fire: "spr_ui_menu_icon_magic_schools_fire.png",
    light: "spr_ui_menu_icon_magic_schools_light.png",
    nature: "spr_ui_menu_icon_magic_schools_nature.png",
    neutral: "spr_ui_menu_icon_magic_schools_neutral.png",
    primal: "spr_ui_menu_icon_magic_schools_primal.png",
    water: "spr_ui_menu_icon_magic_schools_water.png",
  };

  const RARITY_ICON = {
    Common: "spr_ui_icon_card_rarity_rare.png",
    Rare: "spr_ui_icon_card_rarity_rare.png",
    Epic: "spr_ui_icon_card_rarity_epic.png",
    Legendary: "spr_ui_icon_card_rarity_legendary.png",
  };

  const TYPE_ORDER = ["unit", "hero", "spell", "artifact", "building"];
  // Faction cards are creatures, heroes, artifacts and buildings — never
  // spells, which are the only cards that have a magic school.
  const TYPE_WITHOUT_SPELL = ["unit", "hero", "artifact", "building"];

  let META = {};
  let DATA = { cards: [], tokens: [], slug_by_key: {} };
  let CARDS = [];
  let TOKENS = [];
  let I18N = { strings: {}, types: {}, factions: {}, schools: {}, rarities: {}, subtypes: {}, keywords: {}, editions: {}, states: {} };
  let TEXTS = { texts: {} };
  let RELEASES = [];
  let ROTATION = { stale: false, entries: [] };
  let LANG = "english";
  let KW_BY_NAME = {};
  let TOKEN_BY_KEY = {};
  let ENTRY_BY_SLUG = {};
  let VISIBLE_COUNT = 0;

  const state = {
    search: "", type: [], faction: [], school: [], rarity: [], subtype: "",
    keyword: "", cost: "", payday: "", period: "",
    sort: "name", page: 1,
    // Timeline: releases that changed no card are hidden by default. Stored
    // like the language, so the choice survives a reload.
    timelineAll: localStorage.getItem("fates_timeline_all") === "1",
  };

  // ===== helpers =====

  function esc(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/[&<>"']/g, (ch) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
      }[ch]));
  }

  function t(key) {
    return (I18N.strings && I18N.strings[key]) || key;
  }

  function label(map, key) {
    return (map && map[key]) || key;
  }

  function cardName(card) {
    return (TEXTS.texts && TEXTS.texts[card.name_key]) || card.name_key;
  }

  function cardDesc(card) {
    const raw = (TEXTS.texts && TEXTS.texts[card.desc_key]) || "";
    return CardRender.substituteValues(raw, card);
  }

  function nameByKey(key) {
    return (TEXTS.texts && TEXTS.texts[key]) || key;
  }

  function fetchJSON(path) {
    return fetch(ROOT + path, { cache: "no-cache" }).then((response) => {
      if (!response.ok) throw new Error(`${path}: ${response.status}`);
      return response.json();
    });
  }

  function debounce(fn, delay) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  function uniq(values) {
    return Array.from(new Set(values.filter((value) => value !== null && value !== undefined && value !== "")));
  }

  function pickLang() {
    const params = new URLSearchParams(location.search);
    let lang = params.get("lang") || localStorage.getItem("fates_lang");
    if (lang) lang = LANG_ALIASES[lang.toLowerCase()] || lang;
    if (!lang || (META.languages || []).indexOf(lang) < 0) {
      lang = META.default_language || "english";
    }
    return lang;
  }

  function href(path) {
    const params = [];
    if (LANG && LANG !== (META.default_language || "english")) {
      params.push(`lang=${encodeURIComponent(LANG)}`);
    }
    if (SHOW_UNRELEASED) params.push("unreleased=1");
    return ROOT + path + (params.length ? "?" + params.join("&") : "");
  }

  function richText(raw) {
    let text = String(raw === null || raw === undefined ? "" : raw);
    // Localization strings contain HTML entities (&nbsp;, &amp;, ...).
    text = text.replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
      .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");
    text = esc(text);
    text = text.replace(/&lt;br\s*\/?&gt;/gi, "\n");
    text = text.replace(/&lt;\/?[^&]+?&gt;/g, "");
    text = text.replace(/<br\s*\/?>/gi, "\n");
    text = text.replace(/<[^>]+>/g, "");
    text = text.replace(/\[k\](.*?)\[\/k\]/gi, (match, inner) => {
      const keyword = KW_BY_NAME[inner.toLowerCase()];
      const title = keyword && keyword.desc ? ` title="${esc(keyword.desc)}"` : "";
      return `<span class="kw"${title}>${inner}</span>`;
    });
    text = text.replace(/\[\/?[a-zA-Z]+\]/g, "");
    return text.replace(/\n/g, "<br>");
  }

  // ===== header =====

  // A flag marks the language it stands for.  A native <select> cannot show an
  // image per option (the popup is drawn by the OS), so the picker is a small
  // listbox that follows the site style instead.
  function flagSvg(lang) {
    const name = LANG_FLAGS[lang];
    if (!name) return "";
    return `<svg class="lang-flag" aria-hidden="true"><use href="${esc(ROOT)}flags.svg#flag-${esc(name)}"></use></svg>`;
  }

  function buildHeader(active) {
    const languages = META.languages || [LANG];
    const items = languages.map((lang) => `
          <li class="lang-option${lang === LANG ? " active" : ""}" role="option"
              tabindex="-1" data-lang="${esc(lang)}"
              aria-selected="${lang === LANG}">${flagSvg(lang)}<span>${esc(LANG_NAMES[lang] || lang)}</span></li>`
    ).join("");
    const header = document.createElement("header");
    header.className = "topbar";
    header.innerHTML = `
      <a class="brand" href="${esc(href("index.html"))}">${esc(t("site_title"))}</a>
      <nav class="nav">
        <a href="${esc(href("index.html"))}" class="${active === "catalog" ? "active" : ""}">${esc(t("catalog"))}</a>
        <a href="${esc(href("timeline.html"))}" class="${active === "timeline" ? "active" : ""}">${esc(t("timeline"))}</a>
      </nav>
      <div class="lang-picker">
        <button type="button" class="lang-button" aria-haspopup="listbox"
                aria-expanded="false" aria-label="${esc(t("language"))}">
          ${flagSvg(LANG)}
          <span class="lang-name">${esc(LANG_NAMES[LANG] || LANG)}</span>
          <svg class="lang-caret" aria-hidden="true" viewBox="0 0 10 6"><path d="M1 1l4 4 4-4"/></svg>
        </button>
        <ul class="lang-menu" role="listbox" aria-label="${esc(t("language"))}" hidden>${items}
        </ul>
      </div>`;
    // The header must live outside #app, otherwise page rendering wipes it.
    APP.parentNode.insertBefore(header, APP);

    const picker = header.querySelector(".lang-picker");
    const button = picker.querySelector(".lang-button");
    const menu = picker.querySelector(".lang-menu");
    const options = () => Array.from(menu.querySelectorAll(".lang-option"));

    function openMenu() {
      menu.hidden = false;
      button.setAttribute("aria-expanded", "true");
      const list = options();
      const active = list.findIndex((item) => item.classList.contains("active"));
      const target = list[active >= 0 ? active : 0] || button;
      // Focusing would scroll the current language to the very edge, hiding the
      // start of the list; centre it instead so both ends stay reachable.
      target.focus({ preventScroll: true });
      menu.scrollTop = Math.max(0, target.offsetTop
        - (menu.clientHeight - target.offsetHeight) / 2);
    }

    function closeMenu(returnFocus) {
      menu.hidden = true;
      button.setAttribute("aria-expanded", "false");
      if (returnFocus) button.focus();
    }

    function choose(lang) {
      localStorage.setItem("fates_lang", lang);
      const url = new URL(location.href);
      url.searchParams.set("lang", lang);
      location.href = url.toString();
    }

    button.addEventListener("click", (event) => {
      event.stopPropagation();
      if (menu.hidden) openMenu(); else closeMenu(true);
    });
    menu.addEventListener("click", (event) => {
      const item = event.target.closest(".lang-option");
      if (item) choose(item.dataset.lang);
    });
    document.addEventListener("click", (event) => {
      if (!picker.contains(event.target)) closeMenu(false);
    });
    // Tabbing away must not leave the menu open behind the next control.
    picker.addEventListener("focusout", (event) => {
      if (!picker.contains(event.relatedTarget)) closeMenu(false);
    });

    picker.addEventListener("keydown", (event) => {
      const list = options();
      const current = list.indexOf(document.activeElement);
      if (event.key === "Escape") {
        closeMenu(true);
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (menu.hidden) { openMenu(); return; }
        const step = event.key === "ArrowDown" ? 1 : -1;
        const next = list[(current + step + list.length) % list.length];
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: "nearest" });
      } else if (event.key === "Home" || event.key === "End") {
        if (menu.hidden) return;
        event.preventDefault();
        const next = list[event.key === "Home" ? 0 : list.length - 1];
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: "nearest" });
      } else if (event.key === "Enter" || event.key === " ") {
        const item = document.activeElement
          && document.activeElement.closest(".lang-option");
        if (item) {
          event.preventDefault();
          choose(item.dataset.lang);
        } else if (menu.hidden) {
          event.preventDefault();
          openMenu();
        }
      }
    });
  }

  // The original artwork lives in a GitHub Release (outside the site repo)
  // so the published site stays small.  Without hd_base_url the files are
  // still served from the site itself.
  function hdAssetName(key) {
    // Mirrors hd_release.asset_name in the data repository.
    return (key || "").replace(/[^A-Za-z0-9._-]/g, "_");
  }

  function hdUrl(card, key) {
    const name = key || card.illustration;
    if (!name) return "";
    if (META.hd_base_url) {
      return META.hd_base_url + hdAssetName(name) + ".png";
    }
    return ROOT + `assets/illu/hd/${name}.png`;
  }

  // ===== badges / stats =====

  function badgeHtml(card) {
    const out = [];
    const rotation = card.rotation || {};
    // Three availability levels: "rotation" (drops from this week's packs),
    // "special" (obtainable off-pool: event / battle pass) and "unavailable".
    // A pool card needs no badge - it is the normal case.
    if (rotation.access === "special") {
      out.push(`<span class="badge" title="${esc(t("special_access"))}">${esc(t("special_access"))}</span>`);
    } else if (card.unreleased || rotation.state === "UpcomingSet") {
      out.push(`<span class="badge">${esc(t("not_released"))}</span>`);
    } else if (rotation.removed) {
      out.push(`<span class="badge bad">${esc(t("rotated_out"))}</span>`);
    }
    if (rotation.state === "FirstRelease") {
      out.push(`<span class="badge purple">${esc(t("first_release"))}</span>`);
    }
    if (rotation.state === "LimitedSupply") {
      out.push(`<span class="badge orange">${esc(t("limited"))}</span>`);
    } else if (card.limited_edition) {
      out.push(`<span class="badge orange">${esc(t("limited_version"))}</span>`);
    }
    if (card.token) out.push(`<span class="badge">${esc(t("token"))}</span>`);
    return out.join("");
  }

  function keywordChips(card) {
    return (card.keywords || []).map((keyword) => {
      const info = I18N.keywords[keyword] || { name: keyword, desc: "" };
      return `<span class="chip" title="${esc(info.desc)}">${esc(info.name)}</span>`;
    }).join("");
  }

  // ===== catalog =====

  function selectHtml(id, title, options) {
    const body = options.map(([value, text]) =>
      `<option value="${esc(value)}">${esc(text)}</option>`).join("");
    return `<label class="field"><span>${esc(title)}</span>
      <select data-filter="${esc(id)}"><option value="">${esc(t("all"))}</option>${body}</select>
    </label>`;
  }

  // Releases and weekly rotations are two views of the same history, so the
  // period filter lists them as one chronology instead of two optgroups.
  // A native <select> cannot colour or icon an option, so the kind stays in
  // the label: "Релиз 8.0.1567 — 2026-11-24" vs "Неделя 2026-11-24".
  function periodOptions(pool) {
    const releaseByVersion = {};
    (META.releases || []).forEach((release) => { releaseByVersion[release.version] = release; });
    const entries = uniq(pool.map((card) => card.first_release))
      .filter((version) => releaseByVersion[version])
      .map((version) => {
        const release = releaseByVersion[version];
        return {
          kind: "release",
          date: String(release.date || ""),
          value: `release:${version}`,
          text: `${t("release")} ${version} — ${release.date}`,
        };
      });
    (META.rotation_weeks || []).forEach((week) => {
      entries.push({
        kind: "week",
        date: String(week),
        value: `week:${week}`,
        text: `${t("week")} ${week}`,
      });
    });
    // Oldest first; a release precedes the week that starts on the same day.
    return entries.sort((a, b) => a.date.localeCompare(b.date)
      || (a.kind === b.kind ? 0 : a.kind === "release" ? -1 : 1));
  }

  function iconRow(group, values, icons, labels) {
    const buttons = values.map((value) => {
      const icon = icons[value];
      if (!icon) return "";
      const text = label(labels, value);
      const extra = group === "rarity" && value === "Common" ? " common" : "";
      return `<button type="button" class="icon-toggle${extra}" data-group="${esc(group)}"
        data-value="${esc(value)}" title="${esc(text)}" aria-label="${esc(text)}" aria-pressed="false">
        <img src="${ROOT}assets/icons/${esc(icon)}" alt=""></button>`;
    }).join("");
    return `<div class="icon-row">${buttons}</div>`;
  }

  function chipRow(group, values, labels) {
    const buttons = values.map((value) =>
      `<button type="button" class="chip-toggle" data-group="${esc(group)}"
        data-value="${esc(value)}" aria-pressed="false">${esc(label(labels, value))}</button>`).join("");
    return `<div class="chip-row">${buttons}</div>`;
  }

  // Filter buttons are toggled programmatically (faction/school presets), so
  // their active state is always re-read from `state` instead of the DOM.
  function syncFilterButtons(scope) {
    (scope || document).querySelectorAll("button[data-group]").forEach((button) => {
      const values = state[button.dataset.group];
      const active = Array.isArray(values) && values.indexOf(button.dataset.value) >= 0;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function buildFilters() {
    const pool = CARDS.filter(isVisible);
    const typeRank = (value) => {
      const index = TYPE_ORDER.indexOf(value);
      return index < 0 ? TYPE_ORDER.length : index;
    };
    const types = uniq(pool.map((card) => card.type))
      .sort((a, b) => typeRank(a) - typeRank(b) ||
        cmpText(label(I18N.types, a), label(I18N.types, b)));
    const factions = uniq(pool.map((card) => card.faction))
      .sort((a, b) => cmpText(label(I18N.factions, a), label(I18N.factions, b)));
    const schools = uniq(pool.flatMap((card) => card.schools || []))
      .sort((a, b) => cmpText(label(I18N.schools, a), label(I18N.schools, b)));
    const rarities = uniq(pool.map((card) => card.rarity))
      .sort((a, b) => (RARITY_RANK[a] || 0) - (RARITY_RANK[b] || 0));
    const subtypes = uniq(pool.map((card) => card.subtype))
      .sort((a, b) => cmpText(label(I18N.subtypes, a), label(I18N.subtypes, b)));
    const keywordName = (id) => (I18N.keywords[id] && I18N.keywords[id].name) || id;
    const keywords = uniq(pool.flatMap((card) => card.keywords || []))
      .sort((a, b) => cmpText(keywordName(a), keywordName(b)));
    const costs = uniq(pool.map((card) => card.cost)).sort((a, b) => a - b);
    const costOptions = costs.map((value) => [String(value), String(value)]);
    if (costs.some((value) => value >= 7)) costOptions.push(["7+", "7+"]);
    const paydays = uniq(pool.map((card) => card.payday)).sort((a, b) => a - b);
    const period = periodOptions(pool);

    return `
      <h2>${esc(t("filters"))}</h2>
      <div class="filter-group"><span class="filter-title">${esc(t("type"))}</span>
        ${chipRow("type", types, I18N.types)}</div>
      <div class="filter-group"><span class="filter-title">${esc(t("faction"))}</span>
        ${iconRow("faction", factions, FACTION_ICON, I18N.factions)}</div>
      <div class="filter-group"><span class="filter-title">${esc(t("school"))}</span>
        ${iconRow("school", schools, SCHOOL_ICON, I18N.schools)}</div>
      <div class="filter-group"><span class="filter-title">${esc(t("sort_rarity"))}</span>
        ${iconRow("rarity", rarities, RARITY_ICON, I18N.rarities)}</div>
      ${selectHtml("subtype", t("subtype"), subtypes.map((value) => [value, label(I18N.subtypes, value)]))}
      ${selectHtml("keyword", t("keywords"), keywords.map((value) => [value, keywordName(value)]))}
      <div class="field-pair">
        ${selectHtml("cost", t("sort_cost"), costOptions)}
        ${selectHtml("payday", t("payday"), paydays.map((value) => [String(value), "+" + value]))}
      </div>
      ${selectHtml("period", t("period"), period.map((entry) => [entry.value, entry.text]))}
      <button type="button" id="reset" class="ghost">${esc(t("reset"))}</button>`;
  }

  function renderCatalog() {
    APP.innerHTML = `
      <main class="catalog-layout">
        <aside class="filters" id="filters"></aside>
        <section class="catalog-main">
          <div class="toolbar">
            <input id="search" type="search" placeholder="${esc(t("search"))}" autocomplete="off">
            <label class="sort-field"><span>${esc(t("sort"))}</span>
              <select id="sort">
                <option value="name">${esc(t("sort_name"))}</option>
                <option value="cost">${esc(t("sort_cost"))}</option>
                <option value="attack">${esc(t("sort_attack"))}</option>
                <option value="health">${esc(t("sort_health"))}</option>
                <option value="rarity">${esc(t("sort_rarity"))}</option>
                <option value="release">${esc(t("sort_release"))}</option>
              </select>
            </label>
            <span id="count" class="muted"></span>
          </div>
          <div id="grid" class="grid"></div>
          <div id="pager" class="pager"></div>
        </section>
      </main>`;

    const filters = document.getElementById("filters");
    filters.innerHTML = buildFilters();
    filters.addEventListener("change", (event) => {
      const key = event.target.dataset.filter;
      if (!key) return;
      state[key] = event.target.value;
      state.page = 1;
      renderGrid();
    });
    filters.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-group]");
      if (!button) return;
      const group = button.dataset.group;
      const value = button.dataset.value;
      if (!Array.isArray(state[group])) return;
      const index = state[group].indexOf(value);
      const selected = index < 0;
      if (selected) state[group].push(value);
      else state[group].splice(index, 1);
      // Factions and magic schools describe disjoint parts of the collection:
      // a faction card is never a spell, and a spell belongs to no faction.
      if (selected && group === "faction") {
        state.type = TYPE_WITHOUT_SPELL.slice();
        state.school = [];
      } else if (selected && group === "school") {
        state.type = ["spell"];
        state.faction = [];
      }
      syncFilterButtons(filters);
      state.page = 1;
      renderGrid();
    });
    document.getElementById("reset").addEventListener("click", () => {
      Object.keys(state).forEach((key) => {
        if (key === "sort") state[key] = "name";
        else if (key === "page") state[key] = 1;
        else if (Array.isArray(state[key])) state[key] = [];
        else state[key] = "";
      });
      filters.querySelectorAll("select[data-filter]").forEach((select) => { select.value = ""; });
      syncFilterButtons(filters);
      document.getElementById("sort").value = "name";
      document.getElementById("search").value = "";
      renderGrid();
    });
    document.getElementById("search").addEventListener("input", debounce((event) => {
      state.search = event.target.value.trim().toLowerCase();
      state.page = 1;
      renderGrid();
    }, 150));
    document.getElementById("sort").addEventListener("change", (event) => {
      state.sort = event.target.value;
      state.page = 1;
      renderGrid();
    });

    renderGrid();
  }

  function matchesAny(selected, values) {
    if (!selected.length) return true;
    return values.some((value) => selected.indexOf(value) >= 0);
  }

  // A card can ship in the build data long before it becomes obtainable.
  function isUnreleased(card) {
    return Boolean(card.unreleased || (card.rotation || {}).state === "UpcomingSet");
  }

  function isVisible(card) {
    return SHOW_UNRELEASED || !isUnreleased(card);
  }

  function matches(card) {
    if (!isVisible(card)) return false;
    if (!matchesAny(state.type, [card.type])) return false;
    if (!matchesAny(state.faction, card.faction ? [card.faction] : [])) return false;
    if (!matchesAny(state.school, card.schools || [])) return false;
    if (!matchesAny(state.rarity, card.rarity ? [card.rarity] : [])) return false;
    if (state.subtype && card.subtype !== state.subtype) return false;
    if (state.keyword && (card.keywords || []).indexOf(state.keyword) < 0) return false;
    if (state.period) {
      const cut = state.period.indexOf(":");
      const kind = state.period.slice(0, cut);
      const value = state.period.slice(cut + 1);
      if (kind === "release" && card.first_release !== value) return false;
      if (kind === "week" && (card.rotation_weeks || []).indexOf(value) < 0) return false;
    }
    if (state.cost) {
      if (state.cost === "7+") {
        if (!(card.cost >= 7)) return false;
      } else if (String(card.cost) !== state.cost) return false;
    }
    if (state.payday && String(card.payday) !== state.payday) return false;
    if (state.search) {
      const haystack = [
        cardName(card), cardDesc(card),
        label(I18N.types, card.type),
        label(I18N.factions, card.faction),
        label(I18N.subtypes, card.subtype),
        label(I18N.rarities, card.rarity),
        ...(card.schools || []).map((school) => label(I18N.schools, school)),
        ...(card.keywords || []).map((keyword) =>
          (I18N.keywords[keyword] && I18N.keywords[keyword].name) || keyword),
      ].join(" ").toLowerCase();
      if (haystack.indexOf(state.search) < 0) return false;
    }
    return true;
  }

  function numCmp(a, b) {
    if (a === null || a === undefined) return (b === null || b === undefined) ? 0 : 1;
    if (b === null || b === undefined) return -1;
    return a - b;
  }

  function nameCmp(a, b) {
    return cmpText(cardName(a), cardName(b));
  }

  function compareCards(a, b) {
    switch (state.sort) {
      case "cost": return numCmp(a.cost, b.cost) || nameCmp(a, b);
      case "attack": return numCmp(a.attack, b.attack) || nameCmp(a, b);
      case "health": return numCmp(a.health, b.health) || nameCmp(a, b);
      case "rarity": return (RARITY_RANK[a.rarity] || 0) - (RARITY_RANK[b.rarity] || 0) || nameCmp(a, b);
      case "release": return String(a.first_release || "").localeCompare(String(b.first_release || "")) || nameCmp(a, b);
      default: return nameCmp(a, b);
    }
  }

  function tile(card) {
    // The grid shows the assembled card itself: every stat, the name and the
    // subtype are already printed on it, so no extra text is duplicated below.
    // It is drawn by the same canvas renderer as the card page, which keeps it
    // in the selected language without pre-rendered images.
    return `<a class="tile" href="${esc(href(`card/${card.slug}.html`))}"
      title="${esc(cardName(card))}">
      <div class="thumb"><canvas data-tile="${esc(card.slug)}"></canvas></div>
    </a>`;
  }

  let tileObserver = null;

  function renderTile(canvas) {
    const card = ENTRY_BY_SLUG[canvas.dataset.tile];
    if (!card) return;
    CardRender.renderCard(canvas, card, TEXTS, I18N,
      { quality: "md", scale: 0.4, lang: LANG }).catch(() => {});
  }

  function observeTiles() {
    if (!("IntersectionObserver" in window)) {
      document.querySelectorAll("canvas[data-tile]").forEach(renderTile);
      return;
    }
    if (tileObserver) tileObserver.disconnect();
    tileObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        renderTile(entry.target);
        tileObserver.unobserve(entry.target);
      });
    }, { rootMargin: "600px" });
    document.querySelectorAll("canvas[data-tile]").forEach((canvas) => tileObserver.observe(canvas));
  }

  function renderPager(total) {
    const pager = document.getElementById("pager");
    const pages = Math.max(1, Math.ceil(total / PER_PAGE));
    if (pages <= 1) {
      pager.innerHTML = "";
      return;
    }
    pager.innerHTML = `
      <button type="button" class="ghost" data-page="${state.page - 1}" ${state.page <= 1 ? "disabled" : ""}>‹</button>
      <span>${esc(t("page"))} ${state.page} / ${pages}</span>
      <button type="button" class="ghost" data-page="${state.page + 1}" ${state.page >= pages ? "disabled" : ""}>›</button>`;
    pager.querySelectorAll("button[data-page]").forEach((button) => {
      button.addEventListener("click", () => {
        state.page = Number(button.dataset.page);
        renderGrid();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
  }

  function renderGrid() {
    const filtered = CARDS.filter(matches).sort(compareCards);
    const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
    state.page = Math.min(Math.max(1, state.page), pages);
    const start = (state.page - 1) * PER_PAGE;
    const pageItems = filtered.slice(start, start + PER_PAGE);
    const grid = document.getElementById("grid");
    grid.innerHTML = pageItems.length
      ? pageItems.map(tile).join("")
      : `<div class="empty">${esc(t("no_cards"))}</div>`;
    document.getElementById("count").textContent =
      `${filtered.length} / ${VISIBLE_COUNT} ${t("cards")}`;
    renderPager(filtered.length);
    observeTiles();
  }

  // ===== card page =====

  function fieldLabel(field) {
    const map = {
      cost: t("sort_cost"), payday: t("payday"), attack: t("sort_attack"),
      health: t("sort_health"), durability: t("durability"),
      rarity: t("sort_rarity"), keywords: t("keywords"),
      name: t("sort_name"), desc: t("description"),
    };
    return map[field] || field;
  }

  function changeValue(field, value) {
    if (value === null || value === undefined || value === "") return "—";
    if (Array.isArray(value)) {
      return value.map((keyword) =>
        (I18N.keywords[keyword] && I18N.keywords[keyword].name) || keyword).join(", ") || "—";
    }
    if (field === "payday") return "+" + value;
    return String(value);
  }

  function changeHtml(field, value) {
    return esc(changeValue(field, value));
  }

  // Text changes are language-specific: a language that did not change its
  // localization has no text diff at all.  Only non-text fields (numbers,
  // rarity, keywords) are shared across languages.
  function localizedTextField(change) {
    const field = change.field;
    if (field !== "desc" && field !== "name") return change;
    const oldMap = change.old_i18n || {};
    const newMap = change.new_i18n || {};
    if (!Object.prototype.hasOwnProperty.call(oldMap, LANG)
        || !Object.prototype.hasOwnProperty.call(newMap, LANG)) {
      return null;
    }
    return Object.assign({}, change, {
      old: oldMap[LANG],
      new: newMap[LANG],
    });
  }

  function localizedFields(fields) {
    return (fields || []).map(localizedTextField).filter(Boolean);
  }

  function renderChangeList(fields) {
    return localizedFields(fields).map((change) => {
      const field = change.field;
      if (field === "desc" || field === "name") {
        return `<div class="change-row text-change">
          <div class="change-label">${esc(fieldLabel(field))}</div>
          <details>
            <summary>${esc(t("changes"))}</summary>
            <div class="old">${esc(change.old)}</div>
            <div class="new">${esc(change.new)}</div>
          </details>
        </div>`;
      }
      return `<div class="change-row">
        <div class="change-label">${esc(fieldLabel(field))}</div>
        <div class="change-values"><span class="old">${changeHtml(field, change.old)}</span>
          <span class="arrow">→</span>
          <span class="new">${changeHtml(field, change.new)}</span></div>
      </div>`;
    }).join("");
  }

  function entryBySlug(slug) {
    return ENTRY_BY_SLUG[slug] || null;
  }

  async function renderCardPage() {
    const card = CARDS.find((item) => item.slug === SLUG);
    if (!card) {
      APP.innerHTML = `<main class="card-page"><p class="empty">${esc(t("no_cards"))}</p></main>`;
      return;
    }

    const meta = [
      label(I18N.types, card.type),
      card.faction ? label(I18N.factions, card.faction) : "",
      card.subtype ? label(I18N.subtypes, card.subtype) : "",
      (card.schools || []).length ? card.schools.map((school) => label(I18N.schools, school)).join(", ") : "",
      card.rarity ? label(I18N.rarities, card.rarity) : "",
      card.edition ? label(I18N.editions, card.edition) : "",
    ].filter(Boolean).join(" · ");

    const changes = [];
    (RELEASES || []).forEach((release) => {
      const change = (release.changes || []).find((item) => item.name_key === card.name_key);
      if (change) {
        const fields = localizedFields(change.fields);
        if (fields.length) changes.push({ release, fields });
      }
    });

    const rotationEvents = (ROTATION.entries || []).filter((event) =>
      (event.in_rotation || []).indexOf(card.name_key) >= 0 ||
      (event.removed || []).indexOf(card.name_key) >= 0);

    APP.innerHTML = `
      <main class="card-page">
        <section class="card-view">
          <canvas id="card-canvas" class="card-canvas"></canvas>
          <button type="button" id="download" class="primary">${esc(t("download_png"))}</button>
          ${card.illustration_limited ? `<button type="button" id="limited-art" class="secondary" aria-pressed="false">${esc(t("limited_art"))}</button>` : ""}
          ${card.limited_edition && !card.illustration_limited ? `<p class="muted limited-art-note">${esc(t("limited_art_missing"))}</p>` : ""}
          <div class="badges">${badgeHtml(card)}</div>
        </section>
        <section class="card-info">
          <a class="back" href="${esc(href("index.html"))}">← ${esc(t("catalog"))}</a>
          <h1>${esc(cardName(card))}</h1>
          <div class="meta">${esc(meta)}</div>
          <div class="description">${richText(cardDesc(card))}</div>
          ${(card.keywords || []).length ? `<div class="chips">${keywordChips(card)}</div>` : ""}
          ${card.lore_key && TEXTS.texts[card.lore_key] ? `
            <section class="panel"><h2>${esc(t("lore"))}</h2>
              <p class="lore">${richText(TEXTS.texts[card.lore_key])}</p></section>` : ""}
          ${(card.skills || []).length ? `
            <section class="panel"><h2>${esc(t("skills"))}</h2>
              <div class="skill-list">${card.skills.map((skill) => `
                <div class="skill">
                  <div class="skill-head"><strong>${esc(nameByKey(skill.key))}</strong>
                    <span class="badge">Lv. ${skill.level}</span></div>
                  <div class="skill-desc">${richText(nameByKey(skill.desc_key))}</div>
                </div>`).join("")}</div></section>` : ""}
          ${(card.related || []).length ? `
            <section class="panel"><h2>${esc(t("related"))}</h2>
              <div class="related-grid">${card.related.map((relation) => {
                const related = entryBySlug(relation.slug);
                if (!related) return "";
                const inner = `<canvas data-related="${esc(relation.slug)}"></canvas>
                  <div class="related-name">${esc(cardName(related))}</div>
                  ${related.token ? `<span class="badge">${esc(t("token"))}</span>` : ""}`;
                return related.token
                  ? `<div class="related-card">${inner}</div>`
                  : `<a class="related-card" href="${esc(href(`card/${related.slug}.html`))}">${inner}</a>`;
              }).join("")}</div></section>` : ""}
          ${changes.length ? `
            <section class="panel"><h2>${esc(t("balance_changes"))}</h2>
              <div class="history">${changes.map((item) => `
                <div class="history-item">
                  <div class="history-head"><strong>${esc(item.release.version)}</strong>
                    <span class="muted">${esc(item.release.date)}</span></div>
                  ${renderChangeList(item.fields)}
                </div>`).join("")}</div></section>` : ""}
          ${rotationEvents.length ? `
            <section class="panel"><h2>${esc(t("rotation_history"))}</h2>
              <div class="history">${rotationEvents.map((event) => {
                const inPool = (event.featured || []).indexOf(card.name_key) >= 0;
                const inRotation = (event.in_rotation || []).indexOf(card.name_key) >= 0;
                const removed = (event.removed || []).indexOf(card.name_key) >= 0;
                let status = "";
                if (inPool) status = t("in_rotation");
                else if (inRotation) status = t("special_access");
                else if (removed) status = card.unreleased ? t("not_released") : t("rotated_out");
                const isLimited = limitedKeysOf(event).indexOf(card.name_key) >= 0;
                const limitedBadge = isLimited
                  ? ` <span class="badge orange">${esc(t("limited"))}</span>` : "";
                return `<div class="history-item">
                  <div class="history-head"><strong>${esc(event.date || event.detected_at)}</strong>
                    <span class="muted">${esc((event.start_date || "").slice(0, 10))} → ${esc((event.end_date || "").slice(0, 10))}</span></div>
                  <div class="history-status">${esc(status)}${limitedBadge}</div>
                </div>`;
              }).join("")}</div></section>` : ""}
        </section>
      </main>`;

    const canvas = document.getElementById("card-canvas");
    // Some cards have a limited pack edition with its own artwork; the button
    // below swaps the illustration without touching any other card field.
    let showLimited = false;
    const drawCard = () => CardRender.renderCard(canvas, card, TEXTS, I18N, {
      quality: "md",
      lang: LANG,
      illustration: showLimited ? card.illustration_limited : "",
    });
    await drawCard();

    const limitedBtn = document.getElementById("limited-art");
    if (limitedBtn) {
      limitedBtn.addEventListener("click", async () => {
        showLimited = !showLimited;
        limitedBtn.setAttribute("aria-pressed", String(showLimited));
        limitedBtn.textContent = t(showLimited ? "standard_art" : "limited_art");
        await drawCard();
      });
    }

    document.querySelectorAll("canvas[data-related]").forEach(async (relatedCanvas) => {
      const related = entryBySlug(relatedCanvas.dataset.related);
      if (related) await CardRender.renderCard(relatedCanvas, related, TEXTS, I18N, { quality: "md", lang: LANG });
    });

    const download = document.getElementById("download");
    download.addEventListener("click", async () => {
      download.disabled = true;
      try {
        // Download the original full-resolution artwork, not the rendered
        // card.  Release assets are cross-origin, so `download` cannot rename
        // them; GitHub answers them with `Content-Disposition: attachment`,
        // which makes the browser save the file anyway.  Fall back to the
        // canvas render only when the card has no illustration at all.
        const limitedKey = showLimited ? card.illustration_limited : "";
        const url = hdUrl(card, limitedKey);
        if (url) {
          const link = document.createElement("a");
          link.href = url;
          link.download = `${card.slug}${limitedKey ? "-limited" : ""}.png`;
          if (/^https?:/i.test(url)) link.target = "_blank";
          link.rel = "noopener";
          document.body.appendChild(link);
          link.click();
          link.remove();
          return;
        }
        const offscreen = document.createElement("canvas");
        await CardRender.renderCard(offscreen, card, TEXTS, I18N, { quality: "hd", scale: 2, lang: LANG });
        offscreen.toBlob((blob) => {
          if (!blob) return;
          const link = document.createElement("a");
          link.href = URL.createObjectURL(blob);
          link.download = `${card.slug}.png`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 5000);
        }, "image/png");
      } finally {
        download.disabled = false;
      }
    });
  }

  // ===== timeline =====

  function cardLink(nameKey) {
    const slug = (DATA.slug_by_key || {})[nameKey];
    if (slug) {
      return `<a href="${esc(href(`card/${slug}.html`))}">${esc(nameByKey(nameKey))}</a>`;
    }
    return `<span>${esc(nameByKey(nameKey))}</span>`;
  }

  function limitedKeysOf(event) {
    const limited = event && event.limited;
    if (!limited) return [];
    return Array.isArray(limited) ? limited : Object.keys(limited);
  }

  // Limited pack editions are marked with a badge. ``badges`` maps a name key
  // to ``{limited: true}``.
  function nameList(keys, badges) {
    if (!keys || !keys.length) return `<span class="muted">—</span>`;
    const info = badges || {};
    return `<div class="name-list">${keys.map((key) => {
      const item = info[key] || {};
      const extra = item.limited
        ? ` <span class="badge orange">${esc(t("limited"))}</span>` : "";
      return `<span class="chip">${cardLink(key)}${extra}</span>`;
    }).join("")}</div>`;
  }

  function releaseEvent(release) {
    const visibleChanges = (release.changes || []).map((change) => {
      const fields = localizedFields(change.fields);
      return fields.length ? Object.assign({}, change, { fields }) : null;
    }).filter(Boolean);
    const changeItems = visibleChanges.map((change) => `
      <li>
        <div class="change-card">${cardLink(change.name_key)}</div>
        ${renderChangeList(change.fields)}
      </li>`).join("");
    const buildNote = release.build && release.build !== release.version
      ? `<span class="muted">${esc(release.build)}</span>` : "";
    const availabilityNote = release.availability_known === false
      ? `<span class="muted">${esc(t("rotation_stale"))}</span>` : "";
    return `<article class="event release">
      <div class="event-date">${esc(release.date)}</div>
      <div class="event-body">
        <h3>${esc(t("game_update"))} ${esc(release.version)} ${buildNote}</h3>
        <div class="event-meta">
          <span>${release.card_count} ${esc(t("cards"))}</span>
          <span>${visibleChanges.length} ${esc(t("changes"))}</span>
          ${release.removed.length ? `<span class="bad-text">−${release.removed.length}</span>` : ""}
          ${availabilityNote}
        </div>
        ${release.initial ? `<p class="muted">${esc(t("initial_release"))}</p>` : ""}
        ${changeItems ? `<ul class="change-list">${changeItems}</ul>` : ""}
        ${SHOW_UNRELEASED && (release.unreleased_added || []).length ? `<div class="event-section"><h4>${esc(t("unreleased_arrived"))}</h4>${nameList(release.unreleased_added)}</div>` : ""}
        ${(release.removed || []).length ? `<div class="event-section"><h4>${esc(t("left"))}</h4>${nameList(release.removed)}</div>` : ""}
      </div>
    </article>`;
  }

  function rotationEvent(event) {
    // The event date is the week's own StartDate; ``observed_at`` only says
    // when the pipeline happened to see it and is shown as a note.
    const date = event.date || event.detected_at;
    const observed = event.observed_at && event.observed_at.slice(0, 10) !== date
      ? `<span class="muted">${esc(t("observed"))}: ${esc(event.observed_at)}</span>` : "";
    // Limited pack editions are listed apart from the regular pool: they are
    // not part of the weekly Cards pool and carry a "Limited" badge.
    const limitedKeys = limitedKeysOf(event);
    const limitedBadges = {};
    limitedKeys.forEach((key) => {
      limitedBadges[key] = { limited: true };
    });
    const arrived = (event.arrived || []).filter((key) => limitedKeys.indexOf(key) < 0);
    return `<article class="event rotation">
      <div class="event-date">${esc(date)}</div>
      <div class="event-body">
        <h3>${esc(t("rotation_week"))} ${esc((event.start_date || "").slice(0, 10))} → ${esc((event.end_date || "").slice(0, 10))}</h3>
        <div class="event-meta">
          <span>${(event.featured || []).length} ${esc(t("in_rotation"))}</span>
          <span>${(event.removed || []).length} ${esc(t("rotated_out"))}</span>
          ${observed}
        </div>
        ${arrived.length ? `<div class="event-section"><h4>${esc(t("arrived"))}</h4>${nameList(arrived)}</div>` : ""}
        ${limitedKeys.length ? `<div class="event-section"><h4>${esc(t("limited_cards"))}</h4>${nameList(limitedKeys, limitedBadges)}</div>` : ""}
        ${(event.left || []).length ? `<div class="event-section"><h4>${esc(t("left"))}</h4>${nameList(event.left)}</div>` : ""}
        ${(event.removed_added || []).length ? `<div class="event-section"><h4>${esc(t("rotated_out"))}</h4>${nameList(event.removed_added)}</div>` : ""}
        ${(event.restored || []).length ? `<div class="event-section"><h4>${esc(t("restored"))}</h4>${nameList(event.restored)}</div>` : ""}
      </div>
    </article>`;
  }

  // A release is worth reading about only when it changed how a card plays or
  // took a card out of the data. Cards never arrive with a patch — arrivals
  // belong to the weekly rotation (``releaseIsSignificant`` ignores ``added``
  // and ``unreleased_added``: those lists are data changes, not arrivals).
  // A build that only moved data around stays hidden until the reader asks
  // for it.
  function releaseIsSignificant(release) {
    const hasVisibleChanges = (release.changes || []).some((change) =>
      localizedFields(change.fields).length > 0);
    return hasVisibleChanges
      || (release.removed || []).length > 0;
  }

  function renderTimeline() {
    const releases = RELEASES || [];
    const hidden = releases.filter((release) => !releaseIsSignificant(release)).length;
    const shown = releases.filter((release) =>
      state.timelineAll || releaseIsSignificant(release));

    const events = [];
    shown.forEach((release) => {
      events.push({ date: release.date, kind: "release", html: releaseEvent(release) });
    });
    (ROTATION.entries || []).forEach((event) => {
      events.push({ date: event.date || event.detected_at, kind: "rotation", html: rotationEvent(event) });
    });
    events.sort((a, b) => {
      if (a.date !== b.date) return String(b.date).localeCompare(String(a.date));
      return a.kind === "release" ? -1 : 1;
    });

    APP.innerHTML = `
      <main class="timeline-page">
        <h1>${esc(t("timeline"))}</h1>
        ${ROTATION.stale ? `<p class="warning">${esc(t("rotation_stale"))}</p>` : ""}
        ${hidden ? `<label class="timeline-filter">
          <input type="checkbox" id="show-all-releases"
                 ${state.timelineAll ? "checked" : ""}>
          <span>${esc(t("show_empty_releases"))} (${hidden})</span>
        </label>` : ""}
        <div class="timeline">${events.map((event) => event.html).join("") ||
          `<p class="empty">${esc(t("no_cards"))}</p>`}</div>
      </main>`;

    const toggle = document.getElementById("show-all-releases");
    if (toggle) {
      toggle.addEventListener("change", (event) => {
        state.timelineAll = event.target.checked;
        localStorage.setItem("fates_timeline_all", state.timelineAll ? "1" : "0");
        renderTimeline();
      });
    }
  }

  // ===== init =====

  async function init() {
    META = await fetchJSON("data/meta.json");
    LANG = pickLang();
    const [data, i18n, texts] = await Promise.all([
      fetchJSON("data/cards.json"),
      fetchJSON(`data/i18n.${LANG}.json`),
      fetchJSON(`data/cards.${LANG}.json`),
    ]);
    DATA = data;
    CARDS = data.cards || [];
    TOKENS = data.tokens || [];
    I18N = i18n;
    TEXTS = texts;
    TOKEN_BY_KEY = {};
    ENTRY_BY_SLUG = {};
    CARDS.concat(TOKENS).forEach((entry) => {
      ENTRY_BY_SLUG[entry.slug] = entry;
      if (entry.token) TOKEN_BY_KEY[entry.name_key] = entry.slug;
    });
    VISIBLE_COUNT = CARDS.filter(isVisible).length;
    KW_BY_NAME = {};
    Object.keys(I18N.keywords || {}).forEach((key) => {
      const info = I18N.keywords[key];
      if (info && info.name) KW_BY_NAME[info.name.toLowerCase()] = info;
    });

    document.documentElement.lang = LANG;
    buildHeader(PAGE);

    if (PAGE === "catalog") {
      renderCatalog();
    } else if (PAGE === "timeline") {
      [RELEASES, ROTATION] = await Promise.all([
        fetchJSON("data/releases.json"),
        fetchJSON("data/rotation.json"),
      ]);
      renderTimeline();
    } else if (PAGE === "card") {
      [RELEASES, ROTATION] = await Promise.all([
        fetchJSON("data/releases.json"),
        fetchJSON("data/rotation.json"),
      ]);
      await renderCardPage();
    }
  }

  init().catch((error) => {
    console.error(error);
    if (APP) {
      APP.innerHTML = `<main class="card-page"><p class="error">${esc(error.message)}</p></main>`;
    }
  });
})();

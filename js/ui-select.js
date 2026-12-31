/**
 * A choice in a list, drawn by Notefox instead of by the system.
 * It starts from a real <select>, which stays in the page: value, "change", forms and labels work as before.
 * @param select {HTMLSelectElement}
 * @param icon {function(string, number): Element} - the function which draws the icons ("down", "check")
 * @returns {{button: HTMLButtonElement, refresh: function, close: function}} - call refresh() after changing value or options from the code
 */
function notefoxSelect(select, icon) {
    const MARGIN = 8, GAP = 6, MAX_HEIGHT = 340, MAX_WIDTH = 420;
    const doc = select.ownerDocument, win = doc.defaultView;
    const id = "nf-select-" + (notefoxSelect.count = (notefoxSelect.count || 0) + 1);
    const button = doc.createElement("button"), text = doc.createElement("span");
    let panel = null, active = -1, typed = "", typedAt = 0, stop = null;

    button.type = "button";
    button.className = "nf-select " + (select.dataset.selectClass || "");
    button.setAttribute("role", "combobox");
    button.setAttribute("aria-haspopup", "listbox");
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", id);
    button.append(text, icon("down", 16));
    const label = select.getAttribute("aria-label") || (select.labels && select.labels[0] ? select.labels[0].textContent.trim() : "");
    if (select.hasAttribute("aria-labelledby")) button.setAttribute("aria-labelledby", select.getAttribute("aria-labelledby"));
    else if (label) button.setAttribute("aria-label", label);
    if (select.hasAttribute("aria-describedby")) button.setAttribute("aria-describedby", select.getAttribute("aria-describedby"));

    select.classList.add("nf-select-source");
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");
    select.after(button);

    const enabled = (index) => select.options[index] !== undefined && !select.options[index].disabled && !select.options[index].hidden;
    const refresh = () => {
        const option = select.options[select.selectedIndex];
        text.textContent = option ? option.textContent.trim() : "";
        button.disabled = select.disabled;
        // The screen reader says the name of the field and then the choice
        button.setAttribute("aria-valuetext", text.textContent);
        if (panel) { close(); open(); }
    };

    function place() {
        if (!panel) return;
        // What is really visible: on phones and tablets the keyboard covers the page without making the window lower
        const view = win.visualViewport, same = view && Math.abs(view.scale - 1) < 0.01;
        const start = same ? Math.max(0, Math.round(view.pageTop - win.scrollY)) : 0;
        const at = button.getBoundingClientRect(), width = doc.documentElement.clientWidth;
        const height = same ? Math.min(win.innerHeight, Math.round(start + view.height)) : win.innerHeight;
        // The button went out of sight while scrolling: nothing to be next to
        if (at.bottom < start || at.top > height || at.right < 0 || at.left > width) return close();
        const below = height - at.bottom - GAP - MARGIN, above = at.top - start - GAP - MARGIN;
        const scrolled = panel.scrollTop;
        panel.style.width = "max-content";
        panel.style.maxHeight = "none";
        const most = Math.min(MAX_WIDTH, width - MARGIN * 2);
        panel.style.minWidth = Math.min(at.width, most) + "px";
        panel.style.maxWidth = Math.max(Math.min(at.width, width - MARGIN * 2), most) + "px";
        const wanted = Math.min(panel.offsetHeight, MAX_HEIGHT);
        const up = wanted > below && above > below;
        const room = Math.max(0, Math.min(wanted, up ? above : below));
        panel.style.maxHeight = room + "px";
        const rtl = win.getComputedStyle(button).direction === "rtl";
        const left = rtl ? at.right - panel.offsetWidth : at.left;
        panel.style.left = Math.max(MARGIN, Math.min(left, width - panel.offsetWidth - MARGIN)) + "px";
        // With the keyboard open Safari on the iPhone measures from what is seen, but places from the start of the window
        panel.style.top = "0px";
        const origin = panel.getBoundingClientRect().top;
        panel.style.top = (up ? at.top - GAP - panel.offsetHeight : at.bottom + GAP) - origin + "px";
        panel.dataset.side = up ? "above" : "below";
        panel.scrollTop = scrolled;
    }

    function show(index, scroll = true) {
        if (!panel || !enabled(index)) return;
        active = index;
        Array.from(panel.children).forEach((item) => item.classList.toggle("nf-select--active", Number(item.dataset.index) === index));
        const item = panel.querySelector(`[data-index="${index}"]`);
        button.setAttribute("aria-activedescendant", item.id);
        // Only the panel scrolls, never the page behind it
        if (scroll) panel.scrollTop = Math.max(Math.min(panel.scrollTop, item.offsetTop - 6), item.offsetTop + item.offsetHeight + 6 - panel.clientHeight);
    }

    function choose(index) {
        if (!enabled(index)) return;
        const changed = select.selectedIndex !== index;
        select.selectedIndex = index;
        close();
        refresh();
        if (changed) {
            select.dispatchEvent(new Event("input", {bubbles: true}));
            select.dispatchEvent(new Event("change", {bubbles: true}));
        }
    }

    function open() {
        if (panel || button.disabled) return;
        panel = doc.createElement("div");
        panel.id = id;
        panel.className = "nf-select-panel";
        panel.setAttribute("role", "listbox");
        if (label) panel.setAttribute("aria-label", label);
        Array.from(select.options).forEach((option, index) => {
            if (option.hidden) return;
            const item = doc.createElement("div"), name = doc.createElement("span");
            item.id = id + "-" + index;
            item.dataset.index = String(index);
            item.setAttribute("role", "option");
            item.setAttribute("aria-selected", String(index === select.selectedIndex));
            if (option.disabled) item.setAttribute("aria-disabled", "true");
            if (option.lang) item.lang = option.lang;
            if (option.style.fontFamily) name.style.fontFamily = option.style.fontFamily;
            name.textContent = option.textContent.trim();
            item.append(name, icon("check", 16));
            panel.append(item);
        });
        // Inside an open <dialog>, a panel in the page would stay behind it
        (button.closest("dialog") || button.closest(".nf") || doc.body).append(panel);
        button.setAttribute("aria-expanded", "true");
        stop = new AbortController();
        const {signal} = stop;
        // The button keeps the focus: only "mousedown" does it in every browser, "pointerdown" isn't enough in Firefox
        panel.addEventListener("mousedown", (event) => event.preventDefault());
        panel.addEventListener("click", (event) => { const item = event.target.closest("[role='option']"); if (item) choose(Number(item.dataset.index)); });
        panel.addEventListener("pointermove", (event) => { const item = event.target.closest("[role='option']"); if (item) show(Number(item.dataset.index), false); });
        win.addEventListener("resize", place, {signal});
        if (win.visualViewport) ["resize", "scroll"].forEach((type) => win.visualViewport.addEventListener(type, place, {signal}));
        // The items can be in fonts which arrive now: the panel changes its width
        if (doc.fonts) doc.fonts.addEventListener("loadingdone", place, {signal});
        doc.addEventListener("scroll", (event) => { if (event.target !== panel) place(); }, {signal, capture: true, passive: true});
        doc.addEventListener("pointerdown", (event) => { if (!panel.contains(event.target) && !button.contains(event.target)) close(); }, {signal, capture: true});
        place();
        show(select.selectedIndex);
    }

    function close() {
        if (!panel) return;
        stop.abort();
        panel.remove();
        panel = null;
        active = -1;
        button.setAttribute("aria-expanded", "false");
        button.removeAttribute("aria-activedescendant");
    }

    const step = (from, by) => { let index = from + by; while (index >= 0 && index < select.options.length && !enabled(index)) index += by; return enabled(index) ? index : from; };
    const edge = (last) => step(last ? select.options.length : -1, last ? -1 : 1);

    // Safari doesn't give the focus to a button which is pressed, and takes it away from the one which has it: the keys need it here
    button.addEventListener("mousedown", (event) => { event.preventDefault(); button.focus({preventScroll: true}); });
    button.addEventListener("click", () => panel ? close() : open());
    button.addEventListener("blur", close);
    button.addEventListener("keydown", (event) => {
        const {key} = event;
        const letter = key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && (key !== " " || (typed !== "" && Date.now() - typedAt < 700));
        if (!panel) {
            if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key) && !letter) { event.preventDefault(); open(); return; }
        } else {
            const page = Math.max(1, Math.floor(panel.clientHeight / 36) - 1);
            const move = {ArrowDown: () => step(active, 1), ArrowUp: () => step(active, -1), Home: () => edge(false), End: () => edge(true), PageDown: () => step(Math.min(active + page, select.options.length) - 1, 1), PageUp: () => step(Math.max(active - page, -1) + 1, -1)}[key];
            if (move) { event.preventDefault(); show(move()); return; }
            if (key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); return; }
            if (key === "Enter" || (key === " " && !letter)) { event.preventDefault(); choose(active); return; }
            if (key === "Tab") { choose(active); return; }
        }
        if (!letter) return;
        event.preventDefault();
        typed = (Date.now() - typedAt < 700 ? typed : "") + key.toLocaleLowerCase();
        typedAt = Date.now();
        const from = panel ? active : select.selectedIndex, count = select.options.length;
        for (let turn = typed.length === 1 ? 1 : 0; turn <= count; turn++) {
            const index = (from + turn + count) % count;
            if (enabled(index) && select.options[index].textContent.trim().toLocaleLowerCase().startsWith(typed)) { if (panel) show(index); else choose(index); break; }
        }
    });
    // A form with an empty required field: the message belongs to the button which the person sees
    select.addEventListener("invalid", (event) => { event.preventDefault(); button.setAttribute("aria-invalid", "true"); button.focus(); });
    select.addEventListener("change", () => { button.removeAttribute("aria-invalid"); refresh(); });
    if (select.labels) Array.from(select.labels).forEach((item) => item.addEventListener("click", (event) => { if (!button.contains(event.target)) { event.preventDefault(); button.focus(); } }));
    if (select.form) select.form.addEventListener("reset", () => win.setTimeout(refresh));
    refresh();
    return {button: button, refresh: refresh, close: close};
}

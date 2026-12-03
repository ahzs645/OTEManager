"use strict";

// Keep native select values and change events as the planner's data interface.
const plannerComboboxes = new WeakMap();
const nativeSelectValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
const choicesPopup = document.createElement("div");
choicesPopup.className = "planner-combobox-popup";
choicesPopup.id = "planner-combobox-options";
choicesPopup.setAttribute("role", "listbox");
choicesPopup.hidden = true;
document.body.append(choicesPopup);
let openPlannerChoice;
let plannerFieldCount = 0;

function closePlannerChoice() {
  if (!openPlannerChoice) return;
  const { input, select } = openPlannerChoice;
  openPlannerChoice = undefined;
  choicesPopup.hidden = true;
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
  input.value = select.selectedOptions[0]?.label ?? "";
}

function movePlannerChoicePopup() {
  if (!openPlannerChoice) return;
  const { input } = openPlannerChoice;
  if (!input.isConnected || !input.getClientRects().length) {
    closePlannerChoice();
    return;
  }
  const rect = input.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const width = Math.min(Math.max(rect.width, 192), clientWidth - 16);
  const below = clientHeight - rect.bottom - 12;
  const above = rect.top - 12;
  const flip = below < 180 && above > below;
  Object.assign(choicesPopup.style, {
    width: `${width}px`,
    left: `${Math.max(8, Math.min(rect.left, clientWidth - width - 8))}px`,
    top: flip ? "auto" : `${rect.bottom + 4}px`,
    bottom: flip ? `${clientHeight - rect.top + 4}px` : "auto",
    maxHeight: `${Math.max(36, Math.min(260, flip ? above : below))}px`,
  });
}

function showPlannerChoices(field, index = 0) {
  if (openPlannerChoice !== field) closePlannerChoice();
  const { input, select } = field;
  openPlannerChoice = field;
  const query = input.value.trim().toLocaleLowerCase();
  field.matches = [...select.options].filter((option) =>
    !option.hidden && option.label.toLocaleLowerCase().includes(query)
  );
  field.enabled = field.matches.filter((option) => !option.disabled && !option.parentElement?.disabled);
  const enabled = new Set(field.enabled);
  field.active = field.enabled[Math.max(0, Math.min(index, field.enabled.length - 1))];
  input.setAttribute("aria-expanded", "true");
  choicesPopup.setAttribute("aria-label", input.getAttribute("aria-label"));
  choicesPopup.replaceChildren();
  for (const [index, option] of field.matches.entries()) {
    const choice = document.createElement("div");
    choice.id = `planner-combobox-option-${index}`;
    choice.className = "planner-combobox-option";
    choice.textContent = option.label;
    choice.setAttribute("role", "option");
    choice.setAttribute("aria-selected", String(option.selected));
    if (!enabled.has(option)) choice.setAttribute("aria-disabled", "true");
    if (field.active === option) {
      choice.dataset.active = "true";
      input.setAttribute("aria-activedescendant", choice.id);
    }
    choice.addEventListener("click", () => choosePlannerOption(field, option));
    choicesPopup.append(choice);
  }
  if (!field.active) input.removeAttribute("aria-activedescendant");
  if (!field.matches.length) {
    const message = document.createElement("div");
    message.className = "planner-combobox-option";
    message.setAttribute("role", "option");
    message.setAttribute("aria-selected", "false");
    message.setAttribute("aria-disabled", "true");
    message.textContent = "No matching options.";
    choicesPopup.append(message);
  }
  choicesPopup.hidden = false;
  movePlannerChoicePopup();
  const active = choicesPopup.querySelector("[data-active]");
  if (active) {
    const viewport = choicesPopup.getBoundingClientRect();
    const option = active.getBoundingClientRect();
    if (option.top < viewport.top) choicesPopup.scrollTop -= viewport.top - option.top;
    if (option.bottom > viewport.bottom) choicesPopup.scrollTop += option.bottom - viewport.bottom;
  }
}

function choosePlannerOption(field, option) {
  if (!field.enabled.includes(option)) return;
  const { select } = field;
  closePlannerChoice();
  if (select.value === option.value) return;
  select.value = option.value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

function enhancePlannerSelect(select) {
  if (select.multiple || select.size > 1 || plannerComboboxes.has(select)) return;
  const labels = [...select.labels];
  const label = select.getAttribute("aria-label") || [...(labels[0]?.childNodes ?? [])]
    .filter((node) => node !== select)
    .map((node) => node.textContent.trim())
    .filter(Boolean).join(" ") || select.id.replaceAll("-", " ") || "Choose an option";
  const wrapper = document.createElement("span");
  wrapper.className = "planner-combobox";
  const input = document.createElement("input");
  input.id = `planner-select-${++plannerFieldCount}`;
  input.type = "text";
  input.autocomplete = "off";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-label", label);
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", choicesPopup.id);
  wrapper.append(input);
  select.after(wrapper);
  for (const label of labels) label.htmlFor = input.id;
  select.classList.add("planner-native-select");
  select.setAttribute("aria-hidden", "true");
  select.tabIndex = -1;
  const field = { select, input, wrapper, matches: [], enabled: [] };
  plannerComboboxes.set(select, field);

  function synchronize() {
    input.disabled = select.disabled;
    wrapper.hidden = select.hidden;
    input.placeholder = select.selectedOptions[0]?.label || "Choose…";
    if (openPlannerChoice !== field) input.value = select.selectedOptions[0]?.label ?? "";
    else if (input.disabled || wrapper.hidden) closePlannerChoice();
  }
  Object.defineProperty(select, "value", {
    configurable: true,
    get() { return nativeSelectValue.get.call(this); },
    set(value) {
      nativeSelectValue.set.call(this, value);
      synchronize();
    },
  });
  field.synchronize = synchronize;
  synchronize();
  select.addEventListener("change", synchronize);
  input.addEventListener("focus", () => input.select());
  input.addEventListener("blur", () => {
    if (openPlannerChoice === field) closePlannerChoice();
  });
  input.addEventListener("click", () => {
    if (openPlannerChoice === field) return;
    input.value = "";
    showPlannerChoices(field);
  });
  input.addEventListener("input", () => showPlannerChoices(field));
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    const open = openPlannerChoice === field;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      if (!open) input.value = "";
      showPlannerChoices(field, open ? field.enabled.indexOf(field.active) + direction : direction === 1 ? 0 : select.length - 1);
    } else if (open && event.key === "Enter") {
      event.preventDefault();
      if (field.active) choosePlannerOption(field, field.active);
    } else if (open && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closePlannerChoice();
    } else if (!open && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      input.select();
    }
  });
}

choicesPopup.addEventListener("mousedown", (event) => event.preventDefault());
window.addEventListener("scroll", (event) => {
  if (event.target !== choicesPopup) movePlannerChoicePopup();
}, true);
window.addEventListener("resize", movePlannerChoicePopup);
document.querySelectorAll("select").forEach(enhancePlannerSelect);
new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    const select = mutation.target.closest?.("select");
    if (select) plannerComboboxes.get(select)?.synchronize();
    for (const node of mutation.addedNodes) {
      if (node.matches?.("select")) {
        const field = plannerComboboxes.get(node);
        if (field && node.nextSibling !== field.wrapper) node.after(field.wrapper);
        else enhancePlannerSelect(node);
      }
      node.querySelectorAll?.("select").forEach(enhancePlannerSelect);
    }
    for (const node of mutation.removedNodes) {
      if (node.matches?.("select") && !node.isConnected) plannerComboboxes.get(node)?.wrapper.remove();
    }
  }
  if (openPlannerChoice && !openPlannerChoice.select.isConnected) closePlannerChoice();
}).observe(document.body, {
  childList: true, subtree: true, attributes: true,
  attributeFilter: ["disabled", "hidden", "label", "selected", "value"],
});

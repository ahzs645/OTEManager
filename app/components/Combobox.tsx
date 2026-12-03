import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import "./combobox.css";

export interface ComboboxOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface ComboboxProps {
  value: string;
  options: readonly ComboboxOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  name?: string;
  "aria-label"?: string;
  className?: string;
  style?: CSSProperties;
}

export function Combobox({
  value, options, onChange, placeholder = "Choose…", disabled, id, name,
  "aria-label": ariaLabel, className, style,
}: ComboboxProps) {
  const listId = useId();
  const inputId = id ?? `${listId}-input`;
  const anchor = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [activeValue, setActiveValue] = useState<string>();
  const [position, setPosition] = useState<CSSProperties>();
  const open = query !== null && !disabled;
  const selected = options.find((option) => option.value === value);
  const search = query?.trim().toLocaleLowerCase() ?? "";
  const matching = open && search
    ? options.filter((option) => option.label.toLocaleLowerCase().includes(search))
    : options;
  const available = open ? matching.filter((option) => !option.disabled) : [];
  const active = available.find((option) => option.value === activeValue) ?? available[0];
  const optionId = (index: number) => `${listId}-${index}`;
  const activeId = active && optionId(matching.indexOf(active));

  function close() {
    setQuery(null);
  }

  function choose(option: ComboboxOption) {
    if (option.disabled) return;
    close();
    if (option.value !== value) onChange(option.value);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      if (!open) {
        setQuery("");
        const enabled = options.filter((option) => !option.disabled);
        setActiveValue((direction === 1 ? enabled[0] : enabled.at(-1))?.value);
      } else if (active) {
        const index = available.indexOf(active);
        const next = available[Math.max(0, Math.min(index + direction, available.length - 1))];
        setActiveValue(next.value);
      }
    } else if (open && event.key === "Enter") {
      event.preventDefault();
      if (active) choose(active);
    } else if (open && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (!open && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.currentTarget.select();
    }
  }

  useEffect(() => {
    if (!open) return;
    const target = anchor.current!;
    const viewport = window.visualViewport;
    function reposition() {
      const rect = target.getBoundingClientRect();
      const root = document.documentElement;
      const visualLeft = viewport?.offsetLeft ?? 0;
      const visualTop = viewport?.offsetTop ?? 0;
      const visualRight = Math.min(root.clientWidth, visualLeft + (viewport?.width ?? root.clientWidth));
      const visualBottom = Math.min(root.clientHeight, visualTop + (viewport?.height ?? root.clientHeight));
      const width = Math.min(Math.max(rect.width, 200), visualRight - visualLeft - 16);
      const below = visualBottom - rect.bottom - 12;
      const above = rect.top - visualTop - 12;
      const flip = below < 180 && above > below;
      setPosition({
        width,
        left: Math.max(visualLeft + 8, Math.min(rect.left, visualRight - width - 8)),
        maxHeight: Math.max(36, Math.min(280, flip ? above : below)),
        ...(flip
          ? { bottom: root.clientHeight - rect.top + 4 }
          : { top: rect.bottom + 4 }),
      });
    }
    function closeOnOutside(event: PointerEvent) {
      const hit = event.target as Node;
      if (!target.contains(hit) && !list.current?.contains(hit)) close();
    }
    function repositionOnScroll(event: Event) {
      if (event.target !== list.current) reposition();
    }
    reposition();
    const observer = new ResizeObserver(reposition);
    observer.observe(target);
    window.addEventListener("scroll", repositionOnScroll, true);
    window.addEventListener("resize", reposition);
    viewport?.addEventListener("resize", reposition);
    viewport?.addEventListener("scroll", reposition);
    document.addEventListener("pointerdown", closeOnOutside);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", repositionOnScroll, true);
      window.removeEventListener("resize", reposition);
      viewport?.removeEventListener("resize", reposition);
      viewport?.removeEventListener("scroll", reposition);
      document.removeEventListener("pointerdown", closeOnOutside);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !activeId) return;
    const popup = list.current;
    const activeOption = document.getElementById(activeId);
    if (!popup || !activeOption) return;
    const optionRect = activeOption.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();
    if (optionRect.top < popupRect.top) popup.scrollTop -= popupRect.top - optionRect.top;
    else if (optionRect.bottom > popupRect.bottom) popup.scrollTop += optionRect.bottom - popupRect.bottom;
  }, [open, activeId]);

  const displayLabel = selected?.label ?? placeholder;
  return (
    <div ref={anchor} className={`app-combobox${className ? ` ${className}` : ""}`} style={style}>
      <span className="app-combobox-sizing" aria-hidden="true">{displayLabel}</span>
      <input
        id={inputId}
        className="app-combobox-input"
        role="combobox"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open && position ? listId : undefined}
        aria-activedescendant={open && position ? activeId : undefined}
        autoComplete="off"
        value={open ? query ?? "" : selected?.label ?? ""}
        placeholder={displayLabel}
        disabled={disabled}
        size={1}
        onClick={() => {
          if (open) return;
          setActiveValue(value);
          setQuery("");
        }}
        onChange={(event) => {
          setActiveValue(undefined);
          setQuery(event.target.value);
        }}
        onFocus={(event) => event.currentTarget.select()}
        onCompositionStart={(event) => {
          if (!open) event.currentTarget.select();
        }}
        onBlur={close}
        onKeyDown={handleKeyDown}
      />
      <ChevronDown className="app-combobox-chevron" aria-hidden="true" />
      {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
      {open && position && createPortal(
        <div
          ref={list}
          className="app-combobox-list"
          style={position}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => event.stopPropagation()}
        >
          <div id={listId} role="listbox" aria-label={ariaLabel} aria-labelledby={ariaLabel ? undefined : inputId}>
            {matching.map((option, index) => (
              <div
                id={optionId(index)}
                key={option.value}
                role="option"
                aria-selected={option.value === value}
                aria-disabled={option.disabled || undefined}
                data-active={option === active}
                className="app-combobox-option"
                onClick={() => choose(option)}
              >
                <span>{option.label}</span>
                {option.value === value && <Check size={14} aria-hidden="true" />}
              </div>
            ))}
          </div>
          {matching.length === 0 && <p className="app-combobox-empty" role="status">No matching options.</p>}
        </div>,
        anchor.current?.closest("dialog[open]") ?? document.body,
      )}
    </div>
  );
}

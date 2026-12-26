"use client";

import { Check, ChevronDown } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";

const MENU_MAX_HEIGHT = 324;

export interface DropdownOption {
  value: string;
  label: string;
}

interface DropdownProps {
  value: string;
  options: ReadonlyArray<DropdownOption>;
  onChange: (value: string) => void;
  labelledBy: string;
  disabled?: boolean;
  align?: "start" | "end";
}

export function Dropdown({
  value,
  options,
  onChange,
  labelledBy,
  disabled = false,
  align = "start",
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const [menuMaxHeight, setMenuMaxHeight] = useState(MENU_MAX_HEIGHT);
  const [autoEnd, setAutoEnd] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLLIElement | null>>([]);
  const menuId = useId();
  const valueId = useId();
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : options[0];

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      optionRefs.current[selectedIndex >= 0 ? selectedIndex : 0]?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, selectedIndex]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function prepareMenu() {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const shouldDropUp = spaceBelow < MENU_MAX_HEIGHT && spaceAbove > spaceBelow;
    setDropUp(shouldDropUp);
    setMenuMaxHeight(Math.max(150, Math.min(MENU_MAX_HEIGHT, shouldDropUp ? spaceAbove : spaceBelow)));
    setAutoEnd(rect.left + rect.width / 2 > window.innerWidth / 2);
    setOpen(true);
  }

  function close(focusTrigger = false) {
    setOpen(false);
    if (focusTrigger) {
      window.setTimeout(() => triggerRef.current?.focus(), 0);
    }
  }

  function choose(nextValue: string) {
    onChange(nextValue);
    close(true);
  }

  function focusOption(index: number) {
    const next = (index + options.length) % options.length;
    optionRefs.current[next]?.focus();
    optionRefs.current[next]?.scrollIntoView({ block: "nearest" });
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        prepareMenu();
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    }
  }

  function handleOptionKeyDown(event: KeyboardEvent<HTMLLIElement>, index: number) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusOption(index + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusOption(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusOption(options.length - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(options[index]!.value);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    }
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setOpen(false);
    }
  }

  return (
    <div
      ref={containerRef}
      className={`dropdown${align === "end" || autoEnd ? " dropdown-end" : ""}`}
      onBlur={handleBlur}
    >
      <button
        ref={triggerRef}
        type="button"
        className="dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        aria-labelledby={`${labelledBy} ${valueId}`}
        disabled={disabled}
        onClick={() => {
          if (open) close(true);
          else prepareMenu();
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        <span id={valueId} className="dropdown-value">
          {selected?.label ?? "Select"}
        </span>
        <ChevronDown className="dropdown-caret" size={13} aria-hidden="true" />
      </button>

      {open ? (
        <ul
          id={menuId}
          className={`dropdown-menu${dropUp ? " dropdown-menu-up" : ""}`}
          role="listbox"
          aria-labelledby={labelledBy}
          style={{ maxHeight: menuMaxHeight }}
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              ref={(element) => {
                optionRefs.current[index] = element;
              }}
              id={`${menuId}-${index}`}
              className="dropdown-option"
              role="option"
              aria-selected={option.value === value}
              tabIndex={-1}
              onClick={() => choose(option.value)}
              onKeyDown={(event) => handleOptionKeyDown(event, index)}
            >
              <span>{option.label}</span>
              {option.value === value ? (
                <Check className="dropdown-check" size={13} aria-hidden="true" />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

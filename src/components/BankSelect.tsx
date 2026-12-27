import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { TOP_ETHIOPIAN_BANKS, resolveBank, type EthiopianBank } from '../lib/banks';

interface BankSelectProps {
  bankId?: string;
  bankName: string;
  placeholder: string;
  ariaLabel: string;
  onSelect: (bank: EthiopianBank) => void;
}

export const BankSelect: React.FC<BankSelectProps> = ({
  bankId,
  bankName,
  placeholder,
  ariaLabel,
  onSelect,
}) => {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLLIElement | null>>([]);
  const listId = useId();
  const labelId = useId();

  const selected = resolveBank(bankId, bankName);
  const legacyName = !selected && bankName.trim().length > 0 ? bankName.trim() : '';

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    optionRefs.current[activeIdx]?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIdx]);

  const computeOpenUp = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return false;
    const spaceBelow = window.innerHeight - rect.bottom;
    return spaceBelow < 268 && rect.top > spaceBelow;
  };

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setOpenUp(computeOpenUp());
        const idx = selected
          ? TOP_ETHIOPIAN_BANKS.findIndex((b) => b.id === selected.id)
          : 0;
        setActiveIdx(idx >= 0 ? idx : 0);
      }
      return next;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleOpen();
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % TOP_ETHIOPIAN_BANKS.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + TOP_ETHIOPIAN_BANKS.length) % TOP_ETHIOPIAN_BANKS.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIdx(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIdx(TOP_ETHIOPIAN_BANKS.length - 1);
    } else if (e.key === 'Tab') {
      setOpen(false);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const chosen = TOP_ETHIOPIAN_BANKS[activeIdx];
      if (chosen) {
        onSelect(chosen);
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
  };

  const activeOptionId = open ? `${listId}-opt-${activeIdx}` : undefined;

  return (
    <div
      ref={wrapRef}
      className="bank-select"
      onBlur={(e) => {
        if (open && !wrapRef.current?.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <span id={labelId} className="sr-only">
        {ariaLabel}
      </span>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        className={`bank-select-trigger ${selected || legacyName ? 'has-value' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={activeOptionId}
        aria-labelledby={labelId}
        onClick={toggleOpen}
        onKeyDown={handleKeyDown}
      >
        {selected ? (
          <span className="bank-select-value">
            <span className="bank-logo-tile sm">
              <img src={selected.logo} alt="" />
            </span>
            <span className="bank-select-name">{selected.name}</span>
          </span>
        ) : legacyName ? (
          <span className="bank-select-name">{legacyName}</span>
        ) : (
          <span className="bank-select-placeholder">{placeholder}</span>
        )}
        <ChevronDown
          size={16}
          className={`bank-select-chevron ${open ? 'is-open' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          className={`bank-select-menu ${openUp ? 'open-up' : ''}`}
          aria-labelledby={labelId}
        >
          {TOP_ETHIOPIAN_BANKS.map((bank, idx) => {
            const isSelected = selected?.id === bank.id;
            const isFocused = idx === activeIdx;
            return (
              <li
                key={bank.id}
                id={`${listId}-opt-${idx}`}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                role="option"
                aria-selected={isSelected}
                className={`bank-select-option ${isSelected ? 'is-selected' : ''} ${isFocused ? 'is-focused' : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onSelect(bank);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                <span className="bank-logo-tile sm">
                  <img src={bank.logo} alt="" />
                </span>
                <span className="bank-option-text">{bank.name}</span>
                {isSelected && <Check size={15} className="bank-option-check" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

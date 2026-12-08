import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';

function preventMouseDown(event: React.MouseEvent): void {
  event.preventDefault();
}

export interface ToolbarButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  label: string;
  shortcut?: string;
  active?: boolean;
  pressed?: boolean;
  children: ReactNode;
}

export function ToolbarButton({
  label,
  shortcut,
  active = false,
  pressed,
  children,
  className = '',
  ...rest
}: ToolbarButtonProps) {
  const title = shortcut ? `${label} (${shortcut})` : label;
  return (
    <button
      type="button"
      title={title}
      aria-label={label}
      aria-pressed={pressed ?? (active ? true : undefined)}
      onMouseDown={preventMouseDown}
      className={[
        'inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded px-1.5 text-slate-700 transition-colors',
        'hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent',
        active ? 'bg-slate-200 text-slate-900' : '',
        className,
      ].join(' ')}
      {...rest}
    >
      {children}
    </button>
  );
}

export function ToolbarDivider() {
  return <span className="mx-1 h-6 w-px self-center bg-slate-200" aria-hidden="true" />;
}

interface DropdownProps {
  trigger: ReactNode;
  label: string;
  align?: 'left' | 'right';
  widthClass?: string;
  disabled?: boolean;
  children: (close: () => void) => ReactNode;
}

export function Dropdown({
  trigger,
  label,
  align = 'left',
  widthClass = 'min-w-[12rem]',
  disabled = false,
  children,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onMouseDown={preventMouseDown}
        onClick={() => setOpen((value) => !value)}
        className={[
          'inline-flex h-8 items-center justify-center gap-1 rounded px-1.5 text-slate-700 transition-colors',
          'hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent',
          open ? 'bg-slate-200 text-slate-900' : '',
        ].join(' ')}
      >
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          className={[
            'absolute z-30 mt-1 rounded-md border border-slate-200 bg-white p-1 shadow-lg',
            align === 'right' ? 'right-0' : 'left-0',
            widthClass,
          ].join(' ')}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export interface MenuItemProps {
  onSelect: () => void;
  active?: boolean;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}

export function MenuItem({ onSelect, active = false, disabled = false, children, className = '' }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onMouseDown={preventMouseDown}
      onClick={onSelect}
      className={[
        'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-slate-700',
        'hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent',
        active ? 'bg-slate-100 font-medium text-slate-900' : '',
        className,
      ].join(' ')}
    >
      {children}
    </button>
  );
}

export interface ToolbarSelectProps {
  label: string;
  value: string;
  displayValue: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  widthClass?: string;
  disabled?: boolean;
}

export function ToolbarSelect({
  label,
  value,
  displayValue,
  options,
  onChange,
  widthClass = 'min-w-[10rem]',
  disabled = false,
}: ToolbarSelectProps) {
  return (
    <Dropdown
      label={label}
      widthClass={widthClass}
      disabled={disabled}
      trigger={
        <span className="flex min-w-[5.5rem] items-center justify-between gap-1 px-1 text-sm">
          <span className="truncate">{displayValue}</span>
          <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 fill-current opacity-60" aria-hidden="true">
            <path d="M5.5 7.5 10 12l4.5-4.5H5.5Z" />
          </svg>
        </span>
      }
    >
      {(close) => (
        <div className="max-h-72 overflow-y-auto">
          {options.map((option) => (
            <MenuItem
              key={option.value}
              active={option.value === value}
              onSelect={() => {
                onChange(option.value);
                close();
              }}
            >
              {option.label}
            </MenuItem>
          ))}
        </div>
      )}
    </Dropdown>
  );
}

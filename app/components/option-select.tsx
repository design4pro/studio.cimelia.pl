import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";

export type Option = { value: string; label: string };

/** Select usable in plain forms; "__none" is submitted when nothing is chosen. */
export function OptionSelect({
  name,
  id,
  options,
  defaultValue,
  value,
  onValueChange,
  placeholder,
  noneLabel,
  className,
  ariaLabel,
  ariaDescribedBy,
  invalid,
}: {
  name?: string;
  id?: string;
  options: Option[];
  defaultValue?: string | null;
  value?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  noneLabel?: string;
  className?: string;
  /** Accessible name when no <label> points at the select (toolbar filters). */
  ariaLabel?: string;
  /** Id of the element that describes the select, e.g. its error message. */
  ariaDescribedBy?: string;
  /** Marks the trigger as invalid (red border, aria-invalid). */
  invalid?: boolean;
}) {
  return (
    <Select
      name={name}
      defaultValue={value === undefined ? (defaultValue ?? "__none") : undefined}
      value={value}
      onValueChange={onValueChange}
    >
      <SelectTrigger
        id={id}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-invalid={invalid || undefined}
        className={className ?? "w-full"}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {noneLabel && <SelectItem value="__none">{noneLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Indents subcategories under their parents. */
export function categoryOptions(categories: { id: string; name: string; parentId: string | null }[]): Option[] {
  const out: Option[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const c of categories.filter((x) => x.parentId === parentId)) {
      out.push({ value: c.id, label: `${" ".repeat(depth)}${c.name}` });
      walk(c.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

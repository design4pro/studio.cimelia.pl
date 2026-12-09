import { Input } from "~/components/ui/input";

/** A colour like #1a2b3c. The one hex rule of these inputs; the `pattern` of the field is made from it. */
export const HEX = /^#[0-9a-fA-F]{6}$/;
/** `HEX` as an HTML `pattern` (which the browser anchors itself). */
export const HEX_PATTERN = HEX.source.replace(/^\^|\$$/g, "");

/**
 * The hex colour input of "Custom colour", and of the Warp colour in the settings: a swatch that opens the colour picker,
 * and a text field that adds the leading "#" itself. The caller owns the value and says whether it is `valid`.
 * With `emptyIs`, an empty field is allowed (it means that colour, e.g. black), and the swatch shows that colour.
 */
export function HexInput({
  id,
  name,
  label,
  value,
  onChange,
  valid,
  emptyIs,
}: {
  id: string;
  name?: string;
  /** The swatch's accessible name. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  valid: boolean;
  emptyIs?: string;
}) {
  const shown = value === "" && emptyIs ? emptyIs : value;
  const shownOk = HEX.test(shown);
  return (
    <div className="flex items-center gap-3">
      <label
        className="relative size-11 shrink-0 cursor-pointer overflow-hidden rounded-lg ring-1 ring-swatch-edge ring-inset"
        style={{ backgroundColor: shownOk ? shown : undefined }}
      >
        <span className="sr-only">{label}</span>
        <input
          type="color"
          value={shownOk ? shown : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>
      <Input
        id={id}
        name={name}
        value={value}
        placeholder={emptyIs}
        // A form that posts this field is held back by the browser while it is not a colour (an empty one is allowed).
        pattern={name ? HEX_PATTERN : undefined}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === "" && emptyIs ? "" : v.startsWith("#") ? v : `#${v}`);
        }}
        aria-invalid={!valid}
        spellCheck={false}
        className="font-mono uppercase pointer-coarse:h-11"
      />
    </div>
  );
}

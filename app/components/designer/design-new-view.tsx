import { ArrowLeftIcon, CircleAlertIcon, MinusIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Form, Link, useNavigation } from "react-router";
import { formatDecimalInput } from "~/components/catalog/format";
import { PhotoStartFields, usePhotoStart } from "~/components/designer/photo-pattern/photo-start";
import { PageHeader } from "~/components/page-header";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "~/components/ui/card";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupText } from "~/components/ui/input-group";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { countParams, formatNumber } from "~/lib/format";
import { cn } from "~/lib/utils";
import { defaultsFor, designBeadGeometry, planSize } from "~/lib/beading/sizing";
import { hasDropCount, minCols, stitchRules } from "~/lib/beading/stitches";
import type { Stitch } from "~/lib/domain";
import { DESIGN_BEAD_KEYS, type Cord, type DesignBeadKey, type SizePlan } from "./types";

/** The stitch tiles, in this order (2 × 2 from sm). */
const STITCH_TILES = ["loom", "peyote", "brick", "stringing"] as const satisfies readonly Stitch[];

/** The Drop counts a peyote or brick design can start with (ADR 0010: 1, 2 or 3). */
const DROP_CHOICES = [1, 2, 3] as const;

/** The bead each stitch starts with, until the user picks one: peyote and brick are usually cylinder 11/0. */
function defaultBead(stitch: Stitch): DesignBeadKey {
  return stitch === "peyote" || stitch === "brick" ? "cyl-11" : "round-11";
}

/**
 * Columns ↔ width in mm for a grid stitch. Loom and peyote: a column is one bead's hole length (H). Brick: its
 * holes run along the band, so a column is one diameter (D), plus half a Stitch group (drop·D/2) for the row stagger.
 */
function colsToMm(stitch: Stitch, cols: number, bead: DesignBeadKey, drop: number) {
  const { beadW: h, beadH: d } = designBeadGeometry(bead);
  return stitch === "brick" ? cols * d + (drop * d) / 2 : cols * h;
}
function mmToCols(stitch: Stitch, mm: number, bead: DesignBeadKey, drop: number) {
  const { beadW: h, beadH: d } = designBeadGeometry(bead);
  return stitch === "brick" ? (mm - (drop * d) / 2) / d : mm / h;
}

/** "16,5" and "16.5" both parse; empty or junk is NaN. */
function parseDecimal(text: string) {
  const t = text.trim().replace(",", ".");
  return t === "" ? Number.NaN : Number(t);
}

/**
 * `/designs/new` (plan §3.12). Posts `intent=create` with the planned `cols` and `rows`. Start from a photo (spec #60)
 * takes both from the pattern and adds the `pattern` field, and `offerPhoto` for the photo held in the browser.
 */
export function DesignNewView({ errors }: { errors?: Record<string, string[] | undefined> }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigation = useNavigation();
  const submitting = navigation.state !== "idle" && navigation.formData?.get("intent") === "create";

  const [stitch, setStitch] = useState<Stitch>("loom");
  const [bead, setBead] = useState<DesignBeadKey>("round-11");
  /** The user picked a bead: stitch changes no longer switch it. */
  const [beadPicked, setBeadPicked] = useState(false);
  const [cord, setCord] = useState<Cord>("wire");
  const [mode, setMode] = useState<"wrist" | "count">("wrist");
  const [wrist, setWrist] = useState(formatDecimalInput(16, lang));
  const [ease, setEase] = useState<string | null>(null); // null = follow the default for the cord
  const [clasp, setClasp] = useState<string | null>(null);
  const [widthUnit, setWidthUnit] = useState<"cols" | "mm">("cols");
  const [width, setWidth] = useState("10");
  const [countCols, setCountCols] = useState("10");
  const [countRows, setCountRows] = useState("80");
  const grid = stitch !== "stringing";
  const [startWith, setStartWith] = useState<"empty" | "photo">("empty");
  /** The Drop count picked; it only counts for peyote and brick (`drop`), and the choice keeps its value when the stitch changes. */
  const [dropPick, setDropPick] = useState(1);
  // Stringing has no grid to put a picture on.
  const fromPhoto = grid && startWith === "photo";
  const peyote = stitch === "peyote";
  const multiDrop = hasDropCount(stitch);
  const drop = multiDrop ? dropPick : 1;
  const photoStart = usePhotoStart({ stitch: stitch === "stringing" ? "loom" : stitch, bead, drop, active: fromPhoto });
  // Peyote count mode asks for peyote rows (2 per grid row), even only (plan 3a §3.8, open question 2).
  const peyoteRows = peyote && mode === "count" ? parseDecimal(countRows) : Number.NaN;
  const peyoteRowsOdd = peyote && mode === "count" && Number.isFinite(peyoteRows) && Math.round(peyoteRows) % 2 !== 0;

  const pickStitch = (next: Stitch) => {
    setStitch(next);
    if (!beadPicked) setBead(defaultBead(next));
  };

  const defaults = defaultsFor(stitch, stitch === "stringing" ? cord : null);
  const easeText = ease ?? formatDecimalInput(defaults.easeCm, lang);
  const claspText = clasp ?? formatDecimalInput(defaults.claspMm, lang);

  const plan: SizePlan | null = (() => {
    if (mode === "count") {
      const cols = stitch === "stringing" ? 1 : parseDecimal(countCols);
      const typed = parseDecimal(countRows);
      if (!Number.isFinite(cols) || !Number.isFinite(typed) || peyoteRowsOdd) return null;
      // The hidden `rows` field posts grid rows: half the peyote rows.
      const rows = peyote ? Math.round(typed) / 2 : typed;
      return planSize({ mode: "count", stitch, bead, drop, cols: Math.round(cols), rows: Math.round(rows) });
    }
    const w = parseDecimal(wrist);
    const e = parseDecimal(easeText);
    const c = parseDecimal(claspText);
    const wd = parseDecimal(width);
    if (![w, e, c].every(Number.isFinite) || (grid && !Number.isFinite(wd))) return null;
    return planSize({
      mode: "wrist",
      stitch,
      bead,
      drop,
      wristCm: w,
      easeCm: e,
      claspMm: c,
      ...(grid ? (widthUnit === "cols" ? { cols: Math.round(wd) } : { widthMm: wd }) : {}),
    });
  })();
  const summary = fromPhoto ? photoStart.wizard.size : plan;
  const posted = fromPhoto ? photoStart.ready : plan;
  const canCreate = fromPhoto ? posted != null : plan != null && plan.problem == null;
  const patternRefused = errors?.pattern || errors?.grid || errors?.palette;

  return (
    <>
      <div className="flex flex-col gap-3">
        <Button variant="ghost" size="sm" className="-ml-2 w-fit text-muted-foreground" asChild>
          <Link to="/designs">
            <ArrowLeftIcon data-icon="inline-start" />
            {t("designs.editor.back")}
          </Link>
        </Button>
        <PageHeader title={t("designs.new.title")} description={t("designs.new.description")} />
      </div>

      <Form
        method="post"
        onSubmit={() => fromPhoto && photoStart.hold()}
        className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,40rem)_22rem]"
      >
        <input type="hidden" name="intent" value="create" />
        <input type="hidden" name="stitch" value={stitch} />
        <input type="hidden" name="bead" value={bead} />
        {multiDrop && <input type="hidden" name="drop" value={drop} />}
        {posted && <input type="hidden" name="cols" value={posted.cols} />}
        {posted && <input type="hidden" name="rows" value={posted.rows} />}
        {fromPhoto && photoStart.ready && <input type="hidden" name="pattern" value={photoStart.ready.field} />}
        {fromPhoto && photoStart.ready && <input type="hidden" name="offerPhoto" value={photoStart.offer} />}
        {stitch === "stringing" && <input type="hidden" name="cord" value={cord} />}

        <FieldGroup className="gap-8">
          <Field data-invalid={!!errors?.name}>
            <FieldLabel htmlFor="design-name">{t("designs.new.name")}</FieldLabel>
            <Input
              id="design-name"
              name="name"
              required
              maxLength={120}
              placeholder={t("designs.new.namePlaceholder")}
              aria-invalid={!!errors?.name}
              className="pointer-coarse:h-11"
            />
          </Field>

          <FieldSet>
            <FieldLegend>{t("designs.new.stitch")}</FieldLegend>
            <RadioGroup value={stitch} onValueChange={(v) => pickStitch(v as Stitch)} className="grid gap-3 sm:grid-cols-2">
              {STITCH_TILES.map((s) => (
                <FieldLabel key={s} htmlFor={`stitch-${s}`}>
                  <Field orientation="horizontal" className="pointer-coarse:min-h-11">
                    <FieldContent>
                      <FieldTitle>{t(`designs.stitch.${s}`)}</FieldTitle>
                      <FieldDescription>{t(`designs.new.${s}Hint`)}</FieldDescription>
                    </FieldContent>
                    <RadioGroupItem value={s} id={`stitch-${s}`} />
                  </Field>
                </FieldLabel>
              ))}
            </RadioGroup>
          </FieldSet>

          {multiDrop && (
            <Field>
              <FieldLabel id="design-drop-label">{t("designs.new.drop")}</FieldLabel>
              <ToggleGroup
                type="single"
                variant="outline"
                spacing={0}
                value={String(dropPick)}
                onValueChange={(v) => v && setDropPick(Number(v))}
                aria-labelledby="design-drop-label"
                aria-describedby="design-drop-hint"
                className="w-full sm:max-w-xs"
              >
                {DROP_CHOICES.map((d) => (
                  <ToggleGroupItem key={d} value={String(d)} className="min-h-11 flex-1 tabular-nums">
                    {d}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <FieldDescription id="design-drop-hint">{t(peyote ? "designs.new.dropHint" : "designs.new.dropHintBrick")}</FieldDescription>
            </Field>
          )}

          <div className="grid gap-6 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="design-bead">{t("designs.new.bead")}</FieldLabel>
              <Select
                value={bead}
                onValueChange={(v) => {
                  setBead(v as DesignBeadKey);
                  setBeadPicked(true);
                }}
              >
                <SelectTrigger id="design-bead" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {DESIGN_BEAD_KEYS.map((k) => (
                      <SelectItem key={k} value={k}>
                        {t(`designs.bead.${k}`)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FieldDescription>{t("designs.new.beadHint")}</FieldDescription>
            </Field>

            {stitch === "stringing" && (
              <Field>
                <FieldLabel id="design-cord-label">{t("designs.new.cord")}</FieldLabel>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  spacing={0}
                  value={cord}
                  onValueChange={(v) => v && setCord(v as Cord)}
                  aria-labelledby="design-cord-label"
                  className="w-full"
                >
                  <ToggleGroupItem value="wire" className="flex-1">
                    {t("designs.new.cordWire")}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="elastic" className="flex-1">
                    {t("designs.new.cordElastic")}
                  </ToggleGroupItem>
                </ToggleGroup>
              </Field>
            )}
          </div>

          {grid && (
            <FieldSet>
              <FieldLegend>{t("designs.new.start")}</FieldLegend>
              <ToggleGroup
                type="single"
                variant="outline"
                spacing={0}
                value={startWith}
                onValueChange={(v) => v && setStartWith(v as "empty" | "photo")}
                aria-label={t("designs.new.start")}
                className="w-full sm:max-w-sm"
              >
                <ToggleGroupItem value="empty" className="flex-1 pointer-coarse:min-h-11">
                  {t("designs.new.startEmpty")}
                </ToggleGroupItem>
                <ToggleGroupItem value="photo" className="flex-1 pointer-coarse:min-h-11">
                  {t("designs.new.startPhoto")}
                </ToggleGroupItem>
              </ToggleGroup>
            </FieldSet>
          )}

          {fromPhoto && <PhotoStartFields start={photoStart} />}
          {patternRefused && (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertDescription>{t("designs.new.patternRefused")}</AlertDescription>
            </Alert>
          )}

          {/* min-w-0: a fieldset is min-content wide by default, and the Polish tab labels outgrow 375 px. */}
          {!fromPhoto && (
            <FieldSet className="min-w-0">
              <FieldLegend>{t("designs.new.size")}</FieldLegend>
              <Tabs value={mode} onValueChange={(v) => setMode(v as "wrist" | "count")} className="gap-4">
                <TabsList className="w-full group-data-horizontal/tabs:h-auto group-data-horizontal/tabs:min-h-8 sm:w-fit">
                  <TabsTrigger value="wrist" className="tap-target min-w-0 py-1 leading-tight whitespace-normal sm:whitespace-nowrap">
                    {t("designs.new.byWrist")}
                  </TabsTrigger>
                  <TabsTrigger value="count" className="tap-target min-w-0 py-1 leading-tight whitespace-normal sm:whitespace-nowrap">
                    {t("designs.new.byCount")}
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="wrist">
                  <FieldGroup className="grid gap-5 sm:grid-cols-3">
                    <UnitField
                      id="wristCm"
                      label={t("designs.new.wrist")}
                      unit="cm"
                      value={wrist}
                      onChange={setWrist}
                      hint={t("designs.new.wristHint")}
                    />
                    <UnitField
                      id="easeCm"
                      label={t("designs.new.ease")}
                      unit="cm"
                      value={easeText}
                      onChange={setEase}
                      hint={t("designs.new.easeHint")}
                    />
                    <UnitField
                      id="claspMm"
                      label={t("designs.new.clasp")}
                      unit="mm"
                      value={claspText}
                      onChange={setClasp}
                      hint={t("designs.new.claspHint")}
                    />
                    {grid && (
                      <Field className="sm:col-span-3 sm:max-w-sm">
                        <div className="flex items-end justify-between gap-3">
                          <FieldLabel htmlFor="design-width">{t("designs.new.width")}</FieldLabel>
                          <ToggleGroup
                            type="single"
                            size="sm"
                            variant="outline"
                            spacing={0}
                            value={widthUnit}
                            onValueChange={(v) => {
                              if (!v || v === widthUnit) return;
                              // Keep the band about the same width when switching unit.
                              const n = parseDecimal(width);
                              if (Number.isFinite(n))
                                setWidth(
                                  formatDecimalInput(
                                    Math.round(v === "mm" ? colsToMm(stitch, n, bead, drop) : mmToCols(stitch, n, bead, drop)),
                                    lang,
                                  ),
                                );
                              setWidthUnit(v as "cols" | "mm");
                            }}
                          >
                            <ToggleGroupItem value="cols" className="pointer-coarse:min-w-11">
                              {t("designs.new.widthCols")}
                            </ToggleGroupItem>
                            <ToggleGroupItem value="mm" className="pointer-coarse:min-w-11">
                              {t("designs.new.widthMm")}
                            </ToggleGroupItem>
                          </ToggleGroup>
                        </div>
                        <Input
                          id="design-width"
                          inputMode="decimal"
                          value={width}
                          onChange={(e) => setWidth(e.target.value)}
                          className="pointer-coarse:h-11"
                        />
                        {drop > 1 && <FieldDescription>{t("designs.new.dropRounded", { count: drop })}</FieldDescription>}
                      </Field>
                    )}
                  </FieldGroup>
                </TabsContent>

                <TabsContent value="count">
                  <FieldGroup className="grid gap-5 sm:grid-cols-3">
                    {grid && (
                      <Field>
                        <FieldLabel htmlFor="count-cols">{t("designs.new.cols")}</FieldLabel>
                        <Input
                          id="count-cols"
                          inputMode="numeric"
                          value={countCols}
                          onChange={(e) => setCountCols(e.target.value)}
                          className="pointer-coarse:h-11"
                        />
                        {drop > 1 && <FieldDescription>{t("designs.new.dropRounded", { count: drop })}</FieldDescription>}
                      </Field>
                    )}
                    {peyote ? (
                      <PeyoteRowsField value={countRows} onChange={setCountRows} odd={peyoteRowsOdd} />
                    ) : (
                      <Field>
                        <FieldLabel htmlFor="count-rows">{grid ? t("designs.new.rows") : t("designs.stats.totalBeads")}</FieldLabel>
                        <Input
                          id="count-rows"
                          inputMode="numeric"
                          value={countRows}
                          onChange={(e) => setCountRows(e.target.value)}
                          className="pointer-coarse:h-11"
                        />
                      </Field>
                    )}
                  </FieldGroup>
                </TabsContent>
              </Tabs>
            </FieldSet>
          )}

          <Field>
            <FieldLabel htmlFor="design-collection">{t("designs.new.collection")}</FieldLabel>
            <Input id="design-collection" name="collection" maxLength={80} className="pointer-coarse:h-11 sm:max-w-sm" />
            <FieldDescription>{t("designs.new.collectionHint")}</FieldDescription>
          </Field>
        </FieldGroup>

        <SizeSummary
          plan={summary}
          stitch={stitch}
          drop={drop}
          canCreate={canCreate}
          submitting={submitting}
          blocker={peyoteRowsOdd && !fromPhoto ? t("designs.new.peyoteRowsEven") : null}
          hint={fromPhoto && !photoStart.wizard.photo ? t("designs.photoPattern.pickFirst") : null}
          fromPhoto={fromPhoto}
        />
      </Form>
    </>
  );
}

function UnitField({
  id,
  label,
  unit,
  value,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
  hint: string;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <InputGroup className="pointer-coarse:h-11">
        <InputGroupInput
          id={id}
          name={id}
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="pointer-coarse:h-11"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText>{unit}</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      <FieldDescription>{hint}</FieldDescription>
    </Field>
  );
}

/**
 * Peyote rows in count mode: an even number, at least 2 (two peyote rows per grid row). The − and + buttons
 * step by 2 and land on even numbers; a typed odd number is shown as an error (not fixed) and blocks Create.
 */
function PeyoteRowsField({ value, onChange, odd }: { value: string; onChange: (v: string) => void; odd: boolean }) {
  const { t } = useTranslation();
  const n = parseDecimal(value);
  const step = (dir: 1 | -1) => {
    const base = Number.isFinite(n) ? Math.round(n) : 2;
    const next = base % 2 !== 0 ? base + dir : base + 2 * dir;
    onChange(String(Math.max(2, next)));
  };
  return (
    <Field data-invalid={odd || undefined}>
      <FieldLabel htmlFor="count-rows">{t("designs.new.peyoteRows")}</FieldLabel>
      <InputGroup className="pointer-coarse:h-11">
        <InputGroupAddon>
          <InputGroupButton
            size="icon-xs"
            aria-label={t("designs.editor.resize.decrease")}
            onClick={() => step(-1)}
            disabled={Number.isFinite(n) && n <= 2}
          >
            <MinusIcon />
          </InputGroupButton>
        </InputGroupAddon>
        <InputGroupInput
          id="count-rows"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={odd || undefined}
          aria-describedby={odd ? "count-rows-error" : undefined}
          className="text-center tabular-nums"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton size="icon-xs" aria-label={t("designs.editor.resize.increase")} onClick={() => step(1)}>
            <PlusIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {odd && <FieldError id="count-rows-error">{t("designs.new.peyoteRowsEven")}</FieldError>}
    </Field>
  );
}

/**
 * The live result of `planSize`: a to-scale outline of the bracelet, then the numbers.
 * Sticky beside the form from `lg`, with the Create button. Below `lg` the card follows the form and Create moves to a
 * bar pinned to the bottom of the screen (the photo fields make the form long), with the grid size beside it.
 */
function SizeSummary({
  plan,
  stitch,
  drop,
  canCreate,
  submitting,
  blocker,
  hint,
  fromPhoto,
}: {
  plan: SizePlan | null;
  stitch: Stitch;
  /** The Drop count (1 unless a peyote or brick design says more). */
  drop: number;
  canCreate: boolean;
  submitting: boolean;
  /** A form problem that blocks Create before there is a plan (peyote rows not even). */
  blocker?: string | null;
  /** Why Create waits when nothing is wrong yet (no photo chosen), shown in the phone bar. */
  hint?: string | null;
  /** The outline is drawn as the pattern lies in the editor (columns across), like the photo preview. */
  fromPhoto: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const n = (v: number, digits = 1) => formatNumber(v, lang, digits);
  const ok = plan && !plan.problem;
  // Rows as a beader counts them (peyote: 2 per grid row); bead count = every cell (the grid is dense).
  const rules = ok && stitch !== "stringing" ? stitchRules({ stitch, cols: plan.cols, rows: plan.rows, drop }) : null;
  const gridValue = ok
    ? rules
      ? t("designs.new.summaryGridValue", { cols: plan.cols, rows: rules.chartRowCount })
      : t("designs.palette.beads", countParams(plan.rows, lang))
    : "–";
  const problem = plan?.problem
    ? plan.problem === "too_small" && drop > 1
      ? t("designs.new.problems.too_small_drop", { count: drop, cols: minCols({ stitch, drop }) })
      : t(`designs.new.problems.${plan.problem}`)
    : blocker;
  // Which corners are valid follows the parity of the Stitch groups (a 1-drop group is one column).
  const groupsOdd = ok && Math.round(plan.cols / drop) % 2 !== 0;
  const countLabel =
    drop > 1
      ? groupsOdd
        ? "designs.new.oddGroups"
        : "designs.new.evenGroups"
      : groupsOdd
        ? "designs.new.oddCount"
        : "designs.new.evenCount";
  const create = (
    <Button type="submit" className="w-full" disabled={!canCreate || submitting}>
      {submitting && <Spinner data-icon="inline-start" />}
      {t("designs.new.create")}
    </Button>
  );
  return (
    <>
      <Card className="lg:sticky lg:top-6" aria-live="polite">
        <CardHeader>
          <CardTitle>{t("designs.new.summary")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {ok && <BandOutline plan={plan} stitch={stitch} upright={fromPhoto} />}
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t("designs.new.summaryGrid")}</dt>
            <dd className="text-right font-medium tabular-nums">
              {gridValue}
              {ok && stitch === "peyote" && <span className="block text-xs font-normal text-muted-foreground">{t(countLabel)}</span>}
            </dd>
            {rules && (
              <>
                <dt className="text-muted-foreground">{t("designs.stats.totalBeads")}</dt>
                <dd className="text-right tabular-nums">{n(rules.cols * rules.rows, 0)}</dd>
              </>
            )}
            <dt className="text-muted-foreground">{t("designs.new.summaryFinished")}</dt>
            <dd className="text-right font-medium tabular-nums">{ok ? `≈ ${n(plan.finishedLengthMm / 10)} cm` : "–"}</dd>
            <dt className="text-muted-foreground">{t("designs.new.summaryBeadwork")}</dt>
            <dd className="text-right tabular-nums">{ok ? `≈ ${n(plan.beadworkLengthMm / 10)} cm` : "–"}</dd>
            <dt className="text-muted-foreground">{t("designs.new.summaryWidth")}</dt>
            <dd className="text-right tabular-nums">{ok ? `≈ ${n(plan.widthMm)} mm` : "–"}</dd>
          </dl>
          {problem && (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}
          <p className="text-xs text-muted-foreground">{t("designs.new.summaryNote")}</p>
        </CardContent>
        <CardFooter className="hidden lg:flex">{create}</CardFooter>
      </Card>
      {/* Phone and tablet: Create stays in reach at the bottom of the screen. Only one Create is ever displayed. */}
      <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex items-center gap-3 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm md:-mx-6 md:-mb-6 md:px-6 lg:hidden">
        <p className="min-w-0 flex-1 text-sm">
          {ok ? (
            // One text node, so it never repeats the card's own "≈ 11.7 cm" and grid lines word for word.
            <span aria-hidden className="font-medium tabular-nums">{`${gridValue} · ≈ ${n(plan.finishedLengthMm / 10)} cm`}</span>
          ) : (
            <span className={cn("line-clamp-2 text-xs", problem ? "text-destructive" : "text-muted-foreground")}>
              {problem ?? hint ?? "–"}
            </span>
          )}
        </p>
        <div className="w-40 shrink-0 sm:w-48">{create}</div>
      </div>
    </>
  );
}

/**
 * The bracelet's outline to scale (beadwork plus clasp), with a tick every 10 rows like the editor's guides.
 * Ticks only where rows run straight across the band: loom and brick (peyote rows zig-zag; a strand has none).
 */
function BandOutline({ plan, stitch, upright }: { plan: SizePlan; stitch: Stitch; upright: boolean }) {
  const len = plan.beadworkLengthMm;
  const clasp = Math.max(0, plan.finishedLengthMm - plan.beadworkLengthMm);
  const w = Math.max(plan.widthMm, 1.5);
  const total = len + clasp;
  const step = len / plan.rows;
  let ticks = "";
  if (stitch === "loom" || stitch === "brick") for (let r = 10; r < plan.rows; r += 10) ticks += `M${(r * step).toFixed(2)} 0v${w}`;
  // Upright: the same drawing mirrored across its diagonal, so the band runs down the page and rows go across.
  return (
    <svg
      viewBox={upright ? `-1 -1 ${w + 2} ${total + 2}` : `-1 -1 ${total + 2} ${w + 2}`}
      className={cn("h-auto w-full", upright ? "max-h-36" : "max-h-24")}
      aria-hidden
    >
      <g transform={upright ? "matrix(0 1 1 0 0 0)" : undefined}>
        <rect
          width={len}
          height={w}
          rx={stitch === "stringing" ? w / 2 : 0.8}
          className={cn("fill-bead-empty stroke-foreground/40")}
          strokeWidth={0.4}
        />
        {ticks && <path d={ticks} className="stroke-canvas-guide" strokeWidth={0.3} />}
        {clasp > 0 && (
          <rect
            x={len + 0.6}
            y={w * 0.2}
            width={Math.max(clasp - 0.6, 0.5)}
            height={w * 0.6}
            rx={w * 0.3}
            className="fill-muted-foreground/60"
          />
        )}
      </g>
    </svg>
  );
}

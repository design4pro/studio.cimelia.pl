import { ArrowLeftIcon, CircleAlertIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Form, Link, useNavigation } from "react-router";
import { formatDecimalInput } from "~/components/catalog/format";
import { PageHeader } from "~/components/page-header";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "~/components/ui/card";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "~/components/ui/input-group";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { countParams, formatNumber } from "~/lib/format";
import { cn } from "~/lib/utils";
import { defaultsFor, designBeadGeometry, planSize } from "~/lib/beading/sizing";
import { DESIGN_BEAD_KEYS, type Cord, type DesignBeadKey, type DesignStitch, type SizePlan } from "./types";

/** "16,5" and "16.5" both parse; empty or junk is NaN. */
function parseDecimal(text: string) {
  const t = text.trim().replace(",", ".");
  return t === "" ? Number.NaN : Number(t);
}

/** `/designs/new` (plan §3.12). Posts `intent=create` with the planned `cols` and `rows`. */
export function DesignNewView({ errors }: { errors?: Record<string, string[] | undefined> }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigation = useNavigation();
  const submitting = navigation.state !== "idle" && navigation.formData?.get("intent") === "create";

  const [stitch, setStitch] = useState<DesignStitch>("loom");
  const [bead, setBead] = useState<DesignBeadKey>("round-11");
  const [cord, setCord] = useState<Cord>("wire");
  const [mode, setMode] = useState<"wrist" | "count">("wrist");
  const [wrist, setWrist] = useState(formatDecimalInput(16, lang));
  const [ease, setEase] = useState<string | null>(null); // null = follow the default for the cord
  const [clasp, setClasp] = useState<string | null>(null);
  const [widthUnit, setWidthUnit] = useState<"cols" | "mm">("cols");
  const [width, setWidth] = useState("10");
  const [countCols, setCountCols] = useState("10");
  const [countRows, setCountRows] = useState("80");

  const defaults = defaultsFor(stitch, stitch === "stringing" ? cord : null);
  const easeText = ease ?? formatDecimalInput(defaults.easeCm, lang);
  const claspText = clasp ?? formatDecimalInput(defaults.claspMm, lang);

  const plan: SizePlan | null = (() => {
    if (mode === "count") {
      const cols = stitch === "stringing" ? 1 : parseDecimal(countCols);
      const rows = parseDecimal(countRows);
      if (!Number.isFinite(cols) || !Number.isFinite(rows)) return null;
      return planSize({ mode: "count", stitch, bead, cols: Math.round(cols), rows: Math.round(rows) });
    }
    const w = parseDecimal(wrist);
    const e = parseDecimal(easeText);
    const c = parseDecimal(claspText);
    const wd = parseDecimal(width);
    if (![w, e, c].every(Number.isFinite) || (stitch === "loom" && !Number.isFinite(wd))) return null;
    return planSize({
      mode: "wrist",
      stitch,
      bead,
      wristCm: w,
      easeCm: e,
      claspMm: c,
      ...(stitch === "loom" ? (widthUnit === "cols" ? { cols: Math.round(wd) } : { widthMm: wd }) : {}),
    });
  })();
  const canCreate = plan != null && plan.problem == null;

  return (
    <>
      <div className="flex flex-col gap-3">
        <Button variant="ghost" size="sm" className="tap-target -ml-2 w-fit text-muted-foreground" asChild>
          <Link to="/designs">
            <ArrowLeftIcon data-icon="inline-start" />
            {t("designs.editor.back")}
          </Link>
        </Button>
        <PageHeader title={t("designs.new.title")} description={t("designs.new.description")} />
      </div>

      <Form method="post" className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,40rem)_22rem]">
        <input type="hidden" name="intent" value="create" />
        <input type="hidden" name="stitch" value={stitch} />
        <input type="hidden" name="bead" value={bead} />
        {plan && <input type="hidden" name="cols" value={plan.cols} />}
        {plan && <input type="hidden" name="rows" value={plan.rows} />}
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
            <RadioGroup value={stitch} onValueChange={(v) => setStitch(v as DesignStitch)} className="grid gap-3 sm:grid-cols-2">
              {(["loom", "stringing"] as const).map((s) => (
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

          <div className="grid gap-6 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="design-bead">{t("designs.new.bead")}</FieldLabel>
              <Select value={bead} onValueChange={(v) => setBead(v as DesignBeadKey)}>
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
                  <ToggleGroupItem value="wire" className="tap-target flex-1">
                    {t("designs.new.cordWire")}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="elastic" className="tap-target flex-1">
                    {t("designs.new.cordElastic")}
                  </ToggleGroupItem>
                </ToggleGroup>
              </Field>
            )}
          </div>

          <FieldSet>
            <FieldLegend>{t("designs.new.size")}</FieldLegend>
            <Tabs value={mode} onValueChange={(v) => setMode(v as "wrist" | "count")} className="gap-4">
              <TabsList className="w-full sm:w-fit">
                <TabsTrigger value="wrist" className="tap-target">
                  {t("designs.new.byWrist")}
                </TabsTrigger>
                <TabsTrigger value="count" className="tap-target">
                  {t("designs.new.byCount")}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="wrist">
                <FieldGroup className="grid gap-5 sm:grid-cols-3">
                  <UnitField id="wristCm" label={t("designs.new.wrist")} unit="cm" value={wrist} onChange={setWrist} hint={t("designs.new.wristHint")} />
                  <UnitField id="easeCm" label={t("designs.new.ease")} unit="cm" value={easeText} onChange={setEase} hint={t("designs.new.easeHint")} />
                  <UnitField id="claspMm" label={t("designs.new.clasp")} unit="mm" value={claspText} onChange={setClasp} hint={t("designs.new.claspHint")} />
                  {stitch === "loom" && (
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
                            const { beadW: h } = designBeadGeometry(bead);
                            if (Number.isFinite(n)) setWidth(formatDecimalInput(v === "mm" ? Math.round(n * h) : Math.round(n / h), lang));
                            setWidthUnit(v as "cols" | "mm");
                          }}
                        >
                          <ToggleGroupItem value="cols" className="tap-target pointer-coarse:min-w-11">
                            {t("designs.new.widthCols")}
                          </ToggleGroupItem>
                          <ToggleGroupItem value="mm" className="tap-target pointer-coarse:min-w-11">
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
                    </Field>
                  )}
                </FieldGroup>
              </TabsContent>

              <TabsContent value="count">
                <FieldGroup className="grid gap-5 sm:grid-cols-3">
                  {stitch === "loom" && (
                    <Field>
                      <FieldLabel htmlFor="count-cols">{t("designs.new.cols")}</FieldLabel>
                      <Input id="count-cols" inputMode="numeric" value={countCols} onChange={(e) => setCountCols(e.target.value)} className="pointer-coarse:h-11" />
                    </Field>
                  )}
                  <Field>
                    <FieldLabel htmlFor="count-rows">{stitch === "loom" ? t("designs.new.rows") : t("designs.stats.totalBeads")}</FieldLabel>
                    <Input id="count-rows" inputMode="numeric" value={countRows} onChange={(e) => setCountRows(e.target.value)} className="pointer-coarse:h-11" />
                  </Field>
                </FieldGroup>
              </TabsContent>
            </Tabs>
          </FieldSet>

          <Field>
            <FieldLabel htmlFor="design-collection">{t("designs.new.collection")}</FieldLabel>
            <Input id="design-collection" name="collection" maxLength={80} className="pointer-coarse:h-11 sm:max-w-sm" />
            <FieldDescription>{t("designs.new.collectionHint")}</FieldDescription>
          </Field>
        </FieldGroup>

        <SizeSummary plan={plan} stitch={stitch} canCreate={canCreate} submitting={submitting} />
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
        <InputGroupInput id={id} name={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className="pointer-coarse:h-11" />
        <InputGroupAddon align="inline-end">
          <InputGroupText>{unit}</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      <FieldDescription>{hint}</FieldDescription>
    </Field>
  );
}

/**
 * The live result of `planSize`: a to-scale outline of the bracelet, then the numbers.
 * Sticky beside the form from `lg`; below the form on a phone, with the Create button.
 */
function SizeSummary({
  plan,
  stitch,
  canCreate,
  submitting,
}: {
  plan: SizePlan | null;
  stitch: DesignStitch;
  canCreate: boolean;
  submitting: boolean;
}) {
  const { t, i18n } = useTranslation();
  const n = (v: number, digits = 1) => formatNumber(v, i18n.language, digits);
  const ok = plan && !plan.problem;
  return (
    <Card className="lg:sticky lg:top-6" aria-live="polite">
      <CardHeader>
        <CardTitle>{t("designs.new.summary")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {ok && <BandOutline plan={plan} stitch={stitch} />}
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">{t("designs.new.summaryGrid")}</dt>
          <dd className="text-right font-medium tabular-nums">
            {ok ? (stitch === "loom" ? t("designs.new.summaryGridValue", { cols: plan.cols, rows: plan.rows }) : t("designs.palette.beads", countParams(plan.rows, i18n.language))) : "–"}
          </dd>
          <dt className="text-muted-foreground">{t("designs.new.summaryFinished")}</dt>
          <dd className="text-right font-medium tabular-nums">{ok ? `≈ ${n(plan.finishedLengthMm / 10)} cm` : "–"}</dd>
          <dt className="text-muted-foreground">{t("designs.new.summaryBeadwork")}</dt>
          <dd className="text-right tabular-nums">{ok ? `≈ ${n(plan.beadworkLengthMm / 10)} cm` : "–"}</dd>
          <dt className="text-muted-foreground">{t("designs.new.summaryWidth")}</dt>
          <dd className="text-right tabular-nums">{ok ? `≈ ${n(plan.widthMm)} mm` : "–"}</dd>
        </dl>
        {plan?.problem && (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertDescription>{t(`designs.new.problems.${plan.problem}`)}</AlertDescription>
          </Alert>
        )}
        <p className="text-xs text-muted-foreground">{t("designs.new.summaryNote")}</p>
      </CardContent>
      <CardFooter>
        <Button type="submit" className="tap-target w-full" disabled={!canCreate || submitting}>
          {submitting && <Spinner data-icon="inline-start" />}
          {t("designs.new.create")}
        </Button>
      </CardFooter>
    </Card>
  );
}

/** The bracelet's outline to scale (beadwork plus clasp), with a tick every 10 rows like the editor's guides. */
function BandOutline({ plan, stitch }: { plan: SizePlan; stitch: DesignStitch }) {
  const len = plan.beadworkLengthMm;
  const clasp = Math.max(0, plan.finishedLengthMm - plan.beadworkLengthMm);
  const w = Math.max(plan.widthMm, 1.5);
  const total = len + clasp;
  const step = len / plan.rows;
  let ticks = "";
  if (stitch === "loom") for (let r = 10; r < plan.rows; r += 10) ticks += `M${(r * step).toFixed(2)} 0v${w}`;
  return (
    <svg viewBox={`-1 -1 ${total + 2} ${w + 2}`} className="h-auto max-h-24 w-full" aria-hidden>
      <rect width={len} height={w} rx={stitch === "stringing" ? w / 2 : 0.8} className={cn("fill-bead-empty stroke-foreground/40")} strokeWidth={0.4} />
      {ticks && <path d={ticks} className="stroke-canvas-guide" strokeWidth={0.3} />}
      {clasp > 0 && <rect x={len + 0.6} y={w * 0.2} width={Math.max(clasp - 0.6, 0.5)} height={w * 0.6} rx={w * 0.3} className="fill-muted-foreground/60" />}
    </svg>
  );
}

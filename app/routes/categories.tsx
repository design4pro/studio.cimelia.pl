import { AlertCircleIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { data, Link, type ShouldRevalidateFunctionArgs, useFetcher } from "react-router";
import { ConfirmDelete } from "~/components/confirm-delete";
import { categoryOptions, OptionSelect } from "~/components/option-select";
import { PageHeader } from "~/components/page-header";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { excludeSubtree } from "~/lib/category-tree";
import { formInput } from "~/lib/form-input";
import { formObject } from "~/lib/format";
import { categoryInputSchema } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/categories";
import { pageTitle } from "~/lib/page-title";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "categories") }];

export async function loader({ context }: Route.LoaderArgs) {
  const user = requireUser(context);
  return { categories: await inventory(getDb(), user.id).categories.list() };
}

/**
 * RR skips revalidation after a 4xx action by default. A refused save means the page is stale (a parent deleted or moved
 * in another tab), so the list and the parent select reload after a refusal too.
 */
export function shouldRevalidate({ actionStatus, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  return actionStatus !== undefined && actionStatus >= 400 ? true : defaultShouldRevalidate;
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = requireUser(context);
  const cats = inventory(getDb(), user.id).categories;
  const values = formObject(await request.formData());
  try {
    if (values.intent === "delete") {
      await cats.remove(values.id);
      return { ok: true };
    }
    const input = formInput(categoryInputSchema, values);
    if (values.intent === "update") await cats.update(values.id, input);
    else await cats.create(input);
    return { ok: true };
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return data(body, { status });
    }
    throw e;
  }
}

type Cat = Route.ComponentProps["loaderData"]["categories"][number];

function CategoryForm({ categories, category, onDone }: { categories: Cat[]; category?: Cat; onDone?: () => void }) {
  const { t } = useTranslation();
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== "idle";
  const result = fetcher.data;
  const refusal = result && "error" in result ? result : null;
  const saved = !!result && "ok" in result;
  const parentInvalid = refusal?.error === "invalid" && refusal.field === "parentId";
  const formError = refusal && !parentInvalid ? (refusal.error === "not_found" ? "categories.errors.notFound" : "errors.invalid") : null;

  // Close (edit) or reset (create) only once the action said ok and the list is fresh.
  useEffect(() => {
    if (saved && fetcher.state === "idle") onDone?.();
  }, [saved, fetcher.state, onDone]);

  const idSuffix = category?.id ?? "new";
  return (
    <fetcher.Form method="post" className="flex flex-col gap-4">
      <input type="hidden" name="intent" value={category ? "update" : "create"} />
      {category && <input type="hidden" name="id" value={category.id} />}
      {formError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertDescription>{t(formError)}</AlertDescription>
        </Alert>
      )}
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`name-${idSuffix}`}>{t("categories.name")}</FieldLabel>
          <Input id={`name-${idSuffix}`} name="name" required defaultValue={category?.name} />
        </Field>
        <Field data-invalid={parentInvalid}>
          <FieldLabel htmlFor={`parent-${idSuffix}`}>{t("categories.parent")}</FieldLabel>
          <OptionSelect
            id={`parent-${idSuffix}`}
            name="parentId"
            defaultValue={category?.parentId}
            noneLabel={t("categories.noParent")}
            options={categoryOptions(category ? excludeSubtree(categories, category.id) : categories)}
            invalid={parentInvalid}
            ariaDescribedBy={parentInvalid ? `parent-error-${idSuffix}` : undefined}
          />
          {parentInvalid && <FieldError id={`parent-error-${idSuffix}`}>{t("categories.errors.parentInvalid")}</FieldError>}
        </Field>
        <Field orientation="horizontal">
          <Button type="submit" disabled={busy} className="tap-target">
            {category ? t("item.save") : t("categories.add")}
          </Button>
          {category && (
            <Button type="button" variant="ghost" onClick={onDone} className="tap-target">
              {t("item.cancel")}
            </Button>
          )}
        </Field>
      </FieldGroup>
    </fetcher.Form>
  );
}

export default function Categories({ loaderData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState<string | null>(null);
  const [createKey, setCreateKey] = useState(0);
  const { categories } = loaderData;
  const rows: { cat: Cat; depth: number }[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const c of categories.filter((x) => x.parentId === parentId)) {
      rows.push({ cat: c, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(null, 0);
  // The category being edited was deleted elsewhere: its row is gone after the revalidation, so say so here.
  const editingGone = editing !== null && !categories.some((c) => c.id === editing);

  return (
    <>
      <PageHeader title={t("categories.title")} description={t("categories.description")} />
      {editingGone && (
        <Alert variant="destructive" className="mb-6">
          <AlertCircleIcon />
          <AlertDescription>{t("categories.errors.notFound")}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card>
          <CardContent className="flex flex-col">
            {rows.length === 0 && <p className="text-sm text-muted-foreground">{t("categories.empty")}</p>}
            {rows.map(({ cat, depth }) =>
              editing === cat.id ? (
                <div key={cat.id} className="border-b py-3 last:border-b-0">
                  <CategoryForm categories={categories} category={cat} onDone={() => setEditing(null)} />
                </div>
              ) : (
                <div
                  key={cat.id}
                  className="flex items-center gap-2 border-b py-2 last:border-b-0"
                  style={{ paddingLeft: `${depth * 1.5}rem` }}
                >
                  <Link to={`/?categoryId=${cat.id}`} className="font-medium hover:underline">
                    {cat.name}
                  </Link>
                  <Badge variant="secondary">{t("categories.items", { count: cat.itemCount })}</Badge>
                  <div className="ml-auto flex gap-1">
                    <Button variant="ghost" size="icon-sm" aria-label={t("categories.rename")} onClick={() => setEditing(cat.id)}>
                      <PencilIcon />
                    </Button>
                    <ConfirmDelete
                      id={cat.id}
                      label={t("categories.delete")}
                      description={t("categories.deleteConfirm", { name: cat.name })}
                    />
                  </div>
                </div>
              ),
            )}
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PlusIcon className="size-4" />
              {t("categories.add")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <CategoryForm categories={categories} key={createKey} onDone={() => setCreateKey((k) => k + 1)} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

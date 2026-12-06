import { PencilIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { data, Form, Link } from "react-router";
import { ConfirmDelete } from "~/components/confirm-delete";
import { categoryOptions, OptionSelect } from "~/components/option-select";
import { PageHeader } from "~/components/page-header";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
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
  return (
    <Form method="post" onSubmit={() => onDone?.()} className="flex flex-col gap-4">
      <input type="hidden" name="intent" value={category ? "update" : "create"} />
      {category && <input type="hidden" name="id" value={category.id} />}
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`name-${category?.id ?? "new"}`}>{t("categories.name")}</FieldLabel>
          <Input id={`name-${category?.id ?? "new"}`} name="name" required defaultValue={category?.name} />
        </Field>
        <Field>
          <FieldLabel htmlFor={`parent-${category?.id ?? "new"}`}>{t("categories.parent")}</FieldLabel>
          <OptionSelect
            id={`parent-${category?.id ?? "new"}`}
            name="parentId"
            defaultValue={category?.parentId}
            noneLabel={t("categories.noParent")}
            options={categoryOptions(categories.filter((c) => c.id !== category?.id))}
          />
        </Field>
        <Field orientation="horizontal">
          <Button type="submit">{category ? t("item.save") : t("categories.add")}</Button>
          {category && (
            <Button type="button" variant="ghost" onClick={onDone}>
              {t("item.cancel")}
            </Button>
          )}
        </Field>
      </FieldGroup>
    </Form>
  );
}

export default function Categories({ loaderData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState<string | null>(null);
  const { categories } = loaderData;
  const rows: { cat: Cat; depth: number }[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const c of categories.filter((x) => x.parentId === parentId)) {
      rows.push({ cat: c, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(null, 0);

  return (
    <>
      <PageHeader title={t("categories.title")} description={t("categories.description")} />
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
            <CategoryForm categories={categories} key={categories.length} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

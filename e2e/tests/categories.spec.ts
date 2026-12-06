import { expect, test, type Page } from "@playwright/test";
import { rowOf, signUp, uid } from "./helpers";

/** The add form in the side card (its submit button is "Add category"). */
const addForm = (page: Page) => page.locator("form").filter({ has: page.getByRole("button", { name: "Add category" }) });
/** The inline edit form (its submit button is "Save"); only one is open at a time. */
const editForm = (page: Page) => page.locator("form").filter({ has: page.getByRole("button", { name: "Save", exact: true }) });

async function openParentSelect(form: ReturnType<typeof addForm>) {
  await form.getByRole("combobox", { name: "Parent category" }).click();
}

async function createCategory(page: Page, name: string, parent?: string) {
  const form = addForm(page);
  await form.getByLabel("Name", { exact: true }).fill(name);
  if (parent) {
    await page.waitForLoadState("networkidle");
    await openParentSelect(form);
    await page.getByRole("option", { name: parent, exact: true }).click();
  }
  await form.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
}

async function startEdit(page: Page, name: string) {
  await page.waitForLoadState("networkidle");
  await rowOf(page, name).getByRole("button", { name: "Edit" }).click();
  await expect(editForm(page)).toBeVisible();
}

test("the parent select of the edit form leaves out the category and its descendants", async ({ page }) => {
  await signUp(page);
  const id = uid();
  const parent = `Parent ${id}`;
  const child = `Child ${id}`;
  const grandchild = `Grandchild ${id}`;
  const sibling = `Sibling ${id}`;

  await page.goto("/categories", { waitUntil: "networkidle" });
  await createCategory(page, parent);
  await createCategory(page, child, parent);
  await createCategory(page, grandchild, child);
  await createCategory(page, sibling);

  await startEdit(page, parent);
  await openParentSelect(editForm(page));

  await expect(page.getByRole("option", { name: sibling, exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: parent, exact: true })).toHaveCount(0);
  await expect(page.getByRole("option", { name: child, exact: true })).toHaveCount(0);
  await expect(page.getByRole("option", { name: grandchild, exact: true })).toHaveCount(0);
});

test("a stale page cannot create a cycle: the form stays open and the parent field shows an error", async ({ page, context }) => {
  await signUp(page);
  const id = uid();
  const p = `Cycle P ${id}`;
  const t = `Cycle T ${id}`;

  await page.goto("/categories", { waitUntil: "networkidle" });
  await createCategory(page, p);
  await createCategory(page, t);

  // Page A opens the edit form of P while T is still a top-level category.
  await startEdit(page, p);

  // Page B (same session) moves T under P, so choosing T as P's parent now would make a cycle.
  const pageB = await context.newPage();
  await pageB.goto("/categories", { waitUntil: "networkidle" });
  await startEdit(pageB, t);
  await openParentSelect(editForm(pageB));
  await pageB.getByRole("option", { name: p, exact: true }).click();
  await editForm(pageB).getByRole("button", { name: "Save", exact: true }).click();
  await expect(editForm(pageB)).toHaveCount(0);
  await pageB.close();

  // Page A still lists T as a possible parent; choose it and save.
  const form = editForm(page);
  await openParentSelect(form);
  await page.getByRole("option", { name: t, exact: true }).click();
  await form.getByRole("button", { name: "Save", exact: true }).click();

  // The form stays open (its Save button is still there) and the error sits in the parent field.
  const parentField = page.locator('[data-slot="field"]').filter({ has: page.getByRole("combobox", { name: "Parent category" }) });
  const error = parentField.locator('[data-slot="field-error"]');
  await expect(error).toBeVisible();
  await expect(editForm(page)).toBeVisible();
  await expect(editForm(page).getByLabel("Name", { exact: true })).toHaveValue(p);

  // The trigger is described by the visible error.
  const trigger = editForm(page).getByRole("combobox", { name: "Parent category" });
  const errorId = await error.getAttribute("id");
  expect(errorId).toMatch(/^parent-error-/);
  await expect(trigger).toHaveAttribute("aria-describedby", errorId!);

  // The list was refreshed after the refusal: T is now a descendant of P, so it is no longer offered.
  await trigger.click();
  await expect(page.getByRole("option", { name: "Top level" })).toBeVisible();
  await expect(page.getByRole("option", { name: t, exact: true })).toHaveCount(0);
});

test("a stale Add form whose chosen parent was deleted elsewhere shows the parent error and refreshes the list", async ({
  page,
  context,
}) => {
  await signUp(page);
  const id = uid();
  const g = `Gone parent ${id}`;
  const fresh = `Orphan ${id}`;

  await page.goto("/categories", { waitUntil: "networkidle" });
  await createCategory(page, g);

  // Page A (stale) still has G in the Add form's parent select.
  const add = addForm(page);
  await add.getByLabel("Name", { exact: true }).fill(fresh);
  await openParentSelect(add);
  await page.getByRole("option", { name: g, exact: true }).click();

  // Page B deletes G.
  const pageB = await context.newPage();
  await pageB.goto("/categories", { waitUntil: "networkidle" });
  await rowOf(pageB, g).getByRole("button", { name: "Delete" }).click();
  await pageB.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  // While the dialog is open the page behind it is aria-hidden, so wait for it to close first.
  await expect(pageB.getByRole("alertdialog")).toHaveCount(0);
  await expect(pageB.getByRole("link", { name: g, exact: true })).toHaveCount(0);
  await pageB.close();

  await add.getByRole("button", { name: "Add category" }).click();

  const parentField = add.locator('[data-slot="field"]').filter({ has: page.getByRole("combobox", { name: "Parent category" }) });
  await expect(parentField.locator('[data-slot="field-error"]')).toBeVisible();
  // Nothing was created, and G is gone from the list and from the select.
  await expect(page.getByRole("link", { name: fresh, exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: g, exact: true })).toHaveCount(0);
  await openParentSelect(add);
  await expect(page.getByRole("option", { name: "Top level" })).toBeVisible();
  await expect(page.getByRole("option", { name: g, exact: true })).toHaveCount(0);
});

test("a stale page editing a category deleted elsewhere shows a 'no longer exists' message and drops its row", async ({
  page,
  context,
}) => {
  await signUp(page);
  const c = `Doomed ${uid()}`;

  await page.goto("/categories", { waitUntil: "networkidle" });
  await createCategory(page, c);

  // Page A opens the edit form.
  await startEdit(page, c);

  // Page B deletes the category.
  const pageB = await context.newPage();
  await pageB.goto("/categories", { waitUntil: "networkidle" });
  await rowOf(pageB, c).getByRole("button", { name: "Delete" }).click();
  await pageB.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  // While the dialog is open the page behind it is aria-hidden, so wait for it to close before asserting on the list.
  await expect(pageB.getByRole("alertdialog")).toHaveCount(0);
  await expect(pageB.getByRole("link", { name: c, exact: true })).toHaveCount(0);
  await pageB.close();

  // Page A saves a rename of the deleted category.
  const form = editForm(page);
  await form.getByLabel("Name", { exact: true }).fill(`${c} renamed`);
  await form.getByRole("button", { name: "Save", exact: true }).click();

  // The refusal reloads the list; the row is gone, the edit form with it, and a page-level message says why.
  await expect(page.getByText(/no longer exists/i)).toBeVisible();
  await expect(page.getByRole("link", { name: c, exact: true })).toHaveCount(0);
  await expect(editForm(page)).toHaveCount(0);
});

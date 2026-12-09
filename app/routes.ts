import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  route("login", "routes/login.tsx"),
  route("signup", "routes/signup.tsx"),
  route("logout", "routes/logout.ts"),
  route("preferences", "routes/preferences.ts"),
  route("oauth/consent", "routes/oauth-consent.tsx"),
  route("images/*", "routes/images.ts"),
  // Bead Mode fills the screen, so it sits outside the app layout, and so does its Progress route (a resource route
  // that answers JSON and runs no layout middleware; `requireUser` in its loader and action guards it).
  route("designs/:id/work", "routes/design-work.tsx"),
  route("designs/:id/tracker", "routes/design-tracker.ts"),
  // The Print page is outside the layout too: no navigation, toolbars or toasts on paper (spec #42, story 28).
  route("designs/:id/print", "routes/design-print.tsx"),
  // PROTOTYPE (issue #150, branch prototype/bead-3d): throwaway, never merged.
  route("prototype/bead-3d", "routes/prototype-bead-3d.tsx"),
  // The Design file download: a resource route with no UI, so it runs no layout loaders.
  route("designs/:id/export", "routes/design-export.ts"),
  layout("routes/app-layout.tsx", [
    index("routes/inventory.tsx"),
    route("stock-import", "routes/stock-import.ts"),
    route("items/new", "routes/item-new.tsx"),
    route("items/:id", "routes/item.tsx"),
    route("low-stock", "routes/low-stock.tsx"),
    route("categories", "routes/categories.tsx"),
    route("locations", "routes/locations.tsx"),
    route("catalog", "routes/catalog.tsx"),
    route("catalog/new", "routes/catalog-new.tsx"),
    route("catalog/link-candidates", "routes/catalog-link-candidates.ts"),
    route("catalog/:id", "routes/catalog-bead.tsx"),
    route("designs", "routes/designs.tsx"),
    route("designs/new", "routes/design-new.tsx"),
    route("designs/bead-picker", "routes/design-bead-picker.ts"),
    route("designs/import", "routes/design-import.ts"),
    route("designs/candidates", "routes/design-bead-candidates.ts"),
    route("designs/:id", "routes/design.tsx"),
    route("designs/:id/save", "routes/design-save.ts"),
    route("designs/:id/deduction", "routes/design-deduction.ts"),
    route("designs/:id/deduction/undo", "routes/design-deduction-undo.ts"),
    route("designs/:id/shopping", "routes/design-shopping.ts"),
    route("designs/:id/reference-image", "routes/design-reference-image.ts"),
    route("designs/:id/reference-image/placement", "routes/design-reference-placement.ts"),
    route("designs/:id/candidates", "routes/design-candidates.ts"),
    route("shopping-list", "routes/shopping-list.tsx"),
    route("settings", "routes/settings.tsx"),
  ]),
] satisfies RouteConfig;

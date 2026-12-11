/**
 * A React Router server build made from the real root, login and signup routes and the real document renderer, for
 * tests that drive the sign-in and signup pages through the Worker (workers/app.ts). The real build is a virtual
 * module that only the Vite plugin provides, so a test file mocks it with this one (as test/not-found.test.ts does).
 */
export async function authServerBuild() {
  const entry = await import("~/entry.server");
  const root = await import("~/root");
  const login = await import("~/routes/login");
  const signup = await import("~/routes/signup");
  const rr = await import("react-router");
  // The Vite plugin wraps each route's components so they get loaderData and actionData as props; do the same.
  const wrap = (mod: Record<string, unknown>) => {
    const out: Record<string, unknown> = { ...mod };
    if (typeof mod.default === "function") out.default = rr.UNSAFE_withComponentProps(mod.default as never);
    if (typeof mod.ErrorBoundary === "function") out.ErrorBoundary = rr.UNSAFE_withErrorBoundaryProps(mod.ErrorBoundary as never);
    return out;
  };
  type Def = { id: string; parentId?: string; path?: string; module: Record<string, unknown> };
  const defs: Def[] = [
    { id: "root", path: "", module: root },
    { id: "routes/login", parentId: "root", path: "login", module: login },
    { id: "routes/signup", parentId: "root", path: "signup", module: signup },
  ];
  const routes = Object.fromEntries(defs.map((d) => [d.id, { ...d, module: wrap(d.module) }]));
  const assetRoutes = Object.fromEntries(
    defs.map((r) => [
      r.id,
      {
        id: r.id,
        parentId: r.parentId,
        path: r.path,
        module: "",
        hasAction: typeof r.module.action === "function",
        hasLoader: typeof r.module.loader === "function",
        hasClientAction: false,
        hasClientLoader: false,
        hasClientMiddleware: false,
        hasErrorBoundary: typeof r.module.ErrorBoundary === "function",
      },
    ]),
  );
  return {
    entry: { module: entry },
    routes,
    assets: { entry: { module: "", imports: [] }, routes: assetRoutes, url: "", version: "test" },
    publicPath: "/",
    assetsBuildDirectory: "build/client",
    future: {},
    ssr: true,
    isSpaMode: false,
    prerender: [],
    routeDiscovery: { mode: "lazy", manifestPath: "/__manifest" },
    // vi.mock throws on any missing export, so the optional build fields are listed explicitly.
    basename: undefined,
    allowedActionOrigins: undefined,
    unstable_apiOnly: undefined,
    unstable_apiServerOrigin: undefined,
    unstable_getCriticalCss: undefined,
  };
}

import { reactRouter } from "@react-router/dev/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

// `pnpm dev` opens signup, so a local database can get its first account (app/server/auth-settings.ts). Only the dev
// server: a build must never carry the var, because wrangler.jsonc is the config that deploys.
let devServer = false;
const markDevServer: Plugin = {
  name: "cimelia:mark-dev-server",
  enforce: "pre",
  config(_, { command, isPreview }) {
    devServer = command === "serve" && !isPreview;
  },
};

export default defineConfig({
  plugins: [
    markDevServer,
    cloudflare({
      viteEnvironment: { name: "ssr" },
      config: (config) => (devServer ? { vars: { ...config.vars, SIGNUP_OPEN: "true" } } : {}),
    }),
    tailwindcss(),
    reactRouter(),
  ],
  resolve: {
    tsconfigPaths: true,
  },
  server: {
    fs: {
      // Setting `deny` replaces Vite's defaults entirely (vite.dev/config/server-options, server.fs.deny), so the
      // documented defaults are listed again, then the Wrangler local secrets file.
      deny: [".env", ".env.*", "*.{crt,pem,key,p12,pfx,cer,der}", ".npmrc", ".yarnrc.yml", "**/.git/**", ".dev.vars*"],
    },
  },
});

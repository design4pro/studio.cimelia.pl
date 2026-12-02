import { redirect } from "react-router";
import { callAuth } from "~/server/auth-call";
import type { Route } from "./+types/logout";

export async function action({ request }: Route.ActionArgs) {
  const res = await callAuth(request, "/sign-out", { body: {} });
  return redirect("/login", { headers: res.ok ? res.headers : undefined });
}

export function loader() {
  return redirect("/");
}

import { useTranslation } from "react-i18next";
import { Form, Link, useNavigation } from "react-router";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";

export function AuthForm({
  mode,
  error,
  hidden,
  switchHref,
}: {
  mode: "signin" | "signup";
  error?: string | null;
  hidden: Record<string, string>;
  /** The other auth page. Absent when there is none to offer: signup is closed. */
  switchHref?: string;
}) {
  const { t } = useTranslation();
  const busy = useNavigation().state === "submitting";
  return (
    <Form method="post" className="flex flex-col gap-6">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <FieldGroup>
        {mode === "signup" && (
          <Field>
            <FieldLabel htmlFor="name">{t("auth.name")}</FieldLabel>
            <Input id="name" name="name" autoComplete="name" required />
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor="email">{t("auth.email")}</FieldLabel>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field>
          <FieldLabel htmlFor="password">{t("auth.password")}</FieldLabel>
          <Input
            id="password"
            name="password"
            type="password"
            minLength={8}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            required
          />
          {mode === "signup" && <FieldDescription>{t("auth.passwordHint")}</FieldDescription>}
        </Field>
        <Field>
          <Button type="submit" disabled={busy}>
            {busy && <Spinner data-icon="inline-start" />}
            {mode === "signup" ? t("auth.signUp") : t("auth.signIn")}
          </Button>
          {switchHref && (
            <FieldDescription className="text-center">
              {mode === "signup" ? t("auth.haveAccount") : t("auth.noAccount")}{" "}
              <Link to={switchHref} className="underline underline-offset-4">
                {mode === "signup" ? t("auth.signIn") : t("auth.signUp")}
              </Link>
            </FieldDescription>
          )}
        </Field>
      </FieldGroup>
    </Form>
  );
}

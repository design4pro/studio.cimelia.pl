import type { Resource } from "i18next";
import en from "./en/translation";
import pl from "./pl/translation";

const resources = {
  en: { translation: en },
  pl: { translation: pl },
} satisfies Resource;

export default resources;

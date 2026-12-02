/** Same keys as the English source, with any string values (plural variants may be added). */
export type TranslationShape<T> = {
  [K in keyof T]: T[K] extends string ? string : TranslationShape<T[K]>;
};

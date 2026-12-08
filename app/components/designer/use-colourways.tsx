import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { orderColourways } from "~/lib/designer/colorways";
import type { EditorAction, EditorState } from "~/lib/designer/editor-state";
import { ColourwayMenu, colourwayLabel } from "./colourway-menu";

/**
 * The editor's Colourway menu, wired to the reducer (spec #105, ticket #109). A delete asks nothing: its toast offers
 * Undo, and the toast goes away with the next change, so that Undo can never take back something else.
 * `menu` changes only with the Palettes and names, never with a painted bead.
 */
export function useColourways(state: EditorState, dispatch: (action: EditorAction) => void) {
  const { t } = useTranslation();
  const { version } = state;
  const { palette, colorwayName, colorways } = state.doc;
  const versionRef = useRef(version);
  versionRef.current = version;

  /** The delete toast on screen, with the document version its Undo belongs to. */
  const deleted = useRef<{ id: string | number; version: number } | null>(null);
  useEffect(() => {
    if (deleted.current && deleted.current.version !== version) toast.dismiss(deleted.current.id);
  }, [version]);
  // Leaving the editor takes its Undo with it. (`toast.dismiss()` without an id would dismiss every toast.)
  useEffect(
    () => () => {
      if (deleted.current) toast.dismiss(deleted.current.id);
    },
    [],
  );

  const menu = useMemo(() => {
    const list = orderColourways([{ name: colorwayName, palette }, ...colorways]);
    return (
      <ColourwayMenu
        className="mb-3"
        colourways={list.map((c) => ({ name: c.name, swatches: c.palette.map((p) => p.hex) }))}
        current={list.findIndex((c) => c.name === colorwayName)}
        onSwitch={(index) => dispatch({ type: "switchColorway", name: list[index].name })}
        onAdd={(name) => dispatch({ type: "addColorway", name })}
        onRename={(name) => dispatch({ type: "renameColorway", name })}
        onDelete={() => {
          const after = versionRef.current + 1;
          dispatch({ type: "deleteColorway" });
          const message = t("designs.colourways.deleted", { name: colourwayLabel(colorwayName, t) });
          const id = toast(message, { action: { label: t("designs.editor.undo"), onClick: () => dispatch({ type: "undo" }) } });
          deleted.current = { id, version: after };
        }}
      />
    );
  }, [palette, colorwayName, colorways, dispatch, t]);

  return { menu };
}

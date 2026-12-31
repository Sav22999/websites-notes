/** What every screen needs: the state shared by the windows, the notes, the platform. */
import { applyTheme, setLocale } from "@notefox/ui";
import { inject, reactive, watch, type InjectionKey } from "vue";
import type { NotesService } from "./engine/bridge";
import type { AppSettings } from "./engine/settings";
import type { Service, SharedState } from "./engine/service";
import type { Platform } from "./platform";

export interface App {
  platform: Platform;
  state: SharedState;
  notes: NotesService;
  /** Only in the main window: it has the notes in memory */
  engine: Service | null;
}

const KEY: InjectionKey<App> = Symbol("notefox");
export const appKey = KEY;

export function useApp(): App {
  const app = inject(KEY);
  if (!app) throw new Error("useApp() outside of the app");
  return app;
}

/** The main window only */
export function useEngine(): App & { engine: Service } {
  const app = useApp();
  if (!app.engine) throw new Error("The engine is in the main window");
  return app as App & { engine: Service };
}

export const createSharedState = (state: SharedState): SharedState => reactive(state) as SharedState;

/** Language, theme and font follow the settings in every window */
export function followSettings(state: SharedState): void {
  const root = document.documentElement;
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const apply = ({ language, theme, noteFont, textSize }: AppSettings) => {
    setLocale(language === "auto" ? navigator.language : language);
    root.lang = language === "auto" ? navigator.language : language;
    applyTheme(theme, dark.matches);
    root.style.setProperty("--font-note", `'${noteFont}', 'Open Sans', sans-serif`);
    root.style.setProperty("--note-scale", String(textSize));
  };
  dark.addEventListener("change", () => apply(state.settings));
  watch(() => state.settings, apply, { deep: true, immediate: true });
}

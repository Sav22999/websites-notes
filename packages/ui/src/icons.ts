const files = import.meta.glob<string>("./icons/*.svg", { query: "?raw", import: "default", eager: true });

/** Content of every icon, by name ("trash", "all-notes"...). They take the colour of the text. */
export const icons: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, svg]) => [path.slice("./icons/".length, -".svg".length), svg]),
);

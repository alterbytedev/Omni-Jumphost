/** Light or dark, kept in a cookie so the server draws the page right the first time. */
export const THEME_COOKIE = "theme";

export type Theme = "light" | "dark";

/** Dark unless the person chose light. */
export const getTheme = (cookie: string | undefined): Theme => (cookie === "light" ? "light" : "dark");

// The theme before the first picture of the app, so that a dark screen does not begin with a white flash. The app itself goes on in src/theme.ts.
try {
  const theme = localStorage.getItem("thesis-studio-theme");
  if (theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches)) document.documentElement.dataset.theme = "dark";
} catch {
  // Private storage unavailable: the app begins light.
}

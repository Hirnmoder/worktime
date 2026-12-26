// Sets the theme before the first paint, so that the page does not flash in the other one.
// The app takes over from here (src/lib/theme.ts); a separate file because of the strict CSP.
(function () {
  var theme;
  try {
    theme = JSON.parse(localStorage.getItem("worktime:theme"));
  } catch {
    // Storage is blocked or unreadable: follow the system.
  }
  if (theme !== "light" && theme !== "dark")
    theme = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.classList.add(theme);
  if (theme === "light")
    document.querySelector('meta[name="theme-color"]').setAttribute("content", "#f5f7fa");
})();

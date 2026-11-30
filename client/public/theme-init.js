(function () {
  var key = "algonauts-theme";
  var stored = null;
  try {
    stored = localStorage.getItem(key);
  } catch {
    // Ignore storage access errors.
  }
  var prefersDark =
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  var theme =
    stored === "light" || stored === "dark"
      ? stored
      : prefersDark
        ? "dark"
        : "light";
  if (theme === "dark") {
    document.documentElement.classList.add("dark");
  }
})();

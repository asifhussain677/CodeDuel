(function () {
  try {
    var saved = localStorage.getItem("codeduel-theme");
    var theme = saved === "light" || saved === "dark" ? saved : "dark";
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle("dark", theme === "dark");
  } catch {
    // Ignore storage failures
  }
})();


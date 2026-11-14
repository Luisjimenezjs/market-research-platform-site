// Marks the current frame on the rail and lets each frame's figure wipe in once.
// Without this script the page is a plain scrolling document with every caption visible.
(function () {
  if (!("IntersectionObserver" in window)) return;
  document.documentElement.classList.add("js");

  var links = {};
  [].forEach.call(document.querySelectorAll(".rail a[data-stop]"), function (a) {
    links[a.getAttribute("data-stop")] = a;
  });

  function setCurrent(id) {
    Object.keys(links).forEach(function (k) {
      if (k === id) links[k].setAttribute("aria-current", "true");
      else links[k].removeAttribute("aria-current");
    });
  }

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      setCurrent(e.target.id);
      e.target.classList.add("seen");
    });
  }, { rootMargin: "-45% 0px -45% 0px" });

  [].forEach.call(document.querySelectorAll(".frame"), function (f) { io.observe(f); });
  setCurrent("f0");
})();

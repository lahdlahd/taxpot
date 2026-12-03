// TaxPot UI helpers: copy buttons, share buttons, toasts, popovers, live refresh.
// Served from this site only (CSP script-src 'self'). Pages work without it.
(function () {
  var toastEl = document.getElementById("toast");
  var toastTimer;
  function toast(text) {
    if (!toastEl) return;
    toastEl.querySelector("span").textContent = text;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 2200);
  }
  window.taxpotToast = toast;

  function copyText(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(); });
    } else fallback();
    function fallback() {
      var t = document.createElement("textarea");
      t.value = text;
      t.setAttribute("readonly", "");
      t.style.position = "fixed";
      t.style.opacity = "0";
      document.body.appendChild(t);
      t.select();
      try { document.execCommand("copy"); done(); } catch (e) { toast("Couldn't copy. Press and hold to copy instead."); }
      document.body.removeChild(t);
    }
  }

  // Skeleton while a page-loading answer comes back (Ask TaxPot).
  function skeleton(targetId, question) {
    var out = document.getElementById(targetId);
    if (!out) return;
    var q = document.createElement("div");
    q.className = "qa-q";
    var span = document.createElement("span");
    span.textContent = question || "";
    q.appendChild(span);
    var a = document.createElement("div");
    a.className = "qa-a";
    a.setAttribute("aria-busy", "true");
    a.innerHTML = '<span class="skel" style="height:14px;width:90%;margin-bottom:10px"></span><span class="skel" style="height:14px;width:75%;margin-bottom:10px"></span><span class="skel" style="height:14px;width:55%"></span>';
    out.innerHTML = "";
    if (question) out.appendChild(q);
    out.appendChild(a);
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-toast-click]");
    if (t) toast(t.getAttribute("data-toast-click"));
    var l = e.target.closest && e.target.closest("a[data-loading]");
    if (l) skeleton(l.getAttribute("data-loading"), l.getAttribute("data-q"));
    var c = e.target.closest && e.target.closest("[data-copy]");
    if (c) {
      e.preventDefault();
      copyText(c.getAttribute("data-copy"), function () { toast(c.getAttribute("data-copied") || "Copied"); });
      return;
    }
    var s = e.target.closest && e.target.closest("[data-share]");
    if (s) {
      e.preventDefault();
      var url = s.getAttribute("data-share");
      if (navigator.share) navigator.share({ title: s.getAttribute("data-title") || "TaxPot", url: url }).catch(function () {});
      else copyText(url, function () { toast("Link copied"); });
      return;
    }
    var closer = e.target.closest && e.target.closest("[data-close-drawer]");
    if (closer) {
      var d = closer.closest("details");
      if (d) d.removeAttribute("open");
      return;
    }
    // Close open popovers and menus when tapping elsewhere.
    document.querySelectorAll("details.qrpop[open], details.navmenu[open], details.acct[open]").forEach(function (d) {
      if (!d.contains(e.target)) d.removeAttribute("open");
    });
  });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    document.querySelectorAll("details.qrpop[open], details.navmenu[open], details.acct[open], details.drawer[open]").forEach(function (d) { d.removeAttribute("open"); });
  });

  // Toast from the server (e.g. after a redirect): <body data-toast="Saved">.
  var flash = document.body.getAttribute("data-toast");
  if (flash) setTimeout(function () { toast(flash); }, 150);

  // Live status: pages marked data-refresh reload quietly while the tab is visible.
  var live = document.querySelector("[data-refresh]");
  if (live) {
    var secs = Math.max(15, Number(live.getAttribute("data-refresh")) || 30);
    setInterval(function () { if (document.visibilityState === "visible") location.reload(); }, secs * 1000);
  }

  // Disable submit buttons while a form is posting, so nothing is sent twice.
  document.addEventListener("submit", function (e) {
    var lt = e.target.getAttribute && e.target.getAttribute("data-loading");
    if (lt) {
      var qi = e.target.querySelector("input[name=q]");
      skeleton(lt, qi ? qi.value : "");
    }
    var b = e.target.querySelector("button[type=submit]");
    if (b && e.target.method && e.target.method.toLowerCase() === "post") {
      setTimeout(function () { b.disabled = true; b.setAttribute("aria-busy", "true"); }, 0);
    }
  });
})();

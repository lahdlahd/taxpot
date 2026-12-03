// Invoice page: copy the payment address. Served from this site only (CSP script-src 'self').
(function () {
  var btn = document.getElementById("copy-address");
  var addr = document.getElementById("pay-address");
  if (!btn || !addr) return;
  btn.addEventListener("click", function () {
    var text = addr.textContent.trim();
    var label = btn.innerHTML;
    var done = function () {
      if (window.taxpotToast) window.taxpotToast("Address copied");
      btn.textContent = "Copied";
      setTimeout(function () { btn.innerHTML = label; }, 2000);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
    else {
      var r = document.createRange();
      r.selectNodeContents(addr);
      var s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
      try { document.execCommand("copy"); done(); } catch (e) {}
    }
  });
})();

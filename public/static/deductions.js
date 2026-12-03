// Deductions page: live preview of the new tax rate as you type (read-only /api/estimate).
// Nothing is saved until the form is submitted. Served from this site only (CSP script-src 'self').
(function () {
  var form = document.getElementById("ded-form");
  var rate = document.getElementById("pv-rate");
  var tax = document.getElementById("pv-tax");
  var tables = document.getElementById("pv-tables");
  var box = document.getElementById("ded-preview");
  if (!form || !rate || !tax || !tables) return;
  var timer, seq = 0;
  function naira(n) { return "₦" + Math.round(n).toLocaleString("en-NG"); }
  function update() {
    var q = new URLSearchParams();
    form.querySelectorAll("input[name]").forEach(function (i) {
      var v = i.value.trim();
      if (v) q.set(i.name, v);
    });
    var mine = ++seq;
    box.style.opacity = "0.6";
    fetch("/api/estimate?" + q.toString(), { credentials: "same-origin" })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (mine !== seq) return;
        box.style.opacity = "";
        if (!res.ok) { rate.textContent = "—"; tax.textContent = res.j.error || "Check the numbers"; return; }
        rate.textContent = res.j.ratePct.toFixed(2) + "%";
        tax.textContent = naira(res.j.annualTaxNgn);
        tables.innerHTML = res.j.html; // server-rendered, escaped
      })
      .catch(function () { box.style.opacity = ""; });
  }
  form.addEventListener("input", function () {
    clearTimeout(timer);
    timer = setTimeout(update, 350);
  });
})();

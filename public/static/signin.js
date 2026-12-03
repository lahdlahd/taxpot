// TaxPot wallet sign-in: ask the wallet for its address, sign a one-time message (free, no
// transaction), and let the server check it. Served from this site only (CSP script-src 'self').
(function () {
  var btn = document.getElementById("signin");
  var out = document.getElementById("signin-msg");
  if (!btn || !out) return;
  function say(text, bad) {
    out.textContent = text;
    out.className = "small";
    out.style.color = bad ? "#B91C1C" : "#5E6B64";
    out.setAttribute("role", bad ? "alert" : "status");
  }
  function toHex(text) {
    var bytes = new TextEncoder().encode(text);
    var hex = "0x";
    for (var i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, "0");
    return hex;
  }
  async function post(url, body) {
    var r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
    var j = {};
    try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error(j.error || "Something went wrong (" + r.status + ")");
    return j;
  }
  btn.addEventListener("click", async function () {
    var eth = window.ethereum;
    if (!eth) {
      say("No wallet found in this browser. Open this page inside your wallet app (MetaMask, Zerion), or install the MetaMask extension.", true);
      return;
    }
    btn.disabled = true;
    try {
      say("Connecting to your wallet…");
      var accounts = await eth.request({ method: "eth_requestAccounts" });
      var address = accounts && accounts[0];
      if (!address) throw new Error("Your wallet didn't share an address.");
      // Ask the wallet to show Celo (chain 42220). Optional: the signed message is bound to Celo anyway.
      try {
        await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0xa4ec" }] });
      } catch (e) {}
      var c = await post("/auth/challenge", { address: address });
      say("Check your wallet and sign the message. It's free and sends no transaction.");
      var signature = await eth.request({ method: "personal_sign", params: [toHex(c.message), address] });
      var v = await post("/auth/verify", { message: c.message, signature: signature });
      say("Signed in. Opening your dashboard…");
      var next = btn.getAttribute("data-next") || "";
      window.location.href = /^\/dashboard(\/[a-z]+)?$/.test(next) ? next : v.redirect || "/dashboard";
    } catch (e) {
      var msg = (e && (e.message || e.reason)) || String(e);
      if (e && e.code === 4001) msg = "You cancelled the signature. Nothing was sent.";
      say(msg, true);
      btn.disabled = false;
    }
  });
})();

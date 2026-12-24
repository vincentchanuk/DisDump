// Cloudflare Web Analytics (production only)
if (window.location.hostname === "dump.vincentchan.uk") {
  const beacon = document.createElement("script");
  beacon.defer = true;
  beacon.src = "https://static.cloudflareinsights.com/beacon.min.js";
  beacon.setAttribute("data-cf-beacon", '{"token": "5bbf7b2027bc459f80dc40302520f229"}');
  document.body.appendChild(beacon);
}

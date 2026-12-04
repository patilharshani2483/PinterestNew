// Holds the web server back until the API answers, so the first page load never fails.
for (let i = 0; i < 90; i++) {
  if (await fetch('http://localhost:4100/api/health').then((r) => r.ok, () => false)) break;
  await new Promise((r) => setTimeout(r, 500));
}

/* =====================================================
   api.js  -  Fetching data with fetch() + async/await.
   There is no real backend, so we "fetch" our own demo
   file data/seed.json. A short sleep() imitates network
   delay so you can see the skeleton loading screens.
   ===================================================== */
import { sleep } from "./utils.js";

export async function fetchSeed() {
  await sleep(300);
  let response;
  try {
    response = await fetch("data/seed.json", { cache: "no-store" });
  } catch {
    // fetch() itself failed: usually because the page was opened with file:// instead of a server
    throw new Error("Could not load data/seed.json. Please open the project with a local server (for example VS Code Live Server).");
  }
  if (!response.ok) throw new Error(`Could not load demo data (HTTP ${response.status}).`);
  try { return await response.json(); }
  catch { throw new Error("The demo data file is not valid JSON."); }
}

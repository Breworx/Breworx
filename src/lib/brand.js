// Pick & Press is the name juice accounts see instead of Brewpoint. Someone
// arriving at /pickandpress (or a pickandpress domain) sees it before they
// sign in too, and sign-up is set to juice.
const KEY = "brewpoint-brand";

export function pickPressEntry() {
  try {
    const host = window.location.hostname || "";
    const path = window.location.pathname || "";
    if (/pickandpress|pick-and-press/i.test(host) || /^\/pick(and|-and-)?press/i.test(path)) {
      localStorage.setItem(KEY, "pickpress");
      return true;
    }
    return localStorage.getItem(KEY) === "pickpress";
  } catch {
    return false;
  }
}

export const brandName = (juice) => (juice ? "Pick & Press" : "Brewpoint");

export function rememberBrand(juice) {
  try {
    if (juice) localStorage.setItem(KEY, "pickpress");
    else localStorage.removeItem(KEY);
  } catch {}
  try {
    document.title = brandName(juice);
  } catch {}
}

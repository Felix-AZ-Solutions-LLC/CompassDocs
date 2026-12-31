/** How far down the window the page's scroll box starts: under the bar across the top (1.32.0), or 0 on a page without one. */
export function paneTop(): number {
  return document.getElementById("main")?.getBoundingClientRect().top ?? 0;
}

/**
 * Runs before first paint to apply the stored theme class and avoid a
 * light/dark flash. Kept tiny and dependency-free on purpose.
 */
export function ThemeScript() {
  const script = `(function(){try{var s=localStorage.getItem("pocketledger:theme")||"system";var d=s==="dark"||(s==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";r.dataset.theme=d?"dark":"light";}catch(e){}try{if(localStorage.getItem("pocketledger:reduced-motion")==="reduce"){document.documentElement.dataset.reducedMotion="true";}}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

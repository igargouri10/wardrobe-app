/** True when the browser can make a WebGL 2 context (three.js r163+ needs WebGL 2). False on the server. */
export function hasWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

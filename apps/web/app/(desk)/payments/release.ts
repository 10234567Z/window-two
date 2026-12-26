export type Marker = "unused" | "used" | "marked" | "unavailable";

// Only the tab that just recorded a release may show a green loading bay.
export function releaseState(outcome: "ship" | "hold", marker: Marker) {
  if (outcome === "hold" || marker === "unavailable") return "hold";
  if (marker === "used") return "duplicate";
  return marker === "marked" ? "released" : "matched";
}

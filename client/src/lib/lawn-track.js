/** The program track a lawn's recorded grass stands for, old track codes included, or null when the record does not say. */
export function protocolTrackForLawnType(lawnType) {
  const value = String(lawnType || "")
    .trim()
    .toLowerCase();
  const legacyTrackMap = {
    a_st_aug_sun: "st_augustine",
    b_st_aug_shade: "st_augustine",
    c1_bermuda: "bermuda",
    c2_zoysia: "zoysia",
    d: "bahia",
    d_bahia: "bahia",
    argentine: "bahia",
    pensacola: "bahia",
  };
  if (legacyTrackMap[value]) return legacyTrackMap[value];
  if (["st_augustine", "bermuda", "zoysia", "bahia"].includes(value))
    return value;
  if (value.includes("bermuda")) return "bermuda";
  if (value.includes("zoysia")) return "zoysia";
  if (value.includes("bahia")) return "bahia";
  if (
    value.includes("st. augustine") ||
    value.includes("st augustine") ||
    value.includes("st_augustine")
  )
    return "st_augustine";
  return null;
}

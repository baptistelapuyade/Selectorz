import { cookies } from "next/headers";

// Profil v10 hinter einem Schalter (Bauplan P1): nur auf preview an, bis P5 umschaltet.
// Für die Browser-Tests in der CI (PROFILE_V10_TEST=1) schaltet ein Cookie pro Test um,
// damit die Tests der alten Seite unverändert weiterlaufen. Auf preview und production gibt es diese Variable nicht.
export async function profileV10On(): Promise<boolean> {
  if (process.env.NEXT_PUBLIC_PROFILE_V10 === "1") return true;
  if (process.env.PROFILE_V10_TEST !== "1") return false;
  return (await cookies()).get("sz-v10")?.value === "1";
}

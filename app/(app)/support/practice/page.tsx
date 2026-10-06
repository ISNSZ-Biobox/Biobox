import { Suspense } from "react";
import { LegacyPracticeRedirect } from "@/components/worksheets/legacy-practice-redirect";

/** Old URL. Worksheets moved to /resources/practice/ — keep shared links working. */
export default function LegacyPracticePage() {
  return (
    <Suspense fallback={null}>
      <LegacyPracticeRedirect />
    </Suspense>
  );
}

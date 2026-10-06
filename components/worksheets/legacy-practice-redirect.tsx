"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

export function LegacyPracticeRedirect() {
  const router = useRouter();
  const params = useSearchParams();
  const query = params.toString();
  const target = query ? `/resources/practice/?${query}` : "/resources/practice/";

  useEffect(() => {
    router.replace(target);
  }, [router, target]);

  return (
    <p className="text-sm text-muted-foreground">
      Practice has moved. <Link href={target} className="text-primary underline">Go to Practice</Link>.
    </p>
  );
}

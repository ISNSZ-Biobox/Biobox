import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";

/**
 * `<Steps>` / `<Step>` — an ordered, numbered sequence.
 *
 * Stateless and server-renderable: `Steps` numbers its `Step` children itself
 * (a CSS counter cannot be used, because the circle also has to hold text for
 * screen readers to count reliably). Non-`Step` children, such as the whitespace
 * MDX inserts between tags, are dropped.
 */

type StepProps = {
  /** Short imperative title, e.g. "Fertiliser washes in". */
  title: string;
  /** Optional image path under `/images/`. */
  image?: string;
  /** Required whenever `image` is set — the validator enforces this. */
  alt?: string;
  children?: ReactNode;
  /** Injected by `Steps`; do not set it in content. */
  step?: number;
};

export function Step({ title, image, alt, children, step = 1 }: StepProps) {
  return (
    <li className="flex gap-4">
      <span
        aria-hidden
        className="tabular mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-4xl bg-primary text-sm font-semibold text-primary-foreground"
      >
        {step}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-base font-semibold tracking-tight">{title}</h3>
        <div className="mt-1 text-prose [&>p]:my-3 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0">
          {children}
        </div>
        {image ? (
          <figure className="mt-3">
            {/* A6 — 3:2 box, matching how the step diagrams are authored. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={image}
              alt={alt ?? ""}
              loading="lazy"
              width={1200}
              height={800}
              className="w-full max-w-xl rounded-lg border border-border bg-card"
            />
          </figure>
        ) : null}
      </div>
    </li>
  );
}

export function Steps({ children }: { children: ReactNode }) {
  const steps = Children.toArray(children).filter(
    (child): child is ReactElement<StepProps> =>
      isValidElement(child) && child.type === Step,
  );

  return (
    <ol className="my-6 ml-0 list-none space-y-5 pl-0">
      {steps.map((child, index) =>
        cloneElement(child, { step: index + 1, key: child.key ?? index }),
      )}
    </ol>
  );
}

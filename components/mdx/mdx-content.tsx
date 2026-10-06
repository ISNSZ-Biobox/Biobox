import Link from "next/link";
import { MDXRemote } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import { cn } from "@/lib/utils";
import {
  Callout,
  Compare,
  Figure,
  KeyPoint,
  KeyTerms,
  Section,
  Step,
  Steps,
  Term,
  WorksheetLink,
} from "./custom";

/**
 * Renders an entry's MDX body with shadcn-styled element overrides.
 *
 * Server component (next-mdx-remote/rsc), so it must only be rendered from a
 * server component — never from a client component.
 */

const components = {
  h2: ({ className, ...props }: React.ComponentProps<"h2">) => (
    <h2
      className={cn(
        "mt-10 mb-3 scroll-m-20 text-xl font-semibold tracking-tight first:mt-0",
        className,
      )}
      {...props}
    />
  ),
  h3: ({ className, ...props }: React.ComponentProps<"h3">) => (
    <h3
      className={cn("mt-8 mb-2 scroll-m-20 text-base font-semibold", className)}
      {...props}
    />
  ),
  h4: ({ className, ...props }: React.ComponentProps<"h4">) => (
    <h4 className={cn("mt-6 mb-2 text-sm font-semibold", className)} {...props} />
  ),
  p: ({ className, ...props }: React.ComponentProps<"p">) => (
    <p className={cn("my-4 leading-7", className)} {...props} />
  ),
  ul: ({ className, ...props }: React.ComponentProps<"ul">) => (
    <ul className={cn("my-4 ml-6 list-disc space-y-1.5 leading-7", className)} {...props} />
  ),
  ol: ({ className, ...props }: React.ComponentProps<"ol">) => (
    <ol className={cn("my-4 ml-6 list-decimal space-y-1.5 leading-7", className)} {...props} />
  ),
  li: ({ className, ...props }: React.ComponentProps<"li">) => (
    <li className={cn("pl-1 marker:text-muted-foreground", className)} {...props} />
  ),
  a: ({ className, href, ...props }: React.ComponentProps<"a">) => (
    <Link
      href={href ?? "#"}
      className={cn(
        // A12 — hover must raise prominence, not lower it. `hover:text-primary/80` faded the
        // link exactly when the user pointed at it; thickening the underline reinforces it
        // instead, and works in both themes without touching colour.
        "font-medium text-primary underline underline-offset-4 transition-[text-decoration-thickness] hover:decoration-2",
        className,
      )}
      {...props}
    />
  ),
  strong: ({ className, ...props }: React.ComponentProps<"strong">) => (
    <strong className={cn("font-semibold text-foreground", className)} {...props} />
  ),
  blockquote: ({ className, ...props }: React.ComponentProps<"blockquote">) => (
    <blockquote
      className={cn(
        "my-6 border-l-2 border-primary/40 pl-4 text-muted-foreground italic",
        className,
      )}
      {...props}
    />
  ),
  hr: ({ className, ...props }: React.ComponentProps<"hr">) => (
    <hr className={cn("my-8 border-border", className)} {...props} />
  ),
  code: ({ className, ...props }: React.ComponentProps<"code">) => (
    <code
      className={cn(
        "rounded bg-muted px-1.5 py-0.5 font-mono text-[0.9em]",
        className,
      )}
      {...props}
    />
  ),
  pre: ({ className, ...props }: React.ComponentProps<"pre">) => (
    <pre
      className={cn(
        "my-6 overflow-x-auto rounded-lg border border-border bg-muted/50 p-4 font-mono text-sm",
        className,
      )}
      {...props}
    />
  ),
  table: ({ className, ...props }: React.ComponentProps<"table">) => (
    <div className="my-6 w-full overflow-x-auto">
      <table className={cn("w-full border-collapse text-sm", className)} {...props} />
    </div>
  ),
  th: ({ className, ...props }: React.ComponentProps<"th">) => (
    <th
      className={cn(
        "border border-border bg-muted/50 px-3 py-2 text-left font-semibold",
        className,
      )}
      {...props}
    />
  ),
  td: ({ className, ...props }: React.ComponentProps<"td">) => (
    <td
      className={cn("border border-border px-3 py-2 align-top", className)}
      {...props}
    />
  ),
  Callout,
  KeyPoint,
  Figure,
  WorksheetLink,
  Section,
  Steps,
  Step,
  Compare,
  KeyTerms,
  Term,
};

export async function MDXContent({
  source,
  className,
}: {
  source: string;
  className?: string;
}) {
  return (
    <div className={cn("measure text-prose", className)}>
      <MDXRemote
        source={source}
        components={components}
        options={{
          parseFrontmatter: false,
          // `next-mdx-remote` v6 removes every `{…}` attribute expression by
          // default, which would silently drop `<Compare rows={[…]} />`. Array
          // props are the API for the visual components, so expressions are
          // allowed here; `blockDangerousJS` (default on) remains the guard for
          // `eval`/`Function`/`process`, and content is authored in-repo only.
          blockJS: false,
          mdxOptions: {
            remarkPlugins: [remarkGfm],
            rehypePlugins: [rehypeSlug],
          },
        }}
      />
    </div>
  );
}

/**
 * `<Compare left="D.O." right="B.O.D." rows={[["Meaning", "…", "…"], …]} />`
 *
 * A two-column comparison table. The row labels are real `<th scope="row">`
 * cells, so a screen reader announces "Meaning, D.O., oxygen available in the
 * water" rather than reading a bare grid of text. Styled to match the table
 * overrides in `mdx-content.tsx`.
 *
 * `rows` is an expression attribute, which `MDXContent` has to re-enable — see
 * the `blockJS` note there.
 */
export function Compare({
  left,
  right,
  rows = [],
}: {
  /** Heading of the first comparison column. */
  left: string;
  /** Heading of the second comparison column. */
  right: string;
  /** `[row label, left value, right value]` triples, one per table row. */
  rows: readonly (readonly string[])[];
}) {
  const headClass =
    "border border-border bg-muted/50 px-3 py-2 text-left font-semibold";
  const cellClass = "border border-border px-3 py-2 align-top";

  return (
    <div className="my-6 w-full overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th scope="col" className={headClass}>
              <span className="sr-only">Feature</span>
            </th>
            <th scope="col" className={headClass}>
              {left}
            </th>
            <th scope="col" className={headClass}>
              {right}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const [label, leftValue, rightValue] = row;
            return (
              <tr key={label ?? index}>
                <th scope="row" className={headClass}>
                  {label}
                </th>
                <td className={cellClass}>{leftValue}</td>
                <td className={cellClass}>{rightValue}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

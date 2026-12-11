// Hand-drawn pixel glyphs as SVG: the theme switch sun and moon, and the X mark in the footer.

/** One SVG path per colour: every horizontal run of that letter becomes a 1 unit tall rectangle. */
export function runs(rows: readonly string[], ch: string): string {
  let d = "";
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (row[x] !== ch) {
        x++;
        continue;
      }
      let end = x;
      while (end < row.length && row[end] === ch) end++;
      d += `M${x} ${y}h${end - x}v1h${x - end}z`;
      x = end;
    }
  });
  return d;
}

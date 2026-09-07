/**
 * Walks the token stream for h2/h3 openings and reads back the id that
 * markdown-it-anchor assigned, so the TOC can never drift from the headings.
 */
export function extractToc(md, body) {
  const tokens = md.parse(body, {});
  const toc = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type !== 'heading_open') continue;
    if (tok.tag !== 'h2' && tok.tag !== 'h3') continue;
    const id = tok.attrGet('id');
    if (!id) continue;
    const inline = tokens[i + 1];
    const text = (inline?.children ?? [])
      .filter(c => c.type === 'text' || c.type === 'code_inline')
      .map(c => c.content)
      .join('')
      .trim();
    toc.push({ level: Number(tok.tag.slice(1)), id, text });
  }
  return toc;
}

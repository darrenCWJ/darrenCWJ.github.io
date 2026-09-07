import MarkdownIt from 'markdown-it';
import anchor from 'markdown-it-anchor';
import githubAlerts from 'markdown-it-github-alerts';
import Shiki from '@shikijs/markdown-it';

/** Languages registered with shiki. Adding a language to a post requires adding it here. */
export const LANGS = ['bash', 'javascript', 'typescript', 'python', 'json', 'yaml', 'sql', 'html', 'css'];

export function slugify(text) {
  return text.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
}

/**
 * Turns a paragraph whose only child is an image into a <figure>, using the
 * Markdown title slot as the caption. Images inline within prose are untouched.
 */
export function figurePlugin(md) {
  md.core.ruler.after('inline', 'image_figure', (state) => {
    const t = state.tokens;
    for (let i = 0; i < t.length - 2; i++) {
      if (t[i].type !== 'paragraph_open') continue;
      const inline = t[i + 1];
      if (inline.type !== 'inline' || t[i + 2].type !== 'paragraph_close') continue;
      const kids = inline.children.filter(c => !(c.type === 'text' && !c.content.trim()));
      if (kids.length !== 1 || kids[0].type !== 'image') continue;

      t[i].type = 'figure_open';   t[i].tag = 'figure';   t[i].block = true;
      t[i].attrSet('class', 'post-figure');
      t[i + 2].type = 'figure_close'; t[i + 2].tag = 'figure'; t[i + 2].block = true;
      inline.children = kids;
      kids[0].meta = { figure: true };
    }
  });

  const base = md.renderer.rules.image;
  md.renderer.rules.image = (tokens, idx, opts, env, self) => {
    const tok = tokens[idx];
    const title = tok.attrGet('title');
    tok.attrSet('loading', 'lazy');
    tok.attrSet('decoding', 'async');
    if (tok.meta?.figure && title) tok.attrs = tok.attrs.filter(a => a[0] !== 'title');
    const img = base ? base(tokens, idx, opts, env, self) : self.renderToken(tokens, idx, opts);
    return tok.meta?.figure && title
      ? `${img}<figcaption>${md.utils.escapeHtml(title)}</figcaption>`
      : img;
  };
}

export async function createRenderer() {
  const md = MarkdownIt({ html: true, linkify: true, typographer: false });
  md.use(anchor, { level: [2, 3], slugify });
  md.use(githubAlerts);
  md.use(figurePlugin);
  md.use(await Shiki({
    themes: { light: 'github-dark', dark: 'github-dark' },
    langs: LANGS,
  }));
  return md;
}

import matter from 'gray-matter';
import { slugFromPath, categoryFromPath, readingTime } from './paths.mjs';

const REQUIRED = ['title', 'date', 'summary'];
const MIN_WORDS = 150;

/** gray-matter returns a Date for unquoted YAML dates; we want a stable day string. */
function toDayString(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value == null ? value : String(value);
}

export function parsePost(raw, filePath) {
  let parsed;
  try {
    parsed = matter(raw);
  } catch (cause) {
    throw new Error(`Malformed front-matter in ${filePath}: ${cause.message}`, { cause });
  }
  const data = { ...parsed.data };
  data.date = toDayString(data.date);
  if (data.updated) data.updated = toDayString(data.updated);
  if (!Array.isArray(data.tags)) data.tags = data.tags ? [data.tags] : [];

  const slug = slugFromPath(filePath);
  return {
    slug,
    category: categoryFromPath(filePath),
    data,
    body: parsed.content.trim(),
    readingTime: readingTime(parsed.content),
    url: `post-${slug}.html`,
  };
}

export function validatePost(post, ctx) {
  const errors = [];
  const warnings = [];
  const where = `${post.category}/${post.slug}.md`;

  for (const field of REQUIRED) {
    if (!post.data[field]) errors.push(`${where}: missing required front-matter field "${field}"`);
  }
  if (!ctx.categories.includes(post.category)) {
    errors.push(`${where}: category "${post.category}" has no entry in posts/categories.json`);
  }
  if (post.data.project && !ctx.projectTitles.includes(post.data.project)) {
    errors.push(`${where}: project "${post.data.project}" matches no title in projects.js`);
  }

  if (!post.data.cover) warnings.push(`${where}: no cover image`);
  if (post.data.tags.length === 0) warnings.push(`${where}: no tags`);
  if (post.body.split(/\s+/).filter(Boolean).length < MIN_WORDS) {
    warnings.push(`${where}: body is under ${MIN_WORDS} words`);
  }
  return { errors, warnings };
}

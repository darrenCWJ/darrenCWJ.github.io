#!/usr/bin/env node
import { readFile, writeFile, readdir, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRenderer } from './lib/markdown.mjs';
import { extractToc } from './lib/toc.mjs';
import { parsePost, validatePost } from './lib/frontmatter.mjs';
import { renderPostPage, renderListingPage, renderIndexJs } from './lib/emit.mjs';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

/** Reads project titles out of projects.js without executing arbitrary code. */
async function projectTitles(rootDir) {
  const src = await readFile(join(rootDir, 'projects.js'), 'utf8');
  return [...src.matchAll(/title:\s*"((?:[^"\\]|\\.)*)"/g)].map(m => m[1]);
}

async function markdownFiles(postsDir) {
  const out = [];
  for (const entry of await readdir(postsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('__')) continue;
    const catDir = join(postsDir, entry.name);
    for (const file of await readdir(catDir)) {
      if (file.endsWith('.md')) out.push(join(catDir, file));
    }
  }
  return out;
}

function referencedImages(body) {
  return [...body.matchAll(/!\[[^\]]*\]\(([^)\s"]+)/g)].map(m => m[1]);
}

export async function collectPosts(rootDir) {
  const postsDir = join(rootDir, 'posts');
  const categories = JSON.parse(await readFile(join(postsDir, 'categories.json'), 'utf8'));
  const catDirs = categories.map(c => c.dir);
  const titles = await projectTitles(rootDir);

  const md = await createRenderer();
  const posts = [];
  const errors = [];
  const warnings = [];
  const seen = new Map();

  for (const file of await markdownFiles(postsDir)) {
    const rel = file.slice(rootDir.length + 1);
    let post;
    try {
      post = parsePost(await readFile(file, 'utf8'), rel);
    } catch (err) {
      errors.push(err.message);
      continue;
    }
    if (post.data.draft === true) continue;

    const result = validatePost(post, { categories: catDirs, projectTitles: titles });
    errors.push(...result.errors);
    warnings.push(...result.warnings);

    if (seen.has(post.slug)) {
      errors.push(`duplicate slug "${post.slug}": ${seen.get(post.slug)} and ${rel}`);
    }
    seen.set(post.slug, rel);

    for (const img of referencedImages(post.body)) {
      if (/^https?:/.test(img)) continue;
      if (!(await exists(join(rootDir, img)))) {
        errors.push(`${rel}: referenced image not found on disk — ${img}`);
      }
    }

    post.categoryName = categories.find(c => c.dir === post.category)?.name ?? post.category;
    post.html = md.render(post.body);
    post.toc = extractToc(md, post.body);
    posts.push(post);
  }

  posts.sort((a, b) => {
    const byDate = String(b.data.date).localeCompare(String(a.data.date));
    if (byDate !== 0) return byDate;
    return (a.data.order ?? Infinity) - (b.data.order ?? Infinity);
  });
  for (const cat of categories) cat.count = posts.filter(p => p.category === cat.dir).length;

  return { posts, categories, errors, warnings };
}

export async function build(rootDir = REPO_ROOT, { dev = false } = {}) {
  const { posts, categories, errors, warnings } = await collectPosts(rootDir);

  for (const w of warnings) console.warn(`  warn  ${w}`);
  if (errors.length > 0) {
    throw new Error(`Post build failed with ${errors.length} error(s):\n  - ${errors.join('\n  - ')}`);
  }

  const written = [];
  const ctx = { categories, posts, dev };
  for (const post of posts) {
    const name = post.url;
    await writeFile(join(rootDir, name), await renderPostPage(post, ctx), 'utf8');
    written.push(name);
  }
  await writeFile(join(rootDir, 'posts.html'), await renderListingPage(posts, categories, ctx), 'utf8');
  written.push('posts.html');
  await writeFile(join(rootDir, 'posts-index.js'), renderIndexJs(posts, categories), 'utf8');
  written.push('posts-index.js');

  return { written };
}

const isCli = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href;
if (isCli) {
  try {
    const { written } = await build();
    console.log(`Built ${written.length} file(s):`);
    for (const f of written) console.log(`  ${f}`);
  } catch (err) {
    console.error(`\n${err.message}\n`);
    // process.exitCode (not process.exit()) so the event loop drains naturally —
    // a forced exit here races with pending fs/promises handles on Windows and
    // crashes with "Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)".
    process.exitCode = 1;
  }
}

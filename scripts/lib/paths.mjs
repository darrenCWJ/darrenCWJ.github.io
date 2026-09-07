const WORDS_PER_MINUTE = 200;

/** Normalise Windows separators so both path styles behave identically. */
function segments(filePath) {
  return filePath.replace(/\\/g, '/').split('/').filter(Boolean);
}

export function slugFromPath(filePath) {
  const parts = segments(filePath);
  return parts[parts.length - 1].replace(/\.md$/i, '');
}

export function categoryFromPath(filePath) {
  const parts = segments(filePath);
  return parts[parts.length - 2];
}

export function readingTime(body) {
  const prose = body
    .replace(/```[\s\S]*?```/g, ' ')   // fenced code
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' '); // images
  const words = prose.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

/**
 * Pure utilities for Vietnamese text normalization and FAQ keyword matching.
 */

export const normalizeText = (input = "") => {
  return String(input)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

export const normalizeKeywords = (keywords = []) => {
  const list = Array.isArray(keywords)
    ? keywords
    : String(keywords || "")
        .split(/[,;\n]+/)
        .map((k) => k.trim());
  const seen = new Set();
  const result = [];
  for (const raw of list) {
    const norm = normalizeText(raw);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      result.push(norm);
    }
  }
  return result;
};

/**
 * Matches a user query against active admin-authored answers.
 * Rule:
 * - An entry matches when ALL of its normalized keywords appear in the normalized query.
 * - If multiple entries match, pick higher priority first, then higher keyword count,
 *   then more recently updated / lower index as deterministic tie-breaker.
 */
export const matchAnswer = (query, answers = []) => {
  const normalizedQuery = normalizeText(query);
  if (!normalizedQuery) return null;

  const queryPadded = ` ${normalizedQuery} `;
  let best = null;
  let bestScore = null;

  for (const item of answers) {
    if (!item || item.isActive === false) continue;

    const keywords = normalizeKeywords(item.keywords);
    if (keywords.length === 0) continue;

    const allMatch = keywords.every((kw) => {
      // Whole-token/phrase boundary match, falling back to substring if needed for Vietnamese compounds
      if (queryPadded.includes(` ${kw} `)) return true;
      return normalizedQuery.includes(kw);
    });

    if (!allMatch) continue;

    const priority = Number(item.priority || 0);
    const keywordCount = keywords.length;
    const isBetter =
      !bestScore ||
      priority > bestScore.priority ||
      (priority === bestScore.priority && keywordCount > bestScore.keywordCount);

    if (isBetter) {
      best = item;
      bestScore = { priority, keywordCount };
    }
  }

  return best;
};

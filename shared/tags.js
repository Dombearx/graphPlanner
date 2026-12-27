export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 30;

/** Jedna pisownia na tag: „#Dom”, „dom ” i „DOM” to to samo. */
export const cleanTag = (value) =>
  String(value ?? '')
    .replace(/,/g, ' ')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('pl')
    .slice(0, MAX_TAG_LENGTH)
    .trim();

export const cleanTags = (values) =>
  [...new Set(values.map(cleanTag).filter(Boolean))].slice(0, MAX_TAGS);

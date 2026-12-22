const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
};

/** Remove codes a terminal would obey, such as ones that change its title or the clipboard */
export function stripControlCodes(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, '');
}

function decodeCharacter(code: number): string {
  return code <= 0x10FFFF ? String.fromCodePoint(code) : '';
}

/** Turn HTML into plain text, one line per paragraph or table row */
export function htmlToText(text: string): string {
  const plain = text
    // The hidden data block at the top of modern filings is for machines
    .replace(/<ix:header[\s\S]*?<\/ix:header>/gi, '')
    .replace(/-----BEGIN PRIVACY-ENHANCED MESSAGE-----[\s\S]*?-----END PRIVACY-ENHANCED MESSAGE-----/g, '')
    .replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => decodeCharacter(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => decodeCharacter(parseInt(code, 16)))
    .replace(/&(\w+);/g, (entity, name) => NAMED_ENTITIES[name] ?? entity)
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[\s]*/g, '\n')
    .trim();
  return stripControlCodes(plain);
}

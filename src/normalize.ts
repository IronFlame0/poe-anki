import variants from './variants.json' with { type: 'json' };

const forms = new Map(Object.entries(variants));
export function songWord(input: string) {
  const key = input.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/\s+/g, ' ');
  if (!key) throw new Error('Пустое слово песни');
  return forms.get(key) ?? key;
}

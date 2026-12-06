# Fonts

`NotoSansKR-Regular-subset.ttf` is Noto Sans KR Regular (SIL Open Font License 1.1, see `OFL.txt`),
subset with fonttools to Basic Latin, Latin-1, general punctuation, arrows, CJK punctuation,
Hangul compatibility jamo, all 11,172 Hangul syllables and full-width forms:

```
pyftsubset NotoSansKR-Regular.ttf \
  --unicodes="U+0020-007E,U+00A0-00FF,U+2010-2027,U+2190-2193,U+3000-303F,U+3131-318E,U+AC00-D7A3,U+FF01-FF5E" \
  --layout-features='*' --output-file=NotoSansKR-Regular-subset.ttf
```

Nanum Gothic was tried first but `@pdf-lib/fontkit` crashes on its space glyph.
